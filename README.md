# MockHire AI

**Autonomous, Adaptive Technical Interview & Zero-Trust Code Evaluation Platform**

MockHire AI is a full-stack, event-driven monorepo that simulates live software engineering technical interviews. Rather than static chat or simple pass/fail test judges, it executes candidate code in hardened, ephemeral Docker containers, retrieves problem rubrics and complexity benchmarks via **Hybrid RAG (`pgvector` + `tsvector` with Reciprocal Rank Fusion)**, orchestrates adaptive follow-up probes through a **cyclic LangGraph state machine**, streams live node telemetry over **Server-Sent Events (SSE)**, and enforces a **Human-in-the-Loop (HITL)** mentor review gate before finalizing the placement scorecard.

---

## 1. System Architecture

```mermaid
flowchart LR
    web["React + Monaco Editor (apps/web)"] -->|"HTTP & EventSource SSE"| nginx["Nginx Reverse Proxy (infra/nginx.conf)"]
    nginx -->|"proxy_buffering off (SSE) & /api/*"| api["Express API Gateway (apps/api)"]
    api -->|"Enqueue Jobs (interview-jobs)"| bullmq["Redis BullMQ"]
    redisPub["Redis Pub/Sub (session:events:id)"] -->|"SSE Frames + 15s Keepalive"| api
    bullmq -->|"Consume Jobs"| worker["LangGraph Worker (apps/worker)"]
    worker -->|"Publish Node Telemetry"| redisPub
    worker -->|"hybrid_rrf_search() & PostgresSaver"| pg["PostgreSQL 16 + pgvector (infra/init.sql)"]
    worker -->|"Ephemeral Hardened Containers"| sandbox["Dockerode Sandbox (Python 3 / C++20 / Java 21)"]
```

---

## 2. Core Engineering Highlights

### Hybrid RAG with Reciprocal Rank Fusion (RRF)
Implemented in [`infra/init.sql`](infra/init.sql) and [`apps/worker/src/rag/hybridRetriever.js`](apps/worker/src/rag/hybridRetriever.js):
- **Dual-Index Knowledge Store:** `knowledge_chunks` stores `PROBLEM_SPEC`, `RUBRIC`, `OPTIMAL_APPROACH`, and `FOLLOW_UP` entries indexed with both an **HNSW cosine-similarity index** (`embedding vector(1536)`) and a **GIN full-text index** (`search_tsv tsvector`).
- **Single-Query RRF Fusion:** `hybrid_rrf_search(...)` fuses dense vector rankings and `ts_rank_cd` lexical rankings via Reciprocal Rank Fusion ($\text{RRF}(d) = \sum \frac{1}{k + r(d)}$ with $k = 60$).
- **Resilient Fallbacks:** Gracefully degrades to lexical-only RRF when `OPENAI_API_KEY` is absent, and queries `@langchain/tavily` under a strict 3.5s timeout when local context is sparse.

### Cyclic LangGraph Engine & HITL Gate
Implemented in [`apps/worker/src/graph/interviewGraph.js`](apps/worker/src/graph/interviewGraph.js) and [`apps/worker/src/graph/nodes.js`](apps/worker/src/graph/nodes.js):
- **Adaptive Execution Flow:**
  `retrieveQuestion` $\rightarrow$ `runSandbox` $\rightarrow$ `evaluateCode` $\rightarrow$ `followUpProbe` (on passing submissions) $\rightarrow$ `adaptDifficulty` $\rightarrow$ `hitlGate` $\rightarrow$ `generateScorecard`.
- **Interactive Follow-Up Probe:** After `evaluateCode` passes, `followUpProbe` generates a dynamic conceptual follow-up question (e.g., optimizing auxiliary space or scaling to distributed datasets), advances `current_turn`, and streams `FOLLOW_UP_QUESTION` (`kind: 'conceptual_probe'`) to the UI.
- **Persistent Checkpointing & HITL Moderation:** Compiled with `PostgresSaver` so sessions survive restarts. `hitlGate` sets session status to `AWAITING_REVIEW` and invokes LangGraph `interrupt()`, resuming idempotently via `Command({ resume })` when a mentor submits `POST /api/sessions/:id/review`.

