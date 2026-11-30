# GhostApply 3.0 - RAG foundation

GhostApply is being rebuilt as a job discovery and retrieval-augmented recommendation platform.
RAG, natural-language queries and grounded job citations are core product requirements.
**Session 01 implements the foundation, not Greenhouse ingestion or the RAG pipeline.**

## What works in this branch

- Registration/sign-in with purpose-bound one-hour JWTs, bounded authentication rate limits and safe errors.
- Owner-scoped, paginated job browsing, basic search and a first-discovered-today UTC filter.
- Optional PDF text upload with atomic invalidation of previous vectors. Upload does not call AI.
- Explicit local embedding generation and optional Groq profile extraction with structured 503 failures.
- Retained offline-tested vector/matching utilities and scoped re-embedding CLI.
- Modular React screens with no legacy polling, outreach or scraper calls.

No fetch button, generated recommendations or fabricated scores are presented.
LinkedIn/Indeed/Wellfound, messaging, Gmail, research, schedules and legacy pipelines
are removed from this branch. The full v2 implementation is preserved locally at
`archive/ghostapply-v2` (`cd0f2cb`). Historical database models/tables remain intact.

## Local prerequisites

Use supported Node **24.x**; this session was tested on 24.11.1. PostgreSQL must
support pgvector. Existing Prisma migration history must be reviewed before any
migration deployment. No migrations were applied during Session 01.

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
were updated offline. Existing node_modules may still contain removed packages;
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
| GET | /api/jobs | Owned jobs; page/limit/q/source/location/today; limit <=100 |
| GET | /api/jobs/:id | Owned job detail, otherwise 404 |
| GET | /api/resumes | Owned metadata only |
| POST | /api/resumes/upload | One PDF <=5 MB; extract/store text without AI |
| POST | /api/resumes/embed | Explicit local/selected embedding provider |
| POST | /api/resumes/profile | Explicit Groq profile extraction; 503 when unavailable |

All /api endpoints require a valid JWT and current user. The job API exposes no
legacy research/contact fields or mutation endpoint. Errors have shape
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

Container builds, real PostgreSQL/Prisma execution, model inference and public
deployment were not validated in Session 01. Prisma 5.14 is retained; compatibility
with the new generated client/native engine on the Node 24 deployment target must
be verified against an isolated test database. No free hosting allowance is assumed.

## Architecture and next sessions

See [Session 01 implementation record](docs/SESSION_01.md),
[removal review](docs/SESSION_01_REMOVALS.md), and
[RAG service boundaries](docs/RAG_ARCHITECTURE.md).

Session 02 should validate the prepared migration against an isolated database,
then introduce bounded, tenant-scoped Greenhouse ingestion and timestamp provenance.
Subsequent sessions must implement document chunks, filtered keyword/vector retrieval,
context construction, grounded Groq responses and citation validation. Whole-job
v2 similarity scoring is retained as an optional regression-tested utility; it is
not described as an implemented RAG system.
