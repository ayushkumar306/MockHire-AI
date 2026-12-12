import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { useInterviewStream } from '../src/hooks/useInterviewStream.js';
import { AgentTraceTimeline } from '../src/components/AgentTraceTimeline.jsx';
import { ScorecardModal } from '../src/components/ScorecardModal.jsx';
import { AnalyticsArchiveView } from '../src/components/AnalyticsArchiveView.jsx';
import { AuthModal } from '../src/components/AuthModal.jsx';
import { CodeEditorPane } from '../src/components/CodeEditorPane.jsx';
import { ProblemPanel } from '../src/components/ProblemPanel.jsx';
import { buildApiUrl, getApiBaseUrl } from '../src/config/api.js';
import App from '../src/App.jsx';

describe('MockHire Web Components', () => {
  it('renders AgentTraceTimeline with node status and adaptive follow-up', () => {
    render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{
          retrieveQuestion: { status: 'completed', message: 'Loaded 3 chunks' },
          runSandbox: { status: 'running', message: 'Executing python...' }
        }}
        testResults={{ passedCount: 2, totalCount: 2, executionTimeMs: 38, stderr: '' }}
        followUp={{ kind: 'follow_up', prompt: 'Can you optimize space to O(1)?' }}
        events={[{ type: 'NODE_STARTED', node: 'runSandbox' }]}
      />
    );

    expect(screen.getByText('SSE: connected')).toBeInTheDocument();
    expect(screen.getByText('Can you optimize space to O(1)?')).toBeInTheDocument();
    expect(screen.getByText('2/2 Passed (38ms)')).toBeInTheDocument();
  });

  it('renders conceptual_probe follow-up, node durations, and expandable Hybrid RAG chunks', () => {
    render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{
          retrieveQuestion: {
            status: 'completed',
            durationMs: 112,
            data: {
              chunkCount: 2,
              usedVectorSearch: true,
              chunks: [
                {
                  title: 'Two Sum Optimal Hash Map',
                  chunkType: 'OPTIMAL_APPROACH',
                  rrfScore: 0.032,
                  snippet: 'Single pass hash map O(N)'
                }
              ]
            }
          },
          followUpProbe: { status: 'completed', durationMs: 420, message: 'Turn advanced to 2' }
        }}
        testResults={null}
        followUp={{
          kind: 'conceptual_probe',
          turn: 2,
          topic: 'arrays',
          prompt: 'How would you handle distributed scale across shards?'
        }}
        events={[{ type: 'FOLLOW_UP_QUESTION', node: 'followUpProbe' }]}
      />
    );

    expect(screen.getByText('Conceptual Follow-Up Probe')).toBeInTheDocument();
    expect(screen.getByText('4. Interactive Follow-Up Probe')).toBeInTheDocument();
    expect(screen.getByText('Completed (112ms)')).toBeInTheDocument();
    expect(screen.getByText(/Hybrid RAG Context \(2 chunks/)).toBeInTheDocument();
    expect(screen.getByText('How would you handle distributed scale across shards?')).toBeInTheDocument();
  });

  it('renders HITL review form in ScorecardModal and submits approval', () => {
    const onSubmitReview = vi.fn();
    render(
      <ScorecardModal
        isOpen={true}
        onClose={vi.fn()}
        interruptData={{
          draftEvaluation: {
            correctnessScore: 100,
            optimalityScore: 90,
            qualityScore: 88,
            edgeCaseScore: 92,
            feedback: 'Optimal O(N) hash map.'
          }
        }}
        scorecard={null}
        onSubmitReview={onSubmitReview}
        isSubmittingReview={false}
      />
    );

    fireEvent.click(screen.getByText('Approve & Finalize Scorecard'));
    expect(onSubmitReview).toHaveBeenCalledWith({
      approved: true,
      overrideScore: null,
      reviewerNotes: ''
    });
  });

  it('renders AnalyticsArchiveView with sample fallback rows and triggers onSelectSession', async () => {
    const onSelectSession = vi.fn();
    render(<AnalyticsArchiveView apiBase="" token={null} onSelectSession={onSelectSession} />);

    expect(await screen.findByText('Number of Islands')).toBeInTheDocument();
    expect(screen.getByText('Session Archive & HITL Audit Log')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Number of Islands'));
    expect(onSelectSession).toHaveBeenCalledWith(
      expect.objectContaining({ problemTitle: 'Number of Islands' })
    );
  });

  it('normalizes VITE_API_URL trailing slashes and defaults to Render backend URL', () => {
    expect(getApiBaseUrl('https://mockhire-ai-d2ga.onrender.com///')).toBe(
      'https://mockhire-ai-d2ga.onrender.com'
    );
    expect(buildApiUrl('/api/sessions/123/stream', 'https://mockhire-ai-d2ga.onrender.com/')).toBe(
      'https://mockhire-ai-d2ga.onrender.com/api/sessions/123/stream'
    );
    expect(buildApiUrl('/api/sessions', '')).toBe('https://mockhire-ai-d2ga.onrender.com/api/sessions');
  });

  it('renders readable test-case diff cards in CodeEditorPane', () => {
    render(
      <CodeEditorPane
        problem={{ title: 'Two Sum' }}
        language="python"
        onLanguageChange={vi.fn()}
        code="def solve(): pass"
        onCodeChange={vi.fn()}
        onSubmit={vi.fn()}
        isSubmitting={false}
        isEvaluating={false}
        sessionStatus="ACTIVE"
        testResults={{
          passedCount: 1,
          totalCount: 2,
          executionTimeMs: 35,
          results: [
            { index: 0, passed: true, status: 'PASSED', expected: [0, 1], actual: [0, 1], durationMs: 2 },
            {
              index: 1,
              passed: false,
              status: 'WRONG_ANSWER',
              expected: [1, 2],
              actual: [0, 2],
              diff: { expected: [1, 2], actual: [0, 2] },
              durationMs: 3
            }
          ]
        }}
      />
    );

    expect(screen.getByText(/1\/2 Test Cases Passed/)).toBeInTheDocument();
    expect(screen.getByText('WRONG_ANSWER')).toBeInTheDocument();
    expect(screen.getByText(/Actual: \[0,2\]/)).toBeInTheDocument();

    // Switch to Execution Logs tab
    fireEvent.click(screen.getByRole('tab', { name: /Execution Logs/i }));
    expect(screen.getByText(/Telemetry Stream/)).toBeInTheDocument();
  });

  it('renders ProblemPanel with inline code chips, constraint pills, and Custom Input tab', () => {
    render(
      <ProblemPanel
        problem={{
          title: 'Two Sum',
          difficulty: 'easy',
          topic: 'arrays',
          description: 'Given `nums` and `target`, return indices.',
          constraints: ['2 <= nums.length <= 10^4'],
          testCases: [
            { input: { nums: [2, 7], target: 9 }, expected: [0, 1], isPublic: true },
            { input: { nums: [3, 2, 4], target: 6 }, expected: [1, 2], isPublic: true }
          ]
        }}
      />
    );

    expect(screen.getByText('2 <= nums.length <= 10^4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Custom Input/i }));
    expect(screen.getByLabelText('Custom Input JSON')).toBeInTheDocument();
  });

  it('renders 5-axis SVG radar chart and Big-O complexity pills in final ScorecardModal', () => {
    render(
      <ScorecardModal
        isOpen={true}
        onClose={vi.fn()}
        interruptData={null}
        scorecard={{
          overallScore: 92,
          dimensions: { correctness: 100, optimality: 90, codeQuality: 88, edgeCaseHandling: 90 },
          detectedComplexity: 'O(N)',
          optimalComplexity: 'O(N)',
          passedCount: 4,
          totalCount: 4,
          executionTimeMs: 28,
          feedback: 'Optimal single-pass hash map.',
          reviewerApproval: { approved: true, reviewerNotes: 'Strong complexity breakdown.' }
        }}
        onSubmitReview={vi.fn()}
        isSubmittingReview={false}
      />
    );

    expect(screen.getByRole('img', { name: /5-axis engineering skill radar chart/i })).toBeInTheDocument();
    expect(screen.getByText('Detected Time: O(N)')).toBeInTheDocument();
    expect(screen.getByText('Strong complexity breakdown.')).toBeInTheDocument();
  });

  it('renders ProblemPanel pre-session hero presets and fires onQuickStart', () => {
    const onQuickStart = vi.fn();
    render(<ProblemPanel problem={null} onQuickStart={onQuickStart} isStarting={false} />);

    expect(screen.getByText('Hybrid RAG (pgvector+RRF)')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Shift+R')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Graph Traversal (BFS/DFS)'));
    expect(onQuickStart).toHaveBeenCalledWith({
      role: 'sde-2',
      topic: 'graphs',
      difficulty: 'medium'
    });
  });

  it('renders inline HITL Mentor Review card in AgentTraceTimeline and submits checklist approval', () => {
    const onSubmitReview = vi.fn();
    render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{ hitlGate: { status: 'awaiting_review' } }}
        testResults={null}
        followUp={null}
        interruptData={{ status: 'AWAITING_REVIEW' }}
        scorecard={null}
        onSubmitReview={onSubmitReview}
      />
    );

    expect(screen.getByText('Mentor HITL Approval Gate')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Inline mentor notes'), {
      target: { value: 'Great edge-case handling' }
    });
    fireEvent.click(screen.getByText('Submit Mentor Approval'));

    expect(onSubmitReview).toHaveBeenCalledWith(
      expect.objectContaining({
        approved: true,
        overrideScore: null,
        reviewerNotes: expect.stringContaining('Great edge-case handling')
      })
    );
  });

  it('supports difficulty/role filtering and expandable rows in AnalyticsArchiveView', async () => {
    render(<AnalyticsArchiveView apiBase="" token={null} onSelectSession={vi.fn()} />);

    expect(await screen.findByText('Preferred Language')).toBeInTheDocument();
    expect(screen.getByText('Average Placement Score')).toBeInTheDocument();

    fireEvent.click(await screen.findByLabelText('Toggle details for Number of Islands'));
    expect(screen.getByText(/Past Submission Snapshot/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'SDE-2' }));
    expect(screen.getByText('LRU Cache')).toBeInTheDocument();
  });

  it('supports Reset Filters and Resume in Workspace in AnalyticsArchiveView', async () => {
    const onResumeSession = vi.fn();
    render(
      <AnalyticsArchiveView apiBase="" token={null} onResumeSession={onResumeSession} />
    );

    expect(await screen.findByText('Number of Islands')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter session archive'), {
      target: { value: 'nonexistent-query-xyz' }
    });
    expect(screen.getByText('Reset Filters')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Reset Filters'));
    expect(screen.getByText('Number of Islands')).toBeInTheDocument();

    fireEvent.click(screen.getAllByText('Resume in Workspace')[0]);
    expect(onResumeSession).toHaveBeenCalledWith(
      expect.objectContaining({ problemTitle: 'Number of Islands' })
    );
  });

  it('triggers onResetCode on Ctrl+Shift+R and supports Run Sample Tests & Format Code', () => {
    const onResetCode = vi.fn();
    const onRunSample = vi.fn();
    const onCodeChange = vi.fn();
    render(
      <CodeEditorPane
        problem={{ title: 'Two Sum' }}
        language="python"
        onLanguageChange={vi.fn()}
        code={'def solve():\treturn []   '}
        onCodeChange={onCodeChange}
        onResetCode={onResetCode}
        onRunSample={onRunSample}
        onSubmit={vi.fn()}
        isSubmitting={false}
        isEvaluating={false}
        sessionStatus="ACTIVE"
      />
    );

    fireEvent.keyDown(window, { key: 'R', ctrlKey: true, shiftKey: true });
    expect(onResetCode).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Run Sample Tests'));
    expect(onRunSample).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Format Code'));
    expect(onCodeChange).toHaveBeenCalledWith('def solve():    return []\n');
  });

  it('allows candidate to answer Follow-Up Probe directly in AgentTraceTimeline', () => {
    const onAnswerProbe = vi.fn();
    render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{}}
        testResults={null}
        followUp={{
          kind: 'conceptual_probe',
          prompt: 'How would you shard this across nodes?'
        }}
        onAnswerProbe={onAnswerProbe}
      />
    );

    fireEvent.change(screen.getByLabelText('Follow-up probe answer'), {
      target: { value: 'Consistent hashing with Union-Find across boundaries' }
    });
    fireEvent.click(screen.getByText('Send ↵'));

    expect(onAnswerProbe).toHaveBeenCalledWith(
      'Consistent hashing with Union-Find across boundaries'
    );
    expect(
      screen.getByText('Consistent hashing with Union-Find across boundaries')
    ).toBeInTheDocument();
  });

  it('shows Finalize & Request Mentor Review button after steps 1-5 complete and activates HITL card when step 6 runs', () => {
    const onRequestReview = vi.fn();
    const { rerender } = render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{
          retrieveQuestion: { status: 'completed' },
          runSandbox: { status: 'completed' },
          evaluateCode: { status: 'completed' },
          followUpProbe: { status: 'completed' },
          adaptDifficulty: { status: 'completed' }
        }}
        testResults={null}
        followUp={{
          kind: 'conceptual_probe',
          prompt: 'How would you scale this?'
        }}
        onRequestReview={onRequestReview}
      />
    );

    fireEvent.click(screen.getByText('Finalize & Request Mentor Review'));
    expect(onRequestReview).toHaveBeenCalledTimes(1);

    rerender(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{
          retrieveQuestion: { status: 'completed' },
          runSandbox: { status: 'completed' },
          evaluateCode: { status: 'completed' },
          followUpProbe: { status: 'completed' },
          adaptDifficulty: { status: 'completed' },
          hitlGate: { status: 'running' }
        }}
        testResults={null}
        followUp={null}
        onRequestReview={onRequestReview}
      />
    );
    expect(screen.getByText('Mentor HITL Approval Gate')).toBeInTheDocument();
  });

  it('hydrates trace nodeStates, testResults, and scorecard when resuming a completed session', () => {
    const { result } = renderHook(() =>
      useInterviewStream({ sessionId: null, token: null, apiBase: '' })
    );

    act(() => {
      result.current.hydrateStream({
        status: 'COMPLETED',
        passedCount: 4,
        totalCount: 4,
        executionTimeMs: 52,
        executionMetrics: {
          results: [{ index: 0, passed: true, status: 'PASSED' }],
          stderr: ''
        },
        scorecard: { overallScore: 94 }
      });
    });

    expect(result.current.nodeStates.retrieveQuestion.status).toBe('completed');
    expect(result.current.nodeStates.runSandbox.durationMs).toBe(52);
    expect(result.current.nodeStates.generateScorecard.status).toBe('completed');
    expect(result.current.testResults.passedCount).toBe(4);
    expect(result.current.scorecard.overallScore).toBe(94);
  });

  it('supports AuthModal Sign In / Create Account tabs, registration submit, and Continue as Guest', async () => {
    const onAuthSuccess = vi.fn();
    const onContinueGuest = vi.fn();
    const onClose = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          token: 'jwt-test-token',
          user: {
            id: '22222222-2222-2222-2222-222222222222',
            fullName: 'Ayush Kumar',
            email: 'ayush@example.com',
            targetRole: 'Staff Engineer'
          }
        })
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      render(
        <AuthModal
          isOpen
          apiBase="https://api.example.com"
          onAuthSuccess={onAuthSuccess}
          onContinueGuest={onContinueGuest}
          onClose={onClose}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
      fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Ayush Kumar' } });
      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ayush@example.com' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
      fireEvent.change(screen.getByLabelText('Target Role'), { target: { value: 'Staff Engineer' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create Account & Continue' }));

      await waitFor(() => {
        expect(onAuthSuccess).toHaveBeenCalledWith(
          expect.objectContaining({
            token: 'jwt-test-token',
            user: expect.objectContaining({ fullName: 'Ayush Kumar', targetRole: 'Staff Engineer' })
          })
        );
      });

      fireEvent.click(screen.getByRole('button', { name: 'Continue as Guest' }));
      expect(onContinueGuest).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('highlights personal sessions with Yours badge and My Sessions filter in AnalyticsArchiveView', async () => {
    const currentUser = {
      id: '22222222-2222-2222-2222-222222222222',
      fullName: 'Ayush Kumar',
      targetRole: 'Staff Engineer'
    };
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          sessions: [
            {
              sessionId: 'sess-mine',
              userId: currentUser.id,
              accountId: currentUser.id,
              candidateName: 'Ayush Kumar',
              isMine: true,
              topic: 'graphs',
              difficulty: 'hard',
              language: 'python',
              status: 'COMPLETED',
              problemTitle: 'Course Schedule II',
              passedCount: 4,
              totalCount: 4,
              scorecard: { overallScore: 95 }
            },
            {
              sessionId: 'sess-other',
              userId: 'guest-other',
              candidateName: 'Guest Candidate',
              isMine: false,
              topic: 'arrays',
              difficulty: 'easy',
              language: 'python',
              status: 'ACTIVE',
              problemTitle: 'Two Sum',
              passedCount: 2,
              totalCount: 3
            }
          ]
        })
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      render(
        <AnalyticsArchiveView
          apiBase=""
          token="jwt-user"
          currentUser={currentUser}
          onSelectSession={vi.fn()}
        />
      );

      expect(await screen.findByText('Course Schedule II')).toBeInTheDocument();
      expect(screen.getByText('Yours')).toBeInTheDocument();
      expect(screen.getByText('Two Sum')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'My Sessions' }));
      expect(screen.getByText('Course Schedule II')).toBeInTheDocument();
      expect(screen.queryByText('Two Sum')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders full-screen AuthLandingPage first, enters Guest workspace, and returns on Sign Out', async () => {
    const store = new Map();
    const memoryStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear()
    };
    const prevDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { value: memoryStorage, configurable: true });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'ok' })
      })
    );

    try {
      render(<App />);

      expect(screen.getByText('Sign In to MockHire AI')).toBeInTheDocument();
      expect(screen.getByText('Hybrid RAG (pgvector + RRF)')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Live Workspace' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Continue as Guest' }));

      expect(await screen.findByText('Live Workspace')).toBeInTheDocument();
      expect(screen.getByText('Guest Candidate')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Candidate profile menu' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));

      expect(await screen.findByText('Sign In to MockHire AI')).toBeInTheDocument();
      expect(screen.queryByText('Live Workspace')).not.toBeInTheDocument();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(window, 'localStorage', prevDescriptor);
      } else {
        delete window.localStorage;
      }
      vi.unstubAllGlobals();
    }
  });

  it('allows signing in from the landing screen, displays candidate name & role in top bar, and signs out', async () => {
    const store = new Map();
    const memoryStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear()
    };
    const prevDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { value: memoryStorage, configurable: true });
    const fetchMock = vi.fn((url) => {
      if (String(url).includes('/api/auth/login')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              token: 'jwt-user-token',
              user: {
                id: '22222222-2222-2222-2222-222222222222',
                fullName: 'Ayush Kumar',
                email: 'ayush@example.com',
                targetRole: 'Staff Engineer'
              }
            })
        });
      }
      if (String(url).includes('/api/auth/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              user: {
                id: '22222222-2222-2222-2222-222222222222',
                fullName: 'Ayush Kumar',
                email: 'ayush@example.com',
                targetRole: 'Staff Engineer'
              }
            })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'ok' })
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      render(<App />);

      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ayush@example.com' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
      const signInButtons = screen.getAllByRole('button', { name: 'Sign In' });
      fireEvent.click(signInButtons[signInButtons.length - 1]);

      expect(await screen.findByText('Live Workspace')).toBeInTheDocument();
      expect(screen.getByText('Ayush Kumar')).toBeInTheDocument();
      expect(screen.getByText('Staff Engineer')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Candidate profile menu' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));

      expect(await screen.findByText('Sign In to MockHire AI')).toBeInTheDocument();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(window, 'localStorage', prevDescriptor);
      } else {
        delete window.localStorage;
      }
      vi.unstubAllGlobals();
    }
  });
});
