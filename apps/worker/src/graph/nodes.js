import { ChatOpenAI } from '@langchain/openai';
import { interrupt } from '@langchain/langgraph';

function hasValidOpenAIKey() {
  const key = process.env.OPENAI_API_KEY;
  return Boolean(key && !key.includes('your-') && key.length > 10);
}

/**
 * Deterministic fallback evaluator used when OPENAI_API_KEY is absent or in CI.
 */
export function heuristicEvaluate({ sourceCode, executionResult, ragContext = [] }) {
  const { passedCount = 0, totalCount = 0, timedOut = false } = executionResult || {};
  const passRatio = totalCount > 0 ? passedCount / totalCount : 0;

  const lines = (sourceCode || '').split('\n').filter((l) => l.trim().length > 0);
  const nestedLoopPattern = /(for|while)[\s\S]{0,120}(for|while)/;
  const usesHashOrDp = /(dict|set|unordered_map|HashMap|dp\[|seen|memo)/i.test(sourceCode || '');
  const hasNestedLoops = nestedLoopPattern.test(sourceCode || '');

  const correctnessScore = Math.round(passRatio * 100);
  const optimalityScore = timedOut
    ? 20
    : usesHashOrDp && !hasNestedLoops
      ? 92
      : hasNestedLoops
        ? 62
        : 80;
  const qualityScore = Math.min(95, Math.max(55, 65 + Math.min(lines.length, 20)));
  const edgeCaseScore = passRatio === 1 ? 92 : Math.round(passRatio * 80);

  const optimalChunk = ragContext.find((c) => c.chunk_type === 'OPTIMAL_APPROACH');
  const optimalTime = optimalChunk?.metadata?.optimalTime || 'O(N)';
  const detectedComplexity = hasNestedLoops ? 'O(N^2)' : usesHashOrDp ? optimalTime : 'O(N)';
  const isOptimal = optimalityScore >= 85 && passRatio === 1;

  const feedback =
    passRatio < 1
      ? `Passed ${passedCount}/${totalCount} test cases${timedOut ? ' (execution timed out)' : ''}. Review boundary conditions and edge cases.`
      : isOptimal
        ? `All ${totalCount} test cases passed with optimal ${detectedComplexity} complexity and clean structure.`
        : `All ${totalCount} test cases passed, but time complexity appears ${detectedComplexity} rather than ${optimalTime}.`;

  return {
    correctnessScore,
    optimalityScore,
    qualityScore,
    edgeCaseScore,
    detectedComplexity,
    optimalComplexity: optimalTime,
    isOptimal,
    feedback
  };
}

export function buildConceptualProbe({ topic, problemData, evaluation, ragContext = [] }) {
  const followUpChunk = ragContext.find((c) => c.chunk_type === 'FOLLOW_UP');
  if (followUpChunk?.content) {
    return followUpChunk.content;
  }

  const title = problemData?.title || 'this problem';
  const complexity = evaluation?.detectedComplexity || 'O(N)';

  if (topic === 'graphs') {
    return `Your ${title} solution runs in ${complexity}. How would you reduce auxiliary space if the input graph is read-only, or partition traversal across distributed workers at billion-edge scale?`;
  }
  if (topic === 'dynamic-programming') {
    return `Now that ${title} passes in ${complexity}, how would you compress the DP state to O(1) or 1D space, and how would you parallelize subproblem evaluation?`;
  }
  return `Your ${title} implementation passed all test cases (${complexity}). How would you optimize its auxiliary space complexity or adapt it to handle a distributed, streaming dataset that exceeds single-node memory?`;
}

export function createInterviewNodes({ pool, sandboxRunner, retriever, llm = null, emitEvent }) {
  const model =
    llm ||
    (hasValidOpenAIKey()
      ? new ChatOpenAI({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.2,
          openAIApiKey: process.env.OPENAI_API_KEY
        })
      : null);

  async function safeEmit(sessionId, type, payload) {
    if (emitEvent) {
      await emitEvent(sessionId, {
        type,
        sessionId,
        timestamp: new Date().toISOString(),
        ...payload
      });
    }
  }

  return {
    async retrieveQuestion(state) {
      const { sessionId, topic, problemSlug, problemData } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'retrieveQuestion',
        message: 'Retrieving problem rubrics and optimal complexity benchmarks via Hybrid RRF'
      });

      const queryText = problemData?.title || problemSlug || topic || 'algorithms';
      const retrieved = await retriever.retrieve({
        queryText,
        topic: topic || null,
        matchCount: 5
      });

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'retrieveQuestion',
        chunkCount: retrieved.chunks.length,
        usedVectorSearch: retrieved.usedVectorSearch,
        usedWebFallback: retrieved.usedWebFallback,
        chunks: retrieved.chunks.map((c) => ({
          title: c.title || c.problem_slug || 'Context Chunk',
          chunkType: c.chunk_type,
          rrfScore: Number(c.rrf_score || 0),
          snippet: (c.content || '').slice(0, 140)
        }))
      });

      return {
        ragContext: retrieved.chunks,
        webFallback: retrieved.webFallback
      };
    },

    async runSandbox(state) {
      const { sessionId, submissionId, language, sourceCode, problemData } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'runSandbox',
        message: `Executing ${language} solution in isolated ephemeral Docker container`
      });

      const testCases = problemData?.testCases || [];
      const executionResult = await sandboxRunner.runSubmission({
        language,
        sourceCode,
        testCases
      });

      if (submissionId && pool) {
        await pool.query(
          `UPDATE submissions
           SET execution_metrics = $1::jsonb, passed_count = $2, total_count = $3
           WHERE id = $4`,
          [
            JSON.stringify({
              executionTimeMs: executionResult.executionTimeMs,
              timedOut: executionResult.timedOut,
              exitCode: executionResult.exitCode,
              stderr: executionResult.stderr,
              results: executionResult.results
            }),
            executionResult.passedCount,
            executionResult.totalCount,
            submissionId
          ]
        );
      }

      await safeEmit(sessionId, 'TEST_CASE_RESULT', {
        node: 'runSandbox',
        passedCount: executionResult.passedCount,
        totalCount: executionResult.totalCount,
        executionTimeMs: executionResult.executionTimeMs,
        timedOut: executionResult.timedOut,
        stdout: executionResult.stdout,
        stderr: executionResult.stderr,
        compilerError: executionResult.compilerError || null,
        sandboxMode: executionResult.sandboxMode || 'docker',
        results: executionResult.results.filter((r) => r.isPublic !== false)
      });

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'runSandbox',
        passedCount: executionResult.passedCount,
        totalCount: executionResult.totalCount,
        executionTimeMs: executionResult.executionTimeMs
      });

      return { executionResult };
    },

    async evaluateCode(state) {
      const { sessionId, sourceCode, language, executionResult, ragContext } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'evaluateCode',
        message: 'Analyzing algorithmic complexity, edge cases, and code quality'
      });

      let evaluation = heuristicEvaluate({ sourceCode, executionResult, ragContext });

      if (model) {
        try {
          const rubricText = (ragContext || [])
            .map((c) => `[${c.chunk_type}] ${c.content}`)
            .join('\n');
          const prompt = [
            'You are a senior technical interviewer evaluating a candidate coding submission.',
            `Language: ${language}`,
            `Test results: ${executionResult.passedCount}/${executionResult.totalCount} passed, ${executionResult.executionTimeMs}ms, timedOut=${executionResult.timedOut}`,
            `Rubric context:\n${rubricText}`,
            `Candidate code:\n${sourceCode}`,
            'Return ONLY valid JSON with keys: correctnessScore (0-100), optimalityScore (0-100), qualityScore (0-100), edgeCaseScore (0-100), detectedComplexity (string), optimalComplexity (string), isOptimal (boolean), feedback (string).'
          ].join('\n\n');

          const response = await model.invoke(prompt);
          const raw = typeof response.content === 'string' ? response.content : '';
          const jsonMatch = raw.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            evaluation = { ...evaluation, ...parsed };
          }
        } catch {
          // Keep deterministic evaluation if LLM parsing or network fails
        }
      }

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'evaluateCode',
        evaluation
      });

      return { evaluation };
    },

    async followUpProbe(state) {
      const { sessionId, topic, problemData, evaluation, ragContext, currentTurn = 1 } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'followUpProbe',
        message: 'Generating dynamic conceptual follow-up probe before advancing turn'
      });

      let prompt = buildConceptualProbe({ topic, problemData, evaluation, ragContext });

      if (model) {
        try {
          const llmPrompt = [
            'You are a senior technical interviewer. The candidate just passed all test cases.',
            `Problem: ${problemData?.title || topic}`,
            `Detected complexity: ${evaluation?.detectedComplexity || 'unknown'}`,
            'Ask ONE concise conceptual follow-up question probing space optimization, edge-case trade-offs, or distributed scale.'
          ].join('\n');
          const response = await model.invoke(llmPrompt);
          if (typeof response.content === 'string' && response.content.trim().length > 10) {
            prompt = response.content.trim();
          }
        } catch {
          // Keep deterministic probe if LLM invocation fails
        }
      }

      const nextTurn = currentTurn + 1;

      if (pool) {
        await pool.query(
          `UPDATE interview_sessions SET current_turn = $1, updated_at = NOW() WHERE id = $2`,
          [nextTurn, sessionId]
        );
      }

      await safeEmit(sessionId, 'FOLLOW_UP_QUESTION', {
        kind: 'conceptual_probe',
        turn: nextTurn,
        topic: topic || 'general',
        prompt
      });

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'followUpProbe',
        turnCount: nextTurn,
        prompt
      });

      return {
        currentTurn: nextTurn,
        followUpPrompt: prompt
      };
    },

    async adaptDifficulty(state) {
      const {
        sessionId,
        currentTurn = 1,
        maxTurns = 3,
        executionResult,
        evaluation,
        ragContext,
        followUpPrompt: existingPrompt,
        probeAnswer
      } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'adaptDifficulty',
        message: 'Determining adaptive interview next step'
      });

      const exec = executionResult || { passedCount: 0, totalCount: 0, timedOut: false };
      const allPassed = exec.totalCount > 0 && exec.passedCount === exec.totalCount;
      const shouldProceedToHitl = currentTurn >= 2 || currentTurn >= maxTurns || Boolean(probeAnswer);

      let nextAction = 'proceed_hitl';
      let followUpPrompt = existingPrompt || null;

      if (!shouldProceedToHitl && !allPassed) {
        nextAction = 'retry_hint';
        followUpPrompt = exec.timedOut
          ? 'Your solution exceeded the time limit. Can you eliminate redundant inner-loop work using a hash map or precomputation?'
          : `Your solution passed ${exec.passedCount}/${exec.totalCount} cases. Check boundary inputs (empty, single-element, or negative values) and try again.`;

        await safeEmit(sessionId, 'FOLLOW_UP_QUESTION', {
          kind: 'hint',
          turn: currentTurn,
          prompt: followUpPrompt
        });

        if (pool) {
          await pool.query(
            `UPDATE interview_sessions SET current_turn = $1, updated_at = NOW() WHERE id = $2`,
            [currentTurn + 1, sessionId]
          );
        }
      } else if (!shouldProceedToHitl && allPassed && !evaluation?.isOptimal) {
        nextAction = 'follow_up';
        const followUpChunk = (ragContext || []).find((c) => c.chunk_type === 'FOLLOW_UP');
        followUpPrompt =
          followUpChunk?.content ||
          `Your solution passed all tests in ${evaluation?.detectedComplexity}. How can you optimize it to ${evaluation?.optimalComplexity}?`;

        await safeEmit(sessionId, 'FOLLOW_UP_QUESTION', {
          kind: 'follow_up',
          turn: currentTurn,
          prompt: followUpPrompt
        });
      }

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'adaptDifficulty',
        nextAction,
        followUpPrompt,
        currentTurn
      });

      return {
        nextAction,
        followUpPrompt,
        currentTurn: nextAction === 'retry_hint' ? currentTurn + 1 : currentTurn
      };
    },

    async prepareHitlGate(state) {
      const { sessionId, evaluation, executionResult } = state;
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'hitlGate',
        message: 'Pausing for Human-in-the-Loop (HITL) mentor scorecard review'
      });

      if (pool) {
        await pool.query(
          `UPDATE interview_sessions SET status = 'AWAITING_REVIEW', updated_at = NOW() WHERE id = $1`,
          [sessionId]
        );
      }

      await safeEmit(sessionId, 'INTERRUPT_REQUIRED', {
        node: 'hitlGate',
        status: 'AWAITING_REVIEW',
        draftEvaluation: evaluation,
        executionSummary: {
          passedCount: executionResult?.passedCount || 0,
          totalCount: executionResult?.totalCount || 0,
          executionTimeMs: executionResult?.executionTimeMs || 0
        }
      });

      return {};
    },

    async hitlGate(state) {
      const { sessionId, evaluation } = state;
      const reviewDecision = interrupt({
        sessionId,
        status: 'AWAITING_REVIEW',
        draftEvaluation: evaluation
      });

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'hitlGate',
        reviewDecision
      });

      return { reviewDecision };
    },

    async generateScorecard(state) {
      const { sessionId, evaluation, executionResult, reviewDecision, probeAnswer } = state;
      const safeEval = evaluation || {
        correctnessScore: 85,
        optimalityScore: 82,
        qualityScore: 85,
        edgeCaseScore: 80,
        detectedComplexity: 'O(N)',
        optimalComplexity: 'O(N)',
        feedback: 'Evaluation completed via mentor HITL gate.'
      };
      await safeEmit(sessionId, 'NODE_STARTED', {
        node: 'generateScorecard',
        message: 'Compiling final placement rubric scorecard'
      });

      const baseAverage = Math.round(
        (safeEval.correctnessScore +
          safeEval.optimalityScore +
          safeEval.qualityScore +
          safeEval.edgeCaseScore) /
          4
      );

      const finalScore =
        typeof reviewDecision?.overrideScore === 'number'
          ? Math.max(0, Math.min(100, reviewDecision.overrideScore))
          : baseAverage;

      const scorecard = {
        overallScore: finalScore,
        dimensions: {
          correctness: safeEval.correctnessScore,
          optimality: safeEval.optimalityScore,
          codeQuality: safeEval.qualityScore,
          edgeCaseHandling: safeEval.edgeCaseScore
        },
        detectedComplexity: safeEval.detectedComplexity,
        optimalComplexity: safeEval.optimalComplexity,
        passedCount: executionResult?.passedCount || 0,
        totalCount: executionResult?.totalCount || 0,
        executionTimeMs: executionResult?.executionTimeMs || 0,
        feedback: probeAnswer
          ? `${safeEval.feedback} Candidate follow-up response: "${probeAnswer}"`
          : safeEval.feedback,
        reviewerApproval: {
          approved: reviewDecision?.approved ?? true,
          overrideScore: reviewDecision?.overrideScore ?? null,
          reviewerNotes: reviewDecision?.reviewerNotes || 'Approved without score override.',
          reviewedAt: new Date().toISOString()
        }
      };

      if (pool) {
        await pool.query(
          `UPDATE interview_sessions
           SET status = 'COMPLETED', scorecard = $1::jsonb, updated_at = NOW()
           WHERE id = $2`,
          [JSON.stringify(scorecard), sessionId]
        );
      }

      await safeEmit(sessionId, 'SCORECARD_READY', {
        node: 'generateScorecard',
        scorecard
      });

      await safeEmit(sessionId, 'NODE_COMPLETED', {
        node: 'generateScorecard',
        overallScore: scorecard.overallScore
      });

      return { scorecard };
    }
  };
}
