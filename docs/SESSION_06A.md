# Session 06A — Automatic incremental RAG indexing

Baseline: `feature/ghostapply-v3-rag`, `7ea4367`. Implementation is local only. The final commit hash is provided in the delivery message (`git rev-parse HEAD` also identifies it). No push, merge or deployment occurred.

## Architecture and audit

Greenhouse ingestion already normalizes public documents, preserves IDs/first discovery/history, compares provider document hashes, marks changed documents stale, and takes an owner-specific PostgreSQL advisory lock. Unchanged fetches preserve current chunk manifests and vectors. The current RAG indexer already performs full-source fingerprint checks, token-aware chunking, content-hash embedding reuse, normalized 384-dimensional vector validation, owner-scoped publication and atomic chunk replacement. Its CLI remains available, including dry-run and explicit force.

This change adds orchestration around that indexer, rather than another embedding pipeline. Pending work is derived from PostgreSQL's existing current-document predicate. A small new retry table stores current failure metadata, not document contents or an in-memory task list. There is no Redis, BullMQ, external queue, new package, job source or paid service.

The runtime starts the worker only after database readiness and HTTP startup. A successful or partially successful fetch wakes it after ingestion finishes. The HTTP response never awaits embeddings and keeps the existing discovery summary shape. Partially saved work after a storage failure is still discovered by periodic scans, even without a wake. Browsing retains its existing independent database routes.

## Lifecycle, fairness and resource bounds

- Exactly one indexing operation per process, shared by all `createRagService` instances and the CLI within that process. Overlap returns the existing `RAG_INDEX_IN_PROGRESS` category; there is no indexing wait queue.
- One document per automatic turn, at most 128 unique chunks per document. Oversized automatic documents become tracked failures; their old chunk generation remains stored. The CLI retains its existing larger explicit budget.
- One owner per turn. SQL keyset rotation chooses the next eligible owner, wraps at the end and keeps only the last owner cursor in memory. No growing owner map or task list exists. Within an owner, completed/failed/cooling documents leave the eligible set so later documents can proceed.
- After a working turn, wait two seconds; when idle, check every 15 seconds. A fetch wakes an idle worker immediately. A wake cannot bypass failure cooldowns. Restarts rescan PostgreSQL without requiring any remembered wake.
- Automatic chunk batches honor `RAG_EMBEDDING_BATCH_SIZE` (default four, configured maximum eight). Automatic inference concurrency is one. Existing model/chunk profiles, dimensions and processing-version hashes are unchanged.
- A shared inference scheduler prioritizes foreground RAG calls over waiting background calls. It preserves the supported foreground concurrency setting (one by default, maximum two), and a background call imposes a one-call limit while active. Queues hold at most two waiting foreground calls and one background call; excess calls fail safely as busy. Already executing model inference cannot be preempted.
- The existing hybrid expensive-operation gate still admits one user Search/Ask operation per process and rejects duplicate expensive requests. The worker does not hold that gate across a document or sleep. A user query can take the next embedding turn between indexing calls. No automatic Groq generation is introduced.
- The existing owner advisory lock coordinates automatic indexing with same-owner CLI/other-process indexing. Ingestion keeps its separate lock and can update a source during inference. This is intended for one small backend process; multiple replicas can index different owners concurrently and multiply total resource consumption.
- Worker SQL uses eight-second statement and one-second lock timeouts. Owner indexing sessions use a 30-second statement timeout, reset before returning the connection. Pool connection acquisition already has a five-second timeout. The owner lock holds a session connection; queue/attempt operations also briefly use a pooled connection, so provision at least two available pool connections.
- Shutdown clears timers, refuses new turns and waits for the in-flight turn. The indexer stops before another embedding batch, retaining atomic publication. Current native inference is drained, not forcibly interrupted. Database connections close only after worker/HTTP draining. A hung native inference or long active HTTP request still depends on the deployment's termination grace period.

## Restart and failure behavior

The additive `rag_index_attempts` table records one current attempt state per job: source fingerprint, processing version, attempt count, next eligible time, failed flag, sanitized code and timestamp. It is not a historical attempt audit. Successful automatic publication removes this derived retry state. Historical jobs, resumes and legacy vectors are untouched.

