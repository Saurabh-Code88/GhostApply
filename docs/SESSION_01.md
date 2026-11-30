# Session 01 implementation record

## Outcome and starting evidence

Session 01 prepares the v3 foundation. Greenhouse ingestion, chunk storage, natural-language
retrieval and grounded RAG answers are required subsequent work, not implemented features.

Observed starting state: clean `fix/linkedin-mvp`, commit
`cd0f2cb8cc328b2804797eb99ca278bfd8827e03`, 95 tracked files and 100 passing offline tests.
The frontend production build succeeded. Inspection confirmed no Greenhouse provider;
LinkedIn/Indeed/Wellfound, research, outreach, Gmail, schedules and MCP orchestration were
active. The legacy `POST /auth/forgot-password/direct-reset` accepted an email and new
password without proof of account ownership. Job URL uniqueness was global; the main
React component had 2,178 lines. Startup eagerly initialized Groq and legacy orchestration.
These findings matched the audited baseline, so no uncommitted work had to be preserved.

Before edits, both local branches were created from exactly that commit:

- `archive/ghostapply-v2` preserves the entire previous implementation.
- `feature/ghostapply-v3-rag` contains this session's changes.

The final local commit is named **Establish GhostApply v3 security and RAG foundation.**.
Its hash is reported in the completion message (embedding its own hash in this file would
require another commit). No remote operation, merge, deployment or data operation occurred.
The archive hash and archived scraper/frontend objects were verified before committing.
A read-only recovery inspection is `git show archive/ghostapply-v2:backend/src/agents/huntAgent.js`.
Recover legacy code in a separate branch later; do not restore active insecure routes into v3.

## Architecture and retained reusable modules

React/Vite -> Express app factory -> authentication/jobs/resume services -> Prisma/PostgreSQL.
Optional explicit operations use lazy MiniLM or lazy Groq. Parameterized pg SQL handles
384-dimensional vector persistence. There are no browser, Redis, scheduler or mail requirements.
See [RAG service contracts](RAG_ARCHITECTURE.md) for the future ingestion, preprocessing,
chunking, vector indexing, filtering, keyword/semantic retrieval, context, grounded answer
and citation-validation boundaries. Retrieved job descriptions and resumes are untrusted DATA.

Retained reusable modules:

- `utils/tenant.js`: validated user IDs and mandatory owner scopes.
- `utils/embeddings.js`, `embeddingErrors.js`, `resumeEmbedding.js`: lazy shared MiniLM,
  384 finite-number validation, q8/mean/normalized model and safe error contracts.
- `utils/pdfUpload.js`: MIME/magic-byte validation and temporary-file cleanup.
- `utils/dbConfig.js`, `dbRetry.js`, `db/client.js`: TLS policy, bounded connection retry,
  owner-scoped parameterized vector storage/search; startup DDL removed.
- `utils/llmJson.js`, `llmCompletion.js`, `config/llm.js`: structured profiles/fit output,
  bounded content retries, existing model configuration.
- `utils/matchingRun.js`, `matchScoring.js`, `services/matching.js`: existing optional
  matching CLI with real vector fallback, unchanged models/calibration and bounded requests.
- `scripts/reembed.js`, `scripts/match.js`, `scripts/userCommand.js`: explicit owner-scoped
  maintenance/compatibility commands. Never invoked during implementation.

The optional matching CLI is retained, but no active HTTP pipeline uses it. Its 50-candidate
cap and at most two content attempts bound a run to **100 Groq requests**; rate limiting can
stop requests earlier. This is whole-job compatibility scoring, not the future RAG retriever.
The profile endpoint makes at most two Groq requests per invocation. SDK retries are disabled.
The PENDING-only whole-job SQL helper and title-prefilter calibration need replacement for
future corpus retrieval; cosine comparison, JSON validation and embedding utilities are reusable.

## Security changes

- Deleted all recovery/security-question/Gmail/onboarding handlers, including direct reset.
  Unknown legacy routes return structured 404 and cannot write passwords or launch pipelines.
  Historical security-answer/database fields remain untouched; no email recovery is offered.
