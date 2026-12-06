import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';

const reviewSchema = z.object({
  approved: z.boolean().default(true),
  overrideScore: z.number().min(0).max(100).nullable().optional(),
  reviewerNotes: z.string().max(2000).optional().default('')
});

export function createReviewRouter({ pool, queue }) {
  const router = Router({ mergeParams: true });

  router.post('/', requireAuth, async (req, res, next) => {
    try {
      const { id: sessionId } = req.params;
      const parsed = reviewSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid review payload', details: parsed.error.flatten() });
      }

      const sessionRes = await pool.query(
        `SELECT id, status FROM interview_sessions WHERE id = $1`,
        [sessionId]
      );

      if (sessionRes.rows.length === 0) {
        return res.status(404).json({ error: 'Interview session not found' });
      }

      const { approved, overrideScore, reviewerNotes } = parsed.data;

      const job = await queue.add(
        'resume-hitl',
        {
          type: 'RESUME_HITL',
          sessionId,
          approved,
          overrideScore: overrideScore ?? null,
          reviewerNotes
        },
        {
          removeOnComplete: 100,
          removeOnFail: 100
        }
      );

      return res.json({
        status: 'RESUMED',
        sessionId,
        jobId: String(job.id)
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
