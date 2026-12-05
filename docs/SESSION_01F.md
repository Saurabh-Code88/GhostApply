# Session 01F — Unified Discovery, RAG and User Experience

Decision: **GO for isolated local development and mocked validation. NO-GO for production deployment.** Session 01G remains required. No automated closure, scheduler, application submission or production operation was enabled. Session 01F changes remain uncommitted.

## Approved checkpoint

Session 01E was reviewed and committed as requested:

`f53dd41dfce94acd9176022f00644048ff4b9db9` — `feat: introduce persistent company sources and durable hunt execution`

The 22 explicitly selected files passed the checkpoint material scan with zero findings. Private cache/logs, credentials and unrelated files were excluded. The provider-region uniqueness exception was reviewed: existing rows default to global; adding region distinguishes Lever global/EU identities while preserving URL uniqueness. No migration was applied to the existing user database. No push occurred.

## 1. Integration inventory

| Component | Decision and implementation |
| --- | --- |
| [Legacy provider registry](../backend/src/services/providers.js), Greenhouse adapter/catalog, original synchronous endpoint | Intentionally Greenhouse-specific: preserve configured-board discovery, parsing, legacy identity, serialization and response contract. Multi-source sources use the existing separate [hunt provider facade](../backend/src/services/huntProviders.js). |
| [Visibility policy](../backend/src/db/jobVisibility.js) | Shared SQL eligibility for indexing, vector/lexical retrieval and citation verification. Preserve legacy Greenhouse coverage; Lever/Ashby require canonical owner/source/provider/region/board relationship, provider ID, document hash and original hosted evidence. New providers also require relevant role/geography. Missing/closed vacancies are excluded. |
| [RAG store](../backend/src/db/rag.js) | Generalized status, candidates, document loads, reusable chunks, publish fencing and vector search. Existing fingerprint expression and chunk manifests remain unchanged. |
| [Automatic index store](../backend/src/db/automaticIndex.js) | Shared visibility in owner rotation, retry deadlines, candidates and failures. Durable inserted/updated jobs wake the existing worker. |
| [Hybrid store](../backend/src/db/hybrid.js) | Shared policy across vector, lexical, passage and source verification queries. Provider/source/workplace filters, regional metadata and original links are available throughout. No source-table join multiplies result rows: source authorization uses EXISTS. |
| [Query intent](../backend/src/services/queryIntent.js) | Dynamic owner-scoped stored company labels for explicit employer syntax; standalone legacy catalog fallback remains. Labels are search labels, not verified legal employer claims. Technology mentions do not infer employers. |
| [Eligibility review](../backend/src/services/jobEligibility.js), candidate profile/evidence services | Preserve deterministic experience/cohort/geography checks. Structured hybrid/onsite overrides broad remote wording; unknown/foreign adapter geography cannot become confirmed India eligibility. Existing owner-scoped candidate/resume and generation citation checks are retained. |
| [Jobs API](../backend/src/routes/jobs.js) | Provider/source/workplace filtering, application/hosted URL separation, region/source metadata and unified totals. Per-provider statistics and durable-source last-success timestamps are additive only in enabled multi-source mode, preserving the default legacy response shape. |
| [Resume matching](../backend/src/utils/matchingRun.js) | Recognized providers and availability filter in existing bounded pending-job selection. Distinct vacancy IDs are not collapsed merely because company/title strings match; no cross-vacancy application status transfer. No autonomous Match Agent or additional LLM call path. |
| [Discovery UI](../frontend/src/components/JobsWorkspace.jsx), [Ask UI](../frontend/src/components/AskWorkspace.jsx) | Removed fixed Greenhouse list filter/badges; added consistent provider/company-source/workplace controls and original links. Existing resume upload, profile, evidence, application history and legacy fetch remain. |
| Legacy ingestion locking | Existing owner advisory key remains for compatibility. In enabled multi-source mode, [legacy store](../backend/src/db/ingestion.js) and [durable store](../backend/src/db/hunts.js) share PostgreSQL global admission in addition to the durable active-run unique index. |

Provider-specific API hosts, parsing, pagination, publication semantics, regional identities, cooldowns and legacy compatibility are intentional. No blanket replacement of the Greenhouse string was performed. No database schema or embedding/chunking version changed in this session.