- Registration accepts only validated email/password/name, normalizes email, hashes bcrypt cost12,
  requires 12 characters and caps at 72 UTF-8 bytes. Uniform 202 avoids account-existence disclosure.
  Login retains compatibility with existing shorter-password hashes, uses dummy comparison for
  unknown accounts, and returns one generic invalid-credential error.
- HS256 JWTs have issuer, audience, subject, user ID, random ID and one-hour expiry checks.
  Every authenticated request revalidates the current account; deleted accounts lose access.
  Secrets must contain at least 32 bytes and reject common placeholders. Old tokens require login.
- Auth limits are shared per-IP (20/15min) and hashed normalized account (10/15min).
  All requests also have 120/min per-IP limits; resume routes 10/15min. Bounded maps expire and
  fail closed at capacity. TRUST_PROXY defaults0 and only accepts explicit bounded hop counts.
- Every job/resume operation uses the authenticated owner. Unknown/cross-owner jobs return404.
  Public account/job metadata is explicitly selected; no legacy research/contact fields leak.
- Exact-origin CORS; no credentialed cookies. Security headers, no-store API responses,
  bounded JSON/upload sizes, safe application links and generic internal errors are applied.
- PDF content/vector invalidation is atomic; explicit embedding writes check owner and content
  version. Upload never silently claims embedding success and never requires Groq.
- Session tokens use sessionStorage; account-specific screens unmount on sign-out/user change.
  This reduces persistence but does not eliminate XSS risk; CSP and dependency review remain needed.

In-memory limits are suitable only for a single instance. Add shared/edge enforcement before
multiple replicas. No full dependency vulnerability audit, penetration test or production TLS
verification was performed. Existing older Prisma, Multer, PDF and Vite dependencies need a
separate controlled security/compatibility update before production; no clean vulnerability
bill of health is claimed. No secret values or private environment files were read or modified.

## AI availability and active HTTP API

The HTTP module graph does not import a DB client, inference engine, browser or live SDK client.
Production wiring loads the DB after validating configuration. Basic registration, login and
job browsing use only the database. Local inference loads lazily on explicit embedding calls;
Groq construction happens only on a supported AI request. Missing/unavailable AI returns safe
structured 503 codes. There is no automatic provider fallback or invented score.

| Method | Path | Authentication and effect |
|---|---|---|
| GET | /health | Public, read-only DB/vector readiness; no model load |
| POST | /auth/register | Public, limited; uniform202, new account if eligible |
| POST | /auth/login | Public, limited; purpose-bound token |
| GET | /auth/me | Current account only |
| GET | /api/jobs | Owned rows, bounded pagination/q/source/location/today filters |
| GET | /api/jobs/:id | Owned detail or404 |
| GET | /api/resumes | Owned metadata |
| POST | /api/resumes/upload | Owned PDF text replacement; no inference |
| POST | /api/resumes/embed | Explicit optional embedding, owner/version checked |
| POST | /api/resumes/profile | Explicit optional Groq extraction, JSON validated |

There are no job mutations, fetching, outreach, schedule, diagnostics or manual-import endpoints.
Today means first insertion on the current UTC date, not historical provider publication date.
No resume is required to browse. The HTTP error envelope is `{error:{code,message}}`.

## Unapplied database preparation and rollback

Prepared only: [migration SQL](../backend/prisma/migrations/20261130000000_v3_job_ownership/migration.sql).
No Prisma migration, generation command, SQL execution or DB connection was run.

The migration adds nullable `lastfetchedat`/`providerupdatedat`, adds owned URL uniqueness and
an owner/created-time index, preserves uniqueness among NULL-owner legacy rows using a partial
index, then removes the old global URL index. It uses a transaction with lock/statement limits.
No row, ID, history, table, vector or old field is removed. The Prisma schema now declares
existing optional vector(384) fields, preventing future migration drift around those columns.
All User/Resume/Job/OutreachLog/Schedule models, old fields and enums remain.

