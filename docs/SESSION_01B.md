# Session 01B — Unified provider foundation

Baseline: `76d5c34`, clean `feature/ghostapply-v4-agentic`. Greenhouse is the only active provider. No migration, production connection, live employer fetch, deployment, model/version change, commit or push.

## Architecture and contract

[Registry](../backend/src/services/providers.js) → [Greenhouse adapter](../backend/src/services/greenhouse.js) → [restricted transport](../backend/src/services/providerTransport.js). The existing [coordinator](../backend/src/services/ingestion.js) and [store](../backend/src/db/ingestion.js) remain the only ingestion path.

Adapter interface:

- `provider`: stable identifier.
- `parseSupportedUrl(value)`: supported direct ATS board URL to canonical reference, otherwise null. No website fetching.
- `canonicalBoard({token})`: `{provider, region, token, key}`; validates the token.
- `validateBoard(company)`: bounded retrieval result; successful empty feeds are valid. This validates feed accessibility, not legal employer identity.
- `board(company)`: compatibility raw records accessor.
- `retrieve(companies)`: bounded board results with normalized jobs, safe failures and internal snapshot evidence.
- `normalize(raw, company)`: existing v3 fields plus internal provider metadata.

Normalized jobs retain every existing v3 field, including `source`, `boardToken`, `providerJobId`, `url`, dates, classifications, `documentHash` and `relevant`. Additional internal fields are `provider`, `region`, `boardIdentity`, `employer: {name, provenance}`, `hostedUrl`, `applicationUrl`, `locationMetadata: {primary, workplaceType}` and bounded `providerMetadata: {adapterVersion}`. Original URL strings are preserved separately from the existing v3 canonicalized persisted `url`. Unsupported workplace information stays `unknown`. Full readable descriptions use the unchanged v3 normalizer. No new database columns persist these additions.

Snapshot evidence contains enumeration/identity completeness, lifecycle authority, all valid provider identities before relevance filtering, invalid/duplicate counts, reported total, page count, terminal evidence, bytes, truncation, storage/transport failures and consistency warnings. Greenhouse's all-posts endpoint is a single terminal page; no cursor API is invented. Missing optional totals remain unknown. Malformed records, duplicate identities, total mismatches and failures prohibit lifecycle authority. Storage errors invalidate authority before reporting failure. No lifecycle consumer or closure reconciliation exists.

The existing response summary is explicitly projected and does not expose internal normalized metadata/snapshots. Existing invalid/duplicate/partial-success counts, HTTP statuses, rate limits, indexing wakeup and frontend expectations remain intact. Internal observer `onSnapshot` is a synchronous test/diagnostic hook, not durable run storage or a lifecycle action.

## Security and concurrency

Only exact HTTPS Greenhouse jobs endpoints are accepted, constructed from validated tokens. Redirects, credentials, arbitrary query parameters, private/metadata hosts and nonstandard ports are refused. Native HTTPS rejects compressed responses after requesting identity encoding, bounds actual streamed bytes and cancels on timeout/failure. Production DNS results are vetted and passed directly to socket lookup, avoiding a second DNS resolution. Private/special IPv4 and all IPv6 addresses are rejected conservatively; IPv6-only/mixed answers currently fail closed. Injected request functions are trusted offline test seams, not user configuration.

Limits remain: 15 seconds/request, 32 MiB response, 10,000 records/board, 25 boards, 16 million retained description characters, three globally active HTTP requests and at most 100 HTTP waiters. Greenhouse normalization concurrency remains two by default. Cooldown is keyed by provider and Retry-After honors numeric seconds and HTTP dates; no immediate retries were added. Failure responses contain fixed safe messages, never upstream bodies.

Production Hunt admission remains one active owner per service instance, with the existing owner guard and session-affine `greenhouse-ingestion` advisory lock. Lock namespace, ownership, checked-out connection lifetime and per-job transaction boundaries are unchanged. The store explicitly refuses inactive providers; source lookup is bound from the normalized job. No HTTP work moved into a transaction. No vectors, workflow status or history fields were added to UPDATE statements.

