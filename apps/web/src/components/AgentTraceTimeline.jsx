import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  Loader2,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  Terminal
} from 'lucide-react';

const GRAPH_STEPS = [
  { id: 'retrieveQuestion', label: 'Hybrid RAG Retrieval (pgvector + RRF)' },
  { id: 'runSandbox', label: 'Ephemeral Docker Sandbox Execution' },
  { id: 'evaluateCode', label: 'Complexity & Rubric Analysis' },
  { id: 'followUpProbe', label: 'Interactive Follow-Up Probe' },
  { id: 'adaptDifficulty', label: 'Adaptive Interview Router' },
  { id: 'hitlGate', label: 'HITL Mentor Review Gate' },
  { id: 'generateScorecard', label: 'Final Placement Scorecard' }
];

function formatDuration(ms) {
  if (ms === null || ms === undefined) return null;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function StatusBadge({ status, durationLabel }) {
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-secondary-container px-gutter-sm py-0.5 font-mono text-[11px] font-medium tabular-nums text-on-secondary-container">
        <Loader2 className="h-3 w-3 animate-spin" />
        <span>RUNNING{durationLabel ? ` · ${durationLabel}` : ''}</span>
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums text-success">
        <CheckCircle2 className="h-3 w-3" />
        <span>Completed{durationLabel ? ` (${durationLabel})` : ''}</span>
      </span>
    );
  }
  if (status === 'awaiting_review') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-warning/30 bg-warning-container px-gutter-sm py-0.5 font-mono text-[11px] font-medium text-on-warning-container">
        <ShieldAlert className="h-3 w-3" />
        HITL GATE
      </span>
    );
  }
  return <span className="font-mono text-[11px] text-on-surface-muted">Pending</span>;
}

const RUBRIC_CHECKLIST = [
  { id: 'complexity', label: 'Optimal Time & Space Verified' },
  { id: 'edgeCases', label: 'Boundary & Edge Cases Covered' },
  { id: 'cleanCode', label: 'Clean Modular Code Style' }
];

