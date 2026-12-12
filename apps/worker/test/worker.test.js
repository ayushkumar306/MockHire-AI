import { describe, it, expect, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { Command, MemorySaver } from '@langchain/langgraph';
import { DockerSandboxRunner } from '../src/sandbox/dockerRunner.js';
import { buildSandboxCommand, parseCompilerError } from '../src/sandbox/harnessBuilder.js';
import { HybridRetriever } from '../src/rag/hybridRetriever.js';
import { buildInterviewGraph } from '../src/graph/interviewGraph.js';

function createDockerStdoutFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const header = Buffer.alloc(8);
  header[0] = 1; // stdout
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

describe('DockerSandboxRunner', () => {
  it('enforces hardened HostConfig and parses test results', async () => {
    const stream = new PassThrough();
    const removeMock = vi.fn().mockResolvedValue(undefined);
    const killMock = vi.fn().mockResolvedValue(undefined);
    const createContainerMock = vi.fn().mockResolvedValue({
      attach: vi.fn().mockResolvedValue(stream),
      start: vi.fn().mockImplementation(async () => {
        stream.write(
          createDockerStdoutFrame(
            '__MOCKHIRE_RESULT__:{"passedCount":2,"totalCount":2,"results":[{"index":0,"passed":true},{"index":1,"passed":true}]}\n'
          )
        );
        stream.end();
      }),
      wait: vi.fn().mockResolvedValue({ StatusCode: 0 }),
      kill: killMock,
      remove: removeMock
    });

    const runner = new DockerSandboxRunner({
      docker: { createContainer: createContainerMock },
      timeoutMs: 2000
    });

    const res = await runner.runSubmission({
      language: 'python',
      sourceCode: 'def solve(nums, target): return [0, 1]',
      testCases: [
        { input: { nums: [2, 7], target: 9 }, expected: [0, 1] },
        { input: { nums: [3, 3], target: 6 }, expected: [0, 1] }
      ]
    });

    expect(createContainerMock).toHaveBeenCalledTimes(1);
    const containerCfg = createContainerMock.mock.calls[0][0];
    expect(containerCfg.HostConfig.NetworkMode).toBe('none');
    expect(containerCfg.HostConfig.ReadonlyRootfs).toBe(true);
    expect(containerCfg.HostConfig.PidsLimit).toBe(64);
    expect(containerCfg.HostConfig.CapDrop).toEqual(['ALL']);
    expect(containerCfg.HostConfig.SecurityOpt).toEqual(['no-new-privileges']);
    expect(containerCfg.User).toBe('1000:1000');

    expect(res.passedCount).toBe(2);
    expect(res.totalCount).toBe(2);
    expect(res.timedOut).toBe(false);
    expect(removeMock).toHaveBeenCalledWith({ force: true });
  });

  it('kills and removes container on execution timeout', async () => {
    const stream = new PassThrough();
    const removeMock = vi.fn().mockResolvedValue(undefined);
    const killMock = vi.fn().mockResolvedValue(undefined);

    const runner = new DockerSandboxRunner({
      docker: {
        createContainer: vi.fn().mockResolvedValue({
          attach: vi.fn().mockResolvedValue(stream),
          start: vi.fn().mockResolvedValue(undefined),
          wait: vi.fn().mockImplementation(() => new Promise(() => {})),
          kill: killMock,
          remove: removeMock
        })
      },
      timeoutMs: 50
    });

    const res = await runner.runSubmission({
      language: 'python',
      sourceCode: 'while True: pass',
      testCases: [{ input: {}, expected: 1 }]
    });

    expect(res.timedOut).toBe(true);
    expect(res.exitCode).toBe(137);
    expect(killMock).toHaveBeenCalledWith({ signal: 'SIGKILL' });
    expect(removeMock).toHaveBeenCalledWith({ force: true });
  });

  it('falls back to isolated process runner when Docker is unavailable', async () => {
    const runner = new DockerSandboxRunner({ forceLocalFallback: true, timeoutMs: 3000 });
    const res = await runner.runSubmission({
      language: 'python',
      sourceCode: 'def solve(nums, target):\n    return [0, 1] if target == 9 else [1, 2]',
      testCases: [
        { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1], isPublic: true },
        { input: { nums: [3, 2, 4], target: 6 }, expected: [0, 2], isPublic: true }
      ]
    });

    expect(res.sandboxMode).toBe('process');
    expect(res.totalCount).toBe(2);
    // If python/python3 is installed on the host, test execution assertions verify exact diffs
    if (res.exitCode === 0) {
      expect(res.passedCount).toBe(1);
      expect(res.results[0].status).toBe('PASSED');
      expect(res.results[1].status).toBe('WRONG_ANSWER');
      expect(res.results[1].diff).toEqual({ expected: [0, 2], actual: [1, 2] });
    }
  });
});

