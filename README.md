<div align="center">

# GhostApply

**Evidence-grounded job discovery for early-career software roles.**

![Release v3.0.0](https://img.shields.io/badge/release-v3.0.0-818cf8?style=flat-square)
![React 18](https://img.shields.io/badge/React-18-818cf8?style=flat-square)
![Node.js 24](https://img.shields.io/badge/Node.js-24-818cf8?style=flat-square)
![PostgreSQL and pgvector](https://img.shields.io/badge/PostgreSQL-pgvector-818cf8?style=flat-square)

[Live application](https://ghostapply-lrte.onrender.com) · [v3.0.0 release](https://github.com/Saurabh-Code88/GhostApply/tree/v3.0.0) · [Source](https://github.com/Saurabh-Code88/GhostApply)

</div>

> **Personal private beta.** Sign-in requires an existing account; public registration is disabled. Render Free can sleep when idle, so the first request may take longer. Feature development is frozen for v3.0.0.

[![GhostApply dashboard showing 60 saved and indexed jobs, eight companies, and a ready knowledge base](docs/screenshots/dashboard-overview.png)](docs/screenshots/dashboard-overview.png)

*Production Overview, 5 December 2026: 60 saved and indexed documents, 394 evidence passages, and no pending or stale documents. These are observed snapshot counts, not permanent metrics.*

GhostApply turns configured public Greenhouse listings into a searchable, source-backed job knowledge base. Candidates can browse roles, inspect employer qualifications, and compare explicit requirements with confirmed personal facts. Semantic retrieval, keyword search, and optional AI evidence selection serve the same goal: make the evidence behind each recommendation inspectable.

## Key capabilities

- **Job discovery:** curated board profiles, India and explicitly India-eligible remote classification, experience and role metadata, deduplication, and per-company fetch summaries.
- **Automatic incremental indexing:** new and changed documents become searchable in the background; unchanged documents reuse valid embeddings. Saved jobs and searchable documents have separate status counts.
- **Constrained natural-language search:** role alternatives such as backend **OR** full stack, QA intent, experience ranges, geography, and explicit company intent. User-selected filters take precedence; mandatory constraints are not silently relaxed.
- **Inspectable evidence:** required, preferred, and uncertain qualifications link to current source passages and original application URLs.
- **Optional personalization:** locally parsed resume skills and confirmed candidate facts influence ranking and eligibility review. Ordinary search works without a resume or an LLM key.
- **Separate Search and Ask AI actions:** Search is LLM-free. Ask AI optionally uses Groq to select from retrieved evidence; invalid or unavailable generation falls back to retrieval results.

## Product walkthrough

The images below are original production captures. Click an image to inspect its full-resolution text. Personalization being enabled does not establish eligibility.

### Discover roles and inspect the original listing

[![Discover Jobs with a 60-opportunity list, experience labels, and a selected employer listing](docs/screenshots/job-discovery.png)](docs/screenshots/job-discovery.png)

*Saved roles remain browsable independently of AI generation. The detail pane provides source metadata and an original application link; experience labels do not guarantee eligibility.*

### Search first; request AI selection explicitly

[![Ask AI workspace with an internship query, optional resume toggle, and separate Search jobs and Ask AI controls](docs/screenshots/ask-ai-workspace.png)](docs/screenshots/ask-ai-workspace.png)

*LLM-free search and Groq-powered evidence selection are separate actions. Personalization is opt-in, and strict constraints can be refined before submitting.*

### Review applied constraints and personalized results

[![Personalized internship results showing applied role alternatives, India eligibility, and verified AI evidence selection](docs/screenshots/personalized-ai-results.png)](docs/screenshots/personalized-ai-results.png)

*The captured response shows five matching roles, explicit OR-role constraints, and a validated AI evidence selection. The detailed source passages and individual eligibility checks are below the captured area; this image does not demonstrate a specific conflict.*

### Keep resume processing and candidate confirmation explicit

[![My Resume showing saved-resume status, PDF replacement controls, and the introduction to the confirmed candidate profile](docs/screenshots/resume-workspace.png)](docs/screenshots/resume-workspace.png)

*Resume text is not displayed in this view. The candidate-profile introduction explains that suggestions remain unconfirmed until saved; academic values are outside the capture.*

## The problem

A large vacancy list is not necessarily useful to a new graduate. Senior roles, unclear experience requirements, geographic restrictions, and academic eligibility rules can make relevant opportunities difficult to identify. Generic AI summaries can also obscure which claims came from the employer.

GhostApply focuses on a narrower workflow: discover software roles from configured public Greenhouse boards, search current employer evidence, and compare explicit requirements with facts the candidate has confirmed. It does not submit applications or guarantee eligibility.

## System architecture

```mermaid
flowchart TD
    User[Authenticated candidate] --> UI[React + Vite static frontend / Render]
    UI -->|HTTPS + bearer JWT| API[Express API / Render Docker service]
    API --> Auth[Authentication + owner-scoped access]
    API --> Ingest[Bounded Greenhouse ingestion]
    Ingest -->|Public read-only board requests| GH[Greenhouse Job Board API]
    Ingest -->|Normalized documents + fingerprints| DB[(Neon PostgreSQL + pgvector)]
    Ingest -->|Wake worker after fetch| Worker[Single-process incremental indexer]
    Worker -->|Pending state + durable retries| DB
    Worker --> Model[Local MiniLM / q8 / 384 dimensions]
    Model -->|Atomic chunk publication| DB
    API --> Search[Strict filters + keyword/vector retrieval]
    Search --> DB
    Search -->|Query embedding| Model
    Search --> Eligibility[Local profile comparison + cited evidence]
    Eligibility -->|Optional explicit Ask AI| Groq[Groq evidence selection]
```

One PostgreSQL database stores application data, document chunks, vectors, and indexing retry state. There is no Redis dependency, separate vector database, or external embedding service in the active RAG pipeline. See the [architecture notes](docs/RAG_ARCHITECTURE.md) and [deployment runbook](docs/RENDER.md) for implementation history and operational detail.

## End-to-end RAG pipeline

1. **Discover and normalize.** Fetch configured Greenhouse boards with bounded concurrency and timeouts. Normalize employer text, classify role/experience/geography, and save owner-scoped records with document fingerprints.
2. **Detect changes.** A successful fetch wakes the indexer without waiting for all inference. PostgreSQL pending state also supports recovery after restart.
3. **Chunk and embed locally.** Paragraph-aware, tokenizer-bounded windows use a 224-token budget with overlap. Cached `Xenova/all-MiniLM-L6-v2` produces normalized, mean-pooled, q8 **384-dimensional** embeddings through Transformers.js and ONNX Runtime.
4. **Publish safely.** Inference runs outside database transactions. Publication rechecks the source fingerprint and atomically publishes the complete chunk generation. Stale evidence is excluded from retrieval.
5. **Retrieve and rank.** Apply owner, freshness, and hard metadata constraints before combining PostgreSQL English full-text search and exact pgvector cosine rankings with reciprocal rank fusion. Optional skill overlap adds a smaller personalization ranking signal.
6. **Render evidence.** Read-time selection suppresses standalone headings, incomplete clauses, repeated qualifications, testimonials, and marketing where recognized. Source references retain job, chunk, and document identity.
7. **Optionally select with AI.** A bounded Groq request receives the question and retrieved employer evidence. Output is validated against the retrieval-session source allowlist, and sources are rechecked before returning it. This verifies provenance and selection structure, not every possible semantic interpretation.

The document-chunk search currently uses exact vector search rather than an HNSW index. Keyword-only retrieval can remain available over current indexed evidence when local query embedding is unavailable.

## Resume personalization and eligibility

My Resume accepts a PDF up to **5 MiB**. The backend stores parsed text in PostgreSQL and removes the temporary upload. Active personalization reads saved text locally; it does not require the historical resume-embedding action.

Candidates can confirm or correct optional graduation year, degree, field of study, CGPA with scale, professional and internship experience, location preferences, availability, and technical skills. Suggested information is not automatically confirmed.

Eligibility extraction examines the **complete current employer document**, independently of the top semantic passages and displayed qualification limit. A known conflict requires both a corresponding confirmed candidate fact and current source-backed employer evidence. Missing facts, unsupported equivalences, or an uncitable requirement remain uncertain. CGPA is not converted to a percentage.

The three outcomes are **No known eligibility conflicts**, **Needs verification**, and **Known eligibility conflict**. Personalized ranking prioritizes these outcomes within a bounded retrieved shortlist and exposes lower-ranked roles; it is not an exhaustive eligibility filter or a compatibility percentage.

## Technology stack

| Layer | Implementation |
| --- | --- |
| Interface | React 18, Vite, CSS, Mermaid documentation |
| API | Node.js 24, Express, Prisma, node-postgres |
| Storage | PostgreSQL, pgvector, seven reviewed Prisma migrations |
| Retrieval | PostgreSQL full-text search, cosine similarity, reciprocal rank fusion |
| Local inference | Transformers.js 3.8.1, ONNX Runtime, quantized MiniLM |
| Optional generation | Groq with structured evidence-selection validation |
| Authentication | bcrypt password hashing, issuer/audience-bound HS256 JWTs |
| Delivery | Multi-stage Docker, Render backend + static frontend, Neon Singapore |

## Engineering decisions

- **PostgreSQL as the durable work source:** pending document state and fingerprint-specific retry records avoid another queue service. Bounded owner turns provide fairness; advisory locks protect overlapping operations.
- **One shared local model:** a single active background indexing operation and foreground-priority inference admission bound contention. Concurrent expensive requests can receive a busy response instead of entering an unbounded queue.
- **Freshness over apparent coverage:** a changed document cannot contribute outdated evidence while awaiting reindexing. Already-current documents remain searchable during background work.
- **Eligibility separate from relevance:** a semantically relevant passage may omit a mandatory graduation restriction. Full-document requirement extraction and current passage citations address that failure mode.
- **Deterministic search before generation:** discovery, retrieval, and eligibility do not depend on Groq availability. Ask AI is an explicit, optional step.

## Security and privacy

Production registration is closed. Passwords use bcrypt with cost 12; access tokens expire after one hour. Authentication-derived ownership scopes jobs, resumes, profiles, chunks, and retrieval. The frontend keeps its bearer token in session storage.

The backend uses parameterized SQL, exact allowed origins, request/upload limits, authentication and expensive-operation rate limits, sanitized errors, and validated application links. Production startup rejects insecure required configuration and verifies migration checksums without applying migrations. Neon uses a direct, certificate-verified TLS connection because advisory locks require session affinity.

The active Ask AI path keeps resume text and candidate facts out of its provider prompt; the **question and retrieved employer passages do leave the backend** when generation is requested. A retained, separate legacy resume-profile endpoint can send bounded resume text on explicit request and is outside the normal personalization workflow.

The runtime container is non-root and excludes npm, npx, and migration tooling. Verified public model assets are bundled; private environment files, uploads, caches, and backups are excluded from build contexts. The separate operator image handles reviewed migrations and private account initialization. The [security assessment](docs/RUNTIME_SECURITY.md) documents remaining OS advisories and scoped exceptions; this is not a zero-vulnerability claim.

## Local development

Requires **Node.js 24**, npm, and PostgreSQL with pgvector. Docker is optional for running the database. Use a fresh development database, never the production connection string.

```powershell
git clone https://github.com/Saurabh-Code88/GhostApply.git
cd GhostApply
```

For the included database service, set `POSTGRES_PASSWORD` privately in your shell before running:

```powershell
docker compose up -d postgres
```

It publishes PostgreSQL on `127.0.0.1:5433`. Copy [the backend template](backend/.env.example) to `backend/.env` and set a matching local `DATABASE_URL` and a strong random `JWT_SECRET` of at least 32 bytes. Keep `NODE_ENV=development`, `FRONTEND_URL=http://localhost:5173`, and `TRUST_PROXY=0`. Groq is optional. Never commit private environment files.

```powershell
# Backend terminal, from repository root
cd backend
$env:ONNXRUNTIME_NODE_INSTALL_CUDA = 'skip'
npm ci
npm run db:generate
# Fresh development database only; review the target before applying migrations.
npm run db:migrate
# Downloads only pinned public model assets and verifies their checksums.
node models/download.mjs .cache/models
npm run dev
```

The default local model cache is `backend/.cache/models`; point `EMBEDDING_CACHE_DIR` there if your environment overrides the default. RAG does not automatically download missing assets.

```powershell
# Separate frontend terminal, from repository root
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`; Vite proxies `/auth` and `/api` to port 3001. Development registration is enabled by default. Fetch Jobs makes real Greenhouse requests only when invoked; no job fetch or Groq call is required to start the interface.

For an existing database, back up and validate restoration before reviewing pending migrations. Do not use `migrate reset` or `db push` against user data. Production setup, private registration, backup, and rollback procedures are in [RENDER.md](docs/RENDER.md).

## Verification and deployment

The application is deployed on Render with Neon. **User-confirmed manual production acceptance** includes an initial fetch from **8 of 8 configured boards**, **409 vacancies retrieved**, **60 India-based jobs saved and indexed**, and **394 employer evidence passages**. Grounded AI evidence selection, resume personalization, eligibility conflict detection, and persistence after a production restart were also confirmed. These are observations from the initial production session, not ongoing availability or quality guarantees; the screenshots corroborate the displayed counts and interface states, not every acceptance case.

Broader Groq requests have intermittently failed despite successful evidence-selection requests. Retrieval remains the fallback; successful generation on one query does not establish reliability across all queries.

The following automated results are **recorded release validation**, not tests rerun for this documentation update:

| Check | Recorded result |
| --- | --- |
| Backend regression | 262 passed in the final Linux runtime image, networking disabled |
| Frontend unit tests | 12 passed |
| Mocked browser checks | 40 passed; no live provider calls |
| Linux integration | Seven migrations on disposable PostgreSQL/pgvector; Prisma, indexing, auth/ownership, retrieval, restart and graceful shutdown passed |
| Offline inference | Bundled MiniLM passed without network access |
| Constrained runtime | 512 MiB hard limit, 0.1 CPU, no swap; approximately 132 MiB peak in the bounded synthetic run |

The constrained run measured roughly **27 seconds startup**, **41 seconds restart plus four-chunk indexing**, and **0.62 seconds graceful shutdown**. These are local Docker measurements, not Render latency guarantees or evidence for maximum-size workloads. See [validation results](docs/RUNTIME_SECURITY_VALIDATION.json) and [integration results](docs/RUNTIME_SECURITY_INTEGRATION.json).

To run ordinary checks:

```powershell
# backend/
npm test
# frontend/
npm test
npm run build
# Requires the running local frontend and backend-resolvable Playwright + cached Chromium.
npm run test:browser
```

### Free-tier deployment choices

The backend uses one process/replica, bounded fetch and inference concurrency, and no additional queue infrastructure. Public model assets are checksum-verified during image build, enabling cached-only inference on Render's ephemeral filesystem. On-demand indexing performs a startup scan and responds to fetch wakeups and retry deadlines without idle periodic database scans. Liveness probes avoid waking Neon just to answer health checks.

The deployment targets free Render and Neon plans, with optional Groq usage. Free allowances, sleeping, cold starts, quotas, and suspension remain provider constraints; zero cost and continuous availability are not guaranteed. The [Blueprint](render.yaml) and [runbook](docs/RENDER.md) describe configuration; migrations never run automatically on application startup.

## Known limitations

- Greenhouse only, configured employers only; vacancy coverage and early-career yield vary. Remote does not automatically mean India-eligible.
- Classification and qualification extraction are conservative heuristics. Ambiguous source language, resume parsing, and boilerplate suppression can still need human review.
- Eligibility checks explain explicit evidence and confirmed facts; they cannot establish hiring probability or guaranteed eligibility.
- Exact vector search and process-local quotas suit this bounded single-replica deployment. Larger corpora and horizontal scaling require further measurement and coordination.
- Free-service restarts can interrupt background work; durable state supports resumption but provides no always-running worker SLA. Long inference and in-process PDF parsing remain resource risks.
- AI citation validation is bounded, not a proof of claim-level correctness. Verify requirements and vacancy availability on the original employer page.