export function AgentTraceTimeline({
  connectionStatus,
  nodeStates,
  testResults,
  followUp,
  interruptData = null,
  scorecard = null,
  onSubmitReview,
  isSubmittingReview = false,
  onAnswerProbe,
  onRequestReview,
  isRequestingReview = false,
  events = []
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mentorNotes, setMentorNotes] = useState('');
  const [probeReply, setProbeReply] = useState('');
  const [probeReplies, setProbeReplies] = useState([]);
  const [checkedItems, setCheckedItems] = useState({
    complexity: true,
    edgeCases: true,
    cleanCode: true
  });
  const hasRunningNode = Object.values(nodeStates || {}).some((s) => s?.status === 'running');
  const stepsOneToFiveCompleted = [
    'retrieveQuestion',
    'runSandbox',
    'evaluateCode',
    'followUpProbe',
    'adaptDifficulty'
  ].every((id) => nodeStates?.[id]?.status === 'completed');
  const isHitlActive =
    Boolean(interruptData) ||
    nodeStates?.hitlGate?.status === 'running' ||
    nodeStates?.hitlGate?.status === 'awaiting_review';

  useEffect(() => {
    if (!hasRunningNode) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, [hasRunningNode]);

  return (
    <article className="flex h-full flex-col gap-gutter-md overflow-y-auto rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-gutter-sm border-b border-outline pb-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Cpu className="h-4 w-4 text-on-secondary-container" />
          <h3 className="font-headline text-[15px] font-semibold text-on-surface">
            LangGraph Live Execution Trace
          </h3>
        </div>
        <span
          className={`inline-flex items-center gap-gutter-xs rounded-full border px-gutter-sm py-gutter-xs font-mono text-[11px] font-medium ${
            connectionStatus === 'connected'
              ? 'border-success/30 bg-success-container text-on-success-container'
              : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
                ? 'border-warning/30 bg-warning-container text-on-warning-container'
                : 'border-outline bg-surface-container-high text-on-surface-variant'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connectionStatus === 'connected' ? 'animate-pulse bg-success' : 'bg-warning'
            }`}
          />
          SSE: {connectionStatus}
        </span>
      </div>

      {/* Active Pulsing Violet Probe Card */}
      {followUp && (
        <div className="probe-glow rounded-md border border-secondary/60 bg-surface-container-high p-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <MessageSquareWarning className="h-4 w-4 text-secondary" />
              <span className="font-mono text-[12px] font-medium text-on-secondary-container">
                {followUp.kind === 'hint'
                  ? 'Interviewer Socratic Hint'
                  : followUp.kind === 'conceptual_probe'
                    ? 'Conceptual Follow-Up Probe'
                    : 'Adaptive Follow-Up Question'}
              </span>
              <span className="inline-flex h-3 items-center gap-0.5" aria-hidden="true">
                <span className="wave-bar h-2.5 w-0.5 rounded-full bg-secondary" />
                <span className="wave-bar h-3 w-0.5 rounded-full bg-secondary" />
                <span className="wave-bar h-2 w-0.5 rounded-full bg-secondary" />
                <span className="wave-bar h-3 w-0.5 rounded-full bg-secondary" />
              </span>
            </div>
            <span className="rounded-sm bg-secondary-container px-gutter-sm py-0.5 font-mono text-[10px] font-medium text-on-secondary-container">
              ACTIVE PROBE
            </span>
          </div>
          <p className="mt-gutter-sm text-[13px] leading-relaxed text-on-surface">
            {followUp.prompt}
          </p>

          {probeReplies.length > 0 && (
            <div className="mt-gutter-sm space-y-1">
              {probeReplies.map((reply, idx) => (
                <div
                  key={idx}
                  className="rounded border border-outline bg-surface-container-low px-gutter-sm py-1 text-[12px] text-on-surface-variant"
                >
                  <span className="font-mono text-[10px] text-primary-bright">You: </span>
                  {reply}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = probeReply.trim();
              if (!trimmed) return;
              setProbeReplies((prev) => [...prev, trimmed]);
              onAnswerProbe?.(trimmed);
              setProbeReply('');
            }}
            className="mt-gutter-sm flex flex-wrap items-center gap-gutter-xs"
          >
            <input
              type="text"
              value={probeReply}
              onChange={(e) => setProbeReply(e.target.value)}
              placeholder="Type your conceptual probe answer..."
              aria-label="Follow-up probe answer"
              className="min-w-[180px] flex-1 rounded border border-outline-variant bg-surface-container-low px-gutter-sm py-1.5 text-[12px] text-on-surface placeholder-on-surface-muted focus:border-secondary focus:outline-none"
            />
            <button
              type="submit"
              className="rounded bg-primary px-gutter-md py-1.5 font-mono text-[11px] font-medium text-on-primary hover:bg-primary-bright"
            >
              Send ↵
            </button>
            {stepsOneToFiveCompleted && !isHitlActive && !scorecard && onRequestReview && (
              <button
                type="button"
                disabled={isRequestingReview}
                onClick={onRequestReview}
                className="inline-flex items-center gap-1 rounded border border-warning/40 bg-warning-container px-gutter-sm py-1.5 font-mono text-[11px] font-medium text-on-warning-container transition-colors hover:bg-warning hover:text-on-warning disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {isRequestingReview ? 'Requesting...' : 'Finalize & Request Mentor Review'}
                </span>
              </button>
            )}
          </form>
        </div>
      )}

      {!followUp && stepsOneToFiveCompleted && !isHitlActive && !scorecard && onRequestReview && (
        <div className="flex items-center justify-between gap-gutter-sm rounded-md border border-warning/30 bg-warning-container/15 px-gutter-md py-gutter-sm">
          <span className="font-mono text-[11px] text-on-warning-container">
            Steps 1–5 completed. Ready for mentor calibration.
          </span>
          <button
            type="button"
            disabled={isRequestingReview}
            onClick={onRequestReview}
            className="inline-flex items-center gap-1 rounded border border-warning/40 bg-warning-container px-gutter-sm py-1.5 font-mono text-[11px] font-medium text-on-warning-container transition-colors hover:bg-warning hover:text-on-warning disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {isRequestingReview ? 'Requesting...' : 'Finalize & Request Mentor Review'}
            </span>
          </button>
        </div>
      )}

      {/* Interactive HITL Mentor Review Card */}
      {isHitlActive && !scorecard && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const checkedSummary = RUBRIC_CHECKLIST.filter((c) => checkedItems[c.id])
              .map((c) => c.label)
              .join(', ');
            const combinedNotes = [mentorNotes.trim(), checkedSummary ? `Checklist: ${checkedSummary}` : '']
              .filter(Boolean)
              .join(' | ');
            onSubmitReview?.({
              approved: true,
              overrideScore: null,
              reviewerNotes: combinedNotes
            });
          }}
          className="rounded-md border border-warning/50 bg-warning-container/20 p-gutter-md shadow-[0_0_24px_-6px_rgba(245,158,11,0.3)]"
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs text-[12px] font-semibold text-on-warning-container">
              <ShieldCheck className="h-4 w-4 text-warning" />
              <span>Mentor HITL Approval Gate</span>
            </div>
            <span className="rounded-sm bg-warning-container px-2 py-0.5 font-mono text-[10px] font-medium text-on-warning-container">
              ACTION REQUIRED
            </span>
          </div>

          <div className="mt-gutter-sm space-y-1.5">
            {RUBRIC_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-2 text-[12px] text-on-surface"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) =>
                    setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 rounded border-outline-variant bg-surface-container-low text-primary focus:ring-primary"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <input
            type="text"
            value={mentorNotes}
            onChange={(e) => setMentorNotes(e.target.value)}
            placeholder="Optional mentor calibration notes..."
            aria-label="Inline mentor notes"
            className="mt-gutter-sm w-full rounded border border-outline-variant bg-surface-container-low px-gutter-sm py-1.5 text-[12px] text-on-surface placeholder-on-surface-muted focus:border-warning focus:outline-none"
          />

          <div className="mt-gutter-sm flex justify-end">
            <button
              type="submit"
              disabled={isSubmittingReview}
              className="inline-flex items-center gap-1.5 rounded bg-gradient-to-r from-success-container to-primary px-gutter-md py-1.5 text-[12px] font-medium text-on-primary transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isSubmittingReview ? 'Submitting...' : 'Submit Mentor Approval'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Vertical Timeline Rail */}
      <ol className="relative ml-gutter-sm flex flex-col gap-gutter-md border-l border-primary/40 pl-gutter-lg">
        {GRAPH_STEPS.map((step, index) => {
          const state = nodeStates[step.id] || { status: 'pending' };
          const liveMs =
            state.status === 'running' && state.startedAt
              ? Math.max(0, nowMs - state.startedAt)
              : state.durationMs;
          const durationLabel = formatDuration(liveMs);

          const ragChunks = step.id === 'retrieveQuestion' ? state.data?.chunks || [] : [];
          const hasProbeDetails =
            step.id === 'followUpProbe' && (state.data?.prompt || followUp?.prompt);

          return (
            <li key={step.id} className="relative">
              {/* Animated Step Marker */}
              {state.status === 'running' && (
                <span
                  className="absolute -left-[23px] top-1.5 h-3.5 w-3.5 animate-ping rounded-full bg-secondary/50"
                  aria-hidden="true"
                />
              )}
              <span
                className={`absolute -left-[21px] top-2 h-2.5 w-2.5 rounded-full ring-4 ring-surface-container ${
                  state.status === 'completed'
                    ? 'bg-success'
                    : state.status === 'running'
                      ? 'bg-secondary'
                      : state.status === 'awaiting_review'
                        ? 'animate-pulse bg-warning'
                        : 'bg-outline-variant'
                }`}
                aria-hidden="true"
              />

              <div
                className={`rounded-md border px-gutter-md py-gutter-sm transition-all duration-150 ${
                  state.status === 'running'
                    ? 'probe-glow border-secondary/60 bg-surface-container-high'
                    : state.status === 'completed'
                      ? 'border-outline bg-surface-container-low'
                      : state.status === 'awaiting_review'
                        ? 'border-warning/40 bg-warning-container/20'
                        : 'border-outline/70 bg-surface-container-low/60'
                }`}
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium text-on-surface">
                    {state.status === 'running' && (
                      <Activity className="h-3 w-3 animate-pulse text-secondary" />
                    )}
                    <span>
                      {index + 1}. {step.label}
                    </span>
                  </span>
                  <StatusBadge status={state.status} durationLabel={durationLabel} />
                </div>

                {state.message && (
                  <p className="mt-1 font-mono text-[11px] text-on-surface-variant">
                    {state.message}
                  </p>
                )}

                {/* Expandable Hybrid RAG Chunks Details */}
                {step.id === 'retrieveQuestion' &&
                  (ragChunks.length > 0 || state.data?.chunkCount !== undefined) && (
                    <details className="group mt-2 rounded border border-outline/80 bg-surface-container/60">
                      <summary className="flex cursor-pointer list-none items-center justify-between px-gutter-sm py-1 font-mono text-[11px] text-on-surface-variant hover:text-on-surface">
                        <span className="inline-flex items-center gap-1">
                          <Database className="h-3 w-3 text-primary-bright" />
                          Hybrid RAG Context ({state.data?.chunkCount ?? ragChunks.length} chunks ·{' '}
                          {state.data?.usedVectorSearch ? 'pgvector+RRF' : 'tsvector RRF'})
                        </span>
                        <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="space-y-1.5 border-t border-outline px-gutter-sm py-1.5 font-mono text-[10px] text-on-surface-variant">
                        {ragChunks.length > 0 ? (
                          ragChunks.map((chunk, cIdx) => (
                            <div
                              key={cIdx}
                              className="rounded border border-outline/60 bg-surface-container-low p-1.5"
                            >
                              <div className="flex justify-between text-primary-bright">
                                <span>
                                  [{chunk.chunkType}] {chunk.title}
                                </span>
                                {chunk.rrfScore > 0 && (
                                  <span>RRF {chunk.rrfScore.toFixed(3)}</span>
                                )}
                              </div>
                              {chunk.snippet && (
                                <p className="mt-0.5 text-on-surface-muted">{chunk.snippet}</p>
                              )}
                            </div>
                          ))
                        ) : (
                          <div>
                            Retrieved {state.data?.chunkCount ?? 0} benchmark chunks from PostgreSQL.
                          </div>
                        )}
                      </div>
                    </details>
                  )}

                {/* Expandable Follow-Up Probe Details */}
                {hasProbeDetails && (
                  <details className="group mt-2 rounded border border-secondary/30 bg-secondary-container/20">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-gutter-sm py-1 font-mono text-[11px] text-on-secondary-container">
                      <span>
                        Probe Details · Turn {state.data?.turnCount ?? followUp?.turn ?? 2}
                      </span>
                      <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="border-t border-secondary/20 px-gutter-sm py-1.5 font-mono text-[11px] text-on-surface-variant">
                      Kind: {followUp?.kind || 'conceptual_probe'} · Topic:{' '}
                      {followUp?.topic || state.data?.topic || 'algorithms'}
                    </div>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Compact Sandbox Summary */}
      {testResults && (
        <div className="rounded-md border border-outline bg-surface-container-low p-gutter-md">
          <div className="flex items-center justify-between font-mono text-[12px]">
            <span className="inline-flex items-center gap-gutter-xs text-on-surface">
              <Terminal className="h-3.5 w-3.5 text-primary-bright" />
              Sandbox Execution
            </span>
            <span
              className={`tabular-nums ${
                testResults.passedCount === testResults.totalCount ? 'text-success' : 'text-error'
              }`}
            >
              {testResults.passedCount}/{testResults.totalCount} Passed ({testResults.executionTimeMs}ms)
            </span>
          </div>
          {testResults.stderr && (
            <pre className="mt-2 max-h-24 overflow-auto rounded bg-error-container/50 p-2 font-mono text-[11px] text-on-error-container">
              {testResults.stderr}
            </pre>
          )}
        </div>
      )}

      {/* Raw SSE Telemetry Footer */}
      <div className="mt-auto rounded-md border border-outline bg-surface-container-low p-gutter-md">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
          Live Event Stream ({events.length})
        </div>
        <div className="mt-1.5 max-h-28 space-y-1 overflow-y-auto font-mono text-[11px] text-on-surface-muted">
          {events.length === 0 ? (
            <div>Waiting for submission telemetry...</div>
          ) : (
            events.slice(-8).map((ev, i) => (
              <div key={i} className="truncate">
                <span className="text-primary-bright">[{ev.type}]</span>{' '}
                <span className="text-on-surface-variant">
                  {ev.node || ev.status || ev.message || ''}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </article>
  );
}
