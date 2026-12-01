# Retained architecture and RAG boundaries

## Production boundary (Session 06D)

The [production entrypoint](../backend/src/production.js) enforces production configuration and
checks migration history/readiness without applying DDL. Production defaults to closed registration,
one active fetch, a 16,777,216-code-unit retained-description budget, bounded database pools and one inference at
a time. Legacy explicit resume operations now share foreground admission; cached-only production
embeddings and fixed native thread counts protect the same model used by the automatic worker.
The [deployment runbook](./DEPLOYMENT.md) specifies one backend process, a persistent public model
cache, private PostgreSQL/pgvector, static frontend routing, TLS, backups and rollback. Per-process
rate limits and scheduling are not horizontal-scaling guarantees. See [measured readiness](./SESSION_06D.md).

## Current implemented foundation

```mermaid
flowchart LR
  UI[React auth, jobs and optional resume] --> HTTP[Express app factory]
  HTTP --> AUTH[JWT / authentication service]
  HTTP --> JOBS[Tenant-scoped jobs router]
  HTTP --> ING[Greenhouse ingestion service]
  ING --> PUB[Public Greenhouse API / bounded fetch]
  ING --> STORE[Tenant lock and transactional job store]
  STORE --> DB
  HTTP --> RES[Resume service]
  AUTH --> DB[(Prisma / PostgreSQL)]
  JOBS --> DB
  RES --> DB
  RES -->|explicit request only| EMB[Lazy local MiniLM]
  RES -->|explicit profile request only| LLM[Lazy Groq service]
  EMB --> VEC[(pgvector through parameterized pg)]
```

No provider credential or model/browser/Redis initialization is required by the HTTP
import graph. Job listing does not read resume content or vector columns. The app
factory accepts explicit database/service dependencies for offline tests. Production
wiring lives in src/index.js, not in a dependency-injection framework.

Session 06B adds a 100-board verified catalog with bounded opt-in discovery profiles; the original
14-board default remains unchanged. A shared pure classifier supplies both discovery metadata and
retrieval eligibility, including required/preferred tenure, explicit junior titles, unknowns and
country exclusions. Fetches retain only relevant normalized documents, use two board workers
(three-request process-wide ceiling) and accept at most 25 boards. Existing ingestion ownership,
deduplication, fingerprints and automatic indexing remain intact. Additive fetch-summary coverage
separates confirmed-country experience buckets from unknown geography. Research and live ingestion
are separate; see [Session 06B](./SESSION_06B.md) for verified yield and activation instructions.

## Implemented RAG boundary (Session 03)

```mermaid
flowchart LR
  CLI[Explicit owner-scoped indexing CLI] --> RAG[services/rag.js]
  RAG --> DOC[services/jobDocuments.js: preprocess and tokenize]
  DOC --> EMB[services/ragEmbeddings.js: shared cached MiniLM]
  RAG --> STORE[db/rag.js: owned version-guarded publish]
  STORE --> CHUNKS[(PostgreSQL job_document_chunks / vector384)]
  STATUS[Authenticated GET /api/rag/status] --> STORE
  RETRIEVE[Internal retrieve: owner, query, metadata, topK] --> EMB
  RETRIEVE --> STORE
```

Existing Greenhouse normalization supplies plain text, original URLs and metadata. RAG preserves
paragraphs/headings and hashes normalized chunk content. Tokenizer-aware windows include CLS/SEP;
224 total tokens with up to 24 content tokens overlap fit the effective 256-token model context.
No source text is rewritten by AI. All provider text remains untrusted data.

The shared local pipeline is lazy. RAG requires cached artifacts and uses q8/mean/normalized
384-dimensional vectors without the retained legacy helper's 4000-character truncation. Every
full chunk is checked before inference. Configuration/profile hashes record model identity,
operator asset revision, library version, preprocessing and chunking rules. When these change,
existing chunk manifests cease to be current. Bump asset revision for same-ID weight changes.

A separate owner indexing advisory lock does not block Greenhouse ingestion. Inference occurs
outside transactions. Publish locks the parent briefly, rechecks the full source fingerprint
(including owner and provider hash), atomically replaces chunks and records a complete manifest.
Interrupted/failed documents remain pending; reruns resume at document boundaries. Valid unchanged
chunk embeddings can be reused. Failed forced reindex preserves old data. Historical job-level
and resume vectors remain untouched. Clearing embeddingStale now acknowledges current chunk
indexing; legacy whole-job vectors must not be used as v3 document retrieval evidence.