describe('HybridRetriever', () => {
  it('queries hybrid_rrf_search and falls back to Tavily when results are sparse', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: '1',
            problem_slug: 'two-sum',
            chunk_type: 'RUBRIC',
            content: 'Hash map O(N)',
            rrf_score: 0.032
          }
        ]
      })
    };

    const tavily = {
      invoke: vi.fn().mockResolvedValue({
        results: [{ title: 'Two Sum Guide', url: 'https://example.com', content: 'Use a hash map.' }]
      })
    };

    const retriever = new HybridRetriever({ pool, embeddings: null, tavily });
    expect(retriever.tavilyTimeoutMs).toBe(1500);
    const out = await retriever.retrieve({ queryText: 'two sum', topic: 'arrays' });

    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(out.chunks).toHaveLength(1);
    expect(out.usedWebFallback).toBe(true);
    expect(out.webFallback[0].title).toBe('Two Sum Guide');
  });
});

describe('LangGraph Interview State Machine', () => {
  it('runs sandbox, evaluates, pauses at hitlGate interrupt, and resumes to scorecard', async () => {
    const events = [];
    const checkpointer = new MemorySaver();
    const graph = buildInterviewGraph({
      pool: null,
      sandboxRunner: {
        runSubmission: vi.fn().mockResolvedValue({
          passedCount: 2,
          totalCount: 2,
          results: [{ index: 0, passed: true, isPublic: true }],
          stdout: '',
          stderr: '',
          executionTimeMs: 42,
          timedOut: false,
          exitCode: 0
        })
      },
      retriever: {
        retrieve: vi.fn().mockResolvedValue({
          chunks: [
            {
              chunk_type: 'OPTIMAL_APPROACH',
              content: 'Hash map O(N)',
              metadata: { optimalTime: 'O(N)' }
            }
          ],
          webFallback: [],
          usedVectorSearch: false,
          usedWebFallback: false
        })
      },
      emitEvent: async (_sid, ev) => events.push(ev),
      checkpointer
    });

    const config = { configurable: { thread_id: 'session-123' } };

    await graph.invoke(
      {
        sessionId: 'session-123',
        topic: 'arrays',
        difficulty: 'easy',
        language: 'python',
        problemSlug: 'two-sum',
        problemData: { title: 'Two Sum', testCases: [{ input: {}, expected: 1 }] },
        sourceCode: 'def solve(nums, target):\n    seen = {}\n    return [0, 1]',
        currentTurn: 1,
        maxTurns: 3
      },
      config
    );

    expect(events.some((e) => e.type === 'FOLLOW_UP_QUESTION' && e.kind === 'conceptual_probe')).toBe(true);
    expect(events.some((e) => e.type === 'INTERRUPT_REQUIRED')).toBe(true);
    expect(events.some((e) => e.type === 'SCORECARD_READY')).toBe(false);

    await graph.invoke(
      new Command({
        resume: { approved: true, overrideScore: 95, reviewerNotes: 'Great optimal solution.' }
      }),
      config
    );

    const scorecardEvent = events.find((e) => e.type === 'SCORECARD_READY');
    expect(scorecardEvent).toBeDefined();
    expect(scorecardEvent.scorecard.overallScore).toBe(95);
    expect(scorecardEvent.scorecard.reviewerApproval.reviewerNotes).toBe('Great optimal solution.');
  });

  it('advances into hitlGate on current_turn >= 2 even for suboptimal code and supports forceHitl trigger', async () => {
    const events = [];
    const checkpointer = new MemorySaver();
    const graph = buildInterviewGraph({
      pool: null,
      sandboxRunner: {
        runSubmission: vi.fn().mockResolvedValue({
          passedCount: 2,
          totalCount: 2,
          results: [{ index: 0, passed: true, isPublic: true }],
          stdout: '',
          stderr: '',
          executionTimeMs: 30,
          timedOut: false,
          exitCode: 0
        })
      },
      retriever: {
        retrieve: vi.fn().mockResolvedValue({
          chunks: [],
          webFallback: [],
          usedVectorSearch: false,
          usedWebFallback: false
        })
      },
      emitEvent: async (_sid, ev) => events.push(ev),
      checkpointer
    });

    const config = { configurable: { thread_id: 'session-turn2' } };
    // Even with nested loops (suboptimal O(N^2)), followUpProbe sets currentTurn=2 -> proceeds to hitlGate
    await graph.invoke(
      {
        sessionId: 'session-turn2',
        topic: 'arrays',
        difficulty: 'easy',
        language: 'python',
        problemSlug: 'two-sum',
        problemData: { title: 'Two Sum', testCases: [{ input: {}, expected: 1 }] },
        sourceCode: 'def solve(nums, target):\n  for i in nums:\n    for j in nums:\n      pass',
        currentTurn: 1,
        maxTurns: 3
      },
      config
    );

    expect(events.some((e) => e.type === 'INTERRUPT_REQUIRED')).toBe(true);

    // Also test direct forceHitl trigger on a separate thread
    const directEvents = [];
    const directGraph = buildInterviewGraph({
      pool: null,
      sandboxRunner: { runSubmission: vi.fn() },
      retriever: { retrieve: vi.fn() },
      emitEvent: async (_sid, ev) => directEvents.push(ev),
      checkpointer: new MemorySaver()
    });
    const directCfg = { configurable: { thread_id: 'session-direct-hitl' } };
    await directGraph.invoke(
      {
        sessionId: 'session-direct-hitl',
        forceHitl: true,
        probeAnswer: 'Partition grid using Union-Find across worker shards'
      },
      directCfg
    );
    expect(directEvents.some((e) => e.type === 'INTERRUPT_REQUIRED')).toBe(true);
    await directGraph.invoke(new Command({ resume: { approved: true } }), directCfg);
    expect(directEvents.some((e) => e.type === 'SCORECARD_READY')).toBe(true);
  });
});