Invalid/empty documents, invalid chunk manifests and documents over the automatic chunk budget fail immediately and are excluded from automatic retries until the source/profile changes. Other document failures, including inference failures, get at most six attempts, with delays starting at 60 seconds and doubling up to 30 minutes. A changed fingerprint or processing version resets the budget and failed flag. Tests exercise exhaustion and reset without actually sleeping through cooldowns.

Missing-model, busy and unclassified infrastructure failures cool down rather than consuming the document budget. A shared infrastructure failure also pauses the process worker for 60 seconds. Model recovery therefore does not require a new fetch or manual reset. Persistent infrastructure outages are periodically retried with cooldown; they do not turn every pending job into a fabricated permanent failure.

Database errors pause the worker and retain PostgreSQL pending state. Failure persistence itself can fail during a database outage; no persistent document failure is claimed in that case. Process interruption leaves uncommitted publications invisible, and the pending document is discovered again after restart. Successful previous generations remain stored during failed inference; source-stale generations remain excluded from retrieval.

Publication rechecks the snapshot under the existing row lock. A source changed during inference cannot publish an old generation. Failure recording likewise checks the snapshot, so an old inference failure cannot mark a newer source failed. Duplicate fetch protection and provider identity uniqueness remain in the existing ingestion layer; duplicate wakes/turns are also tested.

## API and frontend

`POST /api/jobs/fetch` keeps its request/response contract, summary and rate limits. It now wakes automatic indexing when at least one board succeeded.

The authenticated runtime's `GET /api/rag/status` retains all existing counts and profile fields and adds:

| Field | Meaning |
|---|---|
| `automaticIndexing` | Automatic lifecycle is configured |
| `workerAvailable` | Local worker is running and has no current infrastructure pause |
| `indexingState` | `ready`, `pending`, `indexing`, `partially_searchable`, `temporarily_unavailable`, or `failed` |
| `indexingDocuments` | Zero or one local active document when retry storage is available |
| `coolingDocuments` | Current owner's pending documents in persisted cooldown |
| `failedDocuments`, `failuresTracked` | Persisted current-source failures and true when retry storage can be queried |
| `indexingReadiness.requiresExplicitCommand` | False for the automatic lifecycle |

The base standalone service/CLI still returns null/false for untracked failures. Missing retry migration reports temporary unavailability without preventing current-chunk retrieval or browsing; it retains base null/false failure tracking. Status never initializes the model. An all-current corpus can still be searched if the background worker is unavailable. Active-document progress is local-process observation, not a distributed lease or percentage.

Overview, Discover Jobs and Ask AI distinguish saved from searchable documents. Coverage uses actual indexed/available counts and evidence passages; the coverage bar is not an estimated task-completion percentage. Indexing, partial coverage, temporary unavailability and tracked failures have distinct labels/counts. Search/Ask remain enabled for existing current evidence and disabled when no documents are indexed. Fetch summaries retain actual new/updated/duplicate/invalid/company counts and explain automatic preparation.

Status reads are sequential, abortable and poll every five seconds only while nonfailed pending work exists. Each effect is capped at 120 reads (about ten minutes); Overview's Refresh restarts observation. Polling stops at readiness/all-failed idle state, when leaving indexing workspaces for My Resume, or on sign-out/unmount. Errors stop that observation cycle; manual refresh can retry. No polling fetches employer jobs or calls Groq. Empty discovery includes direct View All Jobs and Fetch Jobs actions.

## Resume review

The active hybrid store reads `id`, saved `content` and `updatedat`; it does not read the stored resume vector. `resumeEvidence` derives local passage/skill evidence from that saved text, and current Search/Ask use those local facts for overlap and qualification rendering. Uploading readable resume text is sufficient for optional personalization. The manual resume embedding action is not required by this pipeline.

The UI now labels this action optional legacy functionality and removes the upload-success instruction to generate a vector. Proposed follow-up: remove this redundant action from the main resume workspace after reviewing any operator dependence on legacy matching. The endpoint, existing behavioral check and historical vectors are retained; no new resume processing or external transfer was added.

