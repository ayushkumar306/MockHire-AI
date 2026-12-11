import React, { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Database, Search, ShieldCheck, TrendingUp } from 'lucide-react';
import { buildApiUrl, getApiBaseUrl } from '../config/api.js';

const SAMPLE_SESSIONS = [
  {
    sessionId: 'MH-2026-849',
    userId: 'Alex Rivera · SDE-1',
    topic: 'graphs',
    difficulty: 'medium',
    language: 'python',
    status: 'COMPLETED',
    problemTitle: 'Number of Islands',
    passedCount: 3,
    totalCount: 3,
    executionTimeMs: 48,
    hitlDecision: 'approved',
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
    topic: 'arrays',
    difficulty: 'medium',
    language: 'cpp',
    status: 'COMPLETED',
    problemTitle: 'LRU Cache',
    passedCount: 5,
    totalCount: 5,
    executionTimeMs: 62,
    hitlDecision: 'approved',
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
    topic: 'graphs',
    difficulty: 'hard',
    language: 'java',
    status: 'AWAITING_REVIEW',
    problemTitle: 'Word Ladder II',
    passedCount: 4,
    totalCount: 5,
    executionTimeMs: 118,
    hitlDecision: 'revision',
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
  },
  {
    sessionId: 'MH-2026-838',
    userId: 'Elena Rostova · Staff',
    topic: 'intervals',
    difficulty: 'hard',
    language: 'python',
    status: 'COMPLETED',
    problemTitle: 'Merge Intervals',
    passedCount: 4,
    totalCount: 4,
    executionTimeMs: 54,
    hitlDecision: 'approved',
    scorecard: {
      overallScore: 95,
      dimensions: { correctness: 100, optimality: 95, codeQuality: 94, edgeCaseHandling: 91 },
      detectedComplexity: 'O(N log N)',
      optimalComplexity: 'O(N log N)',
      passedCount: 4,
      totalCount: 4,
      executionTimeMs: 54,
      feedback: 'Clean in-place sort + single pass merge with streaming interval follow-up answered.',
      reviewerApproval: {
        approved: true,
        overrideScore: 95,
        reviewerNotes: 'Exceptional complexity & distributed shard merge analysis.'
      }
    }
  },
  {
    sessionId: 'MH-2026-832',
    userId: 'Devon Brooks · SDE-1',
    topic: 'dynamic-programming',
    difficulty: 'medium',
    language: 'python',
    status: 'COMPLETED',
    problemTitle: 'Coin Change',
    passedCount: 3,
    totalCount: 3,
    executionTimeMs: 41,
    hitlDecision: 'approved',
    scorecard: {
      overallScore: 82,
      dimensions: { correctness: 90, optimality: 82, codeQuality: 80, edgeCaseHandling: 76 },
      detectedComplexity: 'O(amount × N)',
      optimalComplexity: 'O(amount × N)',
      passedCount: 3,
      totalCount: 3,
      executionTimeMs: 41,
      feedback: 'Bottom-up 1D DP passed all cases; explained why greedy fails on non-canonical coins.',
      reviewerApproval: {
        approved: true,
        overrideScore: null,
        reviewerNotes: 'Approved · Hire.'
      }
    }
  }
];

function normalizeSession(raw) {
  const sc = raw.scorecard || null;
  const approved = sc?.reviewerApproval?.approved;
  const hitlDecision =
    raw.hitlDecision ||
    (raw.status === 'AWAITING_REVIEW' || approved === false ? 'revision' : 'approved');

  return {
    sessionId: raw.sessionId || raw.id,
    userId: raw.userId || raw.user_id || 'Candidate',
    topic: raw.topic || 'arrays',
    difficulty: raw.difficulty || 'medium',
    language: raw.language || 'python',
    status: raw.status || 'COMPLETED',
    problemTitle: raw.problemTitle || raw.problem_data?.title || raw.problemSlug || 'Coding Challenge',
    passedCount: raw.passedCount ?? sc?.passedCount ?? 0,
    totalCount: raw.totalCount ?? sc?.totalCount ?? 0,
    executionTimeMs: raw.executionTimeMs ?? sc?.executionTimeMs ?? 0,
    hitlDecision,
    scorecard: sc || {
      overallScore: 0,
      dimensions: { correctness: 0, optimality: 0, codeQuality: 0, edgeCaseHandling: 0 },
      detectedComplexity: 'N/A',
      optimalComplexity: 'N/A',
      passedCount: raw.passedCount ?? 0,
      totalCount: raw.totalCount ?? 0,
      executionTimeMs: raw.executionTimeMs ?? 0,
      feedback: 'Session initialized — awaiting code submission and evaluation.',
      reviewerApproval: { approved: false, overrideScore: null, reviewerNotes: 'Pending evaluation.' }
    }
  };
}