Ownership is derived from the parent job, never supplied chunk metadata. Reads, writes and
retrieval join the owned parent. Ownership changes invalidate its fingerprint. FK cascades
remove orphan chunks. Status checks counts, ordinal bounds, content hashes, profile, source
fingerprint and manifest completeness, without touching the model. The standalone indexer
does not track failures; the automatic lifecycle adds fingerprint-scoped durable retry state
and reports tracked current failures through the authenticated status endpoint.

Exact pgvector cosine search filters owner, current version and metadata in SQL, returns raw
similarity and parent application URL, and bounds topK to 1-20. Both composite unique indexes
begin with jobid. No dedicated HNSW index yet: benchmark actual chunk counts, latency and recall
before ANN; the existing whole-job HNSW index cannot index this table. Status uses correlated
chunk checks and should also be benchmarked when the corpus grows substantially.

Use direct PostgreSQL or session-affine pooling for session advisory locks. Session 06A adds
automatic startup recovery and post-fetch wakeups, while retaining the operator CLI. One indexing
operation runs per process; same-owner cross-process runs conflict safely. A PostgreSQL-backed
worker rotates owners, selects one pending document per turn, limits automatic documents to 128
chunks, and yields embedding capacity to foreground queries between calls. Retry metadata needs
the separately approved additive migration. See [Session 06A](./SESSION_06A.md) for lifecycle,
failure semantics, measured resource limits and rollout requirements.

## Session04 implemented search and generation

Authenticated POST /api/rag/search and /ask reuse the current chunk freshness contract.
queryIntent.js separates explicit/inferred hard constraints from ranking preferences;
jobEligibility.js reviews required/preferred years and geography without changing rows.
db/hybrid.js applies metadata/owner/current-generation checks, then English FTS and pgvector
rankings over eligible parents only. ragRanking.js fuses unique-job lists (RRF60, equal weights),
selects at most2 evidence chunks and optionally adds a0.25 resume-skill-overlap list.

ragContext.js bounds untrusted context and assigns session-scoped Jn-Cm identifiers.
ragGeneration.js reuses the lazy Groq client with one JSON-mode request, validates nested
output and citation/job/skill identities, and honors the existing Retry-After helper. Sources
and optional resume version are rechecked after generation. Invalid/unavailable/rate-limited
answers degrade to real retrieval results; no fabricated recommendations or URLs. The new
AskPanel is functional and deliberately plain. Live generation quality is not yet verified.

No schema migration or index was introduced. See [Session04 report](SESSION_04.md) for the
actual prompt/schema, measured FTS scan trade-off, read-only evaluation and validation plan.

## Remaining future boundaries

Session 06C adds explicit OR-role query constraints and numeric ranges, read-time qualification
selection from complete current source descriptions with literal chunk provenance, and optional
owner-scoped user-confirmed candidate facts. Candidate eligibility is deterministic and local;
profiles and resume evidence remain absent from external generation context. Four selected
passages per job and the existing 16k context cap bound evidence. The additive candidate-profile
table is tested in disposable PostgreSQL and awaits separate live approval. Legacy resume
embedding controls are removed from the UI while historical vectors/backend compatibility remain.
See [Session 06C](./SESSION_06C.md) for contracts, limitations and preservation results.

- Further benchmarked retrieval tuning, beyond implemented keyword/vector fusion; legacy fit scores stay separate.
- Wider manually judged relevance/eligibility datasets and boilerplate-aware evidence tuning.
- More comprehensive resume skill/project extraction, with explicit owner scope and no private text in global indexes.
- Live, separately authorized evaluation of implemented grounded Groq generation: treat sources as DATA;
  no tool permissions may come from source text. Abstain when evidence is insufficient.
- Stronger claim-level verification beyond implemented citation identity/version validation; URLs stay from database
  records, never invented by the model. Stable chunk content hashes support provenance.
- Natural-language UI, skills gap analysis and operational indexing scheduling after validation.

These remain plain services; no LangChain/LangGraph or separate vector database is needed.

## Timestamp contract

Job.createdAt remains first insertion/discovery; lastFetchedAt is latest successful fetch;
postedAt/providerUpdatedAt retain only actual provider timestamps. Job.updatedAt is application
modification time, not provider freshness. ragIndexedAt records atomic complete publication;
chunk.createdAt records chunk insertion. Indexing never rewrites discovery/provider timestamps.

See [Session 03 report](SESSION_03.md) for schema, API response, tests and owner-run commands.
