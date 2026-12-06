import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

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

    const subscriber = createSubscriber();
    let closed = false;

    const keepaliveTimer = setInterval(() => {
      if (!closed) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);

    const onMessage = (incomingChannel, message) => {
      if (closed || incomingChannel !== channel) return;
      try {
        const parsed = JSON.parse(message);
        const eventType = parsed.type || 'message';
        res.write(`event: ${eventType}\ndata: ${JSON.stringify(parsed)}\n\n`);
      } catch {
        res.write(`data: ${message}\n\n`);
      }
    };

    subscriber.on('message', onMessage);
    await subscriber.subscribe(channel);

    req.on('close', async () => {
      closed = true;
      clearInterval(keepaliveTimer);
      subscriber.off('message', onMessage);
      try {
        await subscriber.unsubscribe(channel);
        await subscriber.quit();
      } catch {
        // Ignore teardown errors
      }
      res.end();
    });
  });

  return router;
}