Timestamp contract:

- `createdAt`: first local insertion, preserved on successful refetch.
- `lastFetchedAt`: latest successful fetch; unknown historical values remain NULL.
- `postedAt`: provider publication only when known.
- `providerUpdatedAt`: provider update only when known.
- `updatedAt`: application mutation, never evidence of provider freshness.

This session has no ingestion writer, so the new timestamps are design/schema preparation;
Session02 must populate them. No speculative RAG chunk table was created. Future chunk design
must specify owner/source identity, stable citation IDs, version/hash, text/index, model/version,
384-vector and replacement semantics before its own reviewed migration.

Before applying: back up and rehearse restore, inspect `_prisma_migrations` and actual indexes/
columns on an isolated clone, review earlier migration history and reconcile drift/baseline.
The old global uniqueness implies the new indexes are valid only if that baseline really holds.
Standard CREATE INDEX takes write locks; timeout rolls the whole transaction back. Large tables
may require a separately reviewed concurrent-index rollout rather than raising limits blindly.
Prisma does not model the NULL-owner partial index: retain it in reviewed SQL and future diffs.

The archive is a source-code recovery point, not an automatic DB downgrade. Once separate users
own the same URL, restoring the v2 global URL index fails. A rollback preflight must identify
URLs with `count(*) > 1` before attempting the old index. Never resolve that by deleting records.
Keep additive timestamp columns on code rollback; no destructive down migration is provided.
If the new transaction fails before COMMIT, PostgreSQL rolls back its schema changes. Rehearse
both upgrade and rollback compatibility against a disposable copy before any real application.

## Dependencies and deployment

Removed only after reference review: `bull`, `cheerio`, `googleapis`, `node-cron`, npm `pgvector`
(unused JS helper only), `playwright`. The PostgreSQL pgvector extension is retained.
Backend manifest retains @huggingface/transformers3.8.1, @prisma/client, prisma, axios, bcryptjs,
cors, dotenv, express, groq-sdk, jsonwebtoken, multer, pdf-parse, pg; nodemon is development-only.
Frontend retains React/react-dom and Vite/@vitejs/plugin-react. No abstraction framework added.

Manifests/lockfiles were updated offline; no dependency installation/uninstallation occurred.
The backend virtual lock graph has260 nodes, frontend110, with zero invalid required edges.
Old node_modules extras remain until owner-run npm ci. Native engine/client generation and clean
installation are not verified. Node24.x LTS is the selected baseline (tested24.11.1); Prisma5.14
on that deployment target requires isolated DB/native compatibility validation.

Debian slim/glibc backend images retain libgomp/CA certificates, a non-root user and writable
model/upload directories. Browser installation, Redis and automatic migration startup are gone.
Weights are not bundled: first explicit embedding requires a download or populated cache;
persist the cache, and measure real RAM (the ~23MB q8 file is not total runtime memory).
Compose keeps the existing named volumes and has loopback-only PG/backend ports. Never use
`docker compose down -v` on existing data. Railway binds process PORT on0.0.0.0 and uses /health.
Split-host frontend API origin is build-time VITE_API_URL; nginx templates CSP using the same
origin. Review origin/proxy/TLS settings for the actual hosting topology.

## Required environment variable names

- Backend required: DATABASE_URL, JWT_SECRET. FRONTEND_URL is explicitly required operationally
  for deployed frontend access; development defaults to http://localhost:5173.
- Backend optional/configuration: PORT, NODE_ENV, TRUST_PROXY, DB_SSL_REJECT_UNAUTHORIZED.
- Optional Groq: GROQ_API_KEY, GROQ_MODEL_FAST; GROQ_MODEL_QUALITY only for retained matching.
- Optional embeddings: EMBEDDING_PROVIDER, EMBEDDING_CACHE_DIR, DATA_DIR;
  HUGGINGFACE_API_KEY only for explicitly selected hosted provider. Local is the default.
