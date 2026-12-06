/**
 * Redis sliding-window rate limiter backed by sorted sets (ZSET).
 */
export function createRateLimiter({ redis, windowMs = 60_000, maxRequests = 10, keyPrefix = 'rl:sub' } = {}) {
  return async function rateLimiter(req, res, next) {
    if (!redis) {
      return next();
    }

    const identity = req.user?.userId || req.ip || 'anonymous';
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    const windowStart = now - windowMs;
    const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const pipeline = redis.multi();
      pipeline.zremrangebyscore(key, 0, windowStart);
      pipeline.zcard(key);
      pipeline.zadd(key, now, member);
      pipeline.pexpire(key, windowMs);
      const results = await pipeline.exec();

      // results[1] = [err, currentCountBeforeInsert]
      const currentCount = Number(results?.[1]?.[1] ?? 0);
      const remaining = Math.max(0, maxRequests - (currentCount + 1));

      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));

      if (currentCount >= maxRequests) {
        return res.status(429).json({
          error: 'Rate limit exceeded. Please wait before submitting again.',
          retryAfterMs: windowMs
        });
      }

      return next();
    } catch {
      // Fail open if Redis is temporarily unreachable
      return next();
    }
  };
}
