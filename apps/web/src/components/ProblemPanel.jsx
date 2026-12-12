import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Database,
  FileCode2,
  Keyboard,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';

const INLINE_CODE_REGEX =
  /(`[^`]+`|\b(?:nums1|nums2|nums|target|grid|coins|amount|intervals|solve|O\([^)]+\)|-1|1s|0s)\b|\bm x n\b)/g;

const QUICK_START_PRESETS = [
  {
    id: 'sde1-arrays',
    role: 'sde-1',
    roleLabel: 'SDE-1',
    topic: 'arrays',
    difficulty: 'easy',
    title: 'Arrays & Hashing Warmup',
    subtitle: 'Single-pass lookup & edge cases'
  },
  {
    id: 'sde2-graphs',
    role: 'sde-2',
    roleLabel: 'SDE-2',
    topic: 'graphs',
    difficulty: 'medium',
    title: 'Graph Traversal (BFS/DFS)',
    subtitle: 'Connected components & space bounds'
  },
  {
    id: 'staff-dp',
    role: 'staff',
    roleLabel: 'Staff',
    topic: 'dynamic-programming',
    difficulty: 'hard',
    title: 'Dynamic Programming',
    subtitle: 'State compression & recurrence proofs'
  },
  {
    id: 'ml-intervals',
    role: 'ml-engineer',
    roleLabel: 'ML Eng',
    topic: 'intervals',
    difficulty: 'medium',
    title: 'Intervals & Scheduling',
    subtitle: 'Sweep-line sorting & streaming merge'
  }
];

/**
 * Formats problem statement text into prose with styled inline code chips.
 */
export function renderRichDescription(description = '') {
  if (!description) return null;
  const parts = description.split(INLINE_CODE_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;
    const isCodeToken =
      (part.startsWith('`') && part.endsWith('`')) ||
      /^(nums1|nums2|nums|target|grid|coins|amount|intervals|solve|O\([^)]+\)|-1|1s|0s|m x n)$/.test(
        part
      );
    if (isCodeToken) {
      const clean = part.startsWith('`') && part.endsWith('`') ? part.slice(1, -1) : part;
      return (
        <code
          key={idx}
          className="mx-0.5 rounded border border-outline bg-surface-container-high px-1.5 py-0.5 font-mono text-[12px] text-primary-bright"
        >
          {clean}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function ProblemPanel({
  problem,
  onQuickStart,
  isStarting = false,
  onCustomInputChange
}) {
  const publicTests = (problem?.testCases || []).filter((tc) => tc.isPublic !== false);
  const [activeTab, setActiveTab] = useState(0);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [customInput, setCustomInput] = useState('');

  useEffect(() => {
    setActiveTab(0);
    const initial = publicTests[0]?.input
      ? JSON.stringify(publicTests[0].input, null, 2)
      : '{\n  "nums": [2, 7, 11, 15],\n  "target": 9\n}';
    setCustomInput(initial);
    onCustomInputChange?.(null);
  }, [problem?.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopy = async (text, idx) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Clipboard unavailable in test/headless context
    }
  };

  return (
    <article className="flex flex-col gap-gutter-md rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-xl">
      {/* Problem Title & Badges */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <h1 className="font-headline text-[18px] font-semibold tracking-tight text-on-surface">
            {problem?.title || 'Autonomous Technical Interview Workspace'}
          </h1>
          {problem?.difficulty && (
            <span
              className={`rounded-sm border px-gutter-sm py-0.5 font-mono text-[11px] uppercase ${
                problem.difficulty === 'easy'
                  ? 'border-success/30 bg-success-container text-on-success-container'
                  : problem.difficulty === 'medium'
                    ? 'border-warning/30 bg-warning-container text-on-warning-container'
                    : 'border-error/30 bg-error-container text-on-error-container'
              }`}
            >
              {problem.difficulty}
            </span>
          )}
        </div>

        {problem?.topic && (
          <span className="rounded-sm border border-outline bg-surface-container-high px-gutter-sm py-0.5 font-mono text-[11px] text-on-surface-variant">
            {problem.topic}
          </span>
        )}
      </div>

      {/* Rich Problem Statement OR Pre-Session Developer Hero State */}
      {problem?.description ? (
        <p className="text-[13px] leading-relaxed text-on-surface-variant">
          {renderRichDescription(problem.description)}
        </p>
      ) : (
        <div className="space-y-gutter-md">
          <div className="rounded-md border border-primary/25 bg-gradient-to-br from-surface-container-low via-surface-container-low to-primary-container/30 p-gutter-md">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-on-surface">
              <Sparkles className="h-4 w-4 text-primary-bright" />
              <span>Launch an Adaptive Coding &amp; Architecture Interview</span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-on-surface-variant">
              Write solutions in Python 3, C++20, or Java 21, execute against hidden test suites,
              and receive real-time LangGraph follow-up probes and HITL rubric calibration.
            </p>

            {/* Architecture Status Badges */}
            <div className="mt-gutter-md flex flex-wrap gap-gutter-xs">
              <span className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-high px-2 py-0.5 font-mono text-[10px] text-on-surface-variant">
                <Database className="h-3 w-3 text-primary-bright" />
                Hybrid RAG (pgvector+RRF)
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-high px-2 py-0.5 font-mono text-[10px] text-on-surface-variant">
                <ShieldCheck className="h-3 w-3 text-success" />
                Sandbox Engine
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-high px-2 py-0.5 font-mono text-[10px] text-on-surface-variant">
                <Cpu className="h-3 w-3 text-secondary" />
                LangGraph SSE
              </span>
            </div>
          </div>

          {/* Role/Topic Quick-Start Preset Cards */}
          <div>
            <div className="mb-gutter-xs flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-on-surface-muted">
              <span>Quick-Start Interview Presets</span>
              <Rocket className="h-3.5 w-3.5 text-primary-bright" />
            </div>
            <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
              {QUICK_START_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isStarting}
                  onClick={() =>
                    onQuickStart?.({
                      role: preset.role,
                      topic: preset.topic,
                      difficulty: preset.difficulty
                    })
                  }
                  className="group flex flex-col items-start gap-1 rounded-md border border-outline bg-surface-container-low p-gutter-sm text-left transition-all duration-150 hover:border-primary/50 hover:bg-surface-container-high/70 disabled:opacity-50"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase text-primary-bright">
                      {preset.roleLabel} · {preset.topic}
                    </span>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                        preset.difficulty === 'easy'
                          ? 'bg-success-container text-on-success-container'
                          : preset.difficulty === 'medium'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {preset.difficulty}
                    </span>
                  </div>
                  <div className="text-[12px] font-medium text-on-surface group-hover:text-white">
                    {preset.title}
                  </div>
                  <div className="text-[11px] text-on-surface-muted">{preset.subtitle}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Keyboard Shortcut Hints */}
          <div className="flex flex-wrap items-center gap-gutter-md rounded border border-outline bg-surface-container-low/80 px-gutter-md py-gutter-xs font-mono text-[11px] text-on-surface-variant">
            <span className="inline-flex items-center gap-1 text-on-surface">
              <Keyboard className="h-3.5 w-3.5 text-primary-bright" />
              Shortcuts:
            </span>
            <span>
              <kbd className="rounded border border-outline-variant bg-surface-container-high px-1.5 py-0.5 text-[10px] text-on-surface">
                Ctrl+Enter
              </kbd>{' '}
              Run &amp; Submit
            </span>
            <span>
              <kbd className="rounded border border-outline-variant bg-surface-container-high px-1.5 py-0.5 text-[10px] text-on-surface">
                Ctrl+Shift+R
              </kbd>{' '}
              Reset Code
            </span>
          </div>
        </div>
      )}

      {/* Structured Constraint Pills */}
      {problem?.constraints?.length > 0 && (
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted">
            <SlidersHorizontal className="h-3 w-3" />
            Constraints:
          </span>
          {problem.constraints.map((constraint, idx) => (
            <span
              key={idx}
              className="rounded border border-primary/30 bg-primary-container/50 px-gutter-sm py-0.5 font-mono text-[11px] text-on-primary-container"
            >
              {constraint}
            </span>
          ))}
        </div>
      )}

      {/* Interactive Example 1 / Example 2 / Custom Input Tabs */}
      {problem && (
        <div className="flex flex-col gap-gutter-sm">
          <div
            className="flex flex-wrap items-center gap-gutter-xs border-b border-outline pb-gutter-xs"
            role="tablist"
            aria-label="Problem test examples"
          >
            {publicTests.map((_, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={activeTab === idx}
                onClick={() => setActiveTab(idx)}
                className={`rounded-sm px-gutter-sm py-1 font-mono text-[11px] transition-colors ${
                  activeTab === idx
                    ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Example {idx + 1}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'custom'}
              onClick={() => setActiveTab('custom')}
              className={`inline-flex items-center gap-1 rounded-sm px-gutter-sm py-1 font-mono text-[11px] transition-colors ${
                activeTab === 'custom'
                  ? 'border border-secondary/40 bg-secondary-container/60 text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <FileCode2 className="h-3 w-3" />
              Custom Input
            </button>
          </div>

          {activeTab === 'custom' ? (
            <div className="flex flex-col gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-on-surface-variant">
                  Custom JSON Input Payload
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(customInput, 'custom')}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-variant hover:text-on-surface"
                >
                  {copiedIdx === 'custom' ? (
                    <Check className="h-3 w-3 text-success" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedIdx === 'custom' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <textarea
                aria-label="Custom Input JSON"
                rows={3}
                value={customInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomInput(val);
                  try {
                    onCustomInputChange?.(val.trim() ? JSON.parse(val) : null);
                  } catch {
                    // Wait until valid JSON before attaching to sample test run
                  }
                }}
                className="w-full rounded border border-outline bg-surface p-gutter-sm font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
          ) : (
            publicTests[activeTab] && (
              <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
                <div className="rounded-md border border-outline bg-surface-container-low p-gutter-sm font-mono text-[11px]">
                  <div className="flex items-center justify-between text-on-surface-variant">
                    <span>Input</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(JSON.stringify(publicTests[activeTab].input), activeTab)
                      }
                      aria-label="Copy example input"
                      className="inline-flex items-center gap-1 hover:text-on-surface"
                    >
                      {copiedIdx === activeTab ? (
                        <Check className="h-3 w-3 text-success" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                  <pre className="mt-1 overflow-x-auto text-on-surface">
                    {JSON.stringify(publicTests[activeTab].input)}
                  </pre>
                </div>
                <div className="rounded-md border border-outline bg-surface-container-low p-gutter-sm font-mono text-[11px]">
                  <div className="text-on-surface-variant">Expected Output</div>
                  <pre className="mt-1 overflow-x-auto text-success">
                    {JSON.stringify(publicTests[activeTab].expected)}
                  </pre>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </article>
  );
}