- Compose: POSTGRES_PASSWORD, JWT_SECRET; POSTGRES_USER, POSTGRES_DB, FRONTEND_URL optional
  overrides. Use URI-safe credentials for its interpolated DB URL or configure an encoded URL
  privately; changing POSTGRES_PASSWORD does not change an existing initialized DB password.
- Frontend build: VITE_API_URL (blank uses proxy/same origin). Container API_CONNECT_ORIGIN is
  derived from that build arg for CSP; changing it alone cannot change compiled API requests.

Do not expose any provider key through a VITE_ variable. Only public API origin is frontend config.

## Test inventory and results

Baseline100 cases -47 retired legacy cases +17 new foundation cases =70 retained/current cases.
Five cases from the mixed pipeline test were extracted, not discarded. Removed whole files:

| File | Cases retired | Justification |
|---|---:|---|
| gmailState.test.js | 3 | Gmail OAuth/state runtime removed |
| linkedinDebug.test.js | 13 | LinkedIn diagnostics removed |
| linkedinMvp.test.js | 21 | LinkedIn/browser/manual import removed |
| pipelineResilience.test.js | 9 of14 | Sourcing/pipeline orchestration removed; five command/cooldown cases extracted |

One additional combined sourcing/pipeline case was removed from matchingRun.test.js.
Hiring-only schema assertions were removed from an otherwise retained JSON test because research
is removed. Database readiness cases now assert SELECT-only checks rather than startup DDL.
No retained embedding, tenant, JSON/content retry, PDF, reembed or matching business regression
was discarded. The complete current inventory follows.

| Test file | Cases | Status |
|---|---:|---|
| [commands.test.js](../backend/test/commands.test.js) | 5 | Extracted five retained command/rate-limit cases |
| [dbConfig.test.js](../backend/test/dbConfig.test.js) | 4 | Retained unchanged |
| [dbReadiness.test.js](../backend/test/dbReadiness.test.js) | 2 | Retained (read-only readiness assertions adapted) |
| [embeddingErrors.test.js](../backend/test/embeddingErrors.test.js) | 4 | Retained unchanged |
| [embeddings.test.js](../backend/test/embeddings.test.js) | 6 | Retained unchanged |
| [foundation.test.js](../backend/test/foundation.test.js) | 17 | New security/foundation regressions |
| [llmCompletion.test.js](../backend/test/llmCompletion.test.js) | 4 | Retained unchanged |
| [llmJson.test.js](../backend/test/llmJson.test.js) | 6 | Retained (obsolete hiring-only assertions removed) |
| [matchingRun.test.js](../backend/test/matchingRun.test.js) | 14 | Retained (one obsolete pipeline integration retired) |
| [pdfUpload.test.js](../backend/test/pdfUpload.test.js) | 2 | Retained unchanged |
| [reembed.test.js](../backend/test/reembed.test.js) | 4 | Retained unchanged |
| [tenant.test.js](../backend/test/tenant.test.js) | 2 | Retained unchanged |

Observed final validation:

- `node --test test/*.test.js`: tests70, pass70, fail0, skipped0 (9.76s final run).
- `node --check`:45 backend source/test and frontend plain-JS/config files passed.
- Static relative-import/declared-package check:49 JS/JSX files, zero errors.
- Read-only npm Arborist virtual lock validation:260 backend/110 frontend nodes, zero invalid
  nonoptional dependency edges.
- Vite production build:36 modules,149629-byte JS,1185-byte CSS,607-byte HTML; successful.
  Build used `envFile:false` and `build.write:false` to avoid reading private Vite env files or
  writing build output. This is a real production compilation, not a deployed/browser test.
- `git diff --check` passed; archive points to audited baseline and original objects resolve.

New tests exercise production bootstrap with a mocked DB, no key/model/browser/services; auth
validation, hashing, token policy, deleted accounts, rate limits/proxy spoofing/capacity, CORS,
structured errors, all removed routes, ownership, no-resume jobs, filters, optional AI failures,
lazy mocked providers, transactional resume save and version-guarded embedding failure.
Loopback HTTP/mock dependencies are offline coverage, not live end-to-end verification.
The pg URL parsing test emitted the installed driver's SSL-alias deprecation warning; it passes
and the explicit TLS verification regression remains retained.