## Coordinated Session 01F inventory

Keep all of these Greenhouse gates together until other provider retrieval is fully supported:

| Component | Gates requiring coordinated change |
|---|---|
| [Automatic-index store](../backend/src/db/automaticIndex.js) | retry delay, owner selection, candidate selection and failure counts |
| [RAG store](../backend/src/db/rag.js) | document status, candidates, load, reusable chunks, snapshot lock, chunk delete/insert, manifest update and vector search |
| [Hybrid store](../backend/src/db/hybrid.js) | eligible jobs, vector/keyword candidates, evidence passages and citation verification |
| [Query intent](../backend/src/services/queryIntent.js) | static verified Greenhouse employer names; future owner-scoped catalog injection |
| [Jobs routes](../backend/src/routes/jobs.js) | Greenhouse statistics, fetch error code and lastGreenhouseFetchAt receipt |
| [Runtime configuration](../backend/src/config/runtime.js) | required Greenhouse profile/catalog validation |
| [Discover UI](../frontend/src/components/JobsWorkspace.jsx) | explicit source filter and provider label |
| [Dashboard](../frontend/src/components/Overview.jsx) | Greenhouse labels and saved-job counts |
| [Job details](../frontend/src/components/JobDetails.jsx) | public Greenhouse listing label |
| [API client](../frontend/src/api.js) | Greenhouse-specific fallback error text |

[Candidate eligibility](../backend/src/services/candidateEligibility.js), [job eligibility](../backend/src/services/jobEligibility.js), [qualification evidence](../backend/src/services/qualificationEvidence.js) and [evidence selection](../backend/src/services/evidenceSelection.js) operate on normalized text/verified passages; their admission is indirectly gated through the hybrid/RAG stores. Do not replace only candidate enumeration and leave citation verification restricted to Greenhouse.

The catalog/profiles, persisted normalizer, Greenhouse insert source/receipt and advisory-lock namespace intentionally remain Greenhouse-specific. These are compatibility boundaries, not additional enabled providers.

## Validation and limitations

Baseline backend: 262/262; frontend: 12/12. Final validation: backend 273/273; frontend 12/12; production frontend build passed; all 40 offline browser checks passed with zero live provider calls and zero browser errors. The new tests cover URL/host/token rejection, private-address DNS policy and pinning, redirects, actual byte limits, invalid envelopes, empty feeds, duplicate identities, total mismatches, identities before filtering, storage failures, budgets and internal-v3 normalization equivalence. Existing tests cover owner isolation, stable IDs/discovery dates, unchanged stale state, vector-write exclusion, history-preserving SQL, partial success, rate limits and API compatibility. The new coordinator test also verifies its public summary projection and owner-scoped idempotence using an in-memory store; this is not a substitute for real PostgreSQL evidence.

Local configuration was inspected without printing credentials: database endpoint is loopback, process DATABASE_URL unset. [Read-only baseline probe](../backend/integration/providerBaseline.mjs) refused remote endpoints and attempted only local read-only queries; connection failed with ECONNREFUSED. Therefore owner counts and aggregate fingerprints could not be obtained and actual database preservation is unverified. Docker daemon is unavailable. No disposable DB integration or 512 MiB/0.1 CPU run was possible; this session does not claim production resource certification.

No additional model, pool, worker, dependency or LLM call is introduced. Retention of normalized results remains bounded as before to preserve cross-board summary/storage semantics. Identity sets add at most 250,000 short ID strings across 25 maximum-sized boards, plus small per-job metadata. Peak memory/CPU impact needs the existing constrained Docker harness once available; the 32 MiB response and parsing copies remain the main risk. No performance improvement is claimed.

Rollback: revert only this session's adapter/transport/coordinator/store changes and additions; no schema or data rollback is needed. Keep v3 normalizer and RAG processing version unchanged. Proposed commit: `refactor: establish Greenhouse provider foundation`.
