import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { optionalAuth, requireAuth, signSessionToken } from '../middleware/auth.js';
import { localEventBus, resolveExecutionMode } from '../services/inlineExecutor.js';

const createSessionSchema = z.object({
  topic: z.string().min(1).max(64).default('arrays'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  language: z.enum(['python', 'cpp', 'java']).default('python'),
  userId: z.string().min(1).max(128).optional(),
  candidateName: z.string().min(1).max(120).optional()
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FALLBACK_PROBLEM = {
  slug: 'two-sum',
  title: 'Two Sum',
  difficulty: 'easy',
  topic: 'arrays',
  description:
    'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
  constraints: ['2 <= nums.length <= 10^4'],
  testCases: [
    { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1], isPublic: true },
    { input: { nums: [3, 2, 4], target: 6 }, expected: [1, 2], isPublic: true }
  ],
  starterCode: {
    python: 'def solve(nums: list[int], target: int) -> list[int]:\n    return []\n',
    cpp: '#include <vector>\nusing namespace std;\nvector<int> solve(vector<int>& nums, int target) { return {}; }\n',
    java: 'class Solution {\n    public int[] solve(int[] nums, int target) { return new int[]{}; }\n}\n'
  }
};

export function createSessionsRouter({ pool, queue, redis, inlineExecutor }) {
  const router = Router();

  router.get('/', optionalAuth, async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT s.id, s.user_id, s.account_id, s.candidate_name, s.topic, s.difficulty,
                s.language, s.status, s.current_turn, s.max_turns, s.problem_slug,
                s.problem_data, s.scorecard, s.created_at, s.updated_at,
                sub.language AS latest_language, sub.source_code AS latest_code,
                sub.passed_count, sub.total_count, sub.execution_metrics
         FROM interview_sessions s
         LEFT JOIN LATERAL (
           SELECT language, source_code, passed_count, total_count, execution_metrics
           FROM submissions
           WHERE session_id = s.id
           ORDER BY created_at DESC
           LIMIT 1
         ) sub ON TRUE
         ORDER BY s.created_at DESC
         LIMIT 50`
      );

      const authUserId = !req.user?.isGuest ? req.user?.userId : null;

      const sessions = result.rows.map((row) => ({
        sessionId: row.id,
        token: signSessionToken({
          userId: row.user_id,
          fullName: row.candidate_name || undefined,
          sessionId: row.id,
          role: 'candidate'
        }),
        userId: row.user_id,
        accountId: row.account_id || null,
        candidateName: row.candidate_name || row.user_id,
        isMine: Boolean(
          authUserId && (row.account_id === authUserId || row.user_id === authUserId)
        ),
        topic: row.topic,
        difficulty: row.difficulty,
        language: row.latest_language || row.language,
        status: row.status,
        currentTurn: row.current_turn,
        maxTurns: row.max_turns,
        problemSlug: row.problem_slug,
        problemTitle: row.problem_data?.title || row.problem_slug || 'Coding Challenge',
        problem: row.problem_data || null,
        latestCode: row.latest_code || null,
        scorecard: row.scorecard || null,
        executionMetrics: row.execution_metrics || null,
        passedCount: row.passed_count ?? row.scorecard?.passedCount ?? 0,
        totalCount: row.total_count ?? row.scorecard?.totalCount ?? 0,
        executionTimeMs:
          row.execution_metrics?.executionTimeMs ?? row.scorecard?.executionTimeMs ?? 0,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }));

      return res.json({ sessions });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/', optionalAuth, async (req, res, next) => {
    try {
      const parsed = createSessionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid session parameters', details: parsed.error.flatten() });
      }

      const { topic, difficulty, language } = parsed.data;
      const isAuthenticatedAccount = Boolean(req.user?.userId && req.user?.isGuest === false);
      const userId = req.user?.userId || parsed.data.userId || `guest-${randomUUID().slice(0, 8)}`;
      const accountId =
        isAuthenticatedAccount && UUID_REGEX.test(req.user.userId) ? req.user.userId : null;
      const candidateName =
        (isAuthenticatedAccount && req.user?.fullName) ||
        parsed.data.candidateName ||
        (isAuthenticatedAccount ? 'Candidate' : 'Guest Candidate');

      // Pick matching problem spec from knowledge_chunks
      const problemQuery = await pool.query(
        `SELECT problem_slug, title, difficulty, topic, content, metadata
         FROM knowledge_chunks
         WHERE chunk_type = 'PROBLEM_SPEC'
         ORDER BY
           CASE WHEN topic ILIKE $1 AND difficulty = $2 THEN 0
                WHEN topic ILIKE $1 THEN 1
                WHEN difficulty = $2 THEN 2
                ELSE 3 END,
           created_at ASC
         LIMIT 1`,
        [`%${topic}%`, difficulty]
      );

      const row = problemQuery.rows[0];
      const problem = row
        ? {
            slug: row.problem_slug,
            title: row.title,
            difficulty: row.difficulty,
            topic: row.topic,
            description: row.content,
            constraints: row.metadata?.constraints || [],
            testCases: row.metadata?.testCases || [],
            starterCode: row.metadata?.starterCode || FALLBACK_PROBLEM.starterCode
          }
        : FALLBACK_PROBLEM;

      const insertResult = await pool.query(
        `INSERT INTO interview_sessions (user_id, account_id, candidate_name, topic, difficulty, language, problem_slug, problem_data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id, user_id, account_id, candidate_name, topic, difficulty, language, status, current_turn, max_turns, problem_slug, problem_data, created_at`,
        [
          userId,
          accountId,
          candidateName,
          topic,
          difficulty,
          language,
          problem.slug,
          JSON.stringify(problem)
        ]
      );

      const session = insertResult.rows[0];
      const token = signSessionToken({
        userId,
        fullName: candidateName,
        sessionId: session.id,
        role: 'candidate',
        isGuest: !isAuthenticatedAccount
      });

      res.status(201).json({
        sessionId: session.id,
        token,
        status: session.status,
        currentTurn: session.current_turn,
        maxTurns: session.max_turns,
        problem
      });

      // Run non-critical queue notification and rubric chunk enrichment asynchronously
      setImmediate(async () => {
        try {
          await pool.query(
            `SELECT id, chunk_type, content, metadata
             FROM knowledge_chunks
             WHERE problem_slug = $1 AND chunk_type IN ('RUBRIC', 'OPTIMAL_APPROACH', 'FOLLOW_UP')`,
            [problem.slug]
          );
        } catch {
          // Non-critical background prefetch
        }
        if (queue && typeof queue.add === 'function') {
          queue
            .add('session-init', {
              type: 'SESSION_INITIALIZED',
              sessionId: session.id,
              topic,
              difficulty,
              language,
              problemSlug: problem.slug
            })
            .catch(() => {});
        }
      });

      return undefined;
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = req.params;
      const sessionRes = await pool.query(
        `SELECT id, user_id, topic, difficulty, language, status, current_turn, max_turns, problem_slug, problem_data, scorecard, created_at, updated_at
         FROM interview_sessions
         WHERE id = $1`,
        [id]
      );

      if (sessionRes.rows.length === 0) {
        return res.status(404).json({ error: 'Interview session not found' });
      }

      const subsRes = await pool.query(
        `SELECT id, language, source_code, passed_count, total_count, execution_metrics, created_at
         FROM submissions
         WHERE session_id = $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [id]
      );

      const s = sessionRes.rows[0];
      return res.json({
        sessionId: s.id,
        userId: s.user_id,
        topic: s.topic,
        difficulty: s.difficulty,
        language: s.language,
        status: s.status,
        currentTurn: s.current_turn,
        maxTurns: s.max_turns,
        problem: s.problem_data,
        scorecard: s.scorecard,
        submissions: subsRes.rows
      });
    } catch (error) {
      return next(error);
    }
  });

  const handleProbeOrRequestReview = async (req, res, next) => {
    try {
      const { id } = req.params;
      const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
      const requestReview = Boolean(req.body?.requestReview);

      if (!answer && !requestReview) {
        return res.status(400).json({ error: 'Probe answer or requestReview flag is required' });
      }

      const sessionRes = await pool.query(
        `SELECT id, status FROM interview_sessions WHERE id = $1`,
        [id]
      );
      if (sessionRes.rows.length === 0) {
        return res.status(404).json({ error: 'Interview session not found' });
      }

      const channel = `session:events:${id}`;
      if (answer) {
        const eventPayload = JSON.stringify({
          type: 'PROBE_ANSWERED',
          sessionId: id,
          timestamp: new Date().toISOString(),
          answer: answer.slice(0, 2000)
        });
        if (redis && redis.status === 'ready') {
          await redis.publish(channel, eventPayload).catch(() => {
            localEventBus.emit(channel, eventPayload);
          });
        } else {
          localEventBus.emit(channel, eventPayload);
        }
      }

      // Fetch latest submission metrics to preserve sandbox telemetry in HITL gate
      const subRes = await pool.query(
        `SELECT passed_count, total_count, execution_metrics
         FROM submissions
         WHERE session_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [id]
      );
      const latestSub = subRes.rows[0];
      const executionResult = latestSub
        ? {
            passedCount: latestSub.passed_count || 0,
            totalCount: latestSub.total_count || 0,
            executionTimeMs: latestSub.execution_metrics?.executionTimeMs || 0
          }
        : null;

      await pool.query(
        `UPDATE interview_sessions SET status = 'AWAITING_REVIEW', updated_at = NOW() WHERE id = $1`,
        [id]
      );

      const execPlan = await resolveExecutionMode(queue);
      const hitlPayload = {
        type: 'TRIGGER_HITL',
        sessionId: id,
        probeAnswer: answer || null,
        executionResult
      };

      if (execPlan.mode === 'inline' && inlineExecutor?.runTriggerHitl) {
        setImmediate(() => {
          inlineExecutor.runTriggerHitl(hitlPayload).catch((err) => {
            console.error('[mockhire-api] Inline HITL trigger error:', err.message);
          });
        });
      } else if (execPlan.mode === 'queue' && queue) {
        await queue.add('trigger-hitl', hitlPayload, { removeOnComplete: 100, removeOnFail: 100 });
      } else if (inlineExecutor?.emitEvent) {
        await inlineExecutor.emitEvent(id, {
          type: 'INTERRUPT_REQUIRED',
          node: 'hitlGate',
          status: 'AWAITING_REVIEW',
          timestamp: new Date().toISOString(),
          draftEvaluation: {
            correctnessScore: 85,
            optimalityScore: 85,
            qualityScore: 85,
            edgeCaseScore: 85,
            feedback: 'Candidate completed conceptual probe and requested mentor HITL review.'
          },
          executionSummary: executionResult || { passedCount: 0, totalCount: 0, executionTimeMs: 0 }
        });
      }

      return res.json({ status: 'AWAITING_REVIEW', sessionId: id });
    } catch (error) {
      return next(error);
    }
  };

  router.post('/:id/probe', requireAuth, handleProbeOrRequestReview);
  router.post('/:id/probe-reply', requireAuth, handleProbeOrRequestReview);

  return router;
}
