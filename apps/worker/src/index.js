import 'dotenv/config';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import pg from 'pg';
import { Command } from '@langchain/langgraph';
import { DockerSandboxRunner } from './sandbox/dockerRunner.js';
import { HybridRetriever } from './rag/hybridRetriever.js';
import { buildInterviewGraph, createCheckpointer } from './graph/interviewGraph.js';

const { Pool } = pg;

export const QUEUE_NAME = 'interview-jobs';

export function createWorkerRuntime({ pool, redisPub, connection, sandboxRunner, retriever, graph }) {
  const emitEvent = async (sessionId, event) => {
    await redisPub.publish(`session:events:${sessionId}`, JSON.stringify(event));
  };

  const activeGraph =
    graph ||
    buildInterviewGraph({
      pool,
      sandboxRunner,
      retriever,
      emitEvent,
      checkpointer: null
    });

  const processJob = async (job) => {
    const { type, sessionId } = job.data;
    const config = { configurable: { thread_id: sessionId } };

    if (type === 'EVALUATE_SUBMISSION') {
      const {
        submissionId,
        language,
        sourceCode,
        problemSlug,
        problemData,
        topic,
        difficulty,
        currentTurn,
        maxTurns
      } = job.data;

      await activeGraph.invoke(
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
        config
      );

      return { status: 'EVALUATED', sessionId };
    }

    if (type === 'TRIGGER_HITL') {
      const { probeAnswer, evaluation, executionResult } = job.data;
      await activeGraph.invoke(
        {
          sessionId,
          forceHitl: true,
          probeAnswer: probeAnswer || null,
          ...(evaluation ? { evaluation } : {}),
          ...(executionResult ? { executionResult } : {})
        },
        config
      );

      return { status: 'AWAITING_REVIEW', sessionId };
    }

    if (type === 'RESUME_HITL') {
      const { approved, overrideScore, reviewerNotes } = job.data;
      await activeGraph.invoke(
        new Command({
          resume: {
            approved: Boolean(approved),
            overrideScore: overrideScore ?? null,
            reviewerNotes: reviewerNotes || ''
          }
        }),
        config
      );

      return { status: 'RESUMED', sessionId };
    }

    throw new Error(`Unknown job type: ${type}`);
  };

  const worker = new Worker(QUEUE_NAME, processJob, {
    connection,
    concurrency: 4
  });

  worker.on('failed', async (job, err) => {
    if (job?.data?.sessionId) {
      await emitEvent(job.data.sessionId, {
        type: 'WORKER_ERROR',
        sessionId: job.data.sessionId,
        timestamp: new Date().toISOString(),
        message: err.message
      });
    }
  });

  return { worker, processJob, emitEvent };
}

async function start() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
  });

  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redisPub = new Redis(redisUrl, { retryStrategy: (times) => Math.min(times * 500, 5000) });
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 500, 5000)
  });
  redisPub.on('error', (err) => console.warn('[mockhire-worker] Redis pub notice:', err.message));
  connection.on('error', (err) => console.warn('[mockhire-worker] BullMQ Redis notice:', err.message));

  const sandboxRunner = new DockerSandboxRunner();
  const retriever = new HybridRetriever({ pool });
  const checkpointer = await createCheckpointer(pool);

  const emitEvent = async (sessionId, event) => {
    await redisPub.publish(`session:events:${sessionId}`, JSON.stringify(event));
  };

  const graph = buildInterviewGraph({
    pool,
    sandboxRunner,
    retriever,
    emitEvent,
    checkpointer
  });

  const { worker } = createWorkerRuntime({
    pool,
    redisPub,
    connection,
    sandboxRunner,
    retriever,
    graph
  });

  console.log(`[mockhire-worker] Listening on queue "${QUEUE_NAME}"`);

  const shutdown = async () => {
    await worker.close();
    await redisPub.quit();
    await connection.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.env.NODE_ENV !== 'test' && import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  start().catch((err) => {
    console.error('[mockhire-worker] Fatal startup error:', err);
    process.exit(1);
  });
}