Not run: dependency downloads/audit, Prisma generation/CLI validation, migration application,
Docker build/start, real DB queries, PDF native/runtime integration against uploaded documents,
model download/inference, real Groq, UI browser testing, scraping or public deployment.

## Exact local validation commands (owner-run)

These commands can write local build/client/dependency files. They do not apply migrations.
Configure private backend variables separately; do not paste values into terminal transcripts.
Use an isolated test DB before runtime smoke tests; register/upload actions intentionally write
that test DB. No production reset or seed command is provided.

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
git status -sb
git rev-parse archive/ghostapply-v2
git log -1 --oneline feature/ghostapply-v3-rag
node --version
Push-Location backend
npm ci
npm run db:generate
Get-ChildItem src,test -Recurse -Filter *.js | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed" }
}
node --test test/*.test.js
if ($LASTEXITCODE -ne 0) { throw "Backend tests failed" }
Pop-Location
Push-Location frontend
npm ci
npm run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
Pop-Location
```

After independently reviewing DB migration state, start separate terminals:

```powershell
# Terminal 1: point private DATABASE_URL at your isolated DB;
# leave GROQ_API_KEY unset/blank to verify provider-independent startup.
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
npm run dev
```

```powershell
# Terminal 2
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
npm run dev
```

```powershell
# Terminal 3; no secret/token value is printed.
Invoke-RestMethod http://localhost:3001/health
try { Invoke-RestMethod -Method Post http://localhost:3001/auth/forgot-password/direct-reset -ContentType 'application/json' -Body '{}' }
catch { [int]$_.Exception.Response.StatusCode } # expected404
Start-Process 'http://localhost:5173'
```

In the UI, register/sign in using test accounts; browse without uploading a resume or configuring
Groq. Verify account B cannot see account A's jobs. Resume upload should save text and report no
embedding yet; explicit profile should give a structured503 with no Groq. Embedding testing is a
separate owner-run action requiring cached weights/download permission. No migration execution
command is included in this smoke sequence: application startup performs only readiness reads.

## Remaining blockers and Session02

1. Validate fresh install/generated Prisma/native runtime and prepared migration on an isolated
   copy, including backup/restore and legacy migration baseline drift. No production rollout yet.
2. Review dependency vulnerabilities/upgrades, production proxy/TLS/origins, volumes and RAM;
   test Docker/Railway health and UI/upload flows with real PostgreSQL. Add edge/shared limits
   if deployment will run multiple instances.
3. Session02: implement one bounded Greenhouse provider with explicit tenant ownership, provenance,
   URL canonicalization/upsert, timestamp updates, safe text processing and fixture-driven tests.
   No scraper/mail/scheduler scope expansion.
4. Then implement required chunking/indexing, filtered hybrid retrieval, natural-language query
   processing, bounded untrusted context, grounded answers and server-validated citations. Agree
   chunk identity/model version and owner-timezone semantics before schema changes.

## Exact file inventory

All36 removals have individual rationale, import/reference review and preserved database/UI
impact in [removal review](SESSION_01_REMOVALS.md). The archived Git branch is the recovery source.

### Added

- [backend/prisma/migrations/20261130000000_v3_job_ownership/migration.sql](../backend/prisma/migrations/20261130000000_v3_job_ownership/migration.sql)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/config/runtime.js](../backend/src/config/runtime.js)
- [backend/src/middleware/security.js](../backend/src/middleware/security.js)
- [backend/src/routes/resumes.js](../backend/src/routes/resumes.js)
- [backend/src/services/auth.js](../backend/src/services/auth.js)
- [backend/src/services/llm.js](../backend/src/services/llm.js)
- [backend/src/services/matching.js](../backend/src/services/matching.js)
- [backend/src/services/resume.js](../backend/src/services/resume.js)
- [backend/src/utils/httpError.js](../backend/src/utils/httpError.js)
- [backend/test/commands.test.js](../backend/test/commands.test.js)
- [backend/test/foundation.test.js](../backend/test/foundation.test.js)
- [docs/RAG_ARCHITECTURE.md](../docs/RAG_ARCHITECTURE.md)
- [docs/SESSION_01.md](../docs/SESSION_01.md)
- [docs/SESSION_01_REMOVALS.md](../docs/SESSION_01_REMOVALS.md)
- [frontend/src/api.js](../frontend/src/api.js)
- [frontend/src/components/AuthForm.jsx](../frontend/src/components/AuthForm.jsx)
- [frontend/src/components/JobsPanel.jsx](../frontend/src/components/JobsPanel.jsx)
- [frontend/src/components/ResumePanel.jsx](../frontend/src/components/ResumePanel.jsx)

### Modified

- [.env.example](../.env.example)
- [.gitignore](../.gitignore)
- [Dockerfile.railway](../Dockerfile.railway)
- [README.md](../README.md)
- [backend/.dockerignore](../backend/.dockerignore)
- [backend/.env.example](../backend/.env.example)
- [backend/Dockerfile](../backend/Dockerfile)
- [backend/package-lock.json](../backend/package-lock.json)
- [backend/package.json](../backend/package.json)
- [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)
- [backend/src/db/client.js](../backend/src/db/client.js)
- [backend/src/index.js](../backend/src/index.js)
- [backend/src/middleware/requireAuth.js](../backend/src/middleware/requireAuth.js)
- [backend/src/routes/auth.js](../backend/src/routes/auth.js)
- [backend/src/routes/jobs.js](../backend/src/routes/jobs.js)
- [backend/src/scripts/userCommand.js](../backend/src/scripts/userCommand.js)
- [backend/src/utils/llmJson.js](../backend/src/utils/llmJson.js)
- [backend/test/dbReadiness.test.js](../backend/test/dbReadiness.test.js)
- [backend/test/llmJson.test.js](../backend/test/llmJson.test.js)
- [backend/test/matchingRun.test.js](../backend/test/matchingRun.test.js)
- [docker-compose.yml](../docker-compose.yml)
- [frontend/Dockerfile](../frontend/Dockerfile)
- [frontend/index.html](../frontend/index.html)
- [frontend/nginx.conf](../frontend/nginx.conf)
- [frontend/package-lock.json](../frontend/package-lock.json)
- [frontend/package.json](../frontend/package.json)
- [frontend/src/App.jsx](../frontend/src/App.jsx)
- [frontend/src/index.css](../frontend/src/index.css)
- [railway.toml](../railway.toml)

### Removed

- `backend/check-db.js` (see individual removal review)
- `backend/clear-jobs.js` (see individual removal review)
- `backend/fix-db.js` (see individual removal review)
- `backend/query.sql` (see individual removal review)
- `backend/scripts/check-db.js` (see individual removal review)
- `backend/scripts/dedup-jobs.js` (see individual removal review)
- `backend/scripts/fix-embeddings.js` (see individual removal review)
- `backend/scripts/migrate-auth.js` (see individual removal review)
- `backend/scripts/migrate-vectors.js` (see individual removal review)
- `backend/scripts/rescore-jobs.js` (see individual removal review)
- `backend/scripts/reset-password.js` (see individual removal review)
- `backend/src/agents/huntAgent.js` (see individual removal review)
- `backend/src/agents/matchAgent.js` (see individual removal review)
- `backend/src/agents/outreachAgent.js` (see individual removal review)
- `backend/src/agents/researchAgent.js` (see individual removal review)
- `backend/src/agents/scheduler.js` (see individual removal review)
- `backend/src/agents/startupHuntAgent.js` (see individual removal review)
- `backend/src/mcp/gmailTool.js` (see individual removal review)
- `backend/src/mcp/linkedinTool.js` (see individual removal review)
- `backend/src/mcp/mcpServer.js` (see individual removal review)
- `backend/src/routes/outreach.js` (see individual removal review)
- `backend/src/routes/schedule.js` (see individual removal review)
- `backend/src/scripts/linkedin.js` (see individual removal review)
- `backend/src/scripts/linkedinDebug.js` (see individual removal review)
- `backend/src/scripts/scrape.js` (see individual removal review)
- `backend/src/utils/browser.js` (see individual removal review)
- `backend/src/utils/gmailState.js` (see individual removal review)
- `backend/src/utils/linkedinDebug.js` (see individual removal review)
- `backend/src/utils/linkedinDiscovery.js` (see individual removal review)
- `backend/src/utils/manualLinkedinImport.js` (see individual removal review)
- `backend/src/utils/pipelineRun.js` (see individual removal review)
- `backend/src/utils/sourceRun.js` (see individual removal review)
- `backend/test/gmailState.test.js` (see individual removal review)
- `backend/test/linkedinDebug.test.js` (see individual removal review)
- `backend/test/linkedinMvp.test.js` (see individual removal review)
- `backend/test/pipelineResilience.test.js` (see individual removal review)

### Updated tracked project tree

The following is the complete post-session tracked-file tree (private environment, uploads,
cache, node_modules and build output deliberately excluded):

```text
.dockerignore
.env.example
.gitignore
Dockerfile.railway
README.md
backend/.dockerignore
backend/.env.example
backend/Dockerfile
backend/package-lock.json
backend/package.json
backend/prisma/migrations/20241010100000_init/migration.sql
backend/prisma/migrations/20261129000000_vector_columns/migration.sql
backend/prisma/migrations/20261130000000_v3_job_ownership/migration.sql
backend/prisma/migrations/migration_lock.toml
backend/prisma/schema.prisma
backend/src/app.js
backend/src/config/llm.js
backend/src/config/runtime.js
backend/src/db/client.js
backend/src/index.js
backend/src/middleware/requireAuth.js
backend/src/middleware/security.js
backend/src/routes/auth.js
backend/src/routes/jobs.js
backend/src/routes/resumes.js
backend/src/scripts/match.js
backend/src/scripts/reembed.js
backend/src/scripts/userCommand.js
backend/src/services/auth.js
backend/src/services/llm.js
backend/src/services/matching.js
backend/src/services/resume.js
backend/src/utils/dbConfig.js
backend/src/utils/dbRetry.js
backend/src/utils/embeddingErrors.js
backend/src/utils/embeddings.js
backend/src/utils/groqCooldown.js
backend/src/utils/httpError.js
backend/src/utils/llmCompletion.js
backend/src/utils/llmJson.js
backend/src/utils/matchScoring.js
backend/src/utils/matchingRun.js
backend/src/utils/pdfUpload.js
backend/src/utils/pipelineUser.js
backend/src/utils/resumeEmbedding.js
backend/src/utils/tenant.js
backend/test/commands.test.js
backend/test/dbConfig.test.js
backend/test/dbReadiness.test.js
backend/test/embeddingErrors.test.js
backend/test/embeddings.test.js
backend/test/foundation.test.js
backend/test/llmCompletion.test.js
backend/test/llmJson.test.js
backend/test/matchingRun.test.js
backend/test/pdfUpload.test.js
backend/test/reembed.test.js
backend/test/tenant.test.js
docker-compose.yml
docs/RAG_ARCHITECTURE.md
docs/SESSION_01.md
docs/SESSION_01_REMOVALS.md
frontend/.dockerignore
frontend/Dockerfile
frontend/index.html
frontend/nginx.conf
frontend/package-lock.json
frontend/package.json
frontend/src/App.jsx
frontend/src/api.js
frontend/src/components/AuthForm.jsx
frontend/src/components/JobsPanel.jsx
frontend/src/components/ResumePanel.jsx
frontend/src/index.css
frontend/src/main.jsx
frontend/vite.config.js
railway.toml
```
