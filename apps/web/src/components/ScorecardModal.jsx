import React, { useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ShieldCheck, X } from 'lucide-react';

function RubricBar({ label, score, barColor = 'bg-success' }) {
  const clamped = Math.min(100, Math.max(0, Number(score || 0)));
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex justify-between text-[12px] font-medium">
        <span className="text-on-surface">{label}</span>
        <span className="font-mono tabular-nums text-on-surface">{clamped}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-highest">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

function RadialScoreGauge({ score }) {
  const clamped = Math.min(100, Math.max(0, Number(score || 0)));
  const circumference = 263.89;
  const offset = circumference - (clamped / 100) * circumference;
  const verdict =
    clamped >= 85 ? 'STRONG HIRE' : clamped >= 70 ? 'HIRE' : clamped >= 50 ? 'BORDERLINE' : 'NO HIRE';

  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm">
      <div className="relative flex h-32 w-32 items-center justify-center">
        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="42" stroke="#1E293B" strokeWidth="8" fill="none" />
          <circle
            cx="50"
            cy="50"
            r="42"
            stroke={clamped >= 70 ? '#10B981' : '#F59E0B'}
            strokeWidth="8"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
            {clamped}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">/ 100</span>
        </div>
      </div>
      <span className="rounded-sm border border-success/40 bg-success-container px-gutter-sm py-gutter-xs font-mono text-[11px] font-medium text-on-success-container">
        {verdict}
      </span>
    </div>
  );
}

