import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Cpu,
  Database,
  Loader2,
  Lock,
  Mail,
  Radio,
  ShieldCheck,
  Terminal,
  User,
  UserPlus,
  X
} from 'lucide-react';
import { buildApiUrl, getApiBaseUrl } from '../config/api.js';

const TARGET_ROLES = ['SDE-1', 'SDE-2', 'Staff Engineer', 'ML Engineer'];

const SYSTEM_HIGHLIGHTS = [
  {
    icon: Database,
    title: 'Hybrid RAG (pgvector + RRF)',
    detail: 'HNSW semantic retrieval fused with PostgreSQL tsvector lexical ranking.'
  },
  {
    icon: Cpu,
    title: 'Cyclic LangGraph + HITL Gate',
    detail: 'Adaptive difficulty routing with checkpointed mentor review approval.'
  },
  {
    icon: Terminal,
    title: 'Zero-Trust Multi-Lang Sandbox',
    detail: 'Isolated Python 3.12, C++20, and Java 21 test harness with exact diffs.'
  },
  {
    icon: Radio,
    title: 'Real-Time SSE Telemetry',
    detail: 'Live Redis Pub/Sub node execution traces and conceptual follow-up probes.'
  }
];

async function parseAuthResponse(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

function AuthCard({
  initialMode = 'login',
  apiBase = getApiBaseUrl(),
  onClose,
  onAuthSuccess,
  onContinueGuest,
  showCloseButton = false,
  titleId = 'auth-modal-title'
}) {
  const [mode, setMode] = useState(initialMode === 'register' ? 'register' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetRole, setTargetRole] = useState('SDE-1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setMode(initialMode === 'register' ? 'register' : 'login');
    setError(null);
  }, [initialMode]);

  const isRegister = mode === 'register';

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (isRegister && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const payload = isRegister
        ? {
            fullName: trimmedName,
            email: trimmedEmail,
            password,
            targetRole
          }
        : {
            email: trimmedEmail,
            password
          };

      const res = await fetch(buildApiUrl(endpoint, apiBase), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await parseAuthResponse(res);
      if (!res.ok || !data?.token || !data?.user) {
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          throw new Error('Backend API offline — ensure api, postgres, and redis are running');
        }
        throw new Error(data?.error || `Authentication failed (HTTP ${res.status})`);
      }

      onAuthSuccess?.({ token: data.token, user: data.user });
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Unable to authenticate right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0B101D]/95 shadow-[0_24px_80px_rgba(0,0,0,0.7)] backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent" />

      <div className="flex items-start justify-between border-b border-white/10 px-6 pb-4 pt-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-indigo-300">
            <ShieldCheck className="h-3 w-3" />
            Candidate Account
          </div>
          <h2
            id={titleId}
            className="mt-2 text-lg font-semibold tracking-tight text-slate-100"
          >
            {isRegister ? 'Create Candidate Profile' : 'Sign In to MockHire AI'}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {isRegister
              ? 'Save your interview history, target role, and LangGraph scorecards.'
              : 'Sync past sessions, placement scorecards, and target role preferences.'}
          </p>
        </div>
        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400 transition hover:border-white/20 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-6 pt-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#070A12] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
              !isRegister
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
              isRegister
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create Account
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5 px-6 pb-5 pt-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {isRegister && (
          <div>
            <label
              htmlFor={`${titleId}-full-name`}
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id={`${titleId}-full-name`}
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ayush Kumar"
                autoComplete="name"
                required
                className="w-full rounded-lg border border-white/10 bg-[#070A12] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor={`${titleId}-email`}
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
          >
            Email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              id={`${titleId}-email`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="w-full rounded-lg border border-white/10 bg-[#070A12] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${titleId}-password`}
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              id={`${titleId}-password`}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={6}
              className="w-full rounded-lg border border-white/10 bg-[#070A12] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60"
            />
          </div>
        </div>

        {isRegister && (
          <div>
            <label
              htmlFor={`${titleId}-target-role`}
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Target Role
            </label>
            <div className="relative">
              <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <select
                id={`${titleId}-target-role`}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full appearance-none rounded-lg border border-white/10 bg-[#070A12] py-2 pl-9 pr-8 text-sm text-slate-100 outline-none transition focus:border-indigo-400/60"
              >
                {TARGET_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {isRegister ? 'Creating Account...' : 'Signing In...'}
            </>
          ) : (
            <>
              {isRegister ? 'Create Account & Continue' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 font-mono text-[10px] uppercase tracking-wider text-slate-500">
            or
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <button
          type="button"
          onClick={() => {
            onContinueGuest?.();
            onClose?.();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
        >
          Continue as Guest
        </button>
      </form>
    </div>
  );
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  apiBase = getApiBaseUrl(),
  onClose,
  onAuthSuccess,
  onContinueGuest
}) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
    >
      <AuthCard
        initialMode={initialMode}
        apiBase={apiBase}
        onClose={onClose}
        onAuthSuccess={onAuthSuccess}
        onContinueGuest={onContinueGuest}
        showCloseButton
        titleId="auth-modal-title"
      />
    </div>
  );
}

export function AuthLandingPage({
  apiBase = getApiBaseUrl(),
  apiWarmState = 'warming',
  onAuthSuccess,
  onContinueGuest
}) {
  return (
    <div className="ambient-mesh flex min-h-screen w-full flex-col justify-center bg-surface px-4 py-8 text-on-surface sm:px-8">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-12">
        {/* Left Hero: MockHire AI Branding & Architecture Highlights */}
        <section className="space-y-6 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary text-on-primary shadow-lg shadow-indigo-500/25">
              <svg
                className="h-5 w-5"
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
            <div>
              <h1 className="font-headline text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
                MockHire AI
              </h1>
              <p className="font-mono text-[11px] uppercase tracking-wider text-indigo-300">
                Autonomous Technical Interview Platform
              </p>
            </div>
            <span
              className={`ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] ${
                apiWarmState === 'warm'
                  ? 'border-success/30 bg-success-container/60 text-on-success-container'
                  : 'border-warning/30 bg-warning-container/60 text-on-warning-container'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  apiWarmState === 'warm' ? 'bg-success' : 'animate-pulse bg-warning'
                }`}
              />
              {apiWarmState === 'warm' ? 'API Ready' : 'Warming Backend'}
            </span>
          </div>

          <div className="space-y-3">
            <h2 className="text-3xl font-semibold leading-tight tracking-tight text-slate-100 sm:text-4xl">
              Practice real coding interviews with{' '}
              <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">
                verifiable sandbox execution
              </span>
              .
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
              Write solutions in Python 3.12, C++20, or Java 21, watch LangGraph orchestrate
              Hybrid RAG retrieval and conceptual follow-up probes in real time, and earn a
              mentor-reviewed placement scorecard.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {SYSTEM_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-white/10 bg-surface-container/65 p-4 backdrop-blur-xl"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Icon className="h-4 w-4 text-indigo-400" />
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.detail}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Panel: Candidate Sign In / Create Account Card */}
        <section className="flex justify-center lg:col-span-5 lg:justify-end">
          <AuthCard
            initialMode="login"
            apiBase={apiBase}
            onAuthSuccess={onAuthSuccess}
            onContinueGuest={onContinueGuest}
            showCloseButton={false}
            titleId="auth-landing-title"
          />
        </section>
      </div>
    </div>
  );
}