### Zero-Trust Multi-Language Sandbox
Implemented in [`apps/worker/src/sandbox/dockerRunner.js`](apps/worker/src/sandbox/dockerRunner.js) and [`apps/worker/src/sandbox/harnessBuilder.js`](apps/worker/src/sandbox/harnessBuilder.js):
- **Multi-Language JSON Test Runners:** Wraps candidate `solve` functions in **Python 3**, **C++20**, and **Java 21** with per-test execution timing (`durationMs`), structured `WRONG_ANSWER` expected-vs-actual diffs, and `parseCompilerError()` diagnostics for GCC, `javac`, and Python tracebacks.
- **Kernel & Resource Isolation:**
  - `NetworkMode: 'none'` (`NetworkDisabled: true`)
  - `Memory: 256MB`, `MemorySwap: 256MB`, `NanoCpus: 500_000_000` (0.5 vCPU), `PidsLimit: 64`
  - `ReadonlyRootfs: true` with size-capped `tmpfs` (`/tmp:rw,noexec,nosuid,size=64m`)
  - `User: '1000:1000'`, `CapDrop: ['ALL']`, `SecurityOpt: ['no-new-privileges']`
  - Host-enforced `SIGKILL` timeout (`5000ms` default) and guaranteed `container.remove({ force: true })` in `finally`.

### Real-Time Telemetry via SSE
Implemented across [`apps/api/src/routes/stream.js`](apps/api/src/routes/stream.js), [`infra/nginx.conf`](infra/nginx.conf), [`apps/web/src/hooks/useInterviewStream.js`](apps/web/src/hooks/useInterviewStream.js), and [`apps/web/src/components/AgentTraceTimeline.jsx`](apps/web/src/components/AgentTraceTimeline.jsx):
- Worker nodes publish typed events (`NODE_STARTED`, `NODE_COMPLETED`, `TEST_CASE_RESULT`, `FOLLOW_UP_QUESTION`, `INTERRUPT_REQUIRED`, `SCORECARD_READY`) to Redis Pub/Sub (`session:events:{sessionId}`).
- Express bridges the channel to `text/event-stream` with `15s` `:keepalive` heartbeats, while Nginx disables buffering (`proxy_buffering off;`, `proxy_cache off;`).
- `useInterviewStream.js` consumes the stream via `EventSource` with exponential-backoff auto-reconnect and updates `AgentTraceTimeline.jsx` in real time.

---

## 3. Local Quickstart & Testing

### 1. Environment Setup
```bash
cp .env.example .env
```

### 2. Pull Sandbox Runner Images & Boot the Stack
```bash
docker pull python:3.12-slim
docker pull gcc:13
docker pull eclipse-temurin:21-jdk-alpine
docker compose -f infra/docker-compose.yml up --build -d
```
Access the UI at `http://localhost` (via Nginx) or `http://localhost:5173` (Vite dev server).

### 3. Run Linting & Automated Tests
```bash
npm install
npm run lint
npm test
npm run build
```

---

## 4. CI/CD & AWS Deployment

The GitHub Actions workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on pushes and PRs to `main`:
1. **Static Analysis & Unit/Integration Tests:** Runs `npm ci`, `npm run lint` (ESLint across `apps/`), `npm test` (Vitest suites for `api`, `worker`, and `web`), and `npm run build`.
2. **Multi-Stage Docker Builds:** Builds production images from [`apps/web/Dockerfile`](apps/web/Dockerfile), [`apps/api/Dockerfile`](apps/api/Dockerfile), and [`apps/worker/Dockerfile`](apps/worker/Dockerfile) tagged with `${{ github.sha }}` and `latest`.
3. **AWS ECR & EC2 Deployment:** Pushes images to Amazon ECR via `aws-actions/amazon-ecr-login` and rolls out updates on EC2 over SSH (`docker compose up -d --remove-orphans`).

# MockHire-AI
