import React, { useEffect, useCallback } from 'react';
import Editor from '@monaco-editor/react';
import {
  Play,
  RotateCcw,
  Terminal,
  CheckCircle2,
  XCircle,
  ChevronDown,
  Loader2,
  Sparkles
} from 'lucide-react';

const LANGUAGE_PILLS = [
  { id: 'python', label: 'Python 3.12' },
  { id: 'cpp', label: 'C++20' },
  { id: 'java', label: 'Java 21' }
];

const MONACO_LANGUAGES = {
  python: 'python',
  cpp: 'cpp',
  java: 'java'
};

export function CodeEditorPane({
  problem,
  language,
  onLanguageChange,
  code,
  onCodeChange,
  onResetCode,
  onSubmit,
  isSubmitting,
  isEvaluating,
  sessionStatus,
  testResults
}) {
  const handleKeyDown = useCallback(
    (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!isSubmitting && !isEvaluating && sessionStatus === 'ACTIVE' && problem) {
          onSubmit();
        }
      }
    },
    [isSubmitting, isEvaluating, sessionStatus, problem, onSubmit]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const busy = isSubmitting || isEvaluating;

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-pane border border-outline bg-surface-container/80 backdrop-blur-lg">
      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-outline bg-surface-container/90 px-gutter-lg py-gutter-md">
        <div
          className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-0.5"
          role="group"
          aria-label="Programming Language"
        >
          {LANGUAGE_PILLS.map((pill) => {
            const active = language === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => onLanguageChange(pill.id)}
                className={`rounded-sm px-gutter-md py-gutter-xs font-mono text-[11px] font-medium transition-colors duration-150 ${
                  active
                    ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-gutter-sm">
          {onResetCode && (
            <button
              type="button"
              onClick={onResetCode}
              aria-label="Reset starter code"
              className="inline-flex items-center gap-gutter-xs rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs text-[12px] font-medium text-on-surface-variant transition-colors duration-150 hover:border-outline-variant hover:text-on-surface"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSubmit}
            disabled={busy || !problem || sessionStatus !== 'ACTIVE'}
            className="inline-flex items-center justify-center gap-gutter-xs rounded border border-on-primary/20 bg-gradient-to-r from-primary to-primary-bright px-gutter-lg py-gutter-xs text-[13px] font-medium text-on-primary shadow-sm transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{isSubmitting ? 'Queueing...' : 'Running Sandbox...'}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Run &amp; Submit</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Monaco Editor Surface (#0B101E) */}
      <div className="relative flex-1 min-h-[360px] border-b border-outline bg-surface-container-low">
        <Editor
          height="100%"
          language={MONACO_LANGUAGES[language] || 'python'}
          theme="vs-dark"
          value={code}
          onChange={(val) => onCodeChange(val ?? '')}
          options={{
            minimap: { enabled: true },
            fontSize: 13,
            fontFamily: '"JetBrains Mono", Fira Code, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            padding: { top: 12 }
          }}
        />
      </div>

      {/* Bottom Drawer: Isolated Sandbox Telemetry & Readable Test Cards */}
      <div className="flex flex-col gap-gutter-md bg-surface-container/90 p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <Terminal className="h-4 w-4 text-primary-bright" />
            {testResults ? (
              <span
                className={`font-mono text-[12px] font-medium ${
                  testResults.passedCount === testResults.totalCount ? 'text-success' : 'text-error'
                }`}
              >
                {testResults.passedCount === testResults.totalCount ? '✓ ACCEPTED' : '✕ FAILED'} ·{' '}
                {testResults.passedCount}/{testResults.totalCount} Test Cases Passed
              </span>
            ) : busy ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-secondary">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                Executing submission in isolated sandbox...
              </span>
            ) : (
              <span className="font-mono text-[12px] text-on-surface-variant">
                Isolated Sandbox Console · Press Ctrl+Enter to submit
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] tabular-nums text-on-surface">
              {testResults ? `${testResults.executionTimeMs}ms Runtime` : '5000ms Timeout'}
            </span>
            <span className="rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] tabular-nums text-on-surface-variant">
              256 MB Cap
            </span>
            <span className="rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface-variant">
              Isolated Runner
            </span>
          </div>
        </div>

        {/* Readable Test-Case Cards */}
        {testResults?.results?.length > 0 && (
          <div className="grid max-h-48 grid-cols-1 gap-gutter-sm overflow-y-auto sm:grid-cols-2">
            {testResults.results.map((tc, idx) => (
              <details
                key={idx}
                open={!tc.passed}
                className={`group rounded-md border ${
                  tc.passed
                    ? 'border-success/25 bg-surface-container-low'
                    : 'border-error/40 bg-error-container/20'
                }`}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between px-gutter-md py-gutter-sm transition-colors duration-150 hover:bg-surface-container-high/50">
                  <div className="flex items-center gap-gutter-sm">
                    {tc.passed ? (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-success-container px-1.5 py-0.5 font-mono text-[10px] font-medium text-on-success-container">
                        <CheckCircle2 className="h-3 w-3" />
                        PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-error-container px-1.5 py-0.5 font-mono text-[10px] font-medium text-on-error-container">
                        <XCircle className="h-3 w-3" />
                        {tc.status || 'FAIL'}
                      </span>
                    )}
                    <span className="font-mono text-[12px] text-on-surface">
                      Case {tc.index !== undefined ? tc.index + 1 : idx + 1}
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-sm">
                    {tc.durationMs !== undefined && (
                      <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                        {tc.durationMs}ms
                      </span>
                    )}
                    <ChevronDown className="h-3.5 w-3.5 text-on-surface-variant transition-transform group-open:rotate-180" />
                  </div>
                </summary>
                <div className="space-y-1 border-t border-outline px-gutter-md pb-gutter-sm pt-gutter-xs font-mono text-[11px]">
                  {tc.error ? (
                    <div className="text-on-error-container">Runtime Error: {tc.error}</div>
                  ) : (
                    <>
                      <div className="text-success">
                        Expected: {JSON.stringify(tc.diff?.expected ?? tc.expected)}
                      </div>
                      <div className={tc.passed ? 'text-on-surface-variant' : 'text-error'}>
                        Actual: {JSON.stringify(tc.diff?.actual ?? tc.actual)}
                      </div>
                    </>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}

        {testResults?.stderr && (
          <pre className="max-h-24 overflow-auto rounded border border-error/30 bg-error-container/50 p-gutter-sm font-mono text-[11px] text-on-error-container">
            {testResults.stderr}
          </pre>
        )}
      </div>
    </section>
  );
}
