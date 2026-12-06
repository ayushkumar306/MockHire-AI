import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { optionalAuth, requireAuth, signSessionToken } from '../middleware/auth.js';

const createSessionSchema = z.object({
  topic: z.string().min(1).max(64).default('arrays'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  language: z.enum(['python', 'cpp', 'java']).default('python'),
  userId: z.string().min(1).max(128).optional()
});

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

export function createSessionsRouter({ pool, queue }) {
  const router = Router();

  router.post('/', optionalAuth, async (req, res, next) => {
    try {
      const parsed = createSessionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid session parameters', details: parsed.error.flatten() });
      }

      const { topic, difficulty, language } = parsed.data;
      const userId = req.user?.userId || parsed.data.userId || `candidate-${randomUUID().slice(0, 8)}`;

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
        `INSERT INTO interview_sessions (user_id, topic, difficulty, language, problem_slug, problem_data)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING id, user_id, topic, difficulty, language, status, current_turn, max_turns, problem_slug, problem_data, created_at`,
        [userId, topic, difficulty, language, problem.slug, JSON.stringify(problem)]
      );

      const session = insertResult.rows[0];
      const token = signSessionToken({ userId, sessionId: session.id, role: 'candidate' });

      if (queue) {
        await queue.add('session-init', {
          type: 'SESSION_INITIALIZED',
          sessionId: session.id,
          topic,
          difficulty,
          language,
          problemSlug: problem.slug
        }).catch(() => {});
      }

      return res.status(201).json({
        sessionId: session.id,
        token,
        status: session.status,
        currentTurn: session.current_turn,
        maxTurns: session.max_turns,
        problem
      });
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
        `SELECT id, language, passed_count, total_count, execution_metrics, created_at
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

  return router;
}
