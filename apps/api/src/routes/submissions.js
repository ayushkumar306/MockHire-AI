import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { resolveExecutionMode } from '../services/inlineExecutor.js';

const submissionSchema = z.object({
  language: z.enum(['python', 'cpp', 'java']),
  code: z.string().min(1, 'Source code cannot be empty').max(65536, 'Source code exceeds 64KB limit')
});

export function createSubmissionsRouter({ pool, queue, rateLimiter, inlineExecutor }) {
  const router = Router({ mergeParams: true });

  router.post('/', requireAuth, rateLimiter, async (req, res, next) => {
    try {
      const { id: sessionId } = req.params;
      const parsed = submissionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid submission payload', details: parsed.error.flatten() });
      }

      const { language, code } = parsed.data;

      const sessionRes = await pool.query(
        `SELECT id, topic, difficulty, status, current_turn, max_turns, problem_slug, problem_data
         FROM interview_sessions
         WHERE id = $1`,
        [sessionId]
      );

      if (sessionRes.rows.length === 0) {
        return res.status(404).json({ error: 'Interview session not found' });
      }

      const session = sessionRes.rows[0];
      if (session.status !== 'ACTIVE') {
        return res.status(409).json({
          error: `Session is currently ${session.status} and cannot accept new code submissions.`
        });
      }

      const execPlan = await resolveExecutionMode(queue);
      if (execPlan.mode === 'error') {
        return res.status(503).json({ error: execPlan.error });
      }

      const subInsert = await pool.query(
        `INSERT INTO submissions (session_id, language, source_code)
         VALUES ($1, $2, $3)
         RETURNING id, created_at`,
        [sessionId, language, code]
      );

      const submissionId = subInsert.rows[0].id;
      const jobPayload = {
        type: 'EVALUATE_SUBMISSION',
        sessionId,
        submissionId,
        language,
        sourceCode: code,
        topic: session.topic,
        difficulty: session.difficulty,
        problemSlug: session.problem_slug,
        problemData: session.problem_data,
        currentTurn: session.current_turn,
        maxTurns: session.max_turns
      };

      if (execPlan.mode === 'inline' && inlineExecutor) {
        const inlineJobId = `inline-${submissionId.slice(0, 8)}`;
        setImmediate(() => {
          inlineExecutor.runEvaluation(jobPayload).catch((err) => {
            console.error('[mockhire-api] Inline evaluation error:', err.message);
          });
        });

        return res.status(202).json({
          submissionId,
          jobId: inlineJobId,
          status: 'QUEUED',
          executionMode: 'inline'
        });
      }

      try {
        const job = await queue.add('evaluate-submission', jobPayload, {
          attempts: 2,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 100
        });

        return res.status(202).json({
          submissionId,
          jobId: String(job.id),
          status: 'QUEUED',
          executionMode: 'worker'
        });
      } catch (queueErr) {
        return res.status(503).json({
          error: `Failed to enqueue evaluation job to Redis queue: ${queueErr.message}`
        });
      }
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

const sampleRunSchema = z.object({
  language: z.enum(['python', 'cpp', 'java']),
  code: z.string().min(1, 'Source code cannot be empty').max(65536, 'Source code exceeds 64KB limit'),
  customInput: z.any().optional()
});

export function createRunSampleRouter({ pool, rateLimiter, inlineExecutor }) {
  const router = Router({ mergeParams: true });

  router.post('/', requireAuth, rateLimiter, async (req, res, next) => {
    try {
      const { id: sessionId } = req.params;
      const parsed = sampleRunSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid sample run payload', details: parsed.error.flatten() });
      }

      const sessionRes = await pool.query(
        `SELECT id, problem_data FROM interview_sessions WHERE id = $1`,
        [sessionId]
      );
      if (sessionRes.rows.length === 0) {
        return res.status(404).json({ error: 'Interview session not found' });
      }

      const problemData = sessionRes.rows[0].problem_data || {};
      const publicCases = (problemData.testCases || []).filter((tc) => tc.isPublic !== false);
      const { language, code, customInput } = parsed.data;

      const casesToRun = [...publicCases];
      if (customInput !== undefined && customInput !== null) {
        casesToRun.push({
          input: customInput,
          expected: publicCases[0]?.expected ?? null,
          isPublic: true,
          isCustom: true
        });
      }

      const result = await inlineExecutor.runSampleTests({
        language,
        sourceCode: code,
        testCases: casesToRun
      });

      return res.json({
        mode: 'sample',
        ...result
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
