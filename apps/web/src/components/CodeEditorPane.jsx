import React, { useEffect, useCallback, useState, useRef } from 'react';
import Editor from '@monaco-editor/react';
import {
  Play,
  RotateCcw,
  Terminal,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  GripHorizontal,
  AlertTriangle,
  FlaskConical,
  Copy,
  Check,
  Wand2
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
  onRunSample,
  isRunningSample = false,
  onSubmit,
  isSubmitting,
  isEvaluating,
  sessionStatus,
  testResults,
  events = []
}) {
  const [activeConsoleTab, setActiveConsoleTab] = useState('results');
  const [isDrawerCollapsed, setIsDrawerCollapsed] = useState(false);
  const [drawerHeight, setDrawerHeight] = useState(220);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const dragStartRef = useRef(null);

  const handleCopyTemplate = async () => {
    const starter = problem?.starterCode?.[language] || code || '';
    try {
      await navigator.clipboard?.writeText(starter);
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 1500);
    } catch {
      // Clipboard unavailable in headless/test context
    }
  };

  const handleFormatCode = () => {
    const formatted = (code || '')
      .replace(/\t/g, '    ')
      .split('\n')
      .map((line) => line.replace(/\s+$/g, ''))
      .join('\n')
      .trimEnd()
      .concat('\n');
    onCodeChange(formatted);
  };

  const handleKeyDown = useCallback(
    (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!isSubmitting && !isEvaluating && sessionStatus === 'ACTIVE' && problem) {
          onSubmit();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onResetCode?.();
      }
    },
    [isSubmitting, isEvaluating, sessionStatus, problem, onSubmit, onResetCode]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleResizeStart = (e) => {
    e.preventDefault();
    dragStartRef.current = { y: e.clientY, height: drawerHeight };

    const onMouseMove = (moveEvent) => {
      if (!dragStartRef.current) return;
      const delta = dragStartRef.current.y - moveEvent.clientY;
      const nextHeight = Math.min(420, Math.max(130, dragStartRef.current.height + delta));
      setDrawerHeight(nextHeight);
      if (isDrawerCollapsed) setIsDrawerCollapsed(false);
    };

    const onMouseUp = () => {
      dragStartRef.current = null;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const busy = isSubmitting || isEvaluating || isRunningSample;
  const hasDiagnostics = Boolean(testResults?.stderr || testResults?.compilerError);

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-pane border border-outline/80 bg-surface-container/75 shadow-[0_8px_32px_rgba(0,0,0,0.35)] backdrop-blur-xl">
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

        <div className="flex flex-wrap items-center gap-gutter-xs">
          <button
            type="button"
            onClick={handleCopyTemplate}
            aria-label="Copy Starter Template"
            className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs text-[11px] font-medium text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
          >
            {copiedTemplate ? (
              <Check className="h-3.5 w-3.5 text-success" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedTemplate ? 'Copied' : 'Copy Template'}</span>
          </button>

          <button
            type="button"
            onClick={handleFormatCode}
            aria-label="Format Code"
            className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs text-[11px] font-medium text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Format Code</span>
          </button>

          {onResetCode && (
            <button
              type="button"
              onClick={onResetCode}
              aria-label="Reset starter code"
              className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs text-[11px] font-medium text-on-surface-variant transition-colors duration-150 hover:border-outline-variant hover:text-on-surface"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}

          {onRunSample && (
            <button
              type="button"
              onClick={onRunSample}
              disabled={busy || !problem}
              className="inline-flex items-center gap-1.5 rounded border border-outline-variant bg-surface-container-high px-gutter-md py-gutter-xs text-[12px] font-medium text-on-surface transition-colors hover:bg-surface-container-highest disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isRunningSample ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-bright" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5 text-primary-bright" />
              )}
              <span>{isRunningSample ? 'Running...' : 'Run Sample Tests'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSubmit}
            disabled={busy || !problem || sessionStatus !== 'ACTIVE'}
            className="inline-flex items-center justify-center gap-gutter-xs rounded border border-on-primary/20 bg-gradient-to-r from-primary to-primary-bright px-gutter-lg py-gutter-xs text-[13px] font-medium text-on-primary shadow-sm transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting || isEvaluating ? (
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
      <div className="relative flex-1 min-h-[300px] bg-surface-container-low">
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

      {/* Resizable Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize execution console"
        onMouseDown={handleResizeStart}
        className="flex h-2.5 cursor-row-resize items-center justify-center border-y border-outline bg-surface-container-high/70 text-on-surface-muted hover:bg-surface-container-highest hover:text-on-surface"
      >
        <GripHorizontal className="h-3 w-3" />
      </div>

      {/* Collapsible / Resizable Bottom Execution Console */}
      <div
        className="flex flex-col bg-surface-container/95"
        style={{ height: isDrawerCollapsed ? '44px' : `${drawerHeight}px` }}
      >
        {/* Console Header & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline px-gutter-lg py-gutter-xs">
          <div className="flex items-center gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs" role="tablist" aria-label="Execution console tabs">
              <button
                type="button"
                role="tab"
                aria-selected={activeConsoleTab === 'results'}
                onClick={() => {
                  setActiveConsoleTab('results');
                  if (isDrawerCollapsed) setIsDrawerCollapsed(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-sm px-gutter-sm py-1 font-mono text-[11px] transition-colors ${
                  activeConsoleTab === 'results'
                    ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <CheckCircle2 className="h-3 w-3 text-success" />
                <span>Test Case Results</span>
                {testResults && (
                  <span
                    className={`rounded-sm px-1 font-mono text-[10px] tabular-nums ${
                      testResults.passedCount === testResults.totalCount
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-error-container text-on-error-container'
                    }`}
                  >
                    {testResults.passedCount}/{testResults.totalCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeConsoleTab === 'logs'}
                onClick={() => {
                  setActiveConsoleTab('logs');
                  if (isDrawerCollapsed) setIsDrawerCollapsed(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-sm px-gutter-sm py-1 font-mono text-[11px] transition-colors ${
                  activeConsoleTab === 'logs'
                    ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Terminal className="h-3 w-3 text-primary-bright" />
                <span>Execution Logs</span>
                {hasDiagnostics && (
                  <span className="h-1.5 w-1.5 rounded-full bg-error" aria-hidden="true" />
                )}
              </button>
            </div>

            {testResults && (
              <span
                className={`hidden font-mono text-[11px] font-medium sm:inline ${
                  testResults.passedCount === testResults.totalCount ? 'text-success' : 'text-error'
                }`}
              >
                {testResults.passedCount === testResults.totalCount ? '✓ ACCEPTED' : '✕ FAILED'} ·{' '}
                {testResults.passedCount}/{testResults.totalCount} Test Cases Passed
              </span>
            )}
          </div>

          <div className="flex items-center gap-gutter-xs">
            <span className="rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-0.5 font-mono text-[10px] tabular-nums text-on-surface-variant">
              {testResults ? `${testResults.executionTimeMs}ms` : '5000ms Cap'}
            </span>
            <span className="hidden rounded-sm border border-outline bg-surface-container-low px-gutter-sm py-0.5 font-mono text-[10px] text-on-surface-variant sm:inline">
              {testResults?.sandboxMode === 'process' ? 'Isolated TempDir' : 'Docker Sandbox'}
            </span>
            <button
              type="button"
              onClick={() => setIsDrawerCollapsed((prev) => !prev)}
              aria-label="Toggle execution console"
              className="rounded border border-outline bg-surface-container-low p-1 text-on-surface-variant hover:text-on-surface"
            >
              {isDrawerCollapsed ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Console Body */}
        {!isDrawerCollapsed && (
          <div className="flex-1 overflow-y-auto p-gutter-md">
            {activeConsoleTab === 'results' ? (
              testResults?.results?.length > 0 ? (
                <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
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
              ) : busy ? (
                <div className="flex h-full items-center justify-center gap-2 font-mono text-[12px] text-secondary">
                  <Sparkles className="h-4 w-4 animate-pulse" />
                  <span>Executing submission in isolated sandbox...</span>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center font-mono text-[12px] text-on-surface-muted">
                  Run your solution to inspect per-test pass/fail diffs and execution timings.
                </div>
              )
            ) : (
              <div className="space-y-gutter-sm font-mono text-[11px]">
                {testResults?.compilerError && (
                  <div className="rounded border border-error/40 bg-error-container/40 p-gutter-sm text-on-error-container">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>
                        Compiler Diagnostic ({testResults.compilerError.language}
                        {testResults.compilerError.line ? ` · Line ${testResults.compilerError.line}` : ''}
                        {testResults.compilerError.column ? `:${testResults.compilerError.column}` : ''})
                      </span>
                    </div>
                    <p className="mt-1">{testResults.compilerError.message}</p>
                  </div>
                )}

                {testResults?.stdout && (
                  <div className="rounded border border-outline bg-surface-container-low p-gutter-sm">
                    <div className="text-[10px] uppercase text-on-surface-muted">stdout</div>
                    <pre className="mt-1 whitespace-pre-wrap text-on-surface">{testResults.stdout}</pre>
                  </div>
                )}

                {testResults?.stderr && (
                  <div className="rounded border border-error/30 bg-error-container/30 p-gutter-sm">
                    <div className="text-[10px] uppercase text-error">stderr</div>
                    <pre className="mt-1 whitespace-pre-wrap text-on-error-container">
                      {testResults.stderr}
                    </pre>
                  </div>
                )}

                <div className="rounded border border-outline bg-surface-container-low p-gutter-sm">
                  <div className="text-[10px] uppercase text-on-surface-muted">
                    Telemetry Stream ({events.length} events)
                  </div>
                  <div className="mt-1 space-y-0.5 text-on-surface-variant">
                    {events.length === 0 ? (
                      <div>No execution events recorded yet.</div>
                    ) : (
                      events.slice(-10).map((ev, i) => (
                        <div key={i} className="truncate">
                          <span className="text-primary-bright">[{ev.type}]</span>{' '}
                          <span>{ev.node || ev.status || ev.message || ''}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
