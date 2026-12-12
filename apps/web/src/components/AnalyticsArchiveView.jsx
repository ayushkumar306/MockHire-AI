import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Code2,
  Database,
  Download,
  ExternalLink,
  RotateCcw,
  Search,
  TrendingUp
} from 'lucide-react';
import { buildApiUrl, getApiBaseUrl } from '../config/api.js';

const SAMPLE_SESSIONS = [
  {
    sessionId: 'MH-2026-849',
    userId: 'Alex Rivera · SDE-1',
    role: 'sde-1',
    topic: 'graphs',
    difficulty: 'medium',
    language: 'python',
    status: 'COMPLETED',
    problemTitle: 'Number of Islands',
    passedCount: 3,
    totalCount: 3,
    executionTimeMs: 48,
    hitlDecision: 'approved',
    latestCode: 'def solve(grid):\n    # Iterative BFS with O(min(M, N)) queue\n    return islands',
    scorecard: {
      overallScore: 88,
      dimensions: { correctness: 92, optimality: 86, codeQuality: 89, edgeCaseHandling: 85 },
      detectedComplexity: 'O(M × N)',
      optimalComplexity: 'O(M × N)',
      passedCount: 3,
      totalCount: 3,
      executionTimeMs: 48,
      feedback:
        'Optimal iterative BFS in O(M × N) time and O(min(M, N)) queue space. Articulated distributed row-partitioned Union-Find for out-of-core scaling.',
      reviewerApproval: {
        approved: true,
        overrideScore: null,
        reviewerNotes: 'Verified clean iterative traversal and strong distributed systems intuition.'
      }
    }
  },
  {
    sessionId: 'MH-2026-845',
    userId: 'Priya Nair · SDE-2',
    role: 'sde-2',
    topic: 'arrays',
    difficulty: 'medium',
    language: 'cpp',
    status: 'COMPLETED',
    problemTitle: 'LRU Cache',
    passedCount: 5,
    totalCount: 5,
    executionTimeMs: 62,
    hitlDecision: 'approved',
    latestCode: 'class LRUCache {\n  unordered_map<int, list<pair<int,int>>::iterator> cache;\n};',
    scorecard: {
      overallScore: 91,
      dimensions: { correctness: 95, optimality: 92, codeQuality: 90, edgeCaseHandling: 87 },
      detectedComplexity: 'O(1)',
      optimalComplexity: 'O(1)',
      passedCount: 5,
      totalCount: 5,
      executionTimeMs: 62,
      feedback: 'Doubly-linked list + unordered_map with O(1) get/put and clean memory ownership.',
      reviewerApproval: {
        approved: true,
        overrideScore: null,
        reviewerNotes: 'Strong C++20 implementation; approved for next round.'
      }
    }
  },
  {
    sessionId: 'MH-2026-841',
    userId: 'Marcus Chen · SDE-1',
    role: 'sde-1',
    topic: 'graphs',
    difficulty: 'hard',
    language: 'java',
    status: 'AWAITING_REVIEW',
    problemTitle: 'Word Ladder II',
    passedCount: 4,
    totalCount: 5,
    executionTimeMs: 118,
    hitlDecision: 'revision',
    latestCode: 'class Solution {\n  public List<List<String>> solve(...) { /* BFS layer map */ }\n}',
    scorecard: {
      overallScore: 74,
      dimensions: { correctness: 80, optimality: 68, codeQuality: 78, edgeCaseHandling: 70 },
      detectedComplexity: 'O(N × L²)',
      optimalComplexity: 'O(N × L)',
      passedCount: 4,
      totalCount: 5,
      executionTimeMs: 118,
      feedback: 'Passed 4/5 cases; bidirectional BFS needed to avoid TLE on dense dictionaries.',
      reviewerApproval: {
        approved: false,
        overrideScore: 74,
        reviewerNotes: 'Revision requested on bidirectional pruning.'
      }
    }
  }
];

function inferRole(userId = '') {
  const lower = userId.toLowerCase();
  if (lower.includes('staff')) return 'staff';
  if (lower.includes('ml')) return 'ml-engineer';
  if (lower.includes('sde-2')) return 'sde-2';
  return 'sde-1';
}

