import React, { useEffect, useCallback } from 'react';
import Editor from '@monaco-editor/react';
import { Play, RotateCcw, Terminal, CheckCircle2, XCircle, ChevronDown } from 'lucide-react';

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
  sessionStatus,
  testResults
}) {
  const handleKeyDown = useCallback(
    (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!isSubmitting && sessionStatus === 'ACTIVE' && problem) {
          onSubmit();
        }
      }
    },
    [isSubmitting, sessionStatus, problem, onSubmit]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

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
              disabled={!problem}
              aria-label="Reset starter code"
              className="inline-flex items-center gap-gutter-xs rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs text-[12px] font-medium text-on-surface-variant transition-colors duration-150 hover:border-outline-variant hover:text-on-surface disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || !problem || sessionStatus !== 'ACTIVE'}
            className="inline-flex items-center justify-center gap-gutter-xs rounded border border-on-primary/20 bg-gradient-to-r from-primary to-primary-bright px-gutter-lg py-gutter-xs text-[13px] font-medium text-on-primary shadow-sm transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isSubmitting ? 'Evaluating...' : 'Run & Submit'}</span>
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

      {/* Bottom Drawer: Isolated Docker Sandbox Telemetry */}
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
            ) : (
              <span className="font-mono text-[12px] text-on-surface-variant">
                Isolated Sandbox Console · Ctrl+Enter to submit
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
              0.5 vCPU
            </span>
            <span className="rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface-variant">
              UID 1000 · Net None
            </span>
          </div>
        </div>

        {/* Expandable Test-Case Rows */}
        {testResults?.results?.length > 0 && (
          <div className="flex max-h-40 flex-col gap-gutter-xs overflow-y-auto">
            {testResults.results.map((tc, idx) => (
              <details
                key={idx}
                className="group rounded border border-outline bg-surface-container-low"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between px-gutter-md py-gutter-sm transition-colors duration-150 hover:bg-surface-container-high/50">
                  <div className="flex items-center gap-gutter-md">
                    {tc.passed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-success">
                        <CheckCircle2 className="h-3 w-3" />
                        PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-error">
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
                <div className="border-t border-outline px-gutter-md pb-gutter-sm pt-gutter-xs font-mono text-[11px] text-on-surface-variant">
                  {tc.error ? (
                    <span className="text-error">Error: {tc.error}</span>
                  ) : (
                    <span>
                      Expected: {JSON.stringify(tc.expected)} | Actual: {JSON.stringify(tc.actual)}
                    </span>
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