describe('Multi-Language Harness Builder & Compiler Error Parser', () => {
  it('builds Python, C++20, and Java 21 sandbox commands with timing and diff support', () => {
    const pyCmd = buildSandboxCommand('python', 'def solve(x): return x + 1', [
      { input: { x: 1 }, expected: 2 }
    ]);
    expect(pyCmd[0]).toBe('sh');
    expect(pyCmd[2]).toContain('python3 /work/run.py');

    const cppCmd = buildSandboxCommand('cpp', 'int solve(int x) { return x; }', [
      { input: { x: 1 }, expected: 1 }
    ]);
    expect(cppCmd[2]).toContain('g++ -std=c++20 -O2');

    const javaCmd = buildSandboxCommand('java', 'class Solution { int solve(int x) { return x; } }', [
      { input: { x: 1 }, expected: 1 }
    ]);
    expect(javaCmd[2]).toContain('javac -d /work');
  });

  it('parses C++, Java, and Python compiler/syntax errors cleanly', () => {
    const cppErr = parseCompilerError('cpp', '/work/solution.cpp:12:5: error: expected ";" before "}" token');
    expect(cppErr).toMatchObject({ language: 'cpp', line: 12, column: 5 });

    const javaErr = parseCompilerError('java', '/work/Solution.java:8: error: cannot find symbol');
    expect(javaErr).toMatchObject({ language: 'java', line: 8 });

    const pyErr = parseCompilerError('python', '  File "<submission>", line 3\nSyntaxError: invalid syntax');
    expect(pyErr).toMatchObject({ language: 'python', line: 3 });
  });
});
