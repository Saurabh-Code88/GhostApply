# Session 01E — Company Watchlist and Durable Hunt Coordinator

Status: implementation and validation complete. GO for isolated development only; production deployment and user-facing multi-source activation remain NO-GO until Sessions 01F/01G. Session 01E is uncommitted. No Session 01F implementation was undertaken.

## Checkpoint and scope

Approved Session 01D checkpoint: `5caa8e1` (`feat: add bounded Ashby job discovery adapter`). Only the four reviewed Ashby checkpoint files were committed; no push. This session adds backend source management and a gated, PostgreSQL-backed coordinator. No frontend, live employer request, production connection, existing-user migration, Docker image build, dependency installation, or runtime health optimization was performed. Previous health reports and strict assertions remain intact.

## Schema and migration rationale

[Migration](../backend/prisma/migrations/20261206000000_company_hunts/migration.sql), [Prisma schema](../backend/prisma/schema.prisma), and [SQL store](../backend/src/db/hunts.js):

| Model | Durable information and constraints |
| --- | --- |
| CompanySource | Owner, provider, region, validated board token and canonical key; unique owner/provider/region/token; label and provenance; enabled/removed state; configuration revision; validation and last-fetch status |
| HuntRun | Owner and idempotency key/selection hash; execution status, cancellation, deadline, lease token/expiry and attempts; partial unique index permits one active durable hunt globally |
| SourceFetchRun | Hunt/source/owner composite foreign keys; captured source revision; execution status, attempts, counters, completeness evidence and sanitized failure |
| HuntObservation | Fetch/provider-job identity key; outcome and optional job reference; survives interrupted retries so committed jobs and progress are not counted twice |
| Job additions | Source reference, provider region, application URL, bounded provider metadata, first/last seen, availability and absence evidence |

Application status remains separate from vacancy availability. Removal disables a source and increments its revision; historical sources, jobs, application histories and observations remain. Composite owner foreign keys prevent cross-tenant relationships. Legacy unowned records remain unowned.

One compatibility exception requires review before real migration: `jobs_owner_provider_key` gains `providerregion` in addition to owner/source/board/provider-job ID. Without it, identical Lever IDs/board tokens in global and EU regions collide. Existing rows default to global, retaining their old uniqueness scope. Existing URL identity constraints remain. No job payload, document, vector, resume, profile or history is recreated or reassigned.

Only disposable PostgreSQL/pgvector databases received the migration. The fixture applies the seven previous SQL migrations, records matching migration checksums, seeds legacy data, applies the eighth SQL migration and checks the production schema assertion. This validates SQL compatibility and startup checks; it is not evidence of a production Prisma migration deployment. The existing local database remains at seven migrations. Prisma schema validation passed. SQL owns the composite constraints and partial indexes; new persistence uses the existing PostgreSQL pool.

There is no automatic catalog seeding. An explicit idempotent compatibility import copies only the owner's currently configured Greenhouse boards, preserving existing disabled/removed entries rather than silently restoring them.

## API contract

[Routes](../backend/src/routes/hunts.js) use existing authentication, JSON/error conventions and global rate limiting, plus 30 requests/minute per owner. CORS intentionally allows GET, POST, PATCH and DELETE. Foreign-owned IDs return 404.

| Route | Request / behavior |
| --- | --- |
| POST `/api/sources/validate` | `{url, sourceId?}`; bounded validation of a recognized direct ATS board through internally constructed endpoints; optional source ID must belong to owner and match identity; returns identity, counts, sanitized status/error |
| POST `/api/sources` | `{url,label?}`; create unvalidated source, 201; canonical duplicate including removed source returns 409 |
| GET `/api/sources` | Owner's sources including removed state; maximum 100 sources per owner |
| PATCH `/api/sources/:id` | Nonempty `{label?,enabled?,restore?:true}`; revision increment; identity/provenance immutable |
| DELETE `/api/sources/:id` | Soft removal and disablement; no historical deletion |
| POST `/api/sources/import-greenhouse` | Explicit, idempotent configured-board compatibility import |
| POST `/api/hunts` | `{sourceIds?,requestKey}`; 202 durable ID after commit; unique selection of 1–8 enabled sources, or all enabled if at most eight; same key/selection reuses run, conflicting selection 409; concurrent active hunt 409 |
| GET `/api/hunts/:id` | Owner-scoped run, source progress, durable observation counters and redacted completeness evidence |
| POST `/api/hunts/:id/cancel` | Durable cancellation request; abort active transport, settle queued work; terminal runs are not reopened |

Hunt creation is 503 `HUNT_ACTIVATION_GATED` in the default application. Only trusted non-production application construction can enable execution; there is no environment switch or public API to bypass this gate. Production remains gated even with the test injection. Source validation can recognize all three providers, but active legacy discovery remains Greenhouse only. Unknown arbitrary company career pages remain unsupported.

## Provider contract reconciliation