## 2. Activation and safe defaults

Default execution remains disabled. Explicit local configuration:

```dotenv
NODE_ENV=development
MULTISOURCE_HUNTS_ENABLED=true
DATABASE_URL=<operator-supplied disposable loopback PostgreSQL database>
```

The runtime rejects this flag in production, rejects non-loopback database hosts, the known existing local user database name and its port 5433. An operator must still supply the intended disposable database identity. The validation harness never loads the application environment file or an operator connection string; it constructs a connection to its own new container. Test-only trusted application injection remains supported and cannot enable production mode.

Authenticated `GET /api/hunts/config` reports enabled state, providers and maximum batch size; the UI explains disabled environments. All existing source ownership, soft removal, revision fencing, request/response budgets, leases, regional cooldowns and eight-source serial batches remain. All lifecycle-authority flags remain false. Source validation recognizes supported direct ATS boards only; no arbitrary career-page crawling.

Legacy Greenhouse discovery keeps its existing endpoint and summary. With unified mode enabled, a session-level PostgreSQL admission lock covers legacy network work; durable creation takes the corresponding transaction lock before creating its globally unique active row. Legacy ingestion checks that row while holding admission. Thus either order rejects overlap. Both directions were exercised with real PostgreSQL. Shutdown releases the legacy lock and durable workers retain recoverable lease semantics. Single backend process remains the supported runtime architecture.

## 3. Indexing and RAG compatibility

Inserted/updated durable observations wake the existing on-demand indexer after a committed per-job write; duplicate observations do not. Failure counters now retain retrieved/invalid counts when a partial result exists. Incomplete validation is reported as partial rather than fully valid.

The embedding model, 384 dimensions, processing version, chunking implementation and source fingerprint serialization are unchanged. No blanket embedding/chunk rebuild was performed. Index publication still checks owner, current fingerprint, chunk manifest and advisory lock. Identical chunks reuse existing vectors. Refetch timestamps and source metadata do not arbitrarily invalidate document content hashes.

New filters accepted by both retrieval request validators include `provider`, `companySourceId` and `workplaceType`, alongside existing location, employment, role, experience and eligibility filters. Provider is one of Greenhouse/Lever/Ashby; workplace is remote/hybrid/onsite/unknown. The common facade maps native `on-site` to `onsite` without recomputing native document hashes. Numeric experience and unknown eligibility retain existing conservative review behavior; explicit junior filtering still admits qualifying entry-level roles.

Hybrid/vector results and citations expose provider, region, company source, hosted URL and application URL. Citation verification reloads current stored identity, ownership, fingerprint and links. Fabricated and other-owner references resolve to no evidence. The existing generation allowlist and employer-text-as-untrusted-data prompt remain unchanged. Search stays LLM-free; Ask AI uses only the existing generation flow.

## 4. Frontend workflow

[Company watchlist](../frontend/src/components/CompanyWatchlist.jsx) supports adding recognized ATS board URLs, validation, label editing, provider/region display, duplicate errors, enable/disable, soft removal/restoration, last success/new-job status, source failures and accepted URL examples. Board slugs and labels explicitly do not verify legal employer identity.

Users select up to eight enabled sources and receive a durable run ID. Status shows per-source committed insert/update/duplicate counters, retrieved/invalid counts and sanitized failures. Partial success is explicit. Run IDs survive page refresh in session storage; owner authentication revalidates them and logout clears them. Status polling runs every five seconds only while queued/running/cancelling, stops at terminal state or after 190 reads, and can be resumed manually. No idle recurring poll or scheduler is added. Job/knowledge-base statistics refresh on completion; existing bounded indexing-status polling remains.

[Unified filters](../frontend/src/components/DiscoveryFilters.jsx), job cards/details and citation panels display providers, Lever EU region and distinct application/hosted links. Applied source filters use company labels rather than raw internal IDs. React renders employer text as text; no executable employer HTML is introduced. Targeted styles use the existing design system, including a 390-pixel layout without horizontal overflow.

## 5. Disposable end-to-end validation

Run from the backend with existing dependencies, Playwright/Chromium and the existing pgvector image:

```powershell
node integration/unifiedDiscovery.mjs --disposable-session01f
```

[Harness](../backend/integration/unifiedDiscovery.mjs) applies all eight SQL migrations to a uniquely named disposable PostgreSQL/pgvector database and verifies migration metadata/checksums/startup assertions. It retains the previous 13 integration groups and adds the [unified workflow](../backend/integration/unifiedFlow.mjs). Migration-history fixture creation is explicit; this is not a production Prisma deployment.

The real local HTTP/React/Chromium workflow uses real authentication, PostgreSQL persistence, existing indexer/store/chunker, vector/lexical SQL, eligibility and citations. Employer HTTP responses, tokenizer/embedding vectors and generation availability are deterministic mocks. It does not measure real MiniLM quality/performance or paid generation availability.

Validated: three providers/four regional sources; unlisted Ashby exclusion; duplicate rejection and foreign-owner denial; HTTP 202; owner/global admission; interrupted-run lease recovery and cancellation; refresh recovery; changed-document indexing; unchanged job/hash/chunk-vector preservation without additional embeddings; provider/source/workplace/employment filters; owned company intent; hybrid remote conservatism; personalized resume/cohort evidence; fabricated/foreign citation rejection; original application links; partial 429 failure; legacy Greenhouse compatibility. Original links are asserted against stored evidence rather than fetching employer sites.

Latest successful run: **19 integration groups passed**, including the real browser workflow; [integration report](./SESSION_01F_INTEGRATION.json). All ten timestamped reports are retained (seven failed attempts and three successful runs). Earlier failures found workplace/vector filter parameter-binding mistakes (corrected), an installed-package import path in the browser harness (corrected), an ambiguous navigation selector, source reselection after page refresh, and an application-link assertion that initially assumed which card was selected. No timeout or existing assertion was weakened. The harness now explicitly selects the intended vacancy and keeps the original link assertion.

## 6. Regression results

- Complete serialized backend suite: **341 passed**, zero skipped, final run **73.507 seconds**. Includes six new unified activation/filter/company/eligibility/hash/wakeup tests. A previous 340/341 attempt caught an extra default statistics field; the implementation was corrected to preserve the original contract, and the unchanged test passes.
- Frontend suite: **15 passed**, including three active/terminal/exhausted hunt-polling tests.
- Existing mocked Chromium suite: **40 passed**, zero browser errors/live provider calls. [Browser validation report](./screenshots/session01f-regression/validation.json).
- Real browser workflow: authenticated source creation/validation, hunt progress/refresh recovery/cancellation, unified results and personalized EU-source citations at desktop/mobile widths.
- Frontend production build passed. Sandbox filesystem denial on the first build was resolved by the normal escalated execution; no dependency change was needed.
- `git diff --check` passed. Existing regression assertions and deadlines remain.

Private raw subprocess/SQL diagnosis logs remain under the ignored backend cache and are not proposed for commit. Public reports contain sanitized status and synthetic evidence only.

The [consolidated validation summary](./SESSION_01F_VALIDATION.json) records parsed test results, build success, browser results, preservation hashes, retained failures and resource cleanup. Final material review found no credentials or excluded private material among 70 proposed files; the staging area remains empty. One initial scan finding was a manually reviewed reserved `.invalid` URL in a negative configuration test, containing no password.

## 7. Actual browser screenshots

All screenshots are actual Chromium captures of implemented React components with synthetic data and disposable database/API state:

1. [Watchlist, desktop](./screenshots/session01f/01-watchlist-desktop.png)
2. [Active hunt restored after refresh](./screenshots/session01f/02-hunt-progress-refresh.png)
3. [Unified results and original application](./screenshots/session01f/03-unified-results-desktop.png)
4. [Mobile watchlist/results](./screenshots/session01f/04-watchlist-mobile.png)
5. [Personalized Lever EU search and citations](./screenshots/session01f/05-personalized-search-citations.png)

## 8. Existing database preservation

[Preservation report](./SESSION_01F_PRESERVATION.json) compares guarded read-only local aggregates with the retained historical baseline. All nine table fingerprints and all 20 index definitions match. Existing counts remain 575 jobs, three resumes, one candidate profile, 2,113 chunks, four users and seven migration records. Existing embeddings/history remain unchanged. No migration or application worker was run against this database. A final read-only repetition is recorded in the validation summary.

