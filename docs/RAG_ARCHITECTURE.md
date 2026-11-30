# Retained architecture and RAG boundaries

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
fingerprint and manifest completeness, without touching the model. Failure history is not
persisted: failedDocuments=null and failuresTracked=false, rather than fabricated counts.

Exact pgvector cosine search filters owner, current version and metadata in SQL, returns raw
similarity and parent application URL, and bounds topK to 1-20. Both composite unique indexes
begin with jobid. No dedicated HNSW index yet: benchmark actual chunk counts, latency and recall
before ANN; the existing whole-job HNSW index cannot index this table. Status uses correlated
chunk checks and should also be benchmarked when the corpus grows substantially.

Use direct PostgreSQL or session-affine pooling for session advisory locks. Indexing is explicit
CLI work, not a web request or startup step. Same-owner runs conflict safely; separate owners may
index independently. Tune global worker count and memory at deployment, not just per-run concurrency.

## Future boundaries (not implemented)

- Keyword retrieval and metadata-first hybrid ranking, separate from legacy 30/70 matching scores.
- Job aggregation/deduplication of chunk hits and bounded context construction.
- Resume-derived retrieval, with explicit owner scope and no private text in global indexes.
- Grounded Groq generation: delimit retrieved descriptions/resumes as DATA, never instructions;
  no tool permissions may come from source text. Abstain when evidence is insufficient.
- Citation validation: only IDs from authorized/current retrieval; application URLs from database
  records, never invented by the model. Stable chunk content hashes support provenance.
- Natural-language UI, skills gap analysis and operational indexing scheduling after validation.

These remain plain services; no LangChain/LangGraph or separate vector database is needed.

## Timestamp contract

Job.createdAt remains first insertion/discovery; lastFetchedAt is latest successful fetch;
postedAt/providerUpdatedAt retain only actual provider timestamps. Job.updatedAt is application
modification time, not provider freshness. ragIndexedAt records atomic complete publication;
chunk.createdAt records chunk insertion. Indexing never rewrites discovery/provider timestamps.

See [Session 03 report](SESSION_03.md) for schema, API response, tests and owner-run commands.
