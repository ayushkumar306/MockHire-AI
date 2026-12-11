import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { localEventBus } from '../services/inlineExecutor.js';

export function createStreamRouter({ createSubscriber }) {
  const router = Router({ mergeParams: true });

  router.get('/', requireAuth, async (req, res) => {
    const { id: sessionId } = req.params;
    const channel = `session:events:${sessionId}`;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`: connected to ${sessionId}\n\n`);

    let closed = false;
    const keepaliveTimer = setInterval(() => {
      if (!closed) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);

    const writeSsePayload = (message) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(message);
        const eventType = parsed.type || 'message';
        res.write(`event: ${eventType}\ndata: ${JSON.stringify(parsed)}\n\n`);
      } catch {
        res.write(`data: ${message}\n\n`);
      }
    };

    const onLocalMessage = (message) => writeSsePayload(message);
    localEventBus.on(channel, onLocalMessage);

    let subscriber = null;
    const onRedisMessage = (incomingChannel, message) => {
      if (incomingChannel === channel) {
        writeSsePayload(message);
      }
    };

    if (typeof createSubscriber === 'function') {
      try {
        subscriber = createSubscriber();
        subscriber.on('error', () => {
          // Prevent unhandled Redis subscriber errors from crashing SSE route
        });
        subscriber.on('message', onRedisMessage);
        await subscriber.subscribe(channel);
      } catch {
        // Local event bus continues working even if Redis Pub/Sub is unavailable
      }
    }

    req.on('close', async () => {
      closed = true;
      clearInterval(keepaliveTimer);
      localEventBus.off(channel, onLocalMessage);
      if (subscriber) {
        subscriber.off('message', onRedisMessage);
        try {
          await subscriber.unsubscribe(channel);
          await subscriber.quit();
        } catch {
          // Ignore teardown errors
        }
      }
      res.end();
    });
  });

  return router;
}
