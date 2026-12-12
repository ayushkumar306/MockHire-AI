import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
  X
} from 'lucide-react';
import { buildApiUrl, getApiBaseUrl } from '../config/api.js';

const TARGET_ROLES = ['SDE-1', 'SDE-2', 'Staff Engineer', 'ML Engineer'];

async function parseAuthResponse(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  apiBase = getApiBaseUrl(),
  onClose,
  onAuthSuccess,
  onContinueGuest
}) {
  const [mode, setMode] = useState(initialMode === 'register' ? 'register' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetRole, setTargetRole] = useState('SDE-1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode === 'register' ? 'register' : 'login');
      setError(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0B101D]/95 shadow-[0_24px_80px_rgba(0,0,0,0.7)] backdrop-blur-xl">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent" />

        <div className="flex items-start justify-between border-b border-white/10 px-6 pb-4 pt-5">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-indigo-300">
              <ShieldCheck className="h-3 w-3" />
              Candidate Account
            </div>
            <h2
              id="auth-modal-title"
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
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400 transition hover:border-white/20 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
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
                htmlFor="auth-full-name"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
              >
                Full Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="auth-full-name"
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
              htmlFor="auth-email"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="auth-email"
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
              htmlFor="auth-password"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="auth-password"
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
                htmlFor="auth-target-role"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
              >
                Target Role
              </label>
              <div className="relative">
                <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <select
                  id="auth-target-role"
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
    </div>
  );
}