function normalizeSession(raw) {
  const sc = raw.scorecard || null;
  const approved = sc?.reviewerApproval?.approved;
  const hitlDecision =
    raw.hitlDecision ||
    (raw.status === 'AWAITING_REVIEW' || approved === false ? 'revision' : sc ? 'approved' : 'active');
  const userId = raw.userId || raw.user_id || 'Candidate';
  const accountId = raw.accountId || raw.account_id || null;
  const candidateName = raw.candidateName || raw.candidate_name || userId;

  return {
    sessionId: raw.sessionId || raw.id,
    token: raw.token || null,
    userId,
    accountId,
    candidateName,
    isMine: Boolean(raw.isMine),
    role: raw.role || inferRole(userId),
    topic: raw.topic || 'arrays',
    difficulty: raw.difficulty || 'medium',
    language: raw.language || 'python',
    status: raw.status || 'ACTIVE',
    problemTitle: raw.problemTitle || raw.problem_data?.title || raw.problemSlug || 'Coding Challenge',
    problem: raw.problem || raw.problem_data || null,
    latestCode: raw.latestCode || raw.source_code || null,
    executionMetrics: raw.executionMetrics || raw.execution_metrics || null,
    passedCount: raw.passedCount ?? sc?.passedCount ?? 0,
    totalCount: raw.totalCount ?? sc?.totalCount ?? 0,
    executionTimeMs: raw.executionTimeMs ?? sc?.executionTimeMs ?? 0,
    createdAt: raw.createdAt || raw.created_at || null,
    hitlDecision,
    scorecard: sc
  };
}

const LANGUAGE_LABELS = {
  python: 'Python 3',
  cpp: 'C++20',
  java: 'Java 21'
};

