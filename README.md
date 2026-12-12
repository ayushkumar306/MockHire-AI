# MockHire AI

**Autonomous, Adaptive Technical Interview & Zero-Trust Code Evaluation Platform**

MockHire AI is a full-stack, event-driven monorepo that simulates live software engineering technical interviews. Rather than static LLM chat or simple pass/fail test judges, it greets candidates with a dedicated **Authentication & Candidate Profile Gate**, executes multi-language submissions in isolated sandboxes, retrieves problem rubrics and complexity benchmarks via **Hybrid RAG (`pgvector` + `tsvector` with Reciprocal Rank Fusion)**, orchestrates adaptive follow-up probes through a **cyclic LangGraph state machine**, streams live node telemetry over **Server-Sent Events (SSE)**, and enforces a **Human-in-the-Loop (HITL)** mentor review gate before generating a **5-axis SVG Skill Radar** scorecard.

---

## 1. System Architecture

```mermaid
flowchart LR
    auth["Auth Gate (AuthLandingPage / JWT)"] --> web["React + Monaco IDE (apps/web)"]
    web -->|"REST & EventSource SSE (VITE_API_URL)"| api["Express API Gateway (apps/api)"]
    nginx["Nginx Reverse Proxy (infra/nginx.conf)"] -->|"Local/EC2 proxy_buffering off"| api
    api -->|"Auth & Profiles (/api/auth/*)"| pg["PostgreSQL 16 + pgvector (infra/init.sql)"]
    api -->|"Enqueue Jobs (interview-jobs)"| bullmq["Redis BullMQ"]
    redisPub["Redis Pub/Sub (session:events:id)"] -->|"SSE Frames + 15s Keepalive"| api
    bullmq -->|"Consume Jobs (or Inline Fallback)"| worker["LangGraph Worker (apps/worker)"]
    worker -->|"Publish Node Telemetry"| redisPub
    worker -->|"hybrid_rrf_search() & PostgresSaver"| pg
    worker -->|"Dockerode / Isolated Child Sandbox"| sandbox["Multi-Lang Runner (Python 3.12 / C++20 / Java 21)"]
```

---

## 2. Core Engineering Highlights

### Authentication, Candidate Profiles & Session Ownership
Implemented across [`infra/init.sql`](infra/init.sql), [`apps/api/src/db/ensureSchema.js`](apps/api/src/db/ensureSchema.js), [`apps/api/src/routes/auth.js`](apps/api/src/routes/auth.js), [`apps/web/src/components/AuthModal.jsx`](apps/web/src/components/AuthModal.jsx), and [`apps/web/src/App.jsx`](apps/web/src/App.jsx):
- **Initial Full-Screen Auth Gate (`AuthLandingPage`):** Launches candidates onto a dedicated login and profile view featuring MockHire AI branding, backend warm-up indicator, architecture highlights, **Sign In / Create Account** tabs (`Full Name`, `Email`, `Password`, `Target Role`), and **1-click Continue as Guest** mode.
- **PostgreSQL `users` & Scrypt Security:** Stores user accounts in `users` (`id`, `full_name`, `email`, `password_hash`, `target_role`, `created_at`) with per-user salted `crypto.scryptSync` + `crypto.timingSafeEqual` verification, auto-migrated at startup via `ensureDatabaseSchema()`.
- **Auth Endpoints & JWT Session Linking:**
  - `POST /api/auth/register` & `POST /api/auth/login` validate inputs with Zod and issue signed JWTs.
  - `GET /api/auth/me` verifies bearer tokens (`requireAuth`, rejecting guest tokens with `401`) to hydrate the top-right profile menu and pre-fill Target Role (`SDE-1`, `SDE-2`, `Staff Engineer`, `ML Engineer`).
  - `optionalAuth` on `POST /api/sessions` and `GET /api/sessions` binds `account_id` and `candidate_name` while preserving frictionless Guest demos; clicking **Sign Out** clears local auth/guest state and returns immediately to `AuthLandingPage`.
- **Personal Archive Filtering:** Signed-in users get an **All Sessions / My Sessions** toggle and a **Yours** badge highlight inside [`AnalyticsArchiveView.jsx`](apps/web/src/components/AnalyticsArchiveView.jsx).

