import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AgentTraceTimeline } from '../src/components/AgentTraceTimeline.jsx';
import { ScorecardModal } from '../src/components/ScorecardModal.jsx';
import { AnalyticsArchiveView } from '../src/components/AnalyticsArchiveView.jsx';
import { CodeEditorPane } from '../src/components/CodeEditorPane.jsx';
import { buildApiUrl, getApiBaseUrl } from '../src/config/api.js';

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

  it('renders conceptual_probe follow-up and followUpProbe node in AgentTraceTimeline', () => {
    render(
      <AgentTraceTimeline
        connectionStatus="connected"
        nodeStates={{
          followUpProbe: { status: 'completed', message: 'Turn advanced to 2' }
        }}
        testResults={null}
        followUp={{
          kind: 'conceptual_probe',
          prompt: 'How would you handle distributed scale across shards?'
        }}
        events={[{ type: 'FOLLOW_UP_QUESTION', node: 'followUpProbe' }]}
      />
    );

    expect(screen.getByText('Conceptual Follow-Up Probe')).toBeInTheDocument();
    expect(screen.getByText('4. Interactive Follow-Up Probe')).toBeInTheDocument();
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
  });
});
