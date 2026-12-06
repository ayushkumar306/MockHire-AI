import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pg from 'pg';
import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { createSessionsRouter } from './routes/sessions.js';
import { createSubmissionsRouter } from './routes/submissions.js';
import { createStreamRouter } from './routes/stream.js';
import { createReviewRouter } from './routes/review.js';

const { Pool } = pg;

export function createApp({ pool, redis, queue, createSubscriber }) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || '*',
      credentials: true
    })
  );
  app.use(express.json({ limit: '128kb' }));

  const rateLimiter = createRateLimiter({
    redis,
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    maxRequests: Number(process.env.RATE_LIMIT_MAX_SUBMISSIONS || 10)
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'mockhire-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/sessions', createSessionsRouter({ pool, queue }));
  app.use('/api/sessions/:id/submit', createSubmissionsRouter({ pool, queue, rateLimiter }));
  app.use('/api/sessions/:id/stream', createStreamRouter({ createSubscriber }));
  app.use('/api/sessions/:id/review', createReviewRouter({ pool, queue }));

  app.use((err, _req, res, _next) => {
    console.error('[mockhire-api] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function start() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL
  });

  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redis = new Redis(redisUrl);
  const bullConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue('interview-jobs', { connection: bullConnection });
  const createSubscriber = () => new Redis(redisUrl);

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
