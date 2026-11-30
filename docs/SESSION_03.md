# Session 03: RAG knowledge base and incremental indexing

## 1. Git state and scope

Started clean on feature/ghostapply-v3-rag at ea7e4d1f0443236bceef482b62293fa15813fc24.
Completed in one local commit on the same branch; identify it with `git log -1 --oneline`.
Archive archive/ghostapply-v2 remains cd0f2cb8cc328b2804797eb99ca278bfd8827e03.
No branch switch, merge, push, existing database connection/indexing, private env inspection,
Groq request, provider fetch or model download occurred. No dependencies added/removed.
No frontend files changed. Previous implementation remains recoverable in the archive.

## 2. Exact file inventory

Added:
- [backend/integration/rag.inference.js](../backend/integration/rag.inference.js)
- [backend/integration/rag.integration.js](../backend/integration/rag.integration.js)
- [backend/prisma/migrations/20261201000000_rag_document_chunks/migration.sql](../backend/prisma/migrations/20261201000000_rag_document_chunks/migration.sql)
- [backend/src/config/rag.js](../backend/src/config/rag.js)
- [backend/src/db/rag.js](../backend/src/db/rag.js)
- [backend/src/routes/rag.js](../backend/src/routes/rag.js)
- [backend/src/scripts/ragIndex.js](../backend/src/scripts/ragIndex.js)
- [backend/src/services/jobDocuments.js](../backend/src/services/jobDocuments.js)
- [backend/src/services/rag.js](../backend/src/services/rag.js)
- [backend/src/services/ragEmbeddings.js](../backend/src/services/ragEmbeddings.js)
- [backend/test/rag.test.js](../backend/test/rag.test.js)
- [docs/SESSION_03_DB_VERIFICATION.json](../docs/SESSION_03_DB_VERIFICATION.json)
- [docs/SESSION_03_INFERENCE.json](../docs/SESSION_03_INFERENCE.json)
- [docs/SESSION_03.md](../docs/SESSION_03.md)

Modified:
- [.env.example](../.env.example)
- [README.md](../README.md)
- [backend/.env.example](../backend/.env.example)
- [backend/integration/greenhouse.integration.js](../backend/integration/greenhouse.integration.js)
- [backend/package.json](../backend/package.json)
- [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/utils/embeddings.js](../backend/src/utils/embeddings.js)
- [docker-compose.yml](../docker-compose.yml)
- [docs/RAG_ARCHITECTURE.md](../docs/RAG_ARCHITECTURE.md)

Removed: none. All previous test files and all 96 previous regression cases retained.
The Session02 integration harness now also applies the additive Session03 migration before
comparing the current schema; its historical verification record was not rewritten.

## 3. Document architecture

Existing Greenhouse services continue fetching and normalizing complete plain-text descriptions.
The explicit CLI invokes services/rag.js, which uses jobDocuments.js for preprocessing/chunking,
ragEmbeddings.js for cached-only inference, and db/rag.js for tenant-scoped PostgreSQL operations.
No framework, queue, scheduler or separate vector database was introduced.

Preprocessing applies Unicode NFC/well-formed text, normalizes line endings/horizontal space,
removes controls and retains headings/paragraphs. It does not summarize, invent information or
execute source markup. The existing HTML parser remains the ingestion boundary; this service
expects its plain text. Empty and >2,000,000-character inputs fail explicitly. Source content
is untrusted data for future prompts, never instructions.

## 4. Chunking and model configuration

The actual cached tokenizer advertises 512 tokens, but the sentence-transformer model card
specifies default truncation at 256 wordpieces. Use the conservative effective context **256**,
not generic 512. Target **224 total tokens including CLS/SEP**, overlap at most **24 content
tokens**. A bounded character search uses the real tokenizer, prefers paragraph then line/sentence
then word boundaries, and checks the final full input before inference. Small trailing fragments
can occur to preserve all text. Long documents produce multiple chunks; identical content hashes
are deduplicated with contiguous ordering. Hard bounds: 8192 characters/chunk, 5000 unique chunks;
exceeding a bound fails rather than silently dropping the document. WordPiece unknown-token
behavior remains inherent to MiniLM; retaining characters cannot make unsupported words meaningful.

