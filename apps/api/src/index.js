import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pg from 'pg';
import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { createSessionsRouter } from './routes/sessions.js';
import { createSubmissionsRouter, createRunSampleRouter } from './routes/submissions.js';
import { createStreamRouter } from './routes/stream.js';
import { createReviewRouter } from './routes/review.js';
import { createAuthRouter } from './routes/auth.js';
import { ensureDatabaseSchema } from './db/ensureSchema.js';
import { createInlineExecutor } from './services/inlineExecutor.js';

const { Pool } = pg;

function escapeRegex(str) {
  return str.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a CORS origin validator supporting comma-separated origins,
 * wildcard patterns (e.g. *.vercel.app or https://*.vercel.app), and localhost dev.
 */
export function createCorsOriginValidator(rawCorsOrigin = process.env.CORS_ORIGIN) {
  const trimmed = (rawCorsOrigin || '').trim();
  if (trimmed === '*') {
    return true;
  }

  const patterns = new Set(
    trimmed
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  patterns.add('https://mock-hire-ai-xi.vercel.app');
  patterns.add('http://localhost:5173');

  const matchers = Array.from(patterns).map((pattern) => {
    if (!pattern.includes('*')) {
      return (origin) => origin === pattern;
    }
    const normalized = pattern.startsWith('http') ? pattern : `https://${pattern}`;
    const escaped = normalized.split('*').map(escapeRegex).join('[^.]+(?:\\.[^.]+)*');
    const regex = new RegExp(`^${escaped}$`, 'i');
    return (origin) => regex.test(origin);
  });

  return (origin, callback) => {
    // Allow non-browser / server-to-server requests with no Origin header
    if (!origin) {
      return callback(null, true);
    }
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    const allowed = matchers.some((fn) => fn(normalizedOrigin));
    if (allowed) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  };
}

export function createApp({ pool, redis, queue, createSubscriber, corsOrigin, inlineExecutor } = {}) {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: createCorsOriginValidator(corsOrigin),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );
  app.use(express.json({ limit: '128kb' }));

  const rateLimiter = createRateLimiter({
    redis,
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    maxRequests: Number(process.env.RATE_LIMIT_MAX_SUBMISSIONS || 10)
  });

  const activeInlineExecutor = inlineExecutor || createInlineExecutor({ pool, redis });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'mockhire-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', createAuthRouter({ pool }));
  app.use(
    '/api/sessions',
    createSessionsRouter({ pool, queue, redis, inlineExecutor: activeInlineExecutor })
  );
  app.use(
    '/api/sessions/:id/submit',
    createSubmissionsRouter({ pool, queue, rateLimiter, inlineExecutor: activeInlineExecutor })
  );
  app.use(
    '/api/sessions/:id/run-sample',
    createRunSampleRouter({ pool, rateLimiter, inlineExecutor: activeInlineExecutor })
  );
  app.use('/api/sessions/:id/stream', createStreamRouter({ createSubscriber }));
  app.use(
    '/api/sessions/:id/review',
    createReviewRouter({ pool, queue, inlineExecutor: activeInlineExecutor })
  );

  app.use((err, _req, res, _next) => {
    console.error('[mockhire-api] Unhandled error:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal server error' });
  });

  return app;
}

async function start() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
  });

  await ensureDatabaseSchema(pool);

  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redis = new Redis(redisUrl, { lazyConnect: false, retryStrategy: (times) => Math.min(times * 500, 5000) });
  const bullConnection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 500, 5000)
  });
  redis.on('error', (err) => console.warn('[mockhire-api] Redis notice:', err.message));
  bullConnection.on('error', (err) => console.warn('[mockhire-api] BullMQ Redis notice:', err.message));
  const queue = new Queue('interview-jobs', { connection: bullConnection });
  const createSubscriber = () => new Redis(redisUrl, { retryStrategy: (times) => Math.min(times * 500, 5000) });

  const app = createApp({ pool, redis, queue, createSubscriber });
  const port = Number(process.env.PORT || 3001);

  const server = app.listen(port, () => {
    console.log(`[mockhire-api] Listening on http://localhost:${port}`);
  });

  const shutdown = async () => {
    server.close();
    await queue.close();
    await bullConnection.quit();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.env.NODE_ENV !== 'test' && import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  start().catch((err) => {
    console.error('[mockhire-api] Fatal startup error:', err);
    process.exit(1);
  });
}