## Validation and measurements

- Backend regression suite: **203 passed**, including all original 196 and seven new lifecycle tests.
- Frontend unit suite: **9 passed**.
- Mocked Chromium suite: **35 passed**, preserving the original 32 checks and extending them with bounded polling, idle cleanup, workspace/unmount cleanup and direct empty-state actions. All 57 API requests were intercepted; zero uncaught browser errors and zero live provider calls.
- Production frontend build: 49 modules; JavaScript 196.47 kB / 62.09 kB gzip, CSS unchanged at 36.27 kB / 8.05 kB gzip. Prisma schema validation passed. Build used `envFile:false` and required escalation because sandbox esbuild could not resolve ancestor directories.
- All migrations, including the new retry table, applied successfully to a new disposable PostgreSQL/pgvector database on the existing healthy local container. Integration used mocked normalized Greenhouse responses, synthetic owners/documents, synthetic unit vectors for failure/control-flow cases and actual cached-only MiniLM for measurements. No real employer fetching or Groq requests occurred. Disposable databases were retained, not dropped.
- SQL integration verifies unchanged-job zero inference, updated source exclusion/reindex, owner rotation/isolation, durable invalid failure/restart, missing-model cooldown/recovery, six-attempt exhaustion/reset, duplicate index rejection, source changes during inference, partial status and search during indexing. Offline tests additionally verify actual startup timer recovery, post-fetch wake without awaiting embeddings, duplicate wake protection, database backoff and graceful multi-batch shutdown.

Exact integration measurements and before/after fingerprints are in [SESSION_06A_VALIDATION.json](./SESSION_06A_VALIDATION.json). Final synthetic run:

| Measurement | Observed |
|---|---:|
| Six short documents, continuous explicit worker turns | 1,222 ms |
| Continuous-turn throughput | 4.91 documents/second |
| Per-document turn duration | 113–384 ms |
| Cached local model initialization | 623 ms |
| Peak sampled process RSS (10 ms samples) | 174.09 MiB |
| OS process maximum RSS | 174.10 MiB |
| Cached-model hybrid search initiated during indexing | 137 ms, hybrid mode, results returned |
| Mocked-inference hybrid retrieval during a held indexing turn | 55 ms |
| Startup discovery/indexing using mocked inference | 85 ms |

These are synthetic local measurements, not production validation or a sustained-concurrency benchmark. Continuous explicit test turns intentionally omit production's two-second pacing; production throughput will be lower (roughly one document per turn duration plus two seconds). The first measured turn includes a concurrent user query. Short documents do not characterize the 128-chunk limit, high owner counts, long descriptions, model load under memory pressure, deployment cold starts or whole-server Prisma/HTTP/auth overhead. The observed RSS does not establish that a particular production memory allowance is sufficient.

## Backup, data preservation and migration approval

Before implementation, verified the latest private archive (`ghostapply-before-rag-20261130-183730.dump`, 1,291,686 bytes) using `pg_restore --list`. Later restored it successfully with `--exit-on-error --no-owner` into separate `ghostapply_s06_backup_verify`; its jobs table has 530 rows. It is an older pre-RAG archive and does not include the newer chunk table. Obtain a fresh complete backup before any approved live migration; this old backup alone cannot recover today's chunk index.

The existing `ghostapply` database was queried using enforced read-only connections. Before/after counts and full-row hashes match exactly:

| Existing data | Count | Hash |
|---|---:|---|
| Jobs | 530 | `700120615e5c43b4e3d6498f4f4e937d` |
| Evidence chunks | 1,875 | `cc56fdba1340ac6ed15a26bd6b3552a1` |
| Resumes | 3 | `f61b5fa7ca665b8b962c3c93a0b0bd38` |

No existing-database migration, source write, embedding regeneration or record deletion was performed. New schema exists only in disposable fixtures. The retry-table migration is prepared and tested but **awaits separate approval for the existing database**. Application startup never runs it. Until it is approved/applied, the automatic worker reports temporary unavailability and existing indexed search remains usable.

