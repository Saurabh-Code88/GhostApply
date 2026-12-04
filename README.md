# GhostApply v3

Selected hosting preparation: [Render Free + Neon Free runbook](docs/RENDER.md). Review the Session 07 constrained validation and release gates before deployment; no remote resources have been created.

GhostApply discovers Greenhouse software vacancies, indexes current employer evidence locally, and provides authenticated hybrid search with optional source-validated Groq evidence selection. Candidate eligibility is conservative and compares explicit requirements only with confirmed candidate facts.

## Current architecture

- Node 24, Express, Prisma and bounded node-postgres pools.
- PostgreSQL with pgvector (384-dimensional MiniLM vectors), seven reviewed migrations.
- Public Greenhouse boards only; verified catalog and curated `baseline`, `fresher`, `early_career` profiles. Fetches select at most 25 boards and use two board workers.
- Durable incremental indexing from PostgreSQL pending state, persistent fingerprint-specific retries, owner rotation and one background indexing operation per process.
- Cached local `Xenova/all-MiniLM-L6-v2`, q8, mean pooling and normalization. Foreground embedding requests take priority between background inference operations.
- Metadata constraints, keyword/vector ranking, current owner-scoped citations, optional confirmed candidate profiles and source-backed eligibility conflicts.
- React frontend, static production build; optional non-root nginx container with same-origin API proxy.

There is no Redis dependency, additional job source, external embedding requirement, automated Groq generation or destructive startup migration. Historical resume/job vectors remain preserved; ordinary resume personalization reads saved text locally and does not require the legacy embedding action.

## Development

Use Node 24 and a healthy PostgreSQL/pgvector database. Copy [the development environment template](backend/.env.example) privately to `backend/.env`; never commit secrets or user documents. Install each directory's locked dependencies with `npm ci`. Backend local installs should set `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` on CPU-only Linux.

```powershell
# Backend terminal
Set-Location backend
npm run db:generate
npm run dev
# Separate frontend terminal, from the repository root
Set-Location frontend
npm run dev
```

The backend defaults to port 3001. Vite binds to loopback port 5173 and rejects port conflicts. Development registration remains available unless `REGISTRATION_ENABLED=false`. JWTs expire after one hour. Private development environment files are unchanged by Session 06D.

Database migrations are a separate reviewed operation: back up existing databases first, validate restoration, review pending migrations, then run `npm run db:migrate` only with the intended target. Never use migrate reset or schema synchronization against user data. A fresh production database follows [the deployment runbook](docs/DEPLOYMENT.md).

## Product workflow

Sign in, fetch approved boards, browse saved jobs, and observe automatic indexing status. Unchanged documents reuse embeddings. Changed source evidence is excluded until atomic publication of a current generation. Current indexed documents remain searchable during pending work. Missing model files cause bounded worker cooldown and keyword-only search where current indexed evidence supports it.

Explicit role alternatives use OR semantics. Numeric, geographic, employer and user-selected filters are mandatory; explicit filter values override query inference. Employer inference uses verified catalog names in explicit phrases such as “internships at Rubrik”. Unknown qualifications remain unknown. No fit percentages or eligibility guarantees are generated.

My Resume accepts one PDF up to 5 MiB, stores parsed text in the database and removes its temporary upload. Candidate profile fields are optional and user-confirmed. Profile and resume storage are owner-scoped. Search never calls Groq; Ask AI is a separate explicit action. Candidate facts and resume text are excluded from the active evidence-selection prompt. The separate legacy resume profile endpoint explicitly sends bounded resume text only when requested; avoid it if external processing is unwanted.

## API

All `/api` routes require a current authenticated account. Errors use `{error:{code,message}}` with sanitized messages.

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Database/vector readiness, no model initialization |
| POST | `/auth/register` | Uniform successful registration response when enabled; production defaults to 403 closed |
| POST | `/auth/login` | Purpose-bound one-hour JWT |
| GET | `/auth/me` | Current account |
| GET | `/api/jobs`, `/api/jobs/:id`, `/api/jobs/stats` | Owner-scoped browsing and counts |
| POST | `/api/jobs/fetch` | Bounded discovery and automatic-index wake |
| GET | `/api/rag/status` | Owner-scoped coverage, retries and worker state |
| POST | `/api/rag/search` | LLM-free hybrid/keyword search |
| POST | `/api/rag/ask` | Optional validated evidence selection, retrieval retained on provider failure |
| GET | `/api/resumes` | Owned resume metadata |
| POST | `/api/resumes/upload` | Bounded PDF processing |
| GET/POST | `/api/resumes/candidate` | Read/replace confirmed owned profile |
| POST | `/api/resumes/candidate/suggest` | Unconfirmed literal local skill suggestions |
| POST | `/api/resumes/embed`, `/api/resumes/profile` | Legacy explicit compatibility operations |

## Production

Read [deployment and rollback instructions](docs/DEPLOYMENT.md), [Session 06D findings](docs/SESSION_06D.md), [Linux integration results](docs/SESSION_06D_INTEGRATION.json) and [resource measurements](docs/SESSION_06D_RESOURCES.json).

The production entrypoint (`npm run start:prod` and both container defaults) enforces production mode and reads injected environment variables only, never the development `.env`. Production requires explicit secure configuration, closed registration by default, one backend process and a persistent public model cache. Startup verifies migration history/checksums and readiness without applying DDL. It distinguishes configuration, connection, migration and port failures without printing supplied values.

[Production Compose](compose.production.yml) uses an independently managed private PostgreSQL database; it publishes only the static frontend to loopback for an HTTPS ingress. [Development Compose](docker-compose.yml) retains original named local volumes and the loopback database mapping. Neither Redis nor a paid infrastructure dependency is introduced. Never remove existing volumes to upgrade.

The Node and nginx build bases are digest-pinned; npm installs use committed lockfiles. Backend images use glibc, OpenSSL, CPU-only ONNX installation and a non-root user. Model assets, private environments, uploads and database backups are excluded from images. Rebuild deliberately to refresh pinned bases/security packages.

## Validation and history

```powershell
# From backend
npm test
# From frontend
npm test
npm run build
# Optional existing cached Chromium/Playwright installation only
npm run test:browser
```

Production validation scripts are opt-in and documented in the runbook. They use uniquely named disposable databases and synthetic profiles/jobs, never live Greenhouse or Groq. Read architecture details in [RAG architecture](docs/RAG_ARCHITECTURE.md) and implementation history in [06A](docs/SESSION_06A.md), [06B](docs/SESSION_06B.md), [06C](docs/SESSION_06C.md), [06C.1](docs/SESSION_06C_1.md). Older session reports describe their historical migration/activation state; current production instructions are authoritative for this release.