Before, after and historical baseline files all have SHA-256 `b314489355c3c4f1a277cb1009ac5eccc3bdc40a80b2e645b986cf75a785fa51`.

Disposable migration tests separately compare all nine legacy table column projections before/after the additive migration, including vectors, chunks, histories and unowned records. Each run uses random fixture IDs, so compare hashes only within that run; differing hashes between disposable runs do not imply data loss.

## 9. Resource cleanup

Each timestamped report records its uniquely named PostgreSQL container, network and volume and their removal. Container logs/report evidence are collected before cleanup. Existing PostgreSQL/Redis application containers, database volumes, reusable runtime/pgvector images and unrelated resources are preserved. No image build, global prune or constrained-runtime optimization was performed. Temporary Vite/browser/API processes are closed after validation. The final resource ledger and inventory are recorded in the validation summary.

Ten attempts created **30 resources**: ten disposable containers, ten volumes and ten networks; **all 30 were removed**. Final Docker inventory contains no `ghostapply-01f` resource. The existing `ghostapply-postgres-1` and `ghostapply-redis-1` remain healthy. The separate loopback Vite regression server was stopped after collecting results.

## 10. Limitations

- No production activation, existing-user migration, live employer fetch, paid LLM request or real-model resource acceptance occurred. All actual provider closure authorities remain disabled.
- Database wakeup failures still require idempotent request retry, explicit wake or restart; no periodic queue poll is introduced. Sources remain limited to 100 per owner/eight per hunt.
- Retrieval still bounds company-label resolution to 100 distinct stored labels and metadata candidates to 1,000; explicit company/source filters remain available. Labels can be ambiguous and do not verify employer identity.
- Durable run polling is tab-session based and requires opening Discover Jobs after a full page refresh; it is not cross-device run-history UI. Recovery is database-backed and independent of browser lifetime.
- Legacy global admission coordination is enabled together with local multi-source mode. Mixed-version/mixed-configuration multi-process deployments are outside the supported single-process setup and need separate release review.
- Source validation fetches bounded public board evidence only after explicit action. Adding a source does not claim it was already validated. Missing company label/hosted evidence still fails persistence rather than inventing it.
- Existing scalar legacy resume matching remains separate from the richer personalized RAG eligibility workflow. No new autonomous matching/application agent was built.

## 11. Session 01G plan — not executed

1. Review this diff and migration rollout/backup plan; preserve current production v3 until all gates pass. Verify exact runtime environment and original/local fingerprints before any separately approved migration.
2. Perform explicitly approved, bounded public-API smoke retrieval against verified Greenhouse, Lever global/EU and Ashby boards, checking original links, country/workplace/publication semantics and sanitized failure behavior. Continue keeping closure disabled.
3. Run real bundled MiniLM offline indexing/search with the integrated workflow; measure only genuinely new/changed embeddings, model contention and query correctness. Exercise restart with pending documents, cancelled/expired leases and independent source failures.
4. Repeat strict constrained acceptance at 512 MiB, 0.1 CPU, no swap: startup, idle/ingestion/indexing/concurrent search, multiple post-restart health probes, event-loop/HTTP/probe latency, throttling, memory peak and graceful shutdown. Retain every failed report. Existing health assertions remain release gates.
5. Complete security/tenancy/citation/provenance review, provider cooldown/budget tests, browser accessibility/responsiveness and deployment migration rehearsals. Produce an explicit release GO/NO-GO; do not infer production readiness from mocked development passes.

## 12. Final assessment and rollback

The multi-source development workflow is usable and validated in disposable local state. **GO for continued isolated development/review; NO-GO for production until Session 01G.** No Session 01F commit or push was made, and Session 01G was not started.

Rollback is review/reversion of only uncommitted Session 01F files, retaining the approved Session 01E checkpoint and validation evidence. Default execution is disabled; no existing database rollback is necessary because it was not migrated. Any future migrated installation should disable activation first and retain historical source/job/chunk data rather than automatically dropping additive schema.