export function ScorecardModal({
  isOpen,
  onClose,
  interruptData,
  scorecard,
  onSubmitReview,
  isSubmittingReview
}) {
  const [overrideScore, setOverrideScore] = useState('');
  const [reviewerNotes, setReviewerNotes] = useState('');

  if (!isOpen || (!interruptData && !scorecard)) {
    return null;
  }

  const handleApprove = (e) => {
    e.preventDefault();
    const parsedOverride = overrideScore.trim() === '' ? null : Number(overrideScore);
    onSubmitReview({
      approved: true,
      overrideScore: Number.isNaN(parsedOverride) ? null : parsedOverride,
      reviewerNotes
    });
  };

  const draftEval = interruptData?.draftEvaluation;
  const draftAverage = draftEval
    ? Math.round(
        ((draftEval.correctnessScore ?? 0) +
          (draftEval.optimalityScore ?? 0) +
          (draftEval.qualityScore ?? 0) +
          (draftEval.edgeCaseScore ?? 0)) /
          4
      )
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-surface/75 p-gutter-xl backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl rounded-pane border border-outline-variant bg-surface-container/90 p-gutter-xl text-on-surface shadow-2xl backdrop-blur-lg"
      >
        <header className="mb-gutter-lg flex items-start justify-between gap-gutter-md border-b border-outline pb-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              {scorecard ? (
                <Award className="h-5 w-5 text-success" />
              ) : (
                <ShieldCheck className="h-5 w-5 text-warning" />
              )}
              <h2 className="font-headline text-[18px] font-semibold text-on-surface">
                {scorecard
                  ? 'Final Interview Scorecard'
                  : 'Final Interview Scorecard · HITL Gate'}
              </h2>
              {!scorecard && (
                <span className="inline-flex items-center rounded-sm border border-warning/40 bg-warning-container px-gutter-sm py-gutter-xs font-mono text-[11px] font-medium text-on-warning-container">
                  HITL CHECKPOINT
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-on-surface-variant">
              {scorecard
                ? `Detected: ${scorecard.detectedComplexity} · Optimal: ${scorecard.optimalComplexity} · Tests: ${scorecard.passedCount}/${scorecard.totalCount} (${scorecard.executionTimeMs}ms)`
                : 'LangGraph execution paused at hitlGate · Mentor calibration required'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-outline bg-surface-container-high text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* HITL Review Form */}
        {interruptData && !scorecard && (
          <form onSubmit={handleApprove} className="space-y-gutter-lg">
            <div className="grid grid-cols-1 items-center gap-gutter-lg rounded-md border border-outline bg-surface-container-low p-gutter-lg sm:grid-cols-12">
              <div className="sm:col-span-4">
                <RadialScoreGauge score={overrideScore !== '' ? overrideScore : draftAverage} />
              </div>
              <div className="flex flex-col gap-gutter-md sm:col-span-8">
                <RubricBar
                  label="Correctness"
                  score={draftEval?.correctnessScore ?? 0}
                  barColor="bg-success"
                />
                <RubricBar
                  label="Time / Space Optimality"
                  score={draftEval?.optimalityScore ?? 0}
                  barColor="bg-primary-bright"
                />
                <RubricBar
                  label="Code Quality"
                  score={draftEval?.qualityScore ?? 0}
                  barColor="bg-success"
                />
                <RubricBar
                  label="Edge-Case Handling"
                  score={draftEval?.edgeCaseScore ?? 0}
                  barColor="bg-secondary"
                />
              </div>
            </div>

            <details className="group rounded-md border border-outline bg-surface-container-low">
              <summary className="flex cursor-pointer list-none items-center justify-between px-gutter-md py-gutter-sm hover:bg-surface-container-high/50">
                <span className="text-[12px] font-medium text-on-surface">
                  AI Rubric Summary (LangGraph Evaluator)
                </span>
                <ChevronDown className="h-4 w-4 text-on-surface-variant transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-outline px-gutter-md pb-gutter-md pt-gutter-xs text-[13px] text-on-surface-variant">
                {draftEval?.feedback}
              </div>
            </details>

            <div className="grid gap-gutter-md sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-on-surface-variant">
                  Override Overall Score (optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Leave blank for auto"
                  value={overrideScore}
                  onChange={(e) => setOverrideScore(e.target.value)}
                  className="mt-1 w-full rounded border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-on-surface-variant">
                  Proctor Override Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Clean hash map trade-off"
                  value={reviewerNotes}
                  onChange={(e) => setReviewerNotes(e.target.value)}
                  className="mt-1 w-full rounded border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm text-[13px] text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-gutter-md border-t border-outline pt-gutter-lg">
              <button
                type="submit"
                disabled={isSubmittingReview}
                className="inline-flex items-center justify-center gap-gutter-sm rounded border border-success/50 bg-gradient-to-r from-success-container to-primary px-gutter-lg py-gutter-sm text-[13px] font-medium text-on-primary transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isSubmittingReview ? 'Resuming Graph...' : 'Approve & Finalize Scorecard'}
                </span>
              </button>
            </footer>
          </form>
        )}

        {/* Final Scorecard View */}
        {scorecard && (
          <div className="space-y-gutter-lg">
            <div className="grid grid-cols-1 items-center gap-gutter-lg rounded-md border border-outline bg-surface-container-low p-gutter-lg sm:grid-cols-12">
              <div className="sm:col-span-4">
                <RadialScoreGauge score={scorecard.overallScore} />
              </div>
              <div className="flex flex-col gap-gutter-md sm:col-span-8">
                <RubricBar
                  label="Correctness"
                  score={scorecard.dimensions?.correctness ?? 0}
                  barColor="bg-success"
                />
                <RubricBar
                  label="Time / Space Optimality"
                  score={scorecard.dimensions?.optimality ?? 0}
                  barColor="bg-primary-bright"
                />
                <RubricBar
                  label="Code Quality"
                  score={scorecard.dimensions?.codeQuality ?? 0}
                  barColor="bg-success"
                />
                <RubricBar
                  label="Edge-Case Handling"
                  score={scorecard.dimensions?.edgeCaseHandling ?? 0}
                  barColor="bg-secondary"
                />
              </div>
            </div>

            <div className="rounded-md border border-outline bg-surface-container-low p-gutter-md text-[13px] text-on-surface-variant">
              <div className="font-medium text-on-surface">AI &amp; Mentor Feedback</div>
              <p className="mt-1">{scorecard.feedback}</p>
              {scorecard.reviewerApproval?.reviewerNotes && (
                <p className="mt-2 font-mono text-[12px] text-primary-bright">
                  Mentor Note: {scorecard.reviewerApproval.reviewerNotes}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