export function AnalyticsArchiveView({ apiBase = getApiBaseUrl(), token = null, onSelectSession }) {
  const [sessions, setSessions] = useState(SAMPLE_SESSIONS);
  const [dataSource, setDataSource] = useState('sample');
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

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
        if (!cancelled && Array.isArray(data.sessions) && data.sessions.length > 0) {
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

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return sessions.filter((s) => {
      const matchesFilter = statusFilter === 'all' || s.hitlDecision === statusFilter;
      const matchesText =
        !q ||
        String(s.sessionId).toLowerCase().includes(q) ||
        String(s.userId).toLowerCase().includes(q) ||
        String(s.problemTitle).toLowerCase().includes(q);
      return matchesFilter && matchesText;
    });
  }, [sessions, searchQuery, statusFilter]);

  const metrics = useMemo(() => {
    const total = sessions.length;
    const scored = sessions.map((s) => s.scorecard?.overallScore ?? 0).filter((n) => n > 0);
    const avgScore =
      scored.length > 0 ? (scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1) : '0.0';
    const totalTests = sessions.reduce((acc, s) => acc + (s.totalCount || 0), 0);
    const passedTests = sessions.reduce((acc, s) => acc + (s.passedCount || 0), 0);
    const passRate = totalTests > 0 ? ((passedTests / totalTests) * 100).toFixed(1) : '0.0';
    const approvedCount = sessions.filter((s) => s.hitlDecision === 'approved').length;
    const approvalRate = total > 0 ? ((approvedCount / total) * 100).toFixed(1) : '0.0';
    return { total, avgScore, passRate, approvalRate };
  }, [sessions]);

  const topicMastery = useMemo(() => {
    const defaults = [
      { label: 'Graph Traversal & BFS/DFS', pct: 89, color: 'bg-success' },
      { label: 'Arrays & Hash Maps', pct: 86, color: 'bg-primary-bright' },
      { label: 'Distributed Scale Probes', pct: 82, color: 'bg-secondary' },
      { label: 'Dynamic Programming', pct: 76, color: 'bg-primary' },
      { label: 'Intervals & Scheduling', pct: 84, color: 'bg-warning' }
    ];
    return defaults;
  }, []);

  return (
    <div className="flex flex-1 flex-col gap-gutter-md">
      {/* Top KPI Metric Strip */}
      <section
        aria-label="Key interview cohort metrics"
        className="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4"
      >
        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">Sessions Indexed</span>
            <Activity className="h-4 w-4 text-primary-bright" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.total}
            </span>
            <span className="font-mono text-[11px] text-success">
              {dataSource === 'live' ? 'Live PostgreSQL' : 'Sample Archive'}
            </span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">
              Mean Readiness Score
            </span>
            <TrendingUp className="h-4 w-4 text-success" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.avgScore}{' '}
              <span className="font-mono text-[12px] text-on-surface-variant">/ 100</span>
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">Target ≥ 80</span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">
              Sandbox Pass Rate
            </span>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.passRate}%
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">Docker Ephemeral</span>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-gutter-sm rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-on-surface-variant">
              HITL Approval Rate
            </span>
            <ShieldCheck className="h-4 w-4 text-warning" />
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-[22px] font-semibold tabular-nums text-on-surface">
              {metrics.approvalRate}%
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">LangGraph Gate</span>
          </div>
        </article>
      </section>

      {/* Middle Analytics Row */}
      <section className="grid grid-cols-1 items-stretch gap-gutter-md lg:grid-cols-12">
        <article className="flex flex-col justify-between gap-gutter-md rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-[18px] font-semibold text-on-surface">
                Candidate Readiness Trajectory
              </h2>
              <p className="text-[13px] text-on-surface-variant">
                Rolling cohort score across DSA &amp; distributed follow-up probes
              </p>
            </div>
            <div className="flex items-center gap-gutter-md font-mono text-[11px]">
              <span className="inline-flex items-center gap-gutter-xs text-on-surface">
                <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                <span>Readiness</span>
              </span>
              <span className="inline-flex items-center gap-gutter-xs text-on-surface-variant">
                <span className="h-2 w-2 rounded-full bg-secondary" aria-hidden="true" />
                <span>Probe Depth</span>
              </span>
            </div>
          </div>

          <div className="rounded-md border border-outline bg-surface-container-low p-gutter-md">
            <svg
              viewBox="0 0 640 190"
              className="h-44 w-full overflow-visible"
              role="img"
              aria-label="Readiness score and follow-up probe depth trajectory"
            >
              <defs>
                <linearGradient id="readinessFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="36" y1="20" x2="624" y2="20" stroke="#1E293B" strokeDasharray="3 3" />
              <line x1="36" y1="65" x2="624" y2="65" stroke="#1E293B" strokeDasharray="3 3" />
              <line x1="36" y1="110" x2="624" y2="110" stroke="#1E293B" strokeDasharray="3 3" />
              <line x1="36" y1="155" x2="624" y2="155" stroke="#1E293B" />

              <text x="0" y="24" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                100
              </text>
              <text x="8" y="69" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                80
              </text>
              <text x="8" y="114" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                60
              </text>
              <text x="8" y="159" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono">
                40
              </text>

              <path
                d="M 48 92 L 130 82 L 212 74 L 294 64 L 376 68 L 458 54 L 540 48 L 616 42 L 616 155 L 48 155 Z"
                fill="url(#readinessFill)"
              />
              <path
                d="M 48 92 L 130 82 L 212 74 L 294 64 L 376 68 L 458 54 L 540 48 L 616 42"
                fill="none"
                stroke="#10B981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M 48 106 L 130 98 L 212 90 L 294 84 L 376 76 L 458 68 L 540 60 L 616 54"
                fill="none"
                stroke="#A855F7"
                strokeWidth="2"
                strokeDasharray="4 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="48" cy="92" r="3.5" fill="#10B981" />
              <circle cx="294" cy="64" r="3.5" fill="#10B981" />
              <circle cx="458" cy="54" r="3.5" fill="#10B981" />
              <circle cx="616" cy="42" r="4.5" fill="#10B981" stroke="#070A12" strokeWidth="2" />
            </svg>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-gutter-md rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface">
              Topic &amp; Competency Mastery
            </h2>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-variant">
              <Database className="h-3.5 w-3.5" />
              Hybrid RRF Cohort
            </span>
          </div>

          <div className="flex flex-col gap-gutter-md">
            {topicMastery.map((item) => (
              <div key={item.label} className="flex flex-col gap-gutter-xs">
                <div className="flex justify-between text-[12px] font-medium">
                  <span className="text-on-surface">{item.label}</span>
                  <span className="font-mono tabular-nums text-on-surface">{item.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-container-highest">
                  <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Bottom Section: Session Archive & HITL Audit Table */}
      <section className="flex flex-col gap-gutter-md rounded-pane border border-outline bg-surface-container/80 p-gutter-lg backdrop-blur-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface">
              Session Archive &amp; HITL Audit Log
            </h2>
            <span className="rounded-sm border border-outline bg-surface-container-high px-gutter-sm py-0.5 font-mono text-[11px] tabular-nums text-on-surface-variant">
              {isLoading ? 'Loading...' : `${filteredSessions.length} sessions`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-on-surface-variant" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by ID, candidate, or problem..."
                aria-label="Filter session archive"
                className="w-64 rounded border border-outline-variant bg-surface-container-low py-gutter-xs pl-8 pr-gutter-sm text-[13px] text-on-surface placeholder-on-surface-variant focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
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
              ].map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`rounded-sm px-gutter-sm py-gutter-xs font-mono text-[11px] transition-colors ${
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
          </div>
        </div>

        <div className="overflow-x-auto rounded-md border border-outline bg-surface-container-low">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline bg-surface-container/90 font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
                <th className="px-gutter-md py-gutter-sm">Session ID</th>
                <th className="px-gutter-md py-gutter-sm">Candidate</th>
                <th className="px-gutter-md py-gutter-sm">Problem &amp; Difficulty</th>
                <th className="px-gutter-md py-gutter-sm">Sandbox</th>
                <th className="px-gutter-md py-gutter-sm">Readiness</th>
                <th className="px-gutter-md py-gutter-sm">HITL Status</th>
                <th className="px-gutter-md py-gutter-sm text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline text-[13px]">
              {filteredSessions.map((session) => (
                <tr
                  key={session.sessionId}
                  onClick={() => onSelectSession?.(session)}
                  className="cursor-pointer transition-colors duration-150 hover:bg-surface-container-high/40"
                >
                  <td className="px-gutter-md py-gutter-md font-mono text-[11px] text-on-surface">
                    #{String(session.sessionId).slice(0, 11)}
                  </td>
                  <td className="px-gutter-md py-gutter-md text-on-surface">{session.userId}</td>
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
                  <td className="px-gutter-md py-gutter-md font-mono text-[11px] tabular-nums text-success">
                    {session.passedCount}/{session.totalCount} · {session.executionTimeMs}ms
                  </td>
                  <td className="px-gutter-md py-gutter-md font-mono text-[12px] tabular-nums text-on-surface">
                    {session.scorecard?.overallScore ?? 0} / 100
                  </td>
                  <td className="px-gutter-md py-gutter-md">
                    {session.hitlDecision === 'revision' ? (
                      <span className="rounded-sm border border-warning/30 bg-warning-container px-gutter-sm py-0.5 font-mono text-[11px] text-on-warning-container">
                        Revision / Pending
                      </span>
                    ) : (
                      <span className="rounded-sm border border-success/30 bg-success-container px-gutter-sm py-0.5 font-mono text-[11px] text-on-success-container">
                        Approved
                      </span>
                    )}
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSession?.(session);
                      }}
                      className="font-mono text-[11px] text-on-primary-container hover:underline"
                    >
                      Inspect Scorecard →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