export function exportSessionJson(session) {
  const payload = {
    exportedAt: new Date().toISOString(),
    sessionId: session.sessionId,
    candidate: session.userId,
    role: session.role,
    topic: session.topic,
    difficulty: session.difficulty,
    language: session.language,
    status: session.status,
    problemTitle: session.problemTitle,
    sandbox: {
      passedCount: session.passedCount,
      totalCount: session.totalCount,
      executionTimeMs: session.executionTimeMs
    },
    sourceCode: session.latestCode || '',
    scorecard: session.scorecard || null
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `mockhire-session-${String(session.sessionId).slice(0, 12)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function AnalyticsArchiveView({
  apiBase = getApiBaseUrl(),
  token = null,
  currentUser = null,
  onSelectSession,
  onResumeSession
}) {
  const [sessions, setSessions] = useState([]);
  const [dataSource, setDataSource] = useState('loading');
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [expandedIds, setExpandedIds] = useState({});

  useEffect(() => {
    if (!currentUser) {
      setOnlyMine(false);
    }
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;

    async function loadSessions() {
      setIsLoading(true);
      try {
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(buildApiUrl('/api/sessions', apiBase), { headers });
        const text = await res.text();
        if (!res.ok || !text.trim()) {
          throw new Error('Backend archive unavailable');
        }
        const data = JSON.parse(text);
        if (!cancelled && Array.isArray(data.sessions)) {
          setSessions(data.sessions.map(normalizeSession));
          setDataSource('live');
        }
      } catch {
        if (!cancelled) {
          setSessions(SAMPLE_SESSIONS);
          setDataSource('sample');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadSessions();
    return () => {
      cancelled = true;
    };
  }, [apiBase, token]);

  const annotatedSessions = useMemo(
    () =>
      sessions.map((s) => ({
        ...s,
        candidateName: s.candidateName || s.userId,
        isMine: Boolean(
          s.isMine ||
            (currentUser?.id && (s.accountId === currentUser.id || s.userId === currentUser.id))
        )
      })),
    [sessions, currentUser]
  );

  const scopedSessions = useMemo(
    () => (onlyMine && currentUser ? annotatedSessions.filter((s) => s.isMine) : annotatedSessions),
    [annotatedSessions, onlyMine, currentUser]
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return annotatedSessions.filter((s) => {
      const matchesMine = !onlyMine || !currentUser || s.isMine;
      const matchesStatus = statusFilter === 'all' || s.hitlDecision === statusFilter;
      const matchesDifficulty = difficultyFilter === 'all' || s.difficulty === difficultyFilter;
      const matchesRole = roleFilter === 'all' || s.role === roleFilter;
      const matchesText =
        !q ||
        String(s.sessionId).toLowerCase().includes(q) ||
        String(s.userId).toLowerCase().includes(q) ||
        String(s.candidateName).toLowerCase().includes(q) ||
        String(s.problemTitle).toLowerCase().includes(q);
      return matchesMine && matchesStatus && matchesDifficulty && matchesRole && matchesText;
    });
  }, [annotatedSessions, onlyMine, currentUser, searchQuery, statusFilter, difficultyFilter, roleFilter]);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setDifficultyFilter('all');
    setRoleFilter('all');
    setOnlyMine(false);
  };

  const metrics = useMemo(() => {
    const total = scopedSessions.length;
    const scoredList = scopedSessions.filter((s) => typeof s.scorecard?.overallScore === 'number');
    const avgScore =
      scoredList.length > 0
        ? (
            scoredList.reduce((acc, s) => acc + s.scorecard.overallScore, 0) / scoredList.length
          ).toFixed(1)
        : null;

    const totalTests = scopedSessions.reduce((acc, s) => acc + (s.totalCount || 0), 0);
    const passedTests = scopedSessions.reduce((acc, s) => acc + (s.passedCount || 0), 0);
    const passRate = totalTests > 0 ? ((passedTests / totalTests) * 100).toFixed(1) : null;

    const langCounts = {};
    scopedSessions.forEach((s) => {
      const lang = s.language || 'python';
      langCounts[lang] = (langCounts[lang] || 0) + 1;
    });
    const topLang = Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const preferredLanguage = topLang ? LANGUAGE_LABELS[topLang] || topLang : null;

    return {
      total,
      scoredCount: scoredList.length,
      avgScore,
      passRate,
      preferredLanguage
    };
  }, [scopedSessions]);

  const trajectoryPoints = useMemo(() => {
    const scoredChrono = [...scopedSessions]
      .filter((s) => typeof s.scorecard?.overallScore === 'number')
      .reverse()
      .slice(-8);

    if (scoredChrono.length === 0) return [];

    const xMin = 48;
    const xMax = 616;
    const yBottom = 155;
    const yTop = 25;

    return scoredChrono.map((s, idx) => {
      const x =
        scoredChrono.length === 1
          ? (xMin + xMax) / 2
          : xMin + (idx / (scoredChrono.length - 1)) * (xMax - xMin);
      const score = Math.min(100, Math.max(0, s.scorecard.overallScore));
      const y = yBottom - (score / 100) * (yBottom - yTop);
      return {
        x: Math.round(x),
        y: Math.round(y),
        score,
        label: s.problemTitle
      };
    });
  }, [scopedSessions]);

  const topicMastery = useMemo(() => {
    const grouped = {};
    scopedSessions.forEach((s) => {
      const hasScore = typeof s.scorecard?.overallScore === 'number';
      const hasTests = (s.totalCount || 0) > 0;
      if (!hasScore && !hasTests) return;

      const value = hasScore
        ? s.scorecard.overallScore
        : Math.round(((s.passedCount || 0) / s.totalCount) * 100);
      const key = s.topic || 'general';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(value);
    });

    const colorMap = {
      graphs: 'bg-success',
      arrays: 'bg-primary-bright',
      'dynamic-programming': 'bg-secondary',
      intervals: 'bg-warning'
    };

    return Object.entries(grouped).map(([topic, vals]) => ({
      label: topic.replace(/-/g, ' '),
      pct: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
      count: vals.length,
      color: colorMap[topic] || 'bg-primary'
    }));
  }, [scopedSessions]);

  const toggleExpanded = (sessionId) => {
    setExpandedIds((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  return (
    <div className="flex flex-1 flex-col gap-gutter-md">
      {/* Top Summary KPI Cards */}
      <section
        aria-label="Key interview cohort metrics"
        className="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4"
      >
        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">Total Sessions</span>
            <Activity className="h-4 w-4 text-primary-bright" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.total}
            </span>
            <span className="font-mono text-[11px] text-success">
              {dataSource === 'live'
                ? 'Live PostgreSQL'
                : dataSource === 'sample'
                  ? 'Offline Sample'
                  : 'Loading...'}
            </span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">
              Average Placement Score
            </span>
            <TrendingUp className="h-4 w-4 text-success" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.avgScore ?? '--'}{' '}
              {metrics.avgScore && (
                <span className="font-mono text-[12px] text-on-surface-variant">/ 100</span>
              )}
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">
              {metrics.scoredCount > 0 ? `${metrics.scoredCount} scored` : 'No scored sessions yet'}
            </span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">Pass Rate</span>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.passRate ? `${metrics.passRate}%` : '--'}
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">
              {metrics.passRate ? 'Sandbox Verified' : 'No sandbox runs yet'}
            </span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">
              Preferred Language
            </span>
            <Code2 className="h-4 w-4 text-secondary" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold text-on-surface">
              {metrics.preferredLanguage || '--'}
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">
              {metrics.preferredLanguage ? 'Most Used' : 'No sessions yet'}
            </span>
          </div>
        </article>
      </section>

      {/* Middle Analytics Row */}
      <section className="grid grid-cols-1 items-stretch gap-gutter-md lg:grid-cols-12">
        <article className="flex flex-col justify-between gap-gutter-md rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-[18px] font-semibold text-on-surface">
                Candidate Readiness Trajectory
              </h2>
              <p className="text-[13px] text-on-surface-variant">
                Computed from evaluated session scorecards in PostgreSQL
              </p>
            </div>
            <span className="font-mono text-[11px] text-on-surface-variant">
              {trajectoryPoints.length} scored points
            </span>
          </div>

          <div className="rounded-md border border-outline bg-surface-container-low p-gutter-md">
            {trajectoryPoints.length === 0 ? (
              <div className="flex h-44 items-center justify-center font-mono text-[12px] text-on-surface-muted">
                No completed scorecards yet — finalize an interview to plot readiness trajectory.
              </div>
            ) : (
              <svg
                viewBox="0 0 640 190"
                className="h-44 w-full overflow-visible"
                role="img"
                aria-label="Readiness score trajectory"
              >
                <defs>
                  <linearGradient id="readinessFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line x1="36" y1="25" x2="624" y2="25" stroke="#1E293B" strokeDasharray="3 3" />
                <line x1="36" y1="90" x2="624" y2="90" stroke="#1E293B" strokeDasharray="3 3" />
                <line x1="36" y1="155" x2="624" y2="155" stroke="#1E293B" />
                <text x="0" y="29" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                  100
                </text>
                <text x="8" y="94" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                  50
                </text>
                <text x="16" y="159" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                  0
                </text>
                {trajectoryPoints.length > 1 && (
                  <>
                    <path
                      d={`M ${trajectoryPoints[0].x} ${trajectoryPoints[0].y} ${trajectoryPoints
                        .slice(1)
                        .map((p) => `L ${p.x} ${p.y}`)
                        .join(' ')} L ${trajectoryPoints[trajectoryPoints.length - 1].x} 155 L ${trajectoryPoints[0].x} 155 Z`}
                      fill="url(#readinessFill)"
                    />
                    <path
                      d={`M ${trajectoryPoints[0].x} ${trajectoryPoints[0].y} ${trajectoryPoints
                        .slice(1)
                        .map((p) => `L ${p.x} ${p.y}`)
                        .join(' ')}`}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}
                {trajectoryPoints.map((pt, idx) => (
                  <g key={idx}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4.5"
                      fill="#10B981"
                      stroke="#070A12"
                      strokeWidth="2"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 10}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="10"
                      fontFamily="JetBrains Mono"
                    >
                      {pt.score}
                    </text>
                  </g>
                ))}
              </svg>
            )}
          </div>
        </article>

        <article className="flex flex-col justify-between gap-gutter-md rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface">
              Topic &amp; Competency Mastery
            </h2>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-variant">
              <Database className="h-3.5 w-3.5" />
              Real Session Metrics
            </span>
          </div>

          {topicMastery.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-md border border-outline bg-surface-container-low p-gutter-md text-center font-mono text-[12px] text-on-surface-muted">
              No evaluated topics yet — submit a solution to populate real mastery scores.
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {topicMastery.map((item) => (
                <div key={item.label} className="flex flex-col gap-gutter-xs">
                  <div className="flex justify-between text-[12px] font-medium capitalize">
                    <span className="text-on-surface">
                      {item.label}{' '}
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        ({item.count})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-on-surface">{item.pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-container-highest">
                    <div
                      className={`h-full rounded-full ${item.color}`}
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      {/* Bottom Section: Session Archive & HITL Audit Table */}
      <section className="flex flex-col gap-gutter-md rounded-pane border border-outline/80 bg-surface-container/75 p-gutter-lg backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface">
              Session Archive &amp; HITL Audit Log
            </h2>
            <span className="rounded-sm border border-outline bg-surface-container-high px-gutter-sm py-0.5 font-mono text-[11px] tabular-nums text-on-surface-variant">
              {isLoading ? 'Loading...' : `${filteredSessions.length} of ${sessions.length} sessions`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {currentUser && (
              <div
                className="flex items-center gap-gutter-xs rounded-md border border-primary/30 bg-surface-container-low p-0.5"
                role="group"
                aria-label="Filter by ownership"
              >
                <button
                  type="button"
                  onClick={() => setOnlyMine(false)}
                  className={`rounded-sm px-2 py-gutter-xs font-mono text-[11px] transition-colors ${
                    !onlyMine
                      ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  All Sessions
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyMine(true)}
                  className={`rounded-sm px-2 py-gutter-xs font-mono text-[11px] transition-colors ${
                    onlyMine
                      ? 'border border-primary/50 bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  My Sessions
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-on-surface-variant" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by ID, candidate, or problem..."
                aria-label="Filter session archive"
                className="w-60 rounded border border-outline-variant bg-surface-container-low py-gutter-xs pl-8 pr-gutter-sm text-[13px] text-on-surface placeholder-on-surface-variant focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div
              className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-0.5"
              role="group"
              aria-label="Filter by difficulty"
            >
              {['all', 'easy', 'medium', 'hard'].map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setDifficultyFilter(diff)}
                  className={`rounded-sm px-2 py-gutter-xs font-mono text-[11px] capitalize transition-colors ${
                    difficultyFilter === diff
                      ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {diff === 'all' ? 'All Levels' : diff}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-0.5"
              role="group"
              aria-label="Filter by role"
            >
              {[
                { id: 'all', label: 'All Roles' },
                { id: 'sde-1', label: 'SDE-1' },
                { id: 'sde-2', label: 'SDE-2' },
                { id: 'staff', label: 'Staff' },
                { id: 'ml-engineer', label: 'ML' }
              ].map((roleOpt) => (
                <button
                  key={roleOpt.id}
                  type="button"
                  onClick={() => setRoleFilter(roleOpt.id)}
                  className={`rounded-sm px-2 py-gutter-xs font-mono text-[11px] transition-colors ${
                    roleFilter === roleOpt.id
                      ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {roleOpt.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-gutter-xs rounded-md border border-outline bg-surface-container-low p-0.5"
              role="group"
              aria-label="Filter by HITL decision"
            >
              {[
                { id: 'all', label: 'All' },
                { id: 'approved', label: 'Approved' },
                { id: 'revision', label: 'Revision' }
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`rounded-sm px-gutter-sm py-gutter-xs font-mono text-[11px] transition-colors ${
                    statusFilter === pill.id
                      ? 'border border-outline-variant bg-surface-container-high text-on-surface'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-md border border-outline bg-surface-container-low">
          {filteredSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p className="font-mono text-[12px] text-on-surface-variant">
                {sessions.length === 0
                  ? 'No interview sessions recorded in PostgreSQL yet.'
                  : 'No sessions match your active filters.'}
              </p>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded border border-primary/40 bg-primary-container px-gutter-md py-1.5 font-mono text-[11px] text-on-primary-container hover:bg-primary hover:text-on-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline bg-surface-container/90 font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
                  <th className="px-gutter-md py-gutter-sm">Session ID</th>
                  <th className="px-gutter-md py-gutter-sm">Candidate</th>
                  <th className="px-gutter-md py-gutter-sm">Problem &amp; Difficulty</th>
                  <th className="px-gutter-md py-gutter-sm">Language</th>
                  <th className="px-gutter-md py-gutter-sm">Sandbox</th>
                  <th className="px-gutter-md py-gutter-sm">Readiness</th>
                  <th className="px-gutter-md py-gutter-sm">HITL Status</th>
                  <th className="px-gutter-md py-gutter-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline text-[13px]">
                {filteredSessions.map((session) => {
                  const isExpanded = Boolean(expandedIds[session.sessionId]);
                  return (
                    <React.Fragment key={session.sessionId}>
                      <tr
                        onClick={() =>
                          onResumeSession ? onResumeSession(session) : onSelectSession?.(session)
                        }
                        className={`cursor-pointer transition-colors duration-150 hover:bg-surface-container-high/40 ${
                          session.isMine ? 'border-l-2 border-l-indigo-400 bg-indigo-500/5' : ''
                        }`}
                      >
                        <td className="px-gutter-md py-gutter-md font-mono text-[11px] text-on-surface">
                          #{String(session.sessionId).slice(0, 11)}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-on-surface">
                          <div className="flex items-center gap-2">
                            <span>{session.candidateName || session.userId}</span>
                            {session.isMine && (
                              <span className="rounded-full border border-indigo-400/40 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-300">
                                Yours
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-md text-on-surface">
                          {session.problemTitle}
                          <span
                            className={`ml-2 rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                              session.difficulty === 'easy'
                                ? 'bg-success-container text-on-success-container'
                                : session.difficulty === 'medium'
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-error-container text-on-error-container'
                            }`}
                          >
                            {session.difficulty}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-[11px] text-on-surface-variant">
                          {LANGUAGE_LABELS[session.language] || session.language}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-[11px] tabular-nums text-success">
                          {session.passedCount}/{session.totalCount} · {session.executionTimeMs}ms
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-[12px] tabular-nums text-on-surface">
                          {session.scorecard?.overallScore !== undefined
                            ? `${session.scorecard.overallScore} / 100`
                            : '--'}
                        </td>
                        <td className="px-gutter-md py-gutter-md">
                          {session.hitlDecision === 'revision' ? (
                            <span className="rounded-sm border border-warning/30 bg-warning-container px-gutter-sm py-0.5 font-mono text-[11px] text-on-warning-container">
                              Revision / Pending
                            </span>
                          ) : session.hitlDecision === 'active' ? (
                            <span className="rounded-sm border border-primary/30 bg-primary-container px-gutter-sm py-0.5 font-mono text-[11px] text-on-primary-container">
                              In Progress
                            </span>
                          ) : (
                            <span className="rounded-sm border border-success/30 bg-success-container px-gutter-sm py-0.5 font-mono text-[11px] text-on-success-container">
                              Approved
                            </span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right">
                          <div className="inline-flex items-center gap-gutter-xs">
                            <button
                              type="button"
                              aria-label={`Toggle details for ${session.problemTitle}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpanded(session.sessionId);
                              }}
                              className="rounded border border-outline bg-surface-container-high p-1 text-on-surface-variant hover:text-on-surface"
                            >
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onResumeSession
                                  ? onResumeSession(session)
                                  : onSelectSession?.(session);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary-container/60 px-2 py-1 font-mono text-[10px] text-on-primary-container hover:bg-primary hover:text-on-primary"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Resume in Workspace
                            </button>
                            {session.scorecard && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectSession?.(session);
                                }}
                                className="rounded border border-outline bg-surface-container-high px-2 py-1 font-mono text-[10px] text-on-surface hover:border-outline-variant"
                              >
                                Scorecard
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Export JSON for ${session.problemTitle}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                exportSessionJson(session);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-outline bg-surface-container-high px-2 py-1 font-mono text-[10px] text-on-surface-variant hover:text-on-surface"
                            >
                              <Download className="h-3 w-3" />
                              Export JSON
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-surface-container/60">
                          <td colSpan={8} className="px-gutter-lg py-gutter-md">
                            <div className="grid gap-gutter-md md:grid-cols-2">
                              <div className="rounded border border-outline bg-surface p-gutter-sm">
                                <div className="mb-1 font-mono text-[10px] uppercase text-on-surface-muted">
                                  Past Submission Snapshot ({session.language})
                                </div>
                                <pre className="overflow-x-auto font-mono text-[11px] text-on-surface">
                                  {session.latestCode || '// No code submitted yet'}
                                </pre>
                              </div>
                              <div className="space-y-1.5 rounded border border-outline bg-surface p-gutter-sm text-[12px]">
                                <div className="flex items-center justify-between font-mono text-[11px]">
                                  <span className="text-primary-bright">
                                    Detected: {session.scorecard?.detectedComplexity || 'N/A'}
                                  </span>
                                  <span className="text-success">
                                    Optimal: {session.scorecard?.optimalComplexity || 'N/A'}
                                  </span>
                                </div>
                                <p className="text-on-surface-variant">
                                  {session.scorecard?.feedback ||
                                    'Session has not completed final rubric evaluation yet.'}
                                </p>
                                {session.scorecard?.reviewerApproval?.reviewerNotes && (
                                  <p className="font-mono text-[11px] text-on-primary-container">
                                    Mentor Note: {session.scorecard.reviewerApproval.reviewerNotes}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
