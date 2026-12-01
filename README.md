# GhostApply 3.0 - RAG foundation

GhostApply is being rebuilt as a job discovery and retrieval-augmented recommendation platform.
RAG, natural-language queries and grounded job citations are core product requirements.
**Session 04 adds authenticated hybrid job search, conservative eligibility checks, job aggregation and citation-validated optional Groq answers. Generation is covered by mocked tests; live Groq validation remains separately authorized work.**

## What works in this branch

- Registration/sign-in with purpose-bound one-hour JWTs, bounded authentication rate limits and safe errors.
- Public Greenhouse discovery from a 100-board verified catalog; original 14-board default, curated early-career profiles, two fetch workers and independent board failures.
- Owner-scoped ingestion with stable provider identity, URL deduplication and complete normalized plain-text descriptions.
- Dashboard statistics, Fetch Jobs, search/metadata filters and default Fetched Today in Asia/Kolkata.
- Optional PDF text upload with atomic invalidation of previous vectors. Upload does not call AI.
- Explicit local embedding generation and optional Groq profile extraction with structured 503 failures.
- Minimal Search / Ask AI panel with explicit resume personalization and verified source links.
- Explicit alternative roles, conservative source-backed eligibility and optional user-confirmed candidate facts; candidate-profile persistence awaits its separately approved additive migration. See [Session 06C](docs/SESSION_06C.md).
- Metadata-first English full-text + vector retrieval, reciprocal rank fusion and unique vacancies.
- Explicit owner-scoped RAG indexing with cached MiniLM, versioned chunks and PostgreSQL cosine retrieval.
- Retained offline-tested vector/matching utilities and scoped re-embedding CLI.
- Modular React screens with no legacy polling, outreach or scraper calls.

No generated recommendations or fabricated scores are presented. Fetch Jobs calls public Greenhouse boards only, with no AI dependency.
LinkedIn/Indeed/Wellfound, messaging, Gmail, research, schedules and legacy pipelines
are removed from this branch. The full v2 implementation is preserved locally at
`archive/ghostapply-v2` (`cd0f2cb`). Historical database models/tables remain intact.

## Local prerequisites

Use supported Node **24.x**; this session was tested on 24.11.1. PostgreSQL must
support pgvector. Existing Prisma migration history must be reviewed before any
migration deployment. The owner reports Session 01/02 migrations are applied locally. Session 03 migration is prepared and validated only in a disposable database; review and back up before applying it.

Private environment files are neither replaced nor committed. The new examples
are templates only. Set DATABASE_URL, JWT_SECRET (at least 32 bytes of strong random
material), FRONTEND_URL and optionally PORT in your local/hosting environment.
Never paste secret values into logs. TRUST_PROXY defaults to zero; set the exact
number of trusted proxy hops (usually one on a configured reverse proxy), never
blindly trust arbitrary forwarding headers. Existing v2 JWTs are rejected by the
v3 issuer/audience policy, so users must sign in again. Existing password hashes
remain usable; newly registered passwords require 12 characters and at most 72 UTF-8 bytes.
Self-service recovery is intentionally unavailable until a verified mechanism is designed.

### Dependency refresh (owner-run)