### Cyclic LangGraph Engine, Conceptual Probes & 5-Axis Scorecard
Implemented in [`apps/worker/src/graph/interviewGraph.js`](apps/worker/src/graph/interviewGraph.js), [`apps/worker/src/graph/nodes.js`](apps/worker/src/graph/nodes.js), [`apps/api/src/routes/sessions.js`](apps/api/src/routes/sessions.js), and [`apps/web/src/components/ScorecardModal.jsx`](apps/web/src/components/ScorecardModal.jsx):
- **Adaptive Routing Flow:**
  `retrieveQuestion` $\rightarrow$ `runSandbox` $\rightarrow$ `evaluateCode` $\rightarrow$ `followUpProbe` $\rightarrow$ `adaptDifficulty` $\rightarrow$ `hitlGate` $\rightarrow$ `generateScorecard`.
- **Interactive Conceptual Probe Replies (`POST /api/sessions/:id/probe`):** After `evaluateCode` passes, `followUpProbe` streams a dynamic conceptual question (`FOLLOW_UP_QUESTION`). Candidates can reply directly inline inside [`AgentTraceTimeline.jsx`](apps/web/src/components/AgentTraceTimeline.jsx) or click **Finalize & Request Mentor Review** once steps 1–5 complete to route straight into `hitlGate` (`INTERRUPT_REQUIRED` / `AWAITING_REVIEW`) instead of looping turns.
- **Fast Sample Test Runner (`POST /api/sessions/:id/run-sample`):** Executes visible `Example 1`, `Example 2`, and `Custom Input` cases immediately against the candidate's active code without advancing turns or triggering the HITL gate.
- **Persistent Checkpointing & 5-Axis SVG Skill Radar:** Compiled with `PostgresSaver` and resumed idempotently via `Command({ resume })` on `POST /api/sessions/:id/review`. Finalized scorecards render a **5-axis SVG Skill Radar** (`Correctness`, `Optimality`, `Quality`, `Edge Cases`, `System Scale`), hire verdict gauge, Big-O complexity pills, and mentor approval notes.

### Hybrid RAG with Reciprocal Rank Fusion (RRF)
Implemented in [`infra/init.sql`](infra/init.sql) and [`apps/worker/src/rag/hybridRetriever.js`](apps/worker/src/rag/hybridRetriever.js):
- **Dual-Index Knowledge Store:** `knowledge_chunks` stores `PROBLEM_SPEC`, `RUBRIC`, `OPTIMAL_APPROACH`, and `FOLLOW_UP` entries indexed with both an **HNSW cosine-similarity index** (`embedding vector(1536)`) and a **GIN full-text index** (`search_tsv tsvector`).
- **Single-Query RRF Fusion:** `hybrid_rrf_search(...)` fuses dense vector rankings and `ts_rank_cd` lexical rankings via Reciprocal Rank Fusion ($\text{RRF}(d) = \sum \frac{1}{k + r(d)}$ with $k = 60$).
- **Resilient Fallbacks:** Degrades gracefully to lexical-only RRF when `OPENAI_API_KEY` is absent and queries `@langchain/tavily` with a `1500ms` timeout when local context is sparse.

### Zero-Trust Multi-Language Sandbox & Developer Workspace
Implemented in [`apps/worker/src/sandbox/dockerRunner.js`](apps/worker/src/sandbox/dockerRunner.js), [`apps/worker/src/sandbox/harnessBuilder.js`](apps/worker/src/sandbox/harnessBuilder.js), and [`apps/web/src/components/CodeEditorPane.jsx`](apps/web/src/components/CodeEditorPane.jsx):
- **Multi-Language JSON Test Runners:** Wraps candidate solutions in **Python 3.12**, **C++20**, and **Java 21** with per-test execution timing (`durationMs`), `WRONG_ANSWER` expected-vs-actual diffs, and structured `parseCompilerError()` diagnostics while preserving edits across language tab switches.
- **Kernel Isolation & Managed Runtime Fallback:** Enforces `NetworkMode: 'none'`, `256MB` memory/swap cap, `0.5` vCPU (`NanoCpus: 500_000_000`), `PidsLimit: 64`, `ReadonlyRootfs: true`, `CapDrop: ['ALL']`, and `SIGKILL` timeouts via `dockerode`; when a Docker socket is unavailable (such as Render standard services), automatically falls back to an isolated temporary directory via `child_process` (`python3`, `g++ -std=c++20`, `javac`/`java`).
- **Workspace Telemetry & Archive Hydration:** Includes a live elapsed interview timer badge, non-blocking `/api/health` backend warm-up, a resizable/collapsible bottom drawer for **Test Case Results** and **Execution Logs**, and a **Session Archive** featuring real PostgreSQL cohort KPIs, SVG readiness trajectory, topic mastery bars, JSON report export, and one-click **Resume in Workspace** state hydration (`hydrateStream`).

