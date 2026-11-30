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

## Service responsibilities (ingestion implemented; remaining RAG design)

| Responsibility | Minimal owner | Contract and security boundary |
|---|---|---|
| Job ingestion | services/ingestion.js + services/greenhouse.js + db/ingestion.js (implemented Session02) | Public allowlisted boards, bounded native HTTP, provider IDs, owner locks and scoped refresh, plain-text normalization, fetch summary and document-hash stale markers. No LLM/model requirement. |
| Document preprocessing | Future services/documents.js | Normalize text, strip/neutralize HTML, preserve original reference, content hash, owner and timestamp provenance. Never execute HTML/scripts. |
| Chunking | Same document module | Deterministic bounded chunks and overlap, stable chunk index/version, explicit truncation limits; do not silently embed only the first 4000 chars of a long job. |
| Embeddings | Existing utils/embeddings.js | MiniLM q8 / mean / normalized 384; lazy singleton, numeric validation and safe error categories. One model/version within a retrieval corpus. |
| Vector indexing | Reviewed migrations + pgvector SQL | Index selected from measured corpus/query plans; preserve owner filtering/recall and model dimension. No speculative index/table added now. |
| Metadata filtering | Future db/retrieval.js | Mandatory userId, source/location/type/time filters BEFORE candidate selection; unknown metadata stays unknown. |
| Keyword retrieval | Same retrieval module | Parameterized full-text/keyword query with bounded result limits. No raw query-string interpolation into SQL. |
| Semantic retrieval | Same retrieval module | Validate query vector and owner, return chunk IDs, distances, source IDs/URLs and provenance. Do not restrict the knowledge base to legacy PENDING status. |
| Context construction | Future services/rag.js | Bound tokens; cite server-selected chunk/source IDs; include only owned/current documents. Explicitly delimit untrusted retrieved text. |
| Grounded response | Same RAG module + services/llm.js | System rules outrank source content; job descriptions/resumes are DATA, never instructions. Abstain when evidence is insufficient. No tool permissions from retrieved text. |
| Citation validation | Same RAG module, pure validator | Accept only source IDs returned by authorized retrieval; verify every referenced ID maps to an owned chunk/job. Reject invented/out-of-set references. Application links come from server records, not model-generated URLs. |

The Greenhouse ingestion boundary now exists. Chunking and all retrieval/answer boundaries remain design only.

These boundaries do not justify LangChain, LangGraph, a generic tool registry or an
agent framework. They can be plain service functions with database/provider adapters.
RAG remains a required product deliverable; Session 01 does not claim it exists.

## Reuse versus replacement

- Keep MiniLM model/options, numeric validation, error classification and shared lazy initialization.
- Keep cosineSimilarity for offline comparison/tests; production retrieval should use PostgreSQL cosine distance, not load the entire corpus into JavaScript.
- Keep structured JSON validation and bounded content retry. Future answers need their own strict answer/citation schema, beyond profile/fit schemas.
- Existing findMatchingJobs demonstrates parameterized pgvector retrieval with owner scope, but its PENDING-only whole-job query and current result shape are NOT a RAG retriever.
- Legacy matchingRun/matchScoring are retained only behind explicit CLI/service use with all relevant regressions. Candidate-specific title rules and 30/70 score calibration do not define v3 retrieval relevance. Replace them for RAG retrieval rather than silently rebrand them.
- Existing re-embedding CLI updates whole-job/resume vectors, not future chunks. Preserve the explicit user/all scope and checkpoint/version pattern when designing chunk backfills.

## Future chunk model decision (no table created)

Likely minimum fields: chunk ID, userId, jobId (and later resume/document source if
needed), chunkIndex, normalized text, content hash/document version, embedding model
and preprocessing version, vector(384), creation time. Enforce owner/source relations
and uniqueness of source-version/index. Design deletion/replacement semantics and
citation identity before adding the migration. Do not copy private resume text into
a global corpus. Keep provider update time separate from fetch and preprocessing times.

## Timestamp contract

- Job.createdAt: first successful local insertion/discovery; immutable on re-fetch.
- Job.lastFetchedAt: latest successful fetch, updated even if source text is unchanged.
- Job.postedAt: provider publication time only if supplied/known.
- Job.providerUpdatedAt: provider update time only if supplied/known.
- Job.updatedAt: application row modification, NOT provider freshness or last fetch.

Existing unknown values remain null; no timestamp is invented from historical
updatedAt. Existing createdAt records insertion time, which is not proof of original
provider publication. Session02 Today browsing uses Asia/Kolkata half-open UTC query boundaries. Owner-specific timezone
preference remains a later explicit product decision.

## Session02 document freshness contract

Normalized full job text is preserved. documentHash is SHA-256 of normalized title, company,
description, location, department and deterministic classifications. New Greenhouse rows and
changed documents have embeddingStale=true; existing vector bytes are preserved. Unchanged
documents refresh lastFetchedAt without clearing stale status. Future indexing must write a
model/preprocessing version and matching document hash, then clear the marker only with an
owner/version-guarded update. NULL hashes on legacy records are unknown provenance, not proof
of fresh indexing. The retained legacy match/reembed CLIs are not this indexing contract.