No dependencies were installed during implementation. The manifests and lockfiles
were updated offline; htmlparser2 10.1.0 and entities 4.5.0 are now declared for robust HTML/text decoding. Existing node_modules may still contain removed packages;
refresh them when ready:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
Push-Location backend
npm ci
# Generates local Prisma code only; does not apply migrations:
npm run db:generate
node --test test/*.test.js
Pop-Location
Push-Location frontend
npm ci
npm run build
Pop-Location
```

The normal frontend build writes dist and may load your local Vite environment;
implementation validation instead used an in-memory build with env files disabled.

### Start after reviewing database readiness

```powershell
# Terminal 1, backend directory; configure required variables privately first:
npm run dev
# Terminal 2, frontend directory:
npm run dev
# Read-only readiness request:
Invoke-RestMethod http://localhost:3001/health
```

Vite proxies /auth and /api to port 3001. For split hosting, VITE_API_URL is the
exact backend origin at frontend build time; FRONTEND_URL allows exact frontend
origins. The nginx image carries this API origin into its CSP template. Runtime
API_CONNECT_ORIGIN alone cannot change a compiled Vite API URL. HTTPS is required
for non-local production frontend origins.

## Active API

| Method | Path | Behavior |
|---|---|---|
| GET | /health | Read-only DB/vector-schema readiness; no model initialization |
| POST | /auth/register | Uniform 202 response for new/existing addresses; then sign in |
| POST | /auth/login | JWT and safe account details |
| GET | /auth/me | Current authenticated account |
| POST | /api/jobs/fetch | Fetch configured boards for current owner; two runs/15min; partial summaries |
| GET | /api/jobs/stats | Owned Greenhouse counts and persisted last-success timestamp |
| GET | /api/jobs | Owned jobs; page/limit/q/source/location/today/roleCategory/experienceLevel/employmentType/locationEligibility; limit <=100 |
| GET | /api/jobs/:id | Owned job detail, otherwise 404 |
| GET | /api/rag/status | Owned knowledge-base counts; no model initialization |
| POST | /api/rag/search | Owned unique jobs, evidence, hybrid/keyword-only status; no LLM |
| POST | /api/rag/ask | Explicit optional grounded generation; safe retrieval-only fallback |
| GET | /api/resumes | Owned metadata only |
| POST | /api/resumes/upload | One PDF <=5 MB; extract/store text without AI |
| POST | /api/resumes/embed | Explicit local/selected embedding provider |
| POST | /api/resumes/profile | Explicit Groq profile extraction; 503 when unavailable |

All /api endpoints require a valid JWT and current user. The job API exposes no
legacy research/contact fields. Only configured public-board fetching creates/refreshes jobs. Errors have shape
`{ "error": { "code": "...", "message": "..." } }`.

Authentication has per-IP and hashed-account limits; all requests have a global
per-process limit. These in-memory limits are for a **single instance**. Use a
shared or edge-enforced policy before multiple replicas. There are no worker or
scheduler requirements in this release.

## Deployment

Compose retains the original pgdata/backend_data/backend_uploads volume names.
Never replace/remove those volumes while upgrading an existing installation.
PostgreSQL and the direct backend port bind to loopback. The frontend exposes port 80.
Redis and Chromium are absent. Backend images use Node 24 Debian slim for native
ONNX compatibility; model weights are not downloaded at image build or app startup.

Startup runs **no migrations or DDL**. /health returns 503 when the existing
vector schema is not ready; see [migration review](docs/SESSION_01.md). Apply any
reviewed migrations as a separate operation after backup/baseline checks, then
restart. No automatic migration command is hidden in Docker or Railway startup.

GROQ_API_KEY is optional. Local embeddings load only on an explicit operation,
using Xenova/all-MiniLM-L6-v2 q8, mean pooling, normalization and 384 dimensions.
EMBEDDING_CACHE_DIR overrides DATA_DIR/models or backend/.cache/models. Persist the
cache to avoid repeated downloads. Inference retains more RAM than the approximately
23 MB weight artifact; real resource use requires measurement. The explicit hosted
embedding option remains supported only when selected and configured; it is never
an automatic fallback. Compose defaults to local embeddings.

Node 24.11.1 + Prisma 5.14.0 generation/native queries, all five migrations, pgvector and authenticated status passed disposable PostgreSQL integration checks. Cached-only real MiniLM inference and SQL retrieval passed on synthetic fixture text. Container production builds and public deployment remain unverified. No free hosting allowance is assumed.

## Architecture and next sessions

See [Session 04 implementation and validation report](docs/SESSION_04.md),
[Session 03 implementation record](docs/SESSION_03.md),
[Session 02 implementation record](docs/SESSION_02.md),
[verified board counts](docs/SESSION_02_GREENHOUSE_VERIFICATION.json),
[Session 01 implementation record](docs/SESSION_01.md),
[removal review](docs/SESSION_01_REMOVALS.md), and
[RAG service boundaries](docs/RAG_ARCHITECTURE.md).

Session 02 completed isolated migration validation and tenant-scoped Greenhouse ingestion.
Session 03 implements independently versioned document chunking/indexing with stale-vector exclusion and internal exact semantic retrieval. Session 04 adds filtered keyword/vector retrieval,
context construction, optional grounded Groq responses and citation validation. Actual Groq availability/output quality is not yet live-tested; see the bounded validation plan before making requests. Whole-job
v2 similarity scoring is retained as an optional regression-tested utility; it is
not described as an implemented RAG system.

## Greenhouse workflow and verification

Sign in, use **Fetch Jobs**, then browse **Fetched Today (IST)** or **All Jobs**. The verified
catalog is [greenhouseBoards.json](./backend/src/config/greenhouseBoards.json). `GREENHOUSE_BOARD_PROFILE`
defaults to `baseline` (the original 14 boards); `fresher` selects eight observed internship/entry-level
yield boards, and `early_career` selects 23 boards with observed early-career indications.
`GREENHOUSE_BOARDS` explicitly overrides the profile with a comma-separated subset of configured
enabled tokens. All application fetches are capped at 25 boards, with two concurrent board workers
and the existing three-request process-wide ceiling. No credentials are required for public
board GETs. Location/experience labels are transparent heuristics; unknown is never presented
as entry-level or guaranteed India eligibility. Senior roles are retained for explicit filtering.
Profiles select employers, not a guarantee that all their roles are early-career. Generic technology
questions can still return senior roles; use explicit internship/entry/junior constraints when needed.
See [Session 06B](./docs/SESSION_06B.md) and its time-bound public API inventory before a controlled fetch.

Research does not ingest anything and requires an explicit request budget:

```powershell
# Read-only public board verification; no database, private .env, model or Groq use.
node src/scripts/researchGreenhouse.js --public-read-only --limit 8 --profile fresher
```

Provider failures do not discard other boards. Identical documents refresh last-fetched time
without changing first discovery or IDs; changed documents set embeddingStale while preserving
vector bytes. RAG indexing publishes a current source fingerprint and chunk manifest before clearing the stale marker. It preserves historical whole-job vector bytes; those vectors are not the RAG retrieval corpus.
Legacy match/reembed CLIs are not the v3 indexing workflow and do not clear this new marker.
No source is deleted merely because it disappears from the next response; availability reconciliation
is a later explicit design decision.

```powershell
# Backend: public GET verification only; does not load private .env or access a database.
npm run verify:greenhouse
```

The dedicated integration script requires the separately created disposable pgvector container
on localhost:55439. It creates uniquely named fixture databases only in that container and
refuses all other connection targets. See the Session 02 report for exact Docker/PowerShell
steps; never point an integration test at an existing user database.

## RAG indexing (explicit, after migration review)

See [safe PowerShell workflow and migration details](docs/SESSION_03.md). From backend:

```powershell
npm run rag:index -- u_1700000000000_example --dry-run --limit 10
# Substitute your actual user ID. The following writes chunks for that owner only:
npm run rag:index -- u_1700000000000_example --limit 10
```

Rerun to resume remaining documents; unchanged complete documents are skipped. `--force`
regenerates selected documents and preserves their old chunks if inference fails. Limits are
1-500 documents (default 25), four texts per batch, one inference at a time by default.
There is no all-users mode and no automatic background indexing.

RAG uses **local cached** Xenova/all-MiniLM-L6-v2 q8, mean pooling and normalized
384-dimensional vectors even if the legacy EMBEDDING_PROVIDER is set to huggingface.
Populate the configured cache separately: RAG never downloads missing assets. Authentication,
browsing, ingestion and GET /api/rag/status do not initialize the model. Missing RAG migration
returns structured 503 from status while existing job browsing continues.

Chunks target 224 tokens **including special tokens**, with at most 24 content tokens of
overlap, below the model's effective 256-token sentence-transformer context. Full documents
are processed; the legacy 4000-character helper is not used for RAG chunks. Configuration
and processing versions invalidate incompatible chunks. Change RAG_EMBEDDING_VERSION when
replacing cached model/tokenizer assets under the same identifier; immutable assets are recommended.

The cached inference smoke test measured 151 MB process RSS (not peak memory or a
production guarantee). The roughly 23 MB quantized weights stay loaded in RAM. Persist the
cache and leave memory headroom; bound concurrency before increasing it. Chunk vectors add
roughly 1.5 KB raw vector storage per chunk, plus text, indexes and row overhead.

## Hybrid search and Ask AI

Sign in and select **Search / Ask AI**. Search calls no LLM. Experience/location/role filters
are explicit constraints; query parsing is deterministic. Early-career role queries cannot
silently substitute senior or unrelated-role jobs. An empty eligible corpus is a truthful result.
Explicit frontend filters override inferred constraints. Unknown experience/geography remains
uncertain. Stored metadata has not been bulk reclassified.

Search returns distinct jobs with at most two supporting chunks. It combines PostgreSQL English
full-text (with technology punctuation folding) and current pgvector cosine candidates using
RRF k=60, equal vector/keyword weights. Optional resume skill overlap adds a0.25-weight ranking
list; it does not invent experience or change employer requirements. Model failure degrades to
labelled keyword-only results with null unavailable cosine scores. No new migration/dependency
is required. Review [measured retrieval evidence](docs/SESSION_04_RETRIEVAL.json) and the report
for latency/index trade-offs and limitations; ranking scores are not hiring probabilities.

**Ask AI** is an explicit external Groq operation, using the existing model configuration.
It makes at most one bounded request (zero on no results/missing configuration/cooldown), with
no automatic retries. Missing credentials,429, invalid JSON/citations or changed sources preserve
real retrieval results. Questions, jobs and selected resume passages are untrusted data, not
instructions. Citation identity/ownership/version checks do not prove every generated claim.

No full resume embedding or historical vector rewrite is performed by search. Resume contact
emails/URLs/phone patterns are removed from selected project/experience statements; this is
not a certified anonymizer. Keep resume personalization off when that evidence should not be
sent to Groq. No prompt, private resume content, key or token is logged by these services.

Resource controls are deliberately small: one expensive RAG operation per backend process,
no waiting queue, six requests/owner/minute, questions<=800 characters, at most1000 scoped jobs,
60 chunk candidates/method, at most10 result jobs,2 evidence chunks/job,16000 context characters,
2048 output tokens,30-second Groq timeout and8-second SQL statement limits. Native local
inference is input-bounded but cannot be forcibly cancelled in-process. Benchmark memory and
latency before multiple replicas; the in-memory rate limit/gate is not cluster-wide.
