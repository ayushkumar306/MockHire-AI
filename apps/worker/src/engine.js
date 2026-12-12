import { Command } from '@langchain/langgraph';
import { DockerSandboxRunner } from './sandbox/dockerRunner.js';
import { HybridRetriever } from './rag/hybridRetriever.js';
import { buildInterviewGraph, createCheckpointer } from './graph/interviewGraph.js';

export { DockerSandboxRunner, HybridRetriever, buildInterviewGraph, createCheckpointer };

/**
 * Creates a reusable LangGraph execution engine shared between BullMQ workers
 * and the API's inline fallback runner.
 */
export async function createInterviewEngine({ pool, emitEvent, sandboxRunner, retriever, checkpointer } = {}) {
  const activeSandbox = sandboxRunner || new DockerSandboxRunner();
  const activeRetriever = retriever || new HybridRetriever({ pool });
  const activeCheckpointer = checkpointer || (await createCheckpointer(pool));

  const graph = buildInterviewGraph({
    pool,
    sandboxRunner: activeSandbox,
    retriever: activeRetriever,
    emitEvent,
    checkpointer: activeCheckpointer
  });

  async function evaluateSubmission(jobData) {
    const {
      sessionId,
      submissionId,
      language,
      sourceCode,
      problemSlug,
      problemData,
      topic,
      difficulty,
      currentTurn,
      maxTurns
    } = jobData;

    await graph.invoke(
      {
        sessionId,
        submissionId,
        language,
        sourceCode,
        problemSlug,
        problemData,
        topic,
        difficulty,
        currentTurn,
        maxTurns
      },
      { configurable: { thread_id: sessionId } }
    );

    return { status: 'EVALUATED', sessionId };
  }

  async function triggerHitlGate({ sessionId, probeAnswer = null, evaluation = null, executionResult = null }) {
    await graph.invoke(
      {
        sessionId,
        forceHitl: true,
        probeAnswer,
        ...(evaluation ? { evaluation } : {}),
        ...(executionResult ? { executionResult } : {})
      },
      { configurable: { thread_id: sessionId } }
    );

    return { status: 'AWAITING_REVIEW', sessionId };
  }

  async function resumeHitl(jobData) {
    const { sessionId, approved, overrideScore, reviewerNotes } = jobData;

    await graph.invoke(
      new Command({
        resume: {
          approved: Boolean(approved),
          overrideScore: overrideScore ?? null,
          reviewerNotes: reviewerNotes || ''
        }
      }),
      { configurable: { thread_id: sessionId } }
    );

    return { status: 'RESUMED', sessionId };
  }

  return {
    graph,
    evaluateSubmission,
    triggerHitlGate,
    resumeHitl
  };
}
