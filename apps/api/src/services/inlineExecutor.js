import { EventEmitter } from 'node:events';
import { createInterviewEngine, DockerSandboxRunner } from '@mockhire/worker';

export const localEventBus = new EventEmitter();
localEventBus.setMaxListeners(100);

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Redis queue check timed out')), ms))
  ]);
}

/**
 * Determines whether to enqueue onto BullMQ or run the LangGraph engine inline in-process.
 */
export async function resolveExecutionMode(queue) {
  if (process.env.ENABLE_INLINE_EXECUTION === 'true') {
    return { mode: 'inline', reason: 'ENABLE_INLINE_EXECUTION=true' };
  }

  if (!queue) {
    return { mode: 'error', error: 'Task queue is not initialized.' };
  }

  // Support lightweight mocked queues in unit tests that only expose .add()
  if (typeof queue.getWorkers !== 'function') {
    return { mode: 'queue' };
  }

  try {
    const workers = await withTimeout(queue.getWorkers(), 1500);
    if (Array.isArray(workers) && workers.length > 0) {
      return { mode: 'queue', workerCount: workers.length };
    }
    return { mode: 'inline', reason: 'no_active_worker' };
  } catch (err) {
    return {
      mode: 'error',
      error: `Redis task queue unreachable (${err.message}). Verify REDIS_URL or set ENABLE_INLINE_EXECUTION=true.`
    };
  }
}

export function createInlineExecutor({ pool, redis, sandboxRunner = null }) {
  let enginePromise = null;
  let activeSandbox = sandboxRunner;

  function getSandbox() {
    if (!activeSandbox) {
      activeSandbox = new DockerSandboxRunner();
    }
    return activeSandbox;
  }

  const emitEvent = async (sessionId, event) => {
    const channel = `session:events:${sessionId}`;
    const payload = JSON.stringify(event);

    if (redis && redis.status === 'ready') {
      try {
        await redis.publish(channel, payload);
        return;
      } catch {
        // Fall through to localEventBus if Redis publish fails
      }
    }

    localEventBus.emit(channel, payload);
  };

  async function getEngine() {
    if (!enginePromise) {
      enginePromise = createInterviewEngine({ pool, emitEvent }).catch((err) => {
        enginePromise = null;
        throw err;
      });
    }
    return enginePromise;
  }

  return {
    emitEvent,
    async runSampleTests({ language, sourceCode, testCases }) {
      return getSandbox().runSubmission({ language, sourceCode, testCases });
    },
    async runEvaluation(jobData) {
      try {
        const engine = await getEngine();
        return await engine.evaluateSubmission(jobData);
      } catch (err) {
        await emitEvent(jobData.sessionId, {
          type: 'WORKER_ERROR',
          sessionId: jobData.sessionId,
          timestamp: new Date().toISOString(),
          message: err.message
        });
        throw err;
      }
    },
    async runTriggerHitl(jobData) {
      try {
        const engine = await getEngine();
        return await engine.triggerHitlGate(jobData);
      } catch (err) {
        await emitEvent(jobData.sessionId, {
          type: 'WORKER_ERROR',
          sessionId: jobData.sessionId,
          timestamp: new Date().toISOString(),
          message: err.message
        });
        throw err;
      }
    },
    async runResumeHitl(jobData) {
      try {
        const engine = await getEngine();
        return await engine.resumeHitl(jobData);
      } catch (err) {
        await emitEvent(jobData.sessionId, {
          type: 'WORKER_ERROR',
          sessionId: jobData.sessionId,
          timestamp: new Date().toISOString(),
          message: err.message
        });
        throw err;
      }
    }
  };
}
