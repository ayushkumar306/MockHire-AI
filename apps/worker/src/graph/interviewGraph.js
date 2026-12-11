import { Annotation, StateGraph, START, END, MemorySaver } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { createInterviewNodes } from './nodes.js';

export const InterviewState = Annotation.Root({
  sessionId: Annotation({ reducer: (_, next) => next, default: () => '' }),
  submissionId: Annotation({ reducer: (_, next) => next, default: () => null }),
  topic: Annotation({ reducer: (_, next) => next, default: () => 'arrays' }),
  difficulty: Annotation({ reducer: (_, next) => next, default: () => 'medium' }),
  language: Annotation({ reducer: (_, next) => next, default: () => 'python' }),
  problemSlug: Annotation({ reducer: (_, next) => next, default: () => '' }),
  problemData: Annotation({ reducer: (_, next) => next, default: () => ({}) }),
  sourceCode: Annotation({ reducer: (_, next) => next, default: () => '' }),
  currentTurn: Annotation({ reducer: (_, next) => next, default: () => 1 }),
  maxTurns: Annotation({ reducer: (_, next) => next, default: () => 3 }),
  ragContext: Annotation({ reducer: (_, next) => next, default: () => [] }),
  webFallback: Annotation({ reducer: (_, next) => next, default: () => [] }),
  executionResult: Annotation({ reducer: (_, next) => next, default: () => null }),
  evaluation: Annotation({ reducer: (_, next) => next, default: () => null }),
  nextAction: Annotation({ reducer: (_, next) => next, default: () => 'proceed_hitl' }),
  followUpPrompt: Annotation({ reducer: (_, next) => next, default: () => null }),
  reviewDecision: Annotation({ reducer: (_, next) => next, default: () => null }),
  scorecard: Annotation({ reducer: (_, next) => next, default: () => null })
});

export function routeAfterEvaluate(state) {
  const exec = state.executionResult || {};
  if (exec.totalCount > 0 && exec.passedCount === exec.totalCount) {
    return 'followUpProbe';
  }
  return 'adaptDifficulty';
}

export function routeAfterAdapt(state) {
  if (state.nextAction === 'proceed_hitl') {
    return 'prepareHitlGate';
  }
  return END;
}

export async function createCheckpointer(pool) {
  if (pool && process.env.NODE_ENV !== 'test') {
    try {
      const checkpointer = new PostgresSaver(pool);
      await checkpointer.setup();
      return checkpointer;
    } catch (err) {
      console.warn(
        '[mockhire-worker] PostgresSaver setup failed, falling back to MemorySaver:',
        err.message
      );
    }
  }
  return new MemorySaver();
}

export function buildInterviewGraph({ pool, sandboxRunner, retriever, llm, emitEvent, checkpointer }) {
  const nodes = createInterviewNodes({
    pool,
    sandboxRunner,
    retriever,
    llm,
    emitEvent
  });

  const workflow = new StateGraph(InterviewState)
    .addNode('retrieveQuestion', nodes.retrieveQuestion)
    .addNode('runSandbox', nodes.runSandbox)
    .addNode('evaluateCode', nodes.evaluateCode)
    .addNode('followUpProbe', nodes.followUpProbe)
    .addNode('adaptDifficulty', nodes.adaptDifficulty)
    .addNode('prepareHitlGate', nodes.prepareHitlGate)
    .addNode('hitlGate', nodes.hitlGate)
    .addNode('generateScorecard', nodes.generateScorecard)
    .addEdge(START, 'retrieveQuestion')
    .addEdge('retrieveQuestion', 'runSandbox')
    .addEdge('runSandbox', 'evaluateCode')
    .addConditionalEdges('evaluateCode', routeAfterEvaluate, {
      followUpProbe: 'followUpProbe',
      adaptDifficulty: 'adaptDifficulty'
    })
    .addEdge('followUpProbe', 'adaptDifficulty')
    .addConditionalEdges('adaptDifficulty', routeAfterAdapt, {
      prepareHitlGate: 'prepareHitlGate',
      [END]: END
    })
    .addEdge('prepareHitlGate', 'hitlGate')
    .addEdge('hitlGate', 'generateScorecard')
    .addEdge('generateScorecard', END);

  return workflow.compile({ checkpointer });
}
