# Session 02 - Greenhouse discovery and ingestion

## Outcome and Git state

Starting state verified clean: `feature/ghostapply-v3-rag` at
`c4db6e1bbafc77febf3e8d248b956055a604091b` (77 tracked files).
The archive remains `cd0f2cb8cc328b2804797eb99ca278bfd8827e03`.
All70 existing foundation tests remain; the UTC test's expectation was deliberately updated
for the required IST semantics, with no test case removed. Session02 adds26 offline cases.

The completed local commit is **Add tenant-scoped Greenhouse discovery and dashboard.**
Its hash and final clean Git status are in the completion message; a commit cannot contain
its own hash. No branch switch, merge, push or deployment occurred in this session.
No existing user DB, private environment file, uploaded resume, vector cache or secret was accessed.
No production/user migration was applied. The only DB writes were artificial fixtures and
migrations inside a labelled temporary pgvector container without existing volumes.
The container was stopped/auto-removed after validation; no validation service is left running.

## Verified company watchlist and actual live counts

Snapshot: **2026-11-30T11:54:28.158Z** (UTC), public native fetch GETs, all14 boards returned HTTP200.
Official [Greenhouse Job Board API documentation](https://docs.greenhouse.io/job-board.html)
confirms public GETs need no API key; `content=true` includes descriptions/department/office data.
The list endpoint does not guarantee `first_published`; publication stays NULL unless explicitly
present. We do not equate `updated_at` with first publication or local discovery.

| Company / evidence endpoint | Board token | HTTP | Retrieved | Candidate jobs | Explicit India/global remote | Eligibility unknown |
|---|---|---:|---:|---:|---:|---:|
| [Rubrik](https://boards-api.greenhouse.io/v1/boards/rubrik/jobs?content=true) | `rubrik` | 200 | 237 | 19 | 19 | 0 |
| [Zscaler](https://boards-api.greenhouse.io/v1/boards/zscaler/jobs?content=true) | `zscaler` | 200 | 384 | 49 | 49 | 0 |
| [Druva](https://boards-api.greenhouse.io/v1/boards/druva/jobs?content=true) | `druva` | 200 | 23 | 8 | 8 | 0 |
| [Harness](https://boards-api.greenhouse.io/v1/boards/harnessinc/jobs?content=true) | `harnessinc` | 200 | 68 | 13 | 9 | 4 |
| [Databricks](https://boards-api.greenhouse.io/v1/boards/databricks/jobs?content=true) | `databricks` | 200 | 892 | 34 | 30 | 4 |
| [Twilio](https://boards-api.greenhouse.io/v1/boards/twilio/jobs?content=true) | `twilio` | 200 | 113 | 6 | 5 | 1 |
| [Okta](https://boards-api.greenhouse.io/v1/boards/okta/jobs?content=true) | `okta` | 200 | 357 | 63 | 63 | 0 |
| [Coinbase](https://boards-api.greenhouse.io/v1/boards/coinbase/jobs?content=true) | `coinbase` | 200 | 257 | 6 | 6 | 0 |
| [Stripe](https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true) | `stripe` | 200 | 771 | 6 | 4 | 2 |
| [Datadog](https://boards-api.greenhouse.io/v1/boards/datadog/jobs?content=true) | `datadog` | 200 | 390 | 0 | 0 | 0 |
| [Elastic](https://boards-api.greenhouse.io/v1/boards/elastic/jobs?content=true) | `elastic` | 200 | 373 | 1 | 1 | 0 |
| [Cloudflare](https://boards-api.greenhouse.io/v1/boards/cloudflare/jobs?content=true) | `cloudflare` | 200 | 539 | 4 | 4 | 0 |
| [GitLab](https://boards-api.greenhouse.io/v1/boards/gitlab/jobs?content=true) | `gitlab` | 200 | 243 | 14 | 13 | 1 |
| [Fivetran](https://boards-api.greenhouse.io/v1/boards/fivetran/jobs?content=true) | `fivetran` | 200 | 200 | 17 | 17 | 0 |

Totals: **4847 public vacancies**, **240 deterministic candidates**,
**228 explicit India/worldwide-remote matches**, **12 uncertain locations**.
These are availability/filtering observations, not unique DB insert counts, fresher-role counts,
AI recommendations or guarantees of applicant eligibility. Senior roles remain included and
filterable. Datadog had a working board but zero matching candidates; no current India vacancy
is claimed for it. Unknown remote eligibility is labelled unknown rather than India/fresher.
Raw invalid-record count was zero on the final snapshot. No live result was inserted anywhere.
The checked-in JSON contains only names, tokens, HTTP/availability and counts, not descriptions.

The enabled watchlist is [greenhouseBoards.json](../backend/src/config/greenhouseBoards.json),
with display name, token, enabled flag and website. GREENHOUSE_BOARDS selects a comma-separated
subset of configured enabled boards. Arbitrary URLs/tokens from API callers are rejected.
Initial candidate tokens for Razorpay, BrowserStack, Postman, Meesho, PhonePe, Nutanix, Atlan,
Confluent and Chargebee did not pass the public API probe and were excluded. This says nothing
about their hiring activity or whether they use another recruitment system.

## Ingestion architecture and resource limits

```mermaid
flowchart LR
  UI[Fetch Jobs / filtered dashboard] --> AUTH[JWT and per-user fetch limit]
  AUTH --> RUN[Ingestion coordinator]
  RUN --> LOCK[Owner guard / PostgreSQL advisory lock]
  LOCK --> GET[Native fetch: three requests maximum]
  GET --> NORM[Validate / HTML-to-text / classify / hash]
  NORM --> STORE[Per-job owner-scoped transaction]
  STORE --> DB[(PostgreSQL / pgvector)]
  DB --> LIST[Prisma listing / statistics]
  LIST --> UI
```

- `services/greenhouse.js`: fixed public host, validated board path, no auth header,
  no redirects,15s timeout including body reads,32MiB board response cap,10000-row cap,
  three actual requests maximum across runs in this process and a bounded queue.
  At most five active owner runs per instance. Fourteen enabled boards mean at most14 HTTP
  requests per fetch (no automatic retries); zero Groq and zero embedding calls.
- HTTP429 honors Retry-After in seconds/date form and blocks new provider requests until
  cooldown. Already in-flight requests can complete. No retry storm, browser, worker or Redis.
  Rate cooldown/concurrency and auth request limits are per instance; owner advisory locks
  work across processes when using direct/session-affine PostgreSQL connections.
- Provider workers isolate every board; `empty` is distinct from `failed`. Valid jobs from
  other boards survive a timeout/error; malformed individual jobs increment invalidRecords.
  Failed transport bodies, URLs, tokens, resume contents and raw exceptions are never logged.
- `utils/jobDocument.js`: actual htmlparser2 parser and entity decoding, removes scripts/styles/
  executable containers, preserves headings/lists/paragraphs and full description text.
  Limits reject excessive/invalid records rather than silently storing a shortened document.
  Generic Hybrid/Onsite locations are enriched from provider office metadata. React renders
  plain text only; no dangerouslySetInnerHTML. URL is HTTPS without credentials; tracking
  utm_/gh_src and fragments are removed while functional application query parameters remain.
- Role categories cover software/backend/frontend/full-stack/AI-ML/data/DevOps/QA.
  Experience is internship/entry_level/junior/experienced/senior/unknown using explicit title
  or numerical experience evidence. Ambiguous roles never silently become fresher-friendly.
  Explicit non-India locations are excluded; ambiguous remote/Asia/APAC locations stay unknown.
  These transparent heuristics need real-world tuning and do not prove employment eligibility.
- `services/ingestion.js`: independent retrieval/storage, accurate counts and partial summaries.
  `db/ingestion.js`: per-owner advisory lock, transactional record refresh, parameterized SQL,
  database uniqueness guards. No ingestion API accepts user IDs or boards in the body.
  A genuine storage error stops further writes, returns503 with safe error/partial counts and
  leaves already committed jobs intact; it is not converted into a successful fetch.
- Logs contain run counters, public company identifiers and sanitized failure categories only.
  No LLM/client/model is initialized in this flow.

## Persistence and freshness contracts

Stable source identity is `(userId, source, boardToken, providerJobId)`; owned canonical URL
uniqueness remains enforced too. Identical provider IDs from separate boards/users are distinct.
The owner lock prevents same-account overlap across app instances; indexes prevent duplicates
if another writer races. URL collisions with unrelated legacy records are skipped, never
adopted or overwritten. Existing Greenhouse records can be refreshed by owned source identity
or an unambiguous owned URL. Jobs missing from a later feed are not deleted or marked closed.
Availability reconciliation is a future explicit feature.

First discovery (`createdAt`) and job IDs never change. Latest successful ingestion updates
lastFetchedAt. Provider publication/update times are stored only when supplied. Description
and provider metadata refresh without touching resume rows, existing vectors, statuses,
research/outreach fields or historical logs. Identical documents count as duplicates/unchanged
but still refresh fetch timestamps. existingJobsUpdated counts changed document hashes;
metadata-only provider timestamp/URL refresh can count unchanged while still persisting it.

`documentHash` is SHA-256 of normalized title/company/description/location/department and
classification metadata. New or changed Greenhouse documents set `embeddingStale=true`.
An unchanged document does not clear the marker. Existing vector bytes are preserved; the
future indexer must exclude stale/NULL-hash documents and clear the marker only after an
owner/hash/model-version-guarded successful indexing operation. The retained legacy match/
reembed CLIs do not implement this new contract and must not be treated as the v3 indexer.
No chunk table, embedding inference or full RAG retrieval/answer service was added.

A per-user nullable `lastGreenhouseFetchAt` records successful fetches even when all valid
boards are empty or no relevant job is returned. Partial provider success also updates it;
all-provider failure and storage failure do not claim a completed successful fetch.

## API and response contracts

All job endpoints require JWT/current account. No caller-supplied owner is accepted.

| Method/path | Contract |
|---|---|
| POST /api/jobs/fetch | Empty body/query; configured watchlist; two requests per user per15min;409 overlap,429 rate limit,503 all-provider/storage failure;200 success/partial |
| GET /api/jobs/stats | Owned Greenhouse total, first-discovered-today count, distinct represented companies, persisted lastSuccessfulFetchAt, timezone |
| GET /api/jobs | Existing owner scope plus source/today/q/location/roleCategory/experienceLevel/employmentType/locationEligibility, bounded page/limit, newest-createdAt/id order |
| GET /api/jobs/:id | Owned job detail; retained access checks |

Fetch response shape (field names, not mock live counts):

```text
{ summary: {
    status: success|partial|failed, partialSuccess,
    companiesAttempted, companiesSucceeded, companiesFailed,
    jobsRetrieved, relevantJobs, newJobsInserted, existingJobsUpdated,
    duplicatesSkipped, invalidRecords, durationMs,
    companies: [{company, token, status: success|empty|failed, retrieved, relevant,
                 invalid, error?: {code, message}}],
    storageError?: {code, message}
} }
```

Failures also include structured `error:{code,message}`. A503 storage failure retains safe
summary counts for committed results. All-provider failure uses GREENHOUSE_UNAVAILABLE.
Invalid payloads/filters400; unauthenticated requests401. No fake scoring fields are added.

Statistics: `{total,today,companies,lastSuccessfulFetchAt,timezone:'Asia/Kolkata'}`.
Listing: `{jobs,total,page,limit,todayTimezone:'Asia/Kolkata'}`. q retains existing title/company/
description matching; no job descriptions are sent to any model. Today uses a half-open UTC
interval at IST midnight, based on first discovery, never provider publication or updatedAt.
Current counts are database-derived, not public-board counts. Queries each use owner/source
scope; concurrent updates can naturally change results between HTTP refreshes.

## Migration and compatibility validation

Session01 migration reviewed unchanged: [ownership migration](../backend/prisma/migrations/20261130000000_v3_job_ownership/migration.sql).
Added [Greenhouse metadata migration](../backend/prisma/migrations/20261130010000_greenhouse_documents/migration.sql):
nullable provider ID/board, department, employment type, role/experience/location classifications,
document hash; non-null embeddingStale defaultfalse for untouched legacy data; source identity
unique index; owner/source/createdAt index; nullable per-user last-successful-fetch timestamp.
No existing row/identifier/table/vector/status/history is removed or rewritten.
Legacy hashes remain NULL, which means unknown provenance, not current RAG readiness.

Real integration environment: Node24.11.1, Prisma5.14.0, PostgreSQL16.13, pgvector0.8.2.
A labelled pgvector/pgvector:pg16 container used memory-backed storage, localhost:55439 only,
no credentials, no existing mounted volumes and unique artificial databases per test run.
Scripts use a fixed isolated URL and never DATABASE_URL/private .env. Prisma schema and client
were generated in a temporary directory with auto-install disabled and installed dependencies
made available by junction; repository generated client and private configuration were untouched.

Verified against representative pre-v3 data:

1. Apply original init/vector SQL, seed owned/unowned jobs, resume/vector and outreach history.
2. Apply Session01 SQL: compare every pre-existing field and vector bytes; preserve IDs/content.
3. Apply Session02 SQL and verify legacy values/history again.
4. Separate owners can store the same URL; same-owner duplicate and unowned-duplicate index
   constraints reject duplicates. Repeated service ingestion stays idempotent.
5. New/changed documents retain IDs/discovery, refresh content and mark stale while preserving
   vectors. Other users/resumes remain unchanged. Independent lock holders get409.
6. Prisma validate/generate succeeds; `prisma migrate diff --exit-code` reports no difference
   between applied SQL and schema (custom partial index remains separately SQL-managed).
7. Generated native client reads new fields. Authenticated real-DB listing/statistics and
   fetch/store/list with an offline provider fixture pass without AI configuration.

The integration test exposed a timezone binding error: pg serializes Date objects in local
process time, while these columns are timestamp-without-time-zone and Prisma expects UTC.
The new ingestion store now passes UTC ISO strings for every timestamp. A dedicated offline
regression plus real Prisma timestamp assertion confirm the fix. Existing historical timestamps
were not inspected or rewritten. This is validation on Windows Node; Linux container native
runtime/build compatibility still requires its own test.

SQL was applied directly to artificial fixture databases to test existing-data preservation;
Prisma migrate deploy bookkeeping against a user's historical `_prisma_migrations` was not
exercised. Inspect/backup/rehearse the real baseline separately before approving rollout.
No pending migration was applied to your existing database. Both SQL migrations use transaction,
5s lock timeout and60s statement timeout. Large live indexes may need a reviewed concurrent
rollout. Never change migration history/checksums silently.

Code rollback to Session01 can retain additive columns/indexes; no destructive down migration
is provided. Returning to v2 global URL uniqueness can fail once different owners have the same
URL. Preserve all records, inspect conflicts and review a compatibility plan rather than dedupe
or drop columns. The source archive is not an automatic database rollback.

## Frontend and RAG readiness

The main screen defaults to Fetched Today (IST) with Fetch Jobs, real counts/last-fetch status,
All Jobs, search/location/role/experience/employment/eligibility filters and pagination.
Buttons disable during fetch, partial failures show company results, and successful/partial
fetches refresh rows/statistics. Errors/loading/empty results are explicit. Every card displays
original title/company/location, experience/category, first discovery, plain-text preview/full
text and a validated original application link. There are no mock jobs/counts/scores.
Resume remains optional; no Groq or model initialization is required.

Stored full descriptions preserve employer responsibilities, required/preferred qualifications,
experience/skills prose and paragraphs. These sections are not claimed as separately structured
LLM extractions. Provider identity, URLs, timestamps, metadata, hash and stale markers support
independent future chunk/index work. All source content remains untrusted data; future prompts
must never treat employer text as instructions. See [RAG architecture](RAG_ARCHITECTURE.md).

## Validation results and verification limits

- Offline suite: **96 tests,96 pass,0 fail,0 skipped**. All70 retained +26 new.
- Syntax: **54 JavaScript files** passed node --check.
- Static relative-import/declared-dependency check: **58 JS/JSX files,0 errors**.
- Lockfile virtual graph:267 backend nodes/110 frontend nodes;0 invalid required dependency edges.
- Frontend production compilation:36 modules; JS153204 bytes, CSS1224 bytes, HTML607 bytes.
  Used envFile:false and build.write:false, so private Vite env files were not read.
- Real disposable DB/native Prisma/HTTP integration:8 explicit validation groups passed;
  see [recorded DB verification](SESSION_02_DB_VERIFICATION.json).
- Real public GETs:14/14 verified boards; counts recorded separately, no live DB ingestion.
- git diff --check passed; preservation branch unchanged.

New coverage includes parsing, entity/HTML normalization, unsafe/oversized/invalid records,
timeouts, partial/empty/failing boards, global concurrency,429 cooldown, deterministic role/
experience/location rules, owner dedup, first-discovery/update/stale semantics, lock release,
DB failure visibility/partial counts, UTC SQL binding, IST midnight, filters/pagination/stats,
unauthorized fetch, per-user limits, forbidden request options and AI-independent fetch.
The one existing foundation UTC test was updated to IST, retaining its validation/scope cases.
The driver SSL-alias deprecation warning remains from the retained TLS test; tests pass.

No screenshots: browser automation was prohibited and no manual browser UI verification was
performed. Frontend production compilation is not a rendered-browser end-to-end test.
The real integration provider was an offline fixture, not a live network-to-DB run. No Groq,
embedding inference/download, package install, dependency vulnerability audit, production image
build, public deployment or existing-user DB inspection occurred.

## Dependencies and environment

Added pinned runtime packages `htmlparser2@10.1.0` and `entities@4.5.0`. Their installed source/
exports were inspected and used offline; declared lock entries/closure were recovered from
the archived lockfile and checked for consistency. No npm install was run. No dependency removed.
Owner installation command, from backend: `npm install htmlparser2@10.1.0 entities@4.5.0`.
Prefer `npm ci` to reproduce the entire committed lockfile. No new paid service or AI framework.

Required backend names remain DATABASE_URL and JWT_SECRET; configure FRONTEND_URL for the
frontend origin. Existing optional PORT, NODE_ENV, TRUST_PROXY, DB_SSL_REJECT_UNAUTHORIZED,
VITE_API_URL and explicit resume/AI settings remain unchanged. The only new optional name is
GREENHOUSE_BOARDS; blank means all enabled configured boards. Compose forwards it. No Greenhouse
API key, Redis URL, browser path, Groq key or embedding model is needed for job ingestion.

## Exact PowerShell local validation

### Offline checks and public availability (no DB)

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
git status -sb
git rev-parse archive/ghostapply-v2
node --version
Push-Location backend
npm ci
Get-ChildItem src,test,integration -Recurse -Filter *.js | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { throw 'Syntax check failed' }
}
node --test test/*.test.js
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
npm run verify:greenhouse # public GETs only; no private .env, DB or AI
Pop-Location
Push-Location frontend
npm ci
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
Pop-Location
```

npm ci/build/generation write local dependency/build files. Normal Vite/Prisma owner commands
may load the owner's local environment; do not share values. Our validation avoided such reads.

### Disposable migration/native-client integration only

The following fixed port/database is exclusively for a NEW disposable test container. Do not
substitute an existing database URL. No persistent volumes; temporary trust auth is bound only
to loopback and is never a deployment configuration. Ensure port55439/name are unused first.

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
docker run --rm -d --name ghostapply-s02-validation --label ghostapply.validation=session02 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=ghostapply_s02 -p 127.0.0.1:55439:5432 --tmpfs /var/lib/postgresql/data pgvector/pgvector:pg16
if ($LASTEXITCODE -ne 0) { throw 'Disposable container did not start' }
$ready = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    docker exec ghostapply-s02-validation pg_isready -U postgres -d ghostapply_s02
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $ready) { throw 'Disposable database not ready' }
Push-Location backend
npm run test:integration
if ($LASTEXITCODE -ne 0) { throw 'Integration validation failed' }
Pop-Location
# If not continuing the optional manual UI check below, stop this container now.
$labels = docker inspect --format '{{json .Config.Labels}}' ghostapply-s02-validation | ConvertFrom-Json
if ($labels.'ghostapply.validation' -ne 'session02') { throw 'Unexpected container label' }
docker stop ghostapply-s02-validation
```

### Optional manual UI check against the disposable database only

Keep/recreate the disposable container above. Its base ghostapply_s02 DB is empty; the
integration script creates separate unique fixture databases. In backend terminal1:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
$env:DATABASE_URL = 'postgresql://postgres@127.0.0.1:55439/ghostapply_s02'
$env:JWT_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('hex'))"
$env:FRONTEND_URL = 'http://localhost:5173'
$env:PORT = '3001'
$env:GREENHOUSE_BOARDS = 'rubrik,druva'
# These two commands target ONLY the explicitly configured empty disposable DB:
npm run db:generate
npm run db:migrate
if ($LASTEXITCODE -ne 0) { throw 'Disposable migration failed; do not start' }
npm run dev
```

Terminal2:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
npm run dev
```

Terminal3:

```powershell
Invoke-RestMethod http://localhost:3001/health
Start-Process 'http://localhost:5173'
```

Register/sign in through the UI with test accounts, leave resume unused, Fetch Jobs and check
Today/All Jobs/statistics/filters. Fetch again once: no duplicate rows; first discovery unchanged.
Test a second account independently. This optional live-to-disposable-DB UI check is an OWNER
step and was NOT performed by the agent. Stop backend/frontend with Ctrl+C, then label-check
and stop only the disposable container. Its fixture data is temporary; no existing user DB is
involved. Use separate approval/backup/baseline review before migrating any existing database.

## Remaining blockers and Session03

1. Existing user DB migration history/drift is intentionally unknown. Review backups, restore,
   pending migrations and baseline before separately authorizing application; no auto migration.
2. Linux production image/native runtime and rendered UI still need validation. Dependency
   security audit/upgrades remain inherited work; no production security certification claimed.
3. Use direct/session-affine PostgreSQL for session advisory locks, not transaction-mode pooling.
   Rate limits/provider cooldowns are per-instance; add edge/shared controls before replicas.
4. Public boards/location/experience metadata can change; filters are heuristic. Refresh the
   watchlist evidence when deploying. Unknown remote eligibility remains explicit. Large feeds
   can hit safety caps and report an error; measure RAM/latency on the deployment target.
5. Missing postings are preserved, not automatically closed; last fetch is run success, not
   proof every stored vacancy is still open. An explicit availability policy is future work.
6. Session03 should implement versioned document preprocessing/chunks and independent indexing,
   owner/hash guarded stale handling, filtered keyword/vector retrieval and citation identity
   tests. Grounded Groq answers and citation validation must follow as core RAG deliverables;
   ingestion alone is not a completed RAG product. No new provider/browser/outreach scope.

## Exact file inventory

### Added (14)

- [backend/integration/greenhouse.integration.js](../backend/integration/greenhouse.integration.js)
- [backend/prisma/migrations/20261130010000_greenhouse_documents/migration.sql](../backend/prisma/migrations/20261130010000_greenhouse_documents/migration.sql)
- [backend/src/config/greenhouse.js](../backend/src/config/greenhouse.js)
- [backend/src/config/greenhouseBoards.json](../backend/src/config/greenhouseBoards.json)
- [backend/src/db/ingestion.js](../backend/src/db/ingestion.js)
- [backend/src/scripts/verifyGreenhouse.js](../backend/src/scripts/verifyGreenhouse.js)
- [backend/src/services/greenhouse.js](../backend/src/services/greenhouse.js)
- [backend/src/services/ingestion.js](../backend/src/services/ingestion.js)
- [backend/src/utils/jobDates.js](../backend/src/utils/jobDates.js)
- [backend/src/utils/jobDocument.js](../backend/src/utils/jobDocument.js)
- [backend/test/greenhouse.test.js](../backend/test/greenhouse.test.js)
- [docs/SESSION_02.md](../docs/SESSION_02.md)
- [docs/SESSION_02_DB_VERIFICATION.json](../docs/SESSION_02_DB_VERIFICATION.json)
- [docs/SESSION_02_GREENHOUSE_VERIFICATION.json](../docs/SESSION_02_GREENHOUSE_VERIFICATION.json)

### Modified (15)

- [.env.example](../.env.example)
- [README.md](../README.md)
- [backend/.env.example](../backend/.env.example)
- [backend/package-lock.json](../backend/package-lock.json)
- [backend/package.json](../backend/package.json)
- [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/routes/jobs.js](../backend/src/routes/jobs.js)
- [backend/src/utils/httpError.js](../backend/src/utils/httpError.js)
- [backend/test/foundation.test.js](../backend/test/foundation.test.js)
- [docker-compose.yml](../docker-compose.yml)
- [docs/RAG_ARCHITECTURE.md](../docs/RAG_ARCHITECTURE.md)
- [frontend/src/api.js](../frontend/src/api.js)
- [frontend/src/components/JobsPanel.jsx](../frontend/src/components/JobsPanel.jsx)
- [frontend/src/index.css](../frontend/src/index.css)

### Removed

None. No retained test file or historical branch was deleted in Session02.
