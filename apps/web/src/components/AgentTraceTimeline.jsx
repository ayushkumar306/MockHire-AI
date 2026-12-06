import React from 'react';
import { Activity, CheckCircle2, Cpu, MessageSquareWarning, ShieldAlert, Terminal } from 'lucide-react';

const GRAPH_STEPS = [
  { id: 'retrieveQuestion', label: 'Hybrid RAG Retrieval (pgvector + RRF)' },
  { id: 'runSandbox', label: 'Ephemeral Docker Sandbox Execution' },
  { id: 'evaluateCode', label: 'Complexity & Rubric Analysis' },
  { id: 'followUpProbe', label: 'Interactive Follow-Up Probe' },
  { id: 'adaptDifficulty', label: 'Adaptive Interview Router' },
  { id: 'hitlGate', label: 'HITL Mentor Review Gate' },
  { id: 'generateScorecard', label: 'Final Placement Scorecard' }
];

function StatusBadge({ status }) {
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-secondary-container px-gutter-sm py-0.5 font-mono text-[11px] font-medium text-on-secondary-container">
        <Activity className="h-3 w-3 animate-pulse" />
        RUNNING
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-success">
        <CheckCircle2 className="h-3 w-3" />
        Completed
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

export function AgentTraceTimeline({
  connectionStatus,
  nodeStates,
  testResults,
  followUp,
  events
}) {
  return (
    <article className="flex h-full flex-col gap-gutter-md rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg overflow-y-auto">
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
              connectionStatus === 'connected' ? 'bg-success animate-pulse' : 'bg-warning'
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
        </div>
      )}

      {/* Vertical Timeline Rail */}
      <ol className="relative ml-gutter-sm flex flex-col gap-gutter-md border-l border-primary/40 pl-gutter-lg">
        {GRAPH_STEPS.map((step, index) => {
          const state = nodeStates[step.id] || { status: 'pending' };
          const dotColor =
            state.status === 'completed'
              ? 'bg-success'
              : state.status === 'running'
                ? 'bg-secondary animate-pulse'
                : state.status === 'awaiting_review'
                  ? 'bg-warning animate-pulse'
                  : 'bg-outline-variant';

          return (
            <li key={step.id} className="relative">
              <span
                className={`absolute -left-[21px] top-2 h-2.5 w-2.5 rounded-full ring-4 ring-surface-container ${dotColor}`}
                aria-hidden="true"
              />
              <div
                className={`rounded-md border px-gutter-md py-gutter-sm transition-colors duration-150 ${
                  state.status === 'running'
                    ? 'border-secondary/50 bg-surface-container-high'
                    : state.status === 'completed'
                      ? 'border-outline bg-surface-container-low'
                      : state.status === 'awaiting_review'
                        ? 'border-warning/40 bg-warning-container/20'
                        : 'border-outline/70 bg-surface-container-low/60'
                }`}
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-[12px] font-medium text-on-surface">
                    {index + 1}. {step.label}
                  </span>
                  <StatusBadge status={state.status} />
                </div>
                {state.message && (
                  <p className="mt-1 font-mono text-[11px] text-on-surface-variant">
                    {state.message}
                  </p>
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