### Real-Time Telemetry via SSE
Implemented across [`apps/api/src/routes/stream.js`](apps/api/src/routes/stream.js), [`infra/nginx.conf`](infra/nginx.conf), and [`apps/web/src/hooks/useInterviewStream.js`](apps/web/src/hooks/useInterviewStream.js):
- Worker nodes (and inline API fallback execution when no active BullMQ worker is detected) publish typed events (`NODE_STARTED`, `NODE_COMPLETED`, `TEST_CASE_RESULT`, `FOLLOW_UP_QUESTION`, `INTERRUPT_REQUIRED`, `SCORECARD_READY`) over Redis Pub/Sub (`session:events:{sessionId}`).
- Express bridges the channel to `text/event-stream` with `15s` `:keepalive` heartbeats and Nginx `proxy_buffering off;`, while `useInterviewStream.js` reconnects with exponential backoff.

---

## 3. Local Quickstart & Verification

### 1. Environment Setup
```bash
cp .env.example .env
```

### 2. Pull Sandbox Runner Images & Boot the Stack
```bash
docker pull python:3.12-slim
docker pull gcc:14-bookworm
docker pull eclipse-temurin:21-jdk-alpine
docker compose -f infra/docker-compose.yml up --build -d
```
Access the UI at `http://localhost` (via Nginx) or `http://localhost:5173` (Vite dev server).

### 3. Linting, Tests & Production Build
```bash
npm install
npm run lint
npm test
npm --workspace=@mockhire/web run build
```

**Automated Test Coverage (`43` passing Vitest tests):**
- `@mockhire/api`: **15 tests** (`apps/api/test/api.test.js`) — healthcheck, auth registration/scrypt login/`/api/auth/me`, `optionalAuth` session ownership, BullMQ/inline submission routing, `/run-sample`, `/probe` HITL trigger, `/review` resume, rate limiting, and CORS origin checks.
- `@mockhire/web`: **20 tests** (`apps/web/test/web.test.jsx`) — `AuthLandingPage` gate + Guest/Sign In/Sign Out lifecycle, `AuthModal`, `AnalyticsArchiveView` real KPIs/Reset Filters/Resume in Workspace/`My Sessions` filtering, `CodeEditorPane` diffs & shortcuts, `ProblemPanel`, `AgentTraceTimeline` conceptual probes & HITL approval, `ScorecardModal` 5-axis SVG radar, and `useInterviewStream` hydration.
- `@mockhire/worker`: **8 tests** (`apps/worker/test/worker.test.js`) — `harnessBuilder` Python/C++20/Java 21 wrappers & compiler diagnostics, Hybrid RRF + Tavily retrieval, LangGraph `followUpProbe` + `hitlGate` routing, and `dockerRunner` fallback behavior.

---

## 4. Production Hosting & CI/CD

### Vercel (Frontend) + Render (Backend, Worker, PostgreSQL, Redis)
- **Frontend (`apps/web`):** Configured with [`apps/web/vercel.json`](apps/web/vercel.json) SPA rewrites (`/(.*) -> /index.html`) and [`apps/web/src/config/api.js`](apps/web/src/config/api.js) reading `VITE_API_URL` across REST, Auth, and SSE endpoints.
- **Backend & Worker ([`render.yaml`](render.yaml)):** Defines a Render Blueprint provisioning managed **PostgreSQL 16** (`mockhire-db`), **Redis KeyValue** (`mockhire-redis`), the **Express Web Service** (`mockhire-api` with `PORT=10000`, `/api/health`, `CORS_ORIGIN`, `JWT_SECRET`), and the **Background Worker** (`mockhire-worker`).

### GitHub Actions AWS EC2 Pipeline
The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) deploys pushes on `main` (and `workflow_dispatch`) to AWS EC2 (`ec2-user`) via SCP/SSH and rebuilds the stack with `docker compose -f infra/docker-compose.yml up -d --build --remove-orphans`.