Model: Xenova/all-MiniLM-L6-v2, @huggingface/transformers 3.8.1, dtype q8 (cached
onnx/model_quantized.onnx approximately 23 MB), mean pooling, normalize=true, vector(384).
The existing singleton promise is reused, including failure reset. RAG requests local_files_only;
missing artifacts produce RAG_MODEL_UNAVAILABLE. It never uses paid/hosted fallback. Existing
resume/legacy helper normalization and 4000-character truncation remain unchanged; RAG bypasses
that helper and validates full chunk token lengths. Every vector must have 384 finite numbers
and unit norm within .001, returned as a plain array.

Profile SHA-256 includes model ID, operator model revision, library/preprocessing/chunking versions,
context, chunk size, overlap and normalization. Operational batch/concurrency changes do not
invalidate semantic content. **Bump RAG_EMBEDDING_VERSION if replacing weights/tokenizer under the
same model ID**; asset bytes are not rehashed on every status request. Use immutable cache assets.

Sources: [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2),
[Xenova tokenizer configuration](https://huggingface.co/Xenova/all-MiniLM-L6-v2/raw/main/tokenizer_config.json).
Installed Transformers pipeline/tokenizer code and cached configs were inspected; pipeline options
are not guessed. max_length is not forwarded by its feature-extraction wrapper, hence prevalidation.

## 5. Schema and migration

New migration: **20261201000000_rag_document_chunks**, after:

1. 20241010100000_init
2. 20261129000000_vector_columns
3. 20261130000000_v3_job_ownership
4. 20261130010000_greenhouse_documents

The new name is an ordering identifier, not a scheduled execution date.
Adds nullable jobs.ragindexedhash, ragindexedversion, ragchunkcount, ragindexedat. Adds
job_document_chunks with ID, parent FK, ordinal, optional section label, full text, content hash,
document fingerprint, embedding model, processing version, token count, required vector384,
creation time. Parent/ordinal and parent/content-hash unique constraints prevent duplicates;
FK cascades prevent orphans; CHECKs reject invalid token bounds/empty text/nonunit vectors.
Ownership derives from the parent job, avoiding redundant tenant fields.

Transactional additive DDL only: no DROP/TRUNCATE/DELETE/UPDATE of existing records and no
backfill of historical vector bytes. Five-second lock timeout and 60-second statement timeout
fail safely on contention. Adding nullable columns briefly locks jobs; plan a quiet window.
Exact owner/metadata-filtered cosine search is appropriate for the current few-hundred-document
corpus. Leading jobid indexes support joins. Existing job-level HNSW does not cover chunks;
no speculative chunk HNSW is added. Benchmark corpus growth/query plans before ANN.

Validated on a fresh disposable PostgreSQL16.13/pgvector0.8.2 database only. Prisma5.14 validate,
isolated client generation, native queries and migration/schema diff passed. The existing local
DB remains **unmodified**. No generated Prisma client was written into the repository installation.

## 6. Incremental workflow and recovery

Explicit owner required; only owned Greenhouse documents qualify. Default limit25, permitted1-500;
no all-users mode. CLI validates real u_timestamp_random IDs, then user existence. Status/dry-run
never loads the model. One owner session advisory lock prevents overlapping same-owner runs;
ingestion has a separate lock and is not blocked during inference. Direct or session-affine
PostgreSQL pooling is required; transaction-pooling-only proxies are unsuitable for this lock.

Read current parent fingerprint, tokenize, reuse compatible content-hash vectors, then infer
missing chunks in bounded batches (default4, concurrency1, maximum8/2). Each document is built
in memory before opening a short publish transaction. Lock/recheck parent and fingerprint;
atomically replace its old chunks and complete manifest. Source/owner changes reject publication.
A failure rolls back, preserving prior chunks. Status and retrieval require the complete current
manifest, matching source/profile/content hashes and a clear stale marker. Incomplete/stale/old
profile chunks are excluded, even while retained for safe recovery.

Resuming means rerunning the command: completed documents are skipped, incomplete/failed ones
retried. No persistent failure flag/table; failedDocuments=null, failuresTracked=false. Partial
in-memory document work is recomputed after interruption. --force regenerates selected documents;
failed force leaves previous valid generation intact. ChangedDuringIndexing/failed jobs produce
CLI exit1; remainingPendingJobs shows additional batches needed. Do not assume exit0 means every
owned document was processed when --limit is smaller than pending count.

Historical whole-job and resume vectors are never overwritten. embeddingStale now acknowledges
current chunk publication; retained whole-job matching is not the v3 RAG retrieval contract.
Job.updatedAt and discovery/provider timestamps are not rewritten merely by chunk publication.

## 7. Retrieval and API

Internal `createRagService(...).retrieve(authenticatedUserId, query, {topK,filters})`:
nonempty <=2000-character query AND <=256 real tokens; topK1-20, default5. Whitelisted exact
company/location/roleCategory/experienceLevel/employmentType/locationEligibility filters.
Reject unknown filters, caller-supplied owner filters, invalid vectors and overlong queries.
No model load when there are no valid chunks. Parameterized SQL joins owned current parents,
orders by pgvector cosine distance, returns similarity=1-distance without score recalibration.
Returns chunkId/jobId/chunkIndex/sectionLabel/text/contentHash/documentHash/model/version plus
parent title/company/location/applicationUrl. Multiple hits are traceable to the same jobId.
No public retrieval/generation endpoint or final search UI is implemented yet.

Authenticated GET /api/rag/status uses the JWT owner only. Example shape (illustrative, not
live database counts):

```json
{
  "availableDocuments": 10, "indexedDocuments": 8, "pendingDocuments": 2,
  "staleDocuments": 1, "failedDocuments": null, "failuresTracked": false,
  "validChunks": 30, "activeEmbeddingModel": "Xenova/all-MiniLM-L6-v2",
  "embeddingDimension": 384, "processingVersion": "rag-v1-<profile hash>",
  "ready": false, "statusLoadsModel": false,
  "indexingReadiness": {"storage":"ready","model":"not_checked","requiresExplicitCommand":true}
}
```

StaleDocuments counts previously indexed documents that are no longer current; never-indexed
rows are pending, not historical failures. ready means all available documents are indexed
(and at least one exists), not that model files have been probed. Counts/validChunks include
current complete generations only. Missing migration/storage gives structured503
RAG_STORAGE_UNAVAILABLE; invalid optional config gives503 RAG_CONFIGURATION_INVALID.
Existing auth/browsing/Greenhouse fetching remain independent of RAG tables/model/Groq.

## 8. Validation evidence

- **122 offline tests passed, 0 failed**: all96 original +26 focused RAG tests.
- New offline tests mock tokenization/embeddings explicitly; they do not claim model quality.
  Cover preprocessing, Unicode/full text, paragraph/overlap/token bounds, stable hashes/dedup,
  dimension/norm validation, shared loading, bounded/drained concurrency, incremental/force,
  failure/resume/reuse/concurrent updates, owner lock cleanup, CLI validation, retrieval limits,
  authenticated status and missing storage.
- **62 JavaScript files** passed node --check and relative import existence checks. Backend
  dependency declarations match lockfile; no install or dependency changes.
- Frontend production compilation:36 modules; JS153204bytes, CSS1224bytes, HTML607bytes;
  in-memory output with private env loading disabled. No browser UI/public deployment claimed.
- Disposable SQL checks use explicitly synthetic unit vectors for deterministic isolation,
  rollback, manifest, FK/unique/norm constraints and exact-cosine assertions. Separately,
  **actual cached MiniLM inference** indexed synthetic fixture descriptions and retrieved them
  through real pgvector SQL. Query similarity was compared against direct SQL cosine distance.
- Real cached-only smoke inference:384-dimensional normalized vectors; backend query ranks
  Python backend description above unrelated design text; real-tokenizer chunks<=224 tokens.
  Detailed measured values: [inference record](SESSION_03_INFERENCE.json).
- PostgreSQL/pgvector/Prisma/HTTP assertions: [DB verification](SESSION_03_DB_VERIFICATION.json).
  Existing DB and actual240-document corpus were not queried/indexed.
- Existing pg connection-string tests emit an upstream SSL-mode deprecation warning; tests pass.
  No TLS behavior was relaxed.

The final cached smoke test observed151MB process RSS, not peak memory or production capacity.
Actual local inference is around seconds for this small sample; see recorded duration. Model
remains resident; allow memory headroom. Batch concurrency bounds are per process/run, not a
cluster-wide worker limit. Chunk vectors cost1536rawbytes each plus text/row/index overhead.

## 9. Required configuration names

Required existing: DATABASE_URL, JWT_SECRET. Existing runtime: NODE_ENV, PORT, FRONTEND_URL,
TRUST_PROXY, DB_SSL_REJECT_UNAUTHORIZED, GREENHOUSE_BOARDS. Existing cache: EMBEDDING_CACHE_DIR
or DATA_DIR (defaults DATA_DIR/models, else backend/.cache/models).

New optional controls (defaults): RAG_CHUNK_TOKENS224 (64-256), RAG_OVERLAP_TOKENS24
(0-min(64,floor(chunk/3))), RAG_EMBEDDING_BATCH_SIZE4 (1-8), RAG_EMBEDDING_CONCURRENCY1 (1-2),
RAG_EMBEDDING_VERSION=minilm-l6-q8-mean-l2-v1. If reducing chunk size below72, also reduce overlap.
Compose passes these controls explicitly. No new secrets required. GROQ_API_KEY and
HUGGINGFACE_API_KEY are **not needed** for RAG indexing. EMBEDDING_PROVIDER affects retained
legacy/resume operations; RAG always chooses local cached inference.

## 10. Owner-run PowerShell workflow (not executed against existing DB)

Run one stage at a time; stop on any failure. Confirm container name/DB before backup. These
commands assume existing container ghostapply-postgres-1 and its configured POSTGRES_USER/DB;
5433 is the host port, while docker exec accesses the container-local server. No credentials
are printed. Do not use docker compose down -v, reset, db push or an automatic drift repair.

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
docker ps --format 'table {{.Names}}	{{.Ports}}	{{.Status}}'
# Print names only, using container-local authentication:
docker exec ghostapply-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT current_database(),current_user"'
if ($LASTEXITCODE -ne 0) { throw 'Stop: verify existing container and database' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $env:USERPROFILE 'GhostApply-Backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$backup = Join-Path $backupDir "ghostapply-before-rag-$stamp.dump"
# Custom-format backup avoids PowerShell binary-redirection corruption:
docker exec ghostapply-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/ghostapply-before-rag.dump'
if ($LASTEXITCODE -ne 0) { throw 'Backup failed: stop' }
docker cp ghostapply-postgres-1:/tmp/ghostapply-before-rag.dump $backup
if ($LASTEXITCODE -ne 0) { throw 'Backup copy failed: stop' }
docker exec ghostapply-postgres-1 pg_restore --list /tmp/ghostapply-before-rag.dump
if ($LASTEXITCODE -ne 0) { throw 'Backup inspection failed: stop' }
# Retain the private backup outside Git.
Push-Location backend
npx --no-install prisma migrate status
# EXPECT only 20261201000000_rag_document_chunks pending, given owner-reported Session02 state.
# If older/failed/divergent migrations appear: STOP and review, never mark them applied blindly.
# Status checks history, not every possible manual schema edit. If drift is suspected,
# compare a restored disposable copy with the migration history before proceeding.
# Only after backup, review and explicit readiness:
npm run db:migrate
if ($LASTEXITCODE -ne 0) { throw 'Migration failed: stop; do not index' }
npm run db:generate
if ($LASTEXITCODE -ne 0) { throw 'Client generation failed: stop' }
npx --no-install prisma migrate status
node --test test/*.test.js
# Substitute the real signed-in user ID, not the example:
$userId = 'u_1700000000000_REPLACE_ME'
if ($userId -like '*REPLACE_ME*') { throw 'Set actual user ID first' }
npm run rag:index -- $userId --dry-run --limit 10
# Ensure cached model assets exist; no automatic download is attempted by RAG.
npm run rag:index -- $userId --limit 10
# Inspect summary. Repeat until remainingPendingJobs=0; this resumes automatically:
npm run rag:index -- $userId --limit 25
# Optional explicit reindex after reviewing model/config changes:
# npm run rag:index -- $userId --force --limit 10
npm run dev
# Separate terminal: frontend directory, npm run dev.
```

Keep private backend environment configuration in place; do not paste it into reports.
No dependency install is necessary for Session03. If refreshing an incomplete local install,
owner-run `npm ci` in backend separately; this may access the registry. Never install model
assets implicitly during indexing. Obtain approval before downloading missing substantial assets.

With backend running, use your existing JWT privately (not printed):

```powershell
# $token contains your current login JWT; do not echo it or commit it.
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod 'http://localhost:3001/health'
Invoke-RestMethod 'http://localhost:3001/api/rag/status' -Headers $headers
# Confirm pending decreases, indexed/validChunks rise, dimensions384 and active model correct.
# Ordinary dashboard Fetch Jobs and browsing must still work with no model/AI key.
```

## 11. Recovery and drift

New migration is transactional; an SQL failure rolls back its DDL. Prisma may still record a
failed migration. Preserve error output without credentials, inspect migrate status and restore
a COPY to a separate disposable database before any repair. After proving SQL rolled back and
fixing the specific failure, an owner-reviewed `npx --no-install prisma migrate resolve
--rolled-back 20261201000000_rag_document_chunks` may be appropriate, followed by deploy.
This is **conditional**, not a default step. Never resolve --applied without verifying every SQL effect.

Prefer forward repair. Do not drop the new table/columns on a populated DB to roll back application
code: leaving additive schema in place preserves indexed data and is compatible with Session02
browsing. If restore is needed, restore into a NEW database first and validate counts/vectors;
never overwrite the existing database automatically. Example owner-run container-local restore:

```powershell
# Choose a NEW unused name; retain the original DB and backup.
$recoveryDb = 'ghostapply_recovery_' + (Get-Date -Format 'yyyyMMddHHmmss')
docker exec ghostapply-postgres-1 sh -c 'createdb -U "$POSTGRES_USER" "$1"' sh $recoveryDb
if ($LASTEXITCODE -ne 0) { throw 'Recovery DB creation failed' }
docker cp $backup ghostapply-postgres-1:/tmp/ghostapply-recovery.dump
docker exec ghostapply-postgres-1 sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1" /tmp/ghostapply-recovery.dump' sh $recoveryDb
# Validate restored jobs/resumes/vector counts before changing private DATABASE_URL.
```

Indexing failure is different from migration failure: previous published chunks remain stored;
rerun owner indexing after fixing cache/input/database health. Changed source remains pending,
not falsely ready. No restore is normally needed for a failed atomic document publication.

## 12. Reproduce isolated tests

These fixed-target scripts never use private env/production DATABASE_URL. Use only their matching
throwaway container, not the existing port5433 database. Docker/model files must already exist;
network/model downloads are not part of these commands.

```powershell
# From repository root; isolated tmpfs DB disappears when this container stops:
docker run --rm -d --name ghostapply-s03-ea7e4d1 --label ghostapply.validation=session03 -p 127.0.0.1:55440:5432 --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=ghostapply_s03 pgvector/pgvector:pg16
node backend/integration/rag.integration.js --disposable-session03
node backend/integration/rag.inference.js --cached-only
# Verify name/label before stopping ONLY the throwaway container:
docker inspect --format '{{json .Config.Labels}}' ghostapply-s03-ea7e4d1
docker stop ghostapply-s03-ea7e4d1
```

## 13. Remaining limits and Session04

Existing local DB migration/indexing and deployed throughput remain owner-validation steps.
No real240-document corpus benchmarking, production image build, public deployment, full UI
validation or LLM generation was performed. Missing cached model artifacts require separate
approved provisioning. PostgreSQL session-affine connections and persistent cache are deployment
requirements. Status revalidates manifests/hashes with exact SQL; measure performance before
large multi-tenant growth. No historical failed-job count is available without a later design.

Session04 should add metadata-first keyword/vector hybrid retrieval, job-level aggregation,
bounded prompt contexts, grounded Groq answer/citation schemas and source validation. Treat all
retrieved descriptions/resumes as untrusted data. Add an owner-scoped UI after retrieval contracts
are tested; do not reuse legacy fit scores as RAG similarity. No additional sources or speculative
orchestration frameworks are needed. Session03 stops at indexing, status and internal retrieval.