[Hunt provider facade](../backend/src/services/huntProviders.js) wraps the existing three adapters without replacing the active Greenhouse-only registry. Canonical identity is `provider:region:board`; region is global except Lever EU. Standard results contain identity, status, normalized jobs, snapshot, sanitized error and retrieved/invalid/relevant/duplicate/unlisted counters.

Normalized jobs preserve provider identity, employer label/provenance, title/description, original hosted/application links, classifications and document fingerprint. Optional dates/team/locations remain unknown when absent. Location metadata includes primary, secondary, country and workplace type. Publication semantics distinguish Greenhouse first publication, Ashby last publication and unknown Lever dates. A user-entered board slug or label is not verified legal employer identity. Trusted legacy catalog provenance remains distinct.

The facade retains existing document hashes without recomputing serialization. Canonical persisted v3 URL and original hosted/application URLs are distinguished. Missing employer label or usable URL fails persistence with `MISSING_PERSISTENCE_EVIDENCE`; it does not invent evidence. Returned job identities are deduplicated, and native source identity evidence remains available before relevance filtering.

Every source has a maximum 60-second execution budget, combined cancellation and one request at a time; stricter adapter request/page/byte limits remain. Transport combines caller and adapter cancellation while retaining DNS validation/pinning, allowlists, redirect rejection, streamed limits, cooldowns and sanitized failures. Retrieval completeness is distinct from lifecycle authority: the facade masks lifecycle authority false for all three providers. Lever offset pagination and Ashby URL-derived identity evidence do not establish authoritative absence.

## Execution state machine and recovery

[Coordinator](../backend/src/services/hunts.js):

`queued → running → succeeded | partial | failed`

`queued/running → cancelling → cancelled`

Creation commits before a one-shot in-process wakeup. A database unique index admits one durable active hunt globally. Up to eight sources run serially, independently. Source runs transition queued → running → succeeded/failed/skipped/cancelled. A 15-minute run deadline, 60-second execution lease and 10-second active heartbeat bound execution. No connection is held across provider network calls; writes use short transactions with statement/lock timeouts.

Every write checks owner, lease token/expiry, deadline, cancellation, captured configuration revision and current enabled/removal state. Expired workers cannot persist or finish runs. Restart performs one active-run lookup and schedules a one-shot lease-expiry wake where necessary; expired running source work can be retried, completed work is retained. Durable observations avoid duplicate persistence/counters across interruption. Shutdown aborts work and leaves recoverable lease state, rather than inventing user cancellation.

No idle recurring poll, scheduler, Redis or additional worker is introduced. A database error during wakeup leaves durable state for an idempotent request retry, explicit wake or restart; automatic retry through a prolonged database outage is not implemented. Final status is partial when some source or persisted observation succeeds despite failures; otherwise failed. Cancellation dominates finalization.

## Persistence and lifecycle

Provider/source identity is stable across refetches. Compatible existing Greenhouse records retain job IDs, application history, canonical URL, document hash and unchanged embedding bytes. URL collisions produce durable explicit outcomes; another provider's record is never silently overwritten, and application status is never transferred. Changed documents become stale; unchanged documents retain indexing state. Per-job transactions and source/run fencing bound writes. Original application links and source attribution are stored separately.

Observed jobs update last-seen evidence. Reappearance resets absence evidence. Authoritative absence would require enumeration and identity completeness, explicit server-side authority and no invalid records, duplicate identities, warnings, truncation, budget/transport/storage failure, cancellation or source revision change. Two distinct qualifying observations separated by at least 24 hours are required to close a vacancy. Synthetic integration tests exercise this policy; all actual providers have automated closure disabled. Source removal/disablement never implies closure.

The new worker shares the legacy owner advisory transaction-lock key for persistence safety. Legacy synchronous ingestion and new durable hunts do not yet share a single global admission mechanism. Their coordinated facade/admission and all downstream visibility predicates must be completed before lifting the execution gate.

## Security and tenancy

All source/hunt operations are authenticated and owner scoped. Direct supported ATS URLs only; no arbitrary website fetch, browser automation, credentials or access bypass. Source identity is constructed internally. Employer text is treated as untrusted bounded content by the existing adapters, and API failures do not expose raw response bodies. API progress redacts lease tokens and raw provider identity arrays. Configuration changes fence running writes. API fields are explicitly allowlisted. Existing SSRF and redirect restrictions remain in place.

## Validation evidence

Latest [disposable integration report](./SESSION_01E_INTEGRATION.json): 13 groups passed, including additive migration, mixed Greenhouse/Lever global/EU/Ashby execution, idempotent refetch, owner/source isolation, global admission, source failures, URL collisions, lease fencing/recovery/deadlines, cancellation/configuration changes, conservative lifecycle, soft removal/history preservation and authenticated HTTP/CORS/gated activation.

Reports are retained individually, including failures:

- `1796490929396`: invalid synthetic embedding fixture failed an existing unit-vector constraint; corrected fixture, assertion unchanged.
- `1796491068429`: lifecycle safety test found incoming storage-failure evidence was overwritten; fixed by preserving incoming failure and collision evidence. The unsafe snapshot now cannot reconcile absence.
- `1796491186392`, `1796491350112`, `1796491573135`, `1796493747809`: successful subsequent runs. Latest compares all nine legacy table projections and includes startup migration-history checks.

Legacy-column projection hash in the latest disposable run: `ed26c14b55df1caaa55b13019663464ae846cf06ad9105244ab280a9be24fea6`, identical before/after additive migration across nine tables. Random fixture IDs mean hashes differ between independent runs; only within-run comparison is preservation evidence.

Backend serialized regression: two earlier complete runs passed 334 tests before the final additional source-budget test. A 335-test attempt encountered the existing automatic-index test HTTP deadline; private failure log retained. The final serialized rerun passed **335/335**, zero failures/skips, in **183.025 seconds**, outside the sandbox with unchanged deadlines. No assertion or timeout was weakened. JavaScript syntax checks, Prisma schema validation and `git diff --check` passed. The transient timeout remains reported rather than being erased by the successful rerun.

## Existing local database preservation

[Preservation report](./SESSION_01E_PRESERVATION.json) matches the historical runtime-security baseline: all nine table aggregate fingerprints and all 20 index definitions unchanged. Counts include 575 jobs, three resumes, one candidate profile, 2,113 document chunks, four users and seven migration records. The guarded baseline reads were repeated at session end; no user data, embeddings or migration history was changed. No private row content or credentials are included in public reports.

Final guarded baseline file SHA-256 equals the preserved Session 01B.2 baseline: `B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`. This is additional evidence of local preservation, separate from synthetic disposable migration comparisons.

## Resources and cleanup

Six uniquely named disposable attempts each created one PostgreSQL/pgvector container, one volume and one network (18 resources total). Reports/logs were collected before removing only those resources; each report records its own cleanup ledger. The latest prefix is `ghostapply-01e-1796493747809`. No Docker image was built or pruned. Existing application PostgreSQL/Redis containers remain healthy and their volumes/images are preserved. Final Docker inventory contains no Session 01E container, volume or network.

One backend process and existing PostgreSQL pool remain. Source retrieval is serial, source/run counts and HTTP response budgets are bounded, and active heartbeat/recovery use existing resources. This session does not establish a new constrained memory/CPU measurement; resource and health production acceptance remains Session 01G. Existing health reliability blocker and all successful/failed reports remain release gates.

## Session 01F activation requirements

| Component | Coordinated change needed before enabling multi-source jobs |
| --- | --- |
| [RAG database](../backend/src/db/rag.js) | Greenhouse predicates in statistics, pending/ready selection, document/chunk operations and embedding publication; preserve serialization/freshness semantics |
| [Automatic indexing](../backend/src/db/automaticIndex.js) | Greenhouse-only candidates/retry-owner selection; connect successful durable persistence to existing indexing wakeup |
| [Hybrid retrieval](../backend/src/db/hybrid.js) | Greenhouse lexical/vector/full-job/citation verification predicates; use original application URL safely |
| [Hybrid service](../backend/src/services/hybridRag.js) and evidence/context services | Maintain owner/source identity, document freshness, citation verification and provenance across providers |
| [Query intent](../backend/src/services/queryIntent.js) | Greenhouse verified-employer catalog assumptions; distinguish user labels from verified employer evidence |
| [Eligibility](../backend/src/services/jobEligibility.js) and candidate eligibility | Consume structured workplace/country/secondary locations conservatively; hybrid is not fully remote and remote is not automatically India eligible |
| [Jobs API](../backend/src/routes/jobs.js) | Greenhouse statistics/fetch summary and legacy global admission; owner job reads can otherwise return any source, so gate must remain until visibility/filter/URL handling is coordinated |
| [Matching pipeline](../backend/src/utils/matchingRun.js) | Owner PENDING-job selection currently lacks provider/availability visibility filtering; preserve application history and embedding freshness |
| [Active registry](../backend/src/services/providers.js) | Remains Greenhouse only; activate all providers only with coordinated persistence, indexing, retrieval and UI behavior |
| Frontend jobs workspace, hooks, overview and knowledge-base status | Greenhouse source filter/badges, synchronous fetch summary, statistics/revision refresh; add watchlist selection, durable run progress and clear source errors without redesign |

Additional limitations: source batches above eight require explicit selection; no scheduler or arbitrary ATS discovery; missing persistence evidence fails rather than fabricates; migration rollout/backup and active-source/read-path coordination require review; no production resource claim. GO for isolated 01F development after review. NO-GO for deployment or ungated multi-source ingestion until coordinated 01F behavior and strict 01G health/security/resource acceptance pass.

Rollback before deployment: discard only the reviewed uncommitted 01E changes, retaining reports and approved checkpoints. No existing database rollback is needed because it was not migrated. After any future reviewed migration, prefer disabling the hunt gate and leaving additive historical tables/data intact; do not drop columns or rewrite historical data as an automatic rollback.
