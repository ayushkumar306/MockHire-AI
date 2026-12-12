import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  PlusCircle,
  ShieldCheck,
  User,
  Wifi,
  X
} from 'lucide-react';
import { CodeEditorPane } from './components/CodeEditorPane.jsx';
import { AgentTraceTimeline } from './components/AgentTraceTimeline.jsx';
import { ScorecardModal } from './components/ScorecardModal.jsx';
import { AnalyticsArchiveView } from './components/AnalyticsArchiveView.jsx';
import { AuthLandingPage, AuthModal } from './components/AuthModal.jsx';
import { ProblemPanel } from './components/ProblemPanel.jsx';
import { useInterviewStream } from './hooks/useInterviewStream.js';
import { buildApiUrl, getApiBaseUrl } from './config/api.js';

const API_BASE = getApiBaseUrl();
const AUTH_STORAGE_KEY = 'mockhire_auth';
const GUEST_STORAGE_KEY = 'mockhire_guest';

const ROLES = [
  { id: 'sde-1', label: 'SDE-1' },
  { id: 'sde-2', label: 'SDE-2' },
  { id: 'staff', label: 'Staff Engineer' },
  { id: 'ml-engineer', label: 'ML Engineer' }
];

function mapTargetRoleToId(targetRole) {
  if (!targetRole) return null;
  const normalized = String(targetRole).toLowerCase().trim();
  const match = ROLES.find(
    (r) => r.id === normalized || r.label.toLowerCase() === normalized
  );
  return match ? match.id : null;
}

