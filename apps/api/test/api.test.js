import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp, createCorsOriginValidator } from '../src/index.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { hashPassword } from '../src/routes/auth.js';

function createMockRedis(currentCount = 0) {
  return {
    multi: () => ({
      zremrangebyscore: () => {},
      zcard: () => {},
      zadd: () => {},
      pexpire: () => {},
      exec: async () => [
        [null, 0],
        [null, currentCount],
        [null, 1],
        [null, 1]
      ]
    })
  };
}

describe('MockHire API Gateway', () => {
  it('GET /api/health returns 200 ok', async () => {
    const app = createApp({
      pool: { query: vi.fn() },
      redis: createMockRedis(),
      queue: { add: vi.fn() },
      createSubscriber: vi.fn()
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('GET /api/sessions returns recent sessions list', async () => {
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [
          {
            id: '11111111-1111-1111-1111-111111111111',
            user_id: 'candidate-1',
            topic: 'graphs',
            difficulty: 'medium',
            language: 'python',
            status: 'COMPLETED',
            current_turn: 2,
            max_turns: 3,
            problem_slug: 'number-of-islands',
            problem_data: { title: 'Number of Islands' },
            scorecard: { overallScore: 88 },
            passed_count: 3,
            total_count: 3,
            execution_metrics: { executionTimeMs: 42 },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }
        ]
      })
    };

    const app = createApp({ pool, redis: createMockRedis(), queue: { add: vi.fn() }, createSubscriber: vi.fn() });
    const res = await request(app).get('/api/sessions');

    expect(res.status).toBe(200);
    expect(res.body.sessions).toHaveLength(1);
    expect(res.body.sessions[0].problemTitle).toBe('Number of Islands');
  });

  it('POST /api/sessions creates a session and returns JWT + problem', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              problem_slug: 'two-sum',
              title: 'Two Sum',
              difficulty: 'easy',
              topic: 'arrays',
              content: 'Find two indices.',
              metadata: { constraints: [], testCases: [], starterCode: { python: 'def solve(): pass' } }
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: '11111111-1111-1111-1111-111111111111',
              user_id: 'candidate-1',
              topic: 'arrays',
              difficulty: 'easy',
              language: 'python',
              status: 'ACTIVE',
              current_turn: 1,
              max_turns: 3,
              problem_slug: 'two-sum',
              problem_data: { title: 'Two Sum' }
            }
          ]
        })
    };

    const queue = { add: vi.fn().mockResolvedValue({ id: 'job-1' }) };
    const app = createApp({ pool, redis: createMockRedis(), queue, createSubscriber: vi.fn() });

    const res = await request(app)
      .post('/api/sessions')
      .send({ topic: 'arrays', difficulty: 'easy', language: 'python' });

    expect(res.status).toBe(201);
    expect(res.body.sessionId).toBe('11111111-1111-1111-1111-111111111111');
    expect(res.body.token).toBeTruthy();
    expect(res.body.problem.title).toBe('Two Sum');
  });

  it('POST /api/sessions/:id/submit enforces JWT and enqueues BullMQ job', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: '11111111-1111-1111-1111-111111111111',
              topic: 'arrays',
              difficulty: 'easy',
              status: 'ACTIVE',
              current_turn: 1,
              max_turns: 3,
              problem_slug: 'two-sum',
              problem_data: {}
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [{ id: '22222222-2222-2222-2222-222222222222', created_at: new Date().toISOString() }]
        })
    };
    const queue = { add: vi.fn().mockResolvedValue({ id: 'job-99' }) };
    const app = createApp({ pool, redis: createMockRedis(0), queue, createSubscriber: vi.fn() });

    const unauth = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/submit')
      .send({ language: 'python', code: 'print(1)' });
    expect(unauth.status).toBe(401);

    const token = signSessionToken({ userId: 'candidate-1' });
    const authed = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'python', code: 'def solve(): return []' });

    expect(authed.status).toBe(202);
    expect(authed.body.jobId).toBe('job-99');
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('POST /api/sessions/:id/submit returns 429 when Redis rate limit exceeded', async () => {
    const app = createApp({
      pool: { query: vi.fn() },
      redis: createMockRedis(10),
      queue: { add: vi.fn() },
      createSubscriber: vi.fn()
    });
    const token = signSessionToken({ userId: 'candidate-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'python', code: 'def solve(): return []' });

    expect(res.status).toBe(429);
  });

  it('POST /api/sessions/:id/review enqueues RESUME_HITL job', async () => {
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [{ id: '11111111-1111-1111-1111-111111111111', status: 'AWAITING_REVIEW' }]
      })
    };
    const queue = { add: vi.fn().mockResolvedValue({ id: 'job-hitl-1' }) };
    const app = createApp({ pool, redis: createMockRedis(), queue, createSubscriber: vi.fn() });
    const token = signSessionToken({ userId: 'mentor-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/review')
      .set('Authorization', `Bearer ${token}`)
      .send({ approved: true, overrideScore: 92, reviewerNotes: 'Solid solution' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RESUMED');
    expect(queue.add).toHaveBeenCalledWith(
      'resume-hitl',
      expect.objectContaining({ type: 'RESUME_HITL', approved: true, overrideScore: 92 }),
      expect.any(Object)
    );
  });

  it('validates https://mock-hire-ai-xi.vercel.app and comma-separated CORS origins with trailing slashes trimmed', () => {
    const validator = createCorsOriginValidator('https://custom-app.vercel.app/, https://mockhire.dev/');

    const check = (origin) =>
      new Promise((resolve) => {
        validator(origin, (err, allowed) => resolve({ err, allowed }));
      });

    return Promise.all([
      check('https://mock-hire-ai-xi.vercel.app').then((r) => expect(r.allowed).toBe(true)),
      check('https://custom-app.vercel.app').then((r) => expect(r.allowed).toBe(true)),
      check('https://mockhire.dev').then((r) => expect(r.allowed).toBe(true)),
      check('http://localhost:5173').then((r) => expect(r.allowed).toBe(true)),
      check('https://evil.example.com').then((r) => expect(r.err).toBeInstanceOf(Error))
    ]);
  });

  it('returns 503 with clear error when Redis queue check fails on submit', async () => {
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [
          {
            id: '11111111-1111-1111-1111-111111111111',
            topic: 'arrays',
            difficulty: 'easy',
            status: 'ACTIVE',
            current_turn: 1,
            max_turns: 3,
            problem_slug: 'two-sum',
            problem_data: {}
          }
        ]
      })
    };
    const queue = {
      getWorkers: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      add: vi.fn()
    };
    const app = createApp({ pool, redis: createMockRedis(0), queue, createSubscriber: vi.fn() });
    const token = signSessionToken({ userId: 'candidate-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'python', code: 'def solve(): return []' });

    expect(res.status).toBe(503);
    expect(res.body.error).toContain('Redis task queue unreachable');
  });

  it('falls back to inline execution when no active BullMQ worker is detected', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: '11111111-1111-1111-1111-111111111111',
              topic: 'arrays',
              difficulty: 'easy',
              status: 'ACTIVE',
              current_turn: 1,
              max_turns: 3,
              problem_slug: 'two-sum',
              problem_data: {}
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [{ id: '22222222-2222-2222-2222-222222222222', created_at: new Date().toISOString() }]
        })
    };
    const queue = {
      getWorkers: vi.fn().mockResolvedValue([]),
      add: vi.fn()
    };
    const inlineExecutor = {
      runEvaluation: vi.fn().mockResolvedValue({ status: 'EVALUATED' }),
      runResumeHitl: vi.fn().mockResolvedValue({ status: 'RESUMED' })
    };
    const app = createApp({
      pool,
      redis: createMockRedis(0),
      queue,
      createSubscriber: vi.fn(),
      inlineExecutor
    });
    const token = signSessionToken({ userId: 'candidate-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'python', code: 'def solve(): return []' });

    expect(res.status).toBe(202);
    expect(res.body.executionMode).toBe('inline');
    expect(queue.add).not.toHaveBeenCalled();

    await new Promise((r) => setTimeout(r, 20));
    expect(inlineExecutor.runEvaluation).toHaveBeenCalledTimes(1);
  });

  it('POST /api/sessions/:id/run-sample executes only public/custom sample cases synchronously', async () => {
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [
          {
            id: '11111111-1111-1111-1111-111111111111',
            problem_data: {
              testCases: [
                { input: { nums: [2, 7], target: 9 }, expected: [0, 1], isPublic: true },
                { input: { nums: [3, 3], target: 6 }, expected: [0, 1], isPublic: false }
              ]
            }
          }
        ]
      })
    };
    const inlineExecutor = {
      runSampleTests: vi.fn().mockResolvedValue({
        passedCount: 1,
        totalCount: 1,
        results: [{ index: 0, passed: true, status: 'PASSED' }],
        executionTimeMs: 18
      })
    };
    const app = createApp({
      pool,
      redis: createMockRedis(0),
      queue: { add: vi.fn() },
      createSubscriber: vi.fn(),
      inlineExecutor
    });
    const token = signSessionToken({ userId: 'candidate-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/run-sample')
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'python', code: 'def solve(): return [0, 1]' });

    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('sample');
    expect(inlineExecutor.runSampleTests).toHaveBeenCalledWith(
      expect.objectContaining({
        testCases: [{ input: { nums: [2, 7], target: 9 }, expected: [0, 1], isPublic: true }]
      })
    );
  });

  it('POST /api/sessions/:id/probe triggers HITL review gate and sets AWAITING_REVIEW', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ id: '11111111-1111-1111-1111-111111111111', status: 'ACTIVE' }]
        })
        .mockResolvedValueOnce({
          rows: [{ passed_count: 4, total_count: 4, execution_metrics: { executionTimeMs: 32 } }]
        })
        .mockResolvedValueOnce({ rows: [] })
    };
    const inlineExecutor = {
      runTriggerHitl: vi.fn().mockResolvedValue({ status: 'AWAITING_REVIEW' }),
      emitEvent: vi.fn()
    };
    const app = createApp({
      pool,
      redis: createMockRedis(0),
      queue: { getWorkers: vi.fn().mockResolvedValue([]) },
      createSubscriber: vi.fn(),
      inlineExecutor
    });
    const token = signSessionToken({ userId: 'candidate-1' });

    const res = await request(app)
      .post('/api/sessions/11111111-1111-1111-1111-111111111111/probe')
      .set('Authorization', `Bearer ${token}`)
      .send({ answer: 'Use sharded Redis + Union-Find' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('AWAITING_REVIEW');
    await new Promise((r) => setTimeout(r, 20));
    expect(inlineExecutor.runTriggerHitl).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: '11111111-1111-1111-1111-111111111111',
        probeAnswer: 'Use sharded Redis + Union-Find'
      })
    );
  });

  it('POST /api/auth/register creates a user profile and returns JWT token', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: '22222222-2222-2222-2222-222222222222',
              full_name: 'Ayush Kumar',
              email: 'ayush@example.com',
              target_role: 'Staff Engineer',
              created_at: new Date().toISOString()
            }
          ]
        })
    };
    const app = createApp({ pool, redis: createMockRedis(), queue: { add: vi.fn() }, createSubscriber: vi.fn() });

    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Ayush Kumar',
      email: 'Ayush@Example.com',
      password: 'supersecretpassword',
      targetRole: 'Staff Engineer'
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toEqual(
      expect.objectContaining({
        id: '22222222-2222-2222-2222-222222222222',
        fullName: 'Ayush Kumar',
        email: 'ayush@example.com',
        targetRole: 'Staff Engineer'
      })
    );
    expect(pool.query).toHaveBeenCalledTimes(2);
    expect(pool.query.mock.calls[1][1][1]).toBe('ayush@example.com');
  });

  it('POST /api/auth/login verifies scrypt hash and returns JWT token + user', async () => {
    const storedHash = hashPassword('password123');
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [
          {
            id: '22222222-2222-2222-2222-222222222222',
            full_name: 'Ayush Kumar',
            email: 'ayush@example.com',
            password_hash: storedHash,
            target_role: 'SDE-2',
            created_at: new Date().toISOString()
          }
        ]
      })
    };
    const app = createApp({ pool, redis: createMockRedis(), queue: { add: vi.fn() }, createSubscriber: vi.fn() });

    const res = await request(app).post('/api/auth/login').send({
      email: 'ayush@example.com',
      password: 'password123'
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.targetRole).toBe('SDE-2');
  });

  it('GET /api/auth/me requires an account JWT and returns user profile', async () => {
    const accountId = '22222222-2222-2222-2222-222222222222';
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [
          {
            id: accountId,
            full_name: 'Ayush Kumar',
            email: 'ayush@example.com',
            target_role: 'ML Engineer',
            created_at: new Date().toISOString()
          }
        ]
      })
    };
    const app = createApp({ pool, redis: createMockRedis(), queue: { add: vi.fn() }, createSubscriber: vi.fn() });

    const guestToken = signSessionToken({ userId: 'sde-1-candidate', isGuest: true });
    const guestRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${guestToken}`);
    expect(guestRes.status).toBe(401);

    const userToken = signSessionToken({
      userId: accountId,
      email: 'ayush@example.com',
      fullName: 'Ayush Kumar',
      targetRole: 'ML Engineer',
      isGuest: false
    });
    const okRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${userToken}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.fullName).toBe('Ayush Kumar');
    expect(okRes.body.user.targetRole).toBe('ML Engineer');
  });

  it('POST /api/sessions associates account_id and candidate_name for authenticated users', async () => {
    const accountId = '22222222-2222-2222-2222-222222222222';
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              problem_slug: 'two-sum',
              title: 'Two Sum',
              difficulty: 'easy',
              topic: 'arrays',
              content: 'Find two indices.',
              metadata: { constraints: [], testCases: [], starterCode: { python: 'def solve(): pass' } }
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: '11111111-1111-1111-1111-111111111111',
              user_id: accountId,
              account_id: accountId,
              candidate_name: 'Ayush Kumar',
              topic: 'arrays',
              difficulty: 'easy',
              language: 'python',
              status: 'ACTIVE',
              current_turn: 1,
              max_turns: 3,
              problem_slug: 'two-sum',
              problem_data: { title: 'Two Sum' }
            }
          ]
        })
    };
    const app = createApp({
      pool,
      redis: createMockRedis(),
      queue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }) },
      createSubscriber: vi.fn()
    });
    const userToken = signSessionToken({
      userId: accountId,
      fullName: 'Ayush Kumar',
      targetRole: 'Staff Engineer',
      isGuest: false
    });

    const res = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ topic: 'arrays', difficulty: 'easy', language: 'python' });

    expect(res.status).toBe(201);
    const insertArgs = pool.query.mock.calls[1][1];
    expect(insertArgs[1]).toBe(accountId);
    expect(insertArgs[2]).toBe('Ayush Kumar');
  });
});
