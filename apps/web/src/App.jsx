import React, { useState, useEffect } from 'react';
import { Award, ChevronRight, Lock, PlusCircle, ShieldCheck } from 'lucide-react';
import { CodeEditorPane } from './components/CodeEditorPane.jsx';
import { AgentTraceTimeline } from './components/AgentTraceTimeline.jsx';
import { ScorecardModal } from './components/ScorecardModal.jsx';
import { AnalyticsArchiveView } from './components/AnalyticsArchiveView.jsx';
import { useInterviewStream } from './hooks/useInterviewStream.js';

const API_BASE = import.meta.env.VITE_API_URL || '';

const TOPICS = ['arrays', 'graphs', 'dynamic-programming', 'intervals'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const OFFLINE_API_MESSAGE = 'Backend API offline — ensure api, postgres, and redis are running';

async function parseApiResponse(res, fallbackMessage) {
  const text = await res.text();
  if (res.status === 502 || res.status === 504 || !text.trim()) {
    throw new Error(OFFLINE_API_MESSAGE);
  }

  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(!res.ok ? OFFLINE_API_MESSAGE : fallbackMessage);
  }

  if (!res.ok) {
    throw new Error(data.error || fallbackMessage);
  }
  return data;
}

export default function App() {
  const [topic, setTopic] = useState('arrays');
  const [difficulty, setDifficulty] = useState('medium');
  const [language, setLanguage] = useState('python');
  const [sessionId, setSessionId] = useState(null);
  const [token, setToken] = useState(null);
  const [sessionStatus, setSessionStatus] = useState('ACTIVE');
  const [problem, setProblem] = useState(null);
  const [code, setCode] = useState('# Start an interview session to load your problem\n');
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeView, setActiveView] = useState('workspace');
  const [archivedScorecard, setArchivedScorecard] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);

  const {
    connectionStatus,
    events,
    nodeStates,
    testResults,
    followUp,
    interruptData,
    scorecard,
    resetStream
  } = useInterviewStream({ sessionId, token, apiBase: API_BASE });

  useEffect(() => {
    if (interruptData) {
      setSessionStatus('AWAITING_REVIEW');
      setIsModalOpen(true);
    }
  }, [interruptData]);

  useEffect(() => {
    if (scorecard) {
      setSessionStatus('COMPLETED');
      setIsModalOpen(true);
    }
  }, [scorecard]);

  const handleStartSession = async () => {
    setErrorBanner(null);
    setIsStarting(true);
    resetStream();
    try {
      const res = await fetch(`${API_BASE}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, difficulty, language })
      });
      const data = await parseApiResponse(res, 'Failed to initialize session');

      setSessionId(data.sessionId);
      setToken(data.token);
      setSessionStatus(data.status || 'ACTIVE');
      setProblem(data.problem);
      setCode(data.problem?.starterCode?.[language] || '');
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setIsStarting(false);
    }
  };

  const handleLanguageChange = (nextLang) => {
    setLanguage(nextLang);
    if (problem?.starterCode?.[nextLang]) {
      setCode(problem.starterCode[nextLang]);
    }
  };

  const handleResetCode = () => {
    if (problem?.starterCode?.[language]) {
      setCode(problem.starterCode[language]);
    }
  };

  const handleSubmitCode = async () => {
    if (!sessionId || !token) return;
    setErrorBanner(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ language, code })
      });
      await parseApiResponse(res, 'Code submission failed');
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitReview = async (reviewPayload) => {
    if (!sessionId || !token) return;
    setErrorBanner(null);
    setIsSubmittingReview(true);
    try {
      const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(reviewPayload)
      });
      await parseApiResponse(res, 'Review submission failed');
      setIsModalOpen(false);
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const publicTests = (problem?.testCases || []).filter((tc) => tc.isPublic !== false);

  return (
    <div className="ambient-mesh flex min-h-screen flex-col gap-gutter-md bg-surface p-gutter-md text-on-surface">
      {/* 1. Floating Glass Top Command Bar (56px height) */}
      <header className="z-20 flex min-h-[56px] w-full flex-wrap items-center justify-between gap-gutter-md rounded-pane border border-outline bg-surface-container/80 px-gutter-lg py-gutter-sm backdrop-blur-lg">
        {/* Left: Neural-Node Logo + Session Breadcrumb */}
        <div className="flex items-center gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-gradient-to-br from-primary to-secondary text-on-primary shadow-sm">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="6" cy="6" r="2.5" fill="currentColor" />
                <circle cx="18" cy="6" r="2.5" fill="currentColor" />
                <circle cx="12" cy="18" r="2.5" fill="currentColor" />
                <path
                  d="M8.2 7.2L15.8 7.2M7.3 8.2L10.8 15.8M16.7 8.2L13.2 15.8"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="font-headline text-[15px] font-semibold tracking-tight text-on-surface">
              MockHire AI
            </span>
          </div>

          <span className="inline-flex items-center gap-gutter-xs rounded-sm border border-outline bg-surface-container-high px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface-variant">
            {sessionId ? `Session #${sessionId.slice(0, 8)}` : 'Ready · SDE Track'}
          </span>

          <nav
            aria-label="Primary workspace navigation"
            className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-0.5"
          >
            <button
              type="button"
              onClick={() => setActiveView('workspace')}
              className={`rounded-sm px-gutter-md py-gutter-xs text-[12px] font-medium transition-colors ${
                activeView === 'workspace'
                  ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Live Workspace
            </button>
            <button
              type="button"
              onClick={() => setActiveView('archive')}
              className={`rounded-sm px-gutter-md py-gutter-xs text-[12px] font-medium transition-colors ${
                activeView === 'archive'
                  ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Session Archive
            </button>
          </nav>
        </div>

        {/* Center: Adaptive Difficulty Progression Pill */}
        <nav aria-label="Adaptive difficulty progression" className="hidden items-center gap-gutter-md md:flex">
          <div className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low px-gutter-xs py-gutter-xs">
            {DIFFICULTIES.map((level, idx) => {
              const isCurrent = difficulty === level;
              const isUnlocked = DIFFICULTIES.indexOf(difficulty) > idx;
              return (
                <React.Fragment key={level}>
                  {idx > 0 && <ChevronRight className="h-3 w-3 text-on-surface-variant" />}
                  <span
                    className={`inline-flex items-center gap-1 rounded-sm px-gutter-sm py-gutter-xs font-mono text-[11px] uppercase ${
                      isCurrent
                        ? 'indigo-pill-glow bg-primary text-on-primary'
                        : isUnlocked
                          ? 'text-success'
                          : 'text-on-surface-variant'
                    }`}
                  >
                    <span>
                      {level}
                      {isCurrent ? ' · ACTIVE' : isUnlocked ? ' ✓' : ''}
                    </span>
                    {!isCurrent && !isUnlocked && <Lock className="h-3 w-3" />}
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        </nav>

        {/* Right: Controls, SSE Status & HITL Modal Trigger */}
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            aria-label="Topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
          >
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleStartSession}
            disabled={isStarting}
            className="inline-flex items-center gap-gutter-xs rounded bg-primary px-gutter-md py-gutter-xs text-[12px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-bright disabled:opacity-50"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>{isStarting ? 'Starting...' : sessionId ? 'New Session' : 'Start Interview'}</span>
          </button>

          {(interruptData || scorecard) && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-gutter-xs rounded border border-outline-variant bg-surface-container-high px-gutter-md py-gutter-xs text-[12px] font-medium text-on-surface transition-colors duration-150 hover:bg-surface-container-highest"
            >
              {scorecard ? <Award className="h-3.5 w-3.5 text-success" /> : <ShieldCheck className="h-3.5 w-3.5 text-warning" />}
              <span>{scorecard ? 'View Scorecard' : 'Review HITL Gate'}</span>
            </button>
          )}
        </div>
      </header>

      {errorBanner && (
        <div className="rounded-md border border-error/40 bg-error-container/70 px-gutter-lg py-gutter-sm text-center font-mono text-[12px] text-on-error-container">
          {errorBanner}
        </div>
      )}

      {/* 2. Main Content: Live Workspace or Session Archive */}
      {activeView === 'archive' ? (
        <main className="flex flex-1 flex-col">
          <AnalyticsArchiveView
            apiBase={API_BASE}
            token={token}
            onSelectSession={(session) => {
              setArchivedScorecard(session.scorecard);
              setIsModalOpen(true);
            }}
          />
        </main>
      ) : (
        <main className="grid flex-1 grid-cols-1 gap-gutter-md lg:grid-cols-12">
          {/* Left Pane (42%): Problem Spec + LangGraph Live Execution Trace */}
          <section className="flex flex-col gap-gutter-md lg:col-span-5">
            {/* Upper Card: Problem Spec */}
            <article className="flex flex-col gap-gutter-md rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <h1 className="font-headline text-[18px] font-semibold text-on-surface">
                    {problem?.title || 'Select a topic & start interview'}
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

              {problem?.description ? (
                <p className="text-[13px] leading-relaxed text-on-surface-variant">
                  {problem.description}
                </p>
              ) : (
                <p className="text-[13px] text-on-surface-muted">
                  Click <strong>Start Interview</strong> in the command bar above to retrieve a DSA
                  challenge via Hybrid RAG and connect the live LangGraph SSE stream.
                </p>
              )}

              {problem?.constraints?.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded border border-primary/30 bg-primary-container/60 px-gutter-md py-gutter-sm">
                  <span className="font-mono text-[11px] text-on-primary-container">
                    Constraints: {problem.constraints.join(' · ')}
                  </span>
                </div>
              )}

              {publicTests.length > 0 && (
                <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
                  {publicTests.map((tc, idx) => (
                    <div
                      key={idx}
                      className="rounded-md border border-outline bg-surface-container-low p-gutter-sm font-mono text-[11px]"
                    >
                      <div className="text-on-surface-variant">Example {idx + 1}</div>
                      <div className="mt-1 truncate text-on-surface">
                        In: {JSON.stringify(tc.input)}
                      </div>
                      <div className="truncate text-success">
                        Out: {JSON.stringify(tc.expected)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Lower Card: LangGraph Live Execution Trace */}
            <div className="flex-1 min-h-[380px]">
              <AgentTraceTimeline
                connectionStatus={connectionStatus}
                nodeStates={nodeStates}
                testResults={testResults}
                followUp={followUp}
                events={events}
              />
            </div>
          </section>

          {/* Right Pane (58%): Monaco IDE & Zero-Trust Sandbox Console */}
          <div className="lg:col-span-7 min-h-[640px]">
            <CodeEditorPane
              problem={problem}
              language={language}
              onLanguageChange={handleLanguageChange}
              code={code}
              onCodeChange={setCode}
              onResetCode={handleResetCode}
              onSubmit={handleSubmitCode}
              isSubmitting={isSubmitting}
              sessionStatus={sessionStatus}
              testResults={testResults}
            />
          </div>
        </main>
      )}

      <ScorecardModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setArchivedScorecard(null);
        }}
        interruptData={archivedScorecard ? null : interruptData}
        scorecard={archivedScorecard || scorecard}
        onSubmitReview={handleSubmitReview}
        isSubmittingReview={isSubmittingReview}
      />
    </div>
  );
}