function loadStoredAuth() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.user) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function loadStoredGuest() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(GUEST_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getInitials(name) {
  if (!name) return 'C';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
const TOPICS = ['arrays', 'graphs', 'dynamic-programming', 'intervals'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

const DEFAULT_STARTER_TEMPLATES = {
  python: `def solve(nums: list[int], target: int) -> list[int]:
    # Write your solution inside solve(...)
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
    return []
`,
  cpp: `#include <vector>
#include <unordered_map>
using namespace std;

vector<int> solve(vector<int>& nums, int target) {
    unordered_map<int, int> seen;
    for (int i = 0; i < (int)nums.size(); ++i) {
        int need = target - nums[i];
        if (seen.count(need)) return {seen[need], i};
        seen[nums[i]] = i;
    }
    return {};
}
`,
  java: `import java.util.*;

class Solution {
    public int[] solve(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) return new int[]{seen.get(need), i};
            seen.put(nums[i], i);
        }
        return new int[]{};
    }
}
`
};

const OFFLINE_API_MESSAGE = 'Backend API offline — ensure api, postgres, and redis are running';

function formatElapsedTime(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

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

function deriveLiveStatus({ sessionId, sessionStatus, isSubmitting, nodeStates }) {
  if (!sessionId) return { label: 'READY', tone: 'neutral' };
  if (sessionStatus === 'COMPLETED') return { label: 'COMPLETED', tone: 'success' };
  if (sessionStatus === 'AWAITING_REVIEW') return { label: 'AWAITING REVIEW', tone: 'warning' };
  if (nodeStates?.runSandbox?.status === 'running') {
    return { label: 'RUNNING SANDBOX', tone: 'secondary' };
  }
  if (isSubmitting || Object.values(nodeStates || {}).some((n) => n?.status === 'running')) {
    return { label: 'QUEUED / EVALUATING', tone: 'secondary' };
  }
  return { label: 'ACTIVE', tone: 'primary' };
}

export default function App() {
  const [authToken, setAuthToken] = useState(() => loadStoredAuth()?.token || null);
  const [currentUser, setCurrentUser] = useState(() => loadStoredAuth()?.user || null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isGuestMode, setIsGuestMode] = useState(() => !loadStoredAuth() && loadStoredGuest());
  const [role, setRole] = useState(() => {
    const stored = loadStoredAuth();
    return mapTargetRoleToId(stored?.user?.targetRole) || 'sde-1';
  });
  const [topic, setTopic] = useState('arrays');
  const [difficulty, setDifficulty] = useState('medium');
  const [language, setLanguage] = useState('python');
  const [sessionId, setSessionId] = useState(null);
  const [token, setToken] = useState(null);
  const [sessionStatus, setSessionStatus] = useState('ACTIVE');
  const [problem, setProblem] = useState(null);
  const [codeByLang, setCodeByLang] = useState({ ...DEFAULT_STARTER_TEMPLATES });
  const [customInput, setCustomInput] = useState(null);
  const [sampleTestResults, setSampleTestResults] = useState(null);
  const [isRunningSample, setIsRunningSample] = useState(false);
  const [resumedScorecard, setResumedScorecard] = useState(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [isRequestingReview, setIsRequestingReview] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeView, setActiveView] = useState('workspace');
  const [archivedScorecard, setArchivedScorecard] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);
  const [apiWarmState, setApiWarmState] = useState('warming');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((tone, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const {
    connectionStatus,
    events,
    nodeStates,
    testResults,
    followUp,
    interruptData,
    scorecard,
    resetStream,
    hydrateStream
  } = useInterviewStream({ sessionId, token, apiBase: API_BASE });

  useEffect(() => {
    let active = true;
    fetch(`${getApiBaseUrl()}/api/health`)
      .then((res) => {
        if (active) setApiWarmState(res.ok ? 'warm' : 'cold');
      })
      .catch(() => {
        if (active) setApiWarmState('cold');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authToken) return undefined;
    let active = true;
    fetch(buildApiUrl('/api/auth/me', API_BASE), {
      headers: { Authorization: `Bearer ${authToken}` }
    })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          throw new Error('SESSION_EXPIRED');
        }
        if (!res.ok) return null;
        return parseApiResponse(res, 'Failed to load user profile');
      })
      .then((data) => {
        if (!active || !data?.user) return;
        setCurrentUser(data.user);
        const mappedRole = mapTargetRoleToId(data.user.targetRole);
        if (mappedRole) setRole(mappedRole);
        try {
          window.localStorage?.setItem(
            AUTH_STORAGE_KEY,
            JSON.stringify({ token: authToken, user: data.user })
          );
        } catch {
          // ignore storage quota errors
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err?.message === 'SESSION_EXPIRED') {
          setAuthToken(null);
          setCurrentUser(null);
          setIsGuestMode(false);
          try {
            window.localStorage?.removeItem(AUTH_STORAGE_KEY);
            window.localStorage?.removeItem(GUEST_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  useEffect(() => {
    if (!sessionId || sessionStatus === 'COMPLETED') {
      return undefined;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionId, sessionStatus]);

  const code = codeByLang[language] ?? '';
  const activeTestResults = testResults || sampleTestResults;
  const activeScorecard = archivedScorecard || scorecard || resumedScorecard;

  useEffect(() => {
    if (testResults) {
      setSampleTestResults(null);
    }
  }, [testResults]);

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
      addToast('success', `Scorecard finalized · ${scorecard.overallScore}/100`);
    }
  }, [scorecard, addToast]);

  const liveBadge = useMemo(
    () => deriveLiveStatus({ sessionId, sessionStatus, isSubmitting, nodeStates }),
    [sessionId, sessionStatus, isSubmitting, nodeStates]
  );

  const isEvaluating =
    sessionId !== null &&
    sessionStatus === 'ACTIVE' &&
    Object.values(nodeStates || {}).some((n) => n?.status === 'running');

  const hasEnteredWorkspace = Boolean(currentUser || isGuestMode);

  const handleAuthSuccess = ({ token: nextAuthToken, user }) => {
    setAuthToken(nextAuthToken);
    setCurrentUser(user);
    setIsGuestMode(false);
    setActiveView('workspace');
    const mappedRole = mapTargetRoleToId(user?.targetRole);
    if (mappedRole) {
      setRole(mappedRole);
    }
    try {
      window.localStorage?.removeItem(GUEST_STORAGE_KEY);
      window.localStorage?.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ token: nextAuthToken, user })
      );
    } catch {
      // ignore storage errors
    }
    addToast('success', `Signed in as ${user?.fullName || user?.email}`);
  };

  const handleContinueGuest = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setIsGuestMode(true);
    setActiveView('workspace');
    try {
      window.localStorage?.removeItem(AUTH_STORAGE_KEY);
      window.localStorage?.setItem(GUEST_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    addToast('info', 'Continuing in Guest mode');
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setIsGuestMode(false);
    setIsProfileMenuOpen(false);
    setSessionId(null);
    setToken(null);
    setProblem(null);
    setSessionStatus('ACTIVE');
    setArchivedScorecard(null);
    setResumedScorecard(null);
    setSampleTestResults(null);
    setErrorBanner(null);
    resetStream();
    try {
      window.localStorage?.removeItem(AUTH_STORAGE_KEY);
      window.localStorage?.removeItem(GUEST_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const handleStartSession = async (overrideParams = null) => {
    const targetRole = overrideParams?.role || role;
    const targetTopic = overrideParams?.topic || topic;
    const targetDifficulty = overrideParams?.difficulty || difficulty;
    if (overrideParams?.role) setRole(overrideParams.role);
    if (overrideParams?.topic) setTopic(overrideParams.topic);
    if (overrideParams?.difficulty) setDifficulty(overrideParams.difficulty);

    setErrorBanner(null);
    setIsStarting(true);
    setActiveView('workspace');
    setElapsedSeconds(0);
    setSampleTestResults(null);
    setResumedScorecard(null);
    setArchivedScorecard(null);
    resetStream();
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(buildApiUrl('/api/sessions', API_BASE), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic: targetTopic,
          difficulty: targetDifficulty,
          language,
          userId: currentUser?.id || `${targetRole}-candidate`
        })
      });
      const data = await parseApiResponse(res, 'Failed to initialize session');
      setApiWarmState('warm');

      setSessionId(data.sessionId);
      setToken(data.token);
      setSessionStatus(data.status || 'ACTIVE');
      setProblem(data.problem);
      setCodeByLang({
        python: data.problem?.starterCode?.python || DEFAULT_STARTER_TEMPLATES.python,
        cpp: data.problem?.starterCode?.cpp || DEFAULT_STARTER_TEMPLATES.cpp,
        java: data.problem?.starterCode?.java || DEFAULT_STARTER_TEMPLATES.java
      });
      addToast('success', `Interview started · ${data.problem?.title || targetTopic}`);
    } catch (err) {
      setErrorBanner(err.message);
      addToast('error', err.message);
    } finally {
      setIsStarting(false);
    }
  };

  const handleCodeChange = (nextCode) => {
    setCodeByLang((prev) => ({ ...prev, [language]: nextCode }));
  };

  const handleLanguageChange = (nextLang) => {
    setLanguage(nextLang);
  };

  const handleResetCode = () => {
    const starter =
      problem?.starterCode?.[language] || DEFAULT_STARTER_TEMPLATES[language] || '';
    setCodeByLang((prev) => ({ ...prev, [language]: starter }));
    addToast('info', `Reset ${language} code to starter template`);
  };

  const handleRunSample = async () => {
    if (!sessionId || !token) {
      addToast('error', 'Start an interview session before running sample tests');
      return;
    }
    setErrorBanner(null);
    setIsRunningSample(true);
    try {
      const res = await fetch(buildApiUrl(`/api/sessions/${sessionId}/run-sample`, API_BASE), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ language, code, customInput })
      });
      const data = await parseApiResponse(res, 'Sample test execution failed');
      setSampleTestResults(data);
      addToast(
        data.passedCount === data.totalCount ? 'success' : 'info',
        `Sample tests: ${data.passedCount}/${data.totalCount} passed (${data.executionTimeMs}ms)`
      );
    } catch (err) {
      setErrorBanner(err.message);
      addToast('error', err.message);
    } finally {
      setIsRunningSample(false);
    }
  };

  const handleAnswerProbe = async (answer) => {
    if (!sessionId || !token) {
      addToast('info', 'Probe answer saved locally');
      return;
    }
    try {
      const res = await fetch(buildApiUrl(`/api/sessions/${sessionId}/probe`, API_BASE), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ answer })
      });
      await parseApiResponse(res, 'Failed to record probe answer');
      setSessionStatus('AWAITING_REVIEW');
      addToast('success', 'Probe answer recorded · awaiting mentor HITL review');
    } catch (err) {
      addToast('error', err.message);
    }
  };

  const handleRequestReview = async () => {
    if (!sessionId || !token) return;
    setIsRequestingReview(true);
    try {
      const res = await fetch(buildApiUrl(`/api/sessions/${sessionId}/probe`, API_BASE), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ requestReview: true })
      });
      await parseApiResponse(res, 'Failed to request mentor review');
      setSessionStatus('AWAITING_REVIEW');
      addToast('info', 'Entered HITL Mentor Review Gate');
    } catch (err) {
      addToast('error', err.message);
    } finally {
      setIsRequestingReview(false);
    }
  };

  const handleResumeSession = (session) => {
    hydrateStream(session);
    setArchivedScorecard(null);
    setSampleTestResults(null);
    const restoredProblem = session.problem || {
      slug: session.problemSlug || 'restored',
      title: session.problemTitle,
      difficulty: session.difficulty,
      topic: session.topic,
      description: `Resumed session #${String(session.sessionId).slice(0, 8)} (${session.problemTitle}).`,
      testCases: []
    };
    const lang = session.language || 'python';
    setSessionId(session.sessionId);
    if (session.token) setToken(session.token);
    setTopic(session.topic || 'arrays');
    setDifficulty(session.difficulty || 'medium');
    setLanguage(lang);
    setSessionStatus(session.status || 'ACTIVE');
    setProblem(restoredProblem);
    setCodeByLang({
      python:
        lang === 'python' && session.latestCode
          ? session.latestCode
          : restoredProblem.starterCode?.python || DEFAULT_STARTER_TEMPLATES.python,
      cpp:
        lang === 'cpp' && session.latestCode
          ? session.latestCode
          : restoredProblem.starterCode?.cpp || DEFAULT_STARTER_TEMPLATES.cpp,
      java:
        lang === 'java' && session.latestCode
          ? session.latestCode
          : restoredProblem.starterCode?.java || DEFAULT_STARTER_TEMPLATES.java
    });
    setResumedScorecard(session.scorecard || null);
    setActiveView('workspace');
    addToast('info', `Loaded session #${String(session.sessionId).slice(0, 8)} into workspace`);
  };

  const handleSubmitCode = async () => {
    if (!sessionId || !token) return;
    setErrorBanner(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(buildApiUrl(`/api/sessions/${sessionId}/submit`, API_BASE), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ language, code })
      });
      await parseApiResponse(res, 'Code submission failed');
      setApiWarmState('warm');
      addToast('info', 'Submission queued for sandbox evaluation');
    } catch (err) {
      setErrorBanner(err.message);
      addToast('error', err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitReview = async (reviewPayload) => {
    if (!sessionId || !token) return;
    setErrorBanner(null);
    setIsSubmittingReview(true);
    try {
      const res = await fetch(buildApiUrl(`/api/sessions/${sessionId}/review`, API_BASE), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(reviewPayload)
      });
      await parseApiResponse(res, 'Review submission failed');
      setIsModalOpen(false);
      addToast('info', 'Mentor review submitted · finalizing scorecard');
    } catch (err) {
      setErrorBanner(err.message);
      addToast('error', err.message);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const badgeStyles = {
    neutral: 'border-outline bg-surface-container-high text-on-surface-variant',
    primary: 'border-primary/40 bg-primary-container text-on-primary-container',
    secondary: 'border-secondary/40 bg-secondary-container text-on-secondary-container',
    warning: 'border-warning/40 bg-warning-container text-on-warning-container',
    success: 'border-success/40 bg-success-container text-on-success-container'
  };

  if (!hasEnteredWorkspace) {
    return (
      <AuthLandingPage
        apiBase={API_BASE}
        apiWarmState={apiWarmState}
        onAuthSuccess={handleAuthSuccess}
        onContinueGuest={handleContinueGuest}
      />
    );
  }

  return (
    <div className="ambient-mesh mx-auto flex min-h-screen w-full max-w-[1640px] flex-col gap-gutter-md bg-surface p-gutter-md text-on-surface">
      {/* 1. Floating Glass Top Command Bar */}
      <header className="z-20 flex min-h-[56px] w-full flex-wrap items-center justify-between gap-gutter-md rounded-pane border border-outline/80 bg-surface-container/75 px-gutter-lg py-gutter-sm shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-xl">
        {/* Left: Neural-Node Logo + Navigation + Live Status Badge */}
        <div className="flex flex-wrap items-center gap-gutter-md">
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

          <span
            className={`inline-flex items-center gap-1.5 rounded-sm border px-gutter-sm py-gutter-xs font-mono text-[11px] font-medium ${
              badgeStyles[liveBadge.tone]
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            <span>{liveBadge.label}</span>
          </span>

          <nav
            aria-label="Primary workspace navigation"
            className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low/90 p-0.5"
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

        {/* Center: Adaptive Difficulty Progression Pill (Live Workspace only) */}
        {activeView === 'workspace' && (
          <nav
            aria-label="Adaptive difficulty progression"
            className="hidden items-center gap-gutter-md xl:flex"
          >
            <div className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low/90 px-gutter-xs py-gutter-xs">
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
        )}

        {/* Right: Context-Aware Controls */}
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {activeView === 'archive' ? (
            <>
              {sessionId && (
                <button
                  type="button"
                  onClick={() => setActiveView('workspace')}
                  className="inline-flex items-center gap-gutter-xs rounded border border-primary/40 bg-primary-container px-gutter-md py-gutter-xs text-[12px] font-medium text-on-primary-container transition-colors hover:bg-primary hover:text-on-primary"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Live Session</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleStartSession()}
                disabled={isStarting}
                className="inline-flex items-center gap-gutter-xs rounded bg-primary px-gutter-md py-gutter-xs text-[12px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-bright disabled:opacity-50"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span>New Interview</span>
              </button>
            </>
          ) : (
            <>
              {/* Elapsed Interview Timer Badge */}
              <div
                aria-label="Elapsed interview time"
                className="inline-flex items-center gap-gutter-xs rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] tabular-nums text-on-surface"
              >
                <Clock className="h-3.5 w-3.5 text-primary-bright" />
                <span>{formatElapsedTime(elapsedSeconds)}</span>
              </div>

              {/* API Warm/Cold + SSE Live Connection Indicator */}
              <div
                role="status"
                aria-label="Connection status"
                className={`inline-flex items-center gap-1.5 rounded-full border px-gutter-sm py-gutter-xs font-mono text-[11px] ${
                  connectionStatus === 'connected' && apiWarmState === 'warm'
                    ? 'border-success/30 bg-success-container/60 text-on-success-container'
                    : apiWarmState === 'warming' || connectionStatus === 'connecting'
                      ? 'border-warning/30 bg-warning-container/60 text-on-warning-container'
                      : apiWarmState === 'warm'
                        ? 'border-primary/30 bg-primary-container/60 text-on-primary-container'
                        : 'border-outline bg-surface-container-low text-on-surface-variant'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connectionStatus === 'connected'
                      ? 'animate-pulse bg-success'
                      : apiWarmState === 'warm'
                        ? 'bg-primary-bright'
                        : 'animate-pulse bg-warning'
                  }`}
                />
                <Wifi className="h-3 w-3" />
                <span>
                  {apiWarmState === 'warming'
                    ? 'API Warming'
                    : apiWarmState === 'warm'
                      ? 'API Warm'
                      : 'API Cold'}
                  {' · '}
                  {connectionStatus === 'connected' ? 'SSE Live' : `SSE ${connectionStatus}`}
                </span>
              </div>

              <select
                aria-label="Target Role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    Role: {r.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="rounded border border-outline bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    Topic: {t}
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
                    Level: {d}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleStartSession()}
                disabled={isStarting}
                className="inline-flex items-center gap-gutter-xs rounded bg-primary px-gutter-md py-gutter-xs text-[12px] font-medium text-on-primary transition-colors duration-150 hover:bg-primary-bright disabled:opacity-50"
              >
                {isStarting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlusCircle className="h-3.5 w-3.5" />
                )}
                <span>{isStarting ? 'Starting...' : sessionId ? 'New Session' : 'Start Interview'}</span>
              </button>

              {(interruptData || activeScorecard) && (
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-gutter-xs rounded border border-outline-variant bg-surface-container-high px-gutter-md py-gutter-xs text-[12px] font-medium text-on-surface transition-colors duration-150 hover:bg-surface-container-highest"
                >
                  {activeScorecard ? (
                    <Award className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-warning" />
                  )}
                  <span>{activeScorecard ? 'View Scorecard' : 'Review HITL Gate'}</span>
                </button>
              )}
            </>
          )}

          {/* Candidate Profile Pill or Sign In Button */}
          {currentUser ? (
            <div className="relative">
              <button
                type="button"
                aria-label="Candidate profile menu"
                aria-expanded={isProfileMenuOpen}
                onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-surface-container-high/90 py-1 pl-1.5 pr-2.5 text-left transition hover:border-primary/60 hover:bg-surface-container-highest"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 font-mono text-[10px] font-semibold text-white">
                  {getInitials(currentUser.fullName)}
                </span>
                <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-[11px] font-medium text-on-surface">
                    {currentUser.fullName}
                  </span>
                  <span className="font-mono text-[9px] text-primary-bright">
                    {currentUser.targetRole || 'SDE-1'}
                  </span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-on-surface-variant" />
              </button>

              {isProfileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Candidate account details"
                  className="absolute right-0 mt-2 w-64 rounded-xl border border-white/10 bg-[#0B101D]/95 p-3 shadow-2xl backdrop-blur-xl"
                >
                  <div className="border-b border-white/10 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 font-mono text-xs font-semibold text-white">
                        {getInitials(currentUser.fullName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-100">
                          {currentUser.fullName}
                        </p>
                        <p className="flex items-center gap-1 truncate text-[11px] text-slate-400">
                          <Mail className="h-3 w-3 shrink-0" />
                          {currentUser.email}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between rounded-md bg-white/5 px-2.5 py-1.5 text-[11px]">
                      <span className="flex items-center gap-1 text-slate-400">
                        <User className="h-3 w-3" />
                        Target Role
                      </span>
                      <span className="font-mono font-medium text-indigo-300">
                        {currentUser.targetRole || 'SDE-1'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('archive');
                        setIsProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 transition hover:bg-white/5"
                    >
                      <span>View My Sessions</span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-300 transition hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="relative">
              <button
                type="button"
                aria-label="Candidate profile menu"
                aria-expanded={isProfileMenuOpen}
                onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-high/90 py-1 pl-1.5 pr-2.5 text-left transition hover:border-primary/50 hover:bg-surface-container-highest"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-container-highest font-mono text-[10px] font-semibold text-on-surface-variant">
                  G
                </span>
                <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-[11px] font-medium text-on-surface">Guest Candidate</span>
                  <span className="font-mono text-[9px] text-on-surface-variant">
                    {ROLES.find((r) => r.id === role)?.label || 'SDE-1'}
                  </span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-on-surface-variant" />
              </button>

              {isProfileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Guest account options"
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#0B101D]/95 p-3 shadow-2xl backdrop-blur-xl"
                >
                  <div className="border-b border-white/10 pb-2.5">
                    <p className="text-xs font-semibold text-slate-100">Guest Mode</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Sign in to save scorecards and filter your personal session archive.
                    </p>
                  </div>
                  <div className="mt-2 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setAuthModalMode('login');
                        setIsAuthModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-indigo-300 transition hover:bg-indigo-500/10"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign In / Create Account</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-300 transition hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {errorBanner && (
        <div className="flex items-center justify-between gap-gutter-md rounded-md border border-error/40 bg-error-container/70 px-gutter-lg py-gutter-sm font-mono text-[12px] text-on-error-container">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="rounded p-0.5 hover:bg-error/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 2. Main Content: Live Workspace or Session Archive */}
      {activeView === 'archive' ? (
        <main className="flex flex-1 flex-col">
          <AnalyticsArchiveView
            apiBase={API_BASE}
            token={authToken || token}
            currentUser={currentUser}
            onResumeSession={handleResumeSession}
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
            <ProblemPanel
              problem={problem}
              onQuickStart={handleStartSession}
              isStarting={isStarting}
              onCustomInputChange={setCustomInput}
            />

            <div className="flex-1 min-h-[380px]">
              <AgentTraceTimeline
                connectionStatus={connectionStatus}
                nodeStates={nodeStates}
                testResults={activeTestResults}
                followUp={followUp}
                interruptData={interruptData}
                scorecard={activeScorecard}
                onSubmitReview={handleSubmitReview}
                isSubmittingReview={isSubmittingReview}
                onAnswerProbe={handleAnswerProbe}
                onRequestReview={handleRequestReview}
                isRequestingReview={isRequestingReview}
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
              onCodeChange={handleCodeChange}
              onResetCode={handleResetCode}
              onRunSample={handleRunSample}
              isRunningSample={isRunningSample}
              onSubmit={handleSubmitCode}
              isSubmitting={isSubmitting}
              isEvaluating={isEvaluating}
              sessionStatus={sessionStatus}
              testResults={activeTestResults}
              events={events}
            />
          </div>
        </main>
      )}

      {/* Non-blocking Toast Notification Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-center justify-between gap-2 rounded-md border px-gutter-md py-gutter-sm font-mono text-[12px] shadow-xl backdrop-blur-xl ${
                toast.tone === 'success'
                  ? 'border-success/40 bg-success-container/90 text-on-success-container'
                  : toast.tone === 'error'
                    ? 'border-error/40 bg-error-container/90 text-on-error-container'
                    : 'border-primary/40 bg-surface-container/95 text-on-surface'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.tone === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                ) : toast.tone === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-error" />
                ) : (
                  <Info className="h-4 w-4 shrink-0 text-primary-bright" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ScorecardModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setArchivedScorecard(null);
        }}
        interruptData={archivedScorecard || resumedScorecard ? null : interruptData}
        scorecard={activeScorecard}
        onSubmitReview={handleSubmitReview}
        isSubmittingReview={isSubmittingReview}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        apiBase={API_BASE}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        onContinueGuest={() => {
          addToast('info', 'Continuing in Guest mode');
        }}
      />
    </div>
  );
}