Remaining deployment requirements: approved migration after fresh backup; persistent, writable cached model artifacts; direct/session-affine PostgreSQL pooling with enough connections; one backend process unless explicitly budgeting replica concurrency; actual deployment memory/CPU/latency and termination-grace measurements; broader long-document/high-owner corpus validation. Browser tests still rely on the pre-existing extraneous Playwright package/cached Chromium; no dependency was installed. Legacy manually invoked resume embedding does not participate in the new RAG priority scheduler and remains an operator resource consideration until the proposed UI removal.

## Exact file inventory

Added:

- [backend/src/services/automaticIndex.js](../backend/src/services/automaticIndex.js) — bounded lifecycle, restart scanning, status and shutdown.
- [backend/src/db/automaticIndex.js](../backend/src/db/automaticIndex.js) — fair SQL selection, fingerprint-scoped retry persistence, timeout-bounded queries.
- [backend/src/services/embeddingWork.js](../backend/src/services/embeddingWork.js) — bounded foreground-priority inference scheduler.
- [backend/prisma/migrations/20261202000000_rag_index_attempts/migration.sql](../backend/prisma/migrations/20261202000000_rag_index_attempts/migration.sql) — additive migration awaiting live approval.
- [backend/test/automaticIndex.test.js](../backend/test/automaticIndex.test.js) — seven offline lifecycle/API/scheduler tests.
- [backend/integration/automaticIndex.integration.js](../backend/integration/automaticIndex.integration.js) — disposable SQL/control-flow validation and cached synthetic measurements.
- [docs/SESSION_06A_VALIDATION.json](./SESSION_06A_VALIDATION.json) — exact integration results.
- [docs/SESSION_06A.md](./SESSION_06A.md) — this report.

Modified:

- [backend/prisma/schema.prisma](../backend/prisma/schema.prisma) — retry-state model/relation.
- [backend/src/index.js](../backend/src/index.js) — start/drain worker with server lifecycle.
- [backend/src/app.js](../backend/src/app.js) — inject worker into fetch/status routes.
- [backend/src/routes/jobs.js](../backend/src/routes/jobs.js) — nonblocking post-ingestion wake.
- [backend/src/db/rag.js](../backend/src/db/rag.js) — bounded indexing-session statements and timeout cleanup.
- [backend/src/services/rag.js](../backend/src/services/rag.js) — process guard, result hook, shutdown checkpoints, automatic chunk budget.
- [backend/src/services/ragEmbeddings.js](../backend/src/services/ragEmbeddings.js) — shared inference admission/priority.
- [backend/integration/rag.inference.js](../backend/integration/rag.inference.js) — cached background/foreground test adapters sharing one pipeline.
- [frontend/src/App.jsx](../frontend/src/App.jsx) — workspace-aware status observation and discovery coverage.
- [frontend/src/hooks.js](../frontend/src/hooks.js) — bounded sequential polling/abort/timer cleanup.
- [frontend/src/components/KnowledgeBaseStatus.jsx](../frontend/src/components/KnowledgeBaseStatus.jsx) — honest lifecycle/coverage/failure states.
- [frontend/src/components/JobsWorkspace.jsx](../frontend/src/components/JobsWorkspace.jsx) — coverage plus empty-state actions.
- [frontend/src/components/FetchSummary.jsx](../frontend/src/components/FetchSummary.jsx) — automatic preparation explanation.
- [frontend/src/components/AskWorkspace.jsx](../frontend/src/components/AskWorkspace.jsx) — automatic preparation/partial-search messaging.
- [frontend/src/components/ResumeWorkspace.jsx](../frontend/src/components/ResumeWorkspace.jsx) — optional legacy-vector clarification.
- [frontend/test/browser.mjs](../frontend/test/browser.mjs) — preserved behavioral checks plus lifecycle/polling cleanup.
- [docs/RAG_ARCHITECTURE.md](./RAG_ARCHITECTURE.md) — updated lifecycle and failure tracking architecture.

No package manifests/lockfiles, deployment settings, provider configuration or existing migrations were changed.
