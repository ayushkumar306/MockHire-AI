import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AgentTraceTimeline } from '../src/components/AgentTraceTimeline.jsx';
import { ScorecardModal } from '../src/components/ScorecardModal.jsx';
import { AnalyticsArchiveView } from '../src/components/AnalyticsArchiveView.jsx';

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
});
