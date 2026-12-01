# Session 06B — early-career Greenhouse discovery

Validated 1 December 2026 against baseline `1d753a3bdda6f656d0fe9561cf115967aa5dadd4`, branch `feature/ghostapply-v3-rag`. The final commit hash is supplied in the delivery message. No expanded live ingestion was performed. The original 14-board default and private environment remain unchanged.

## Verified coverage

[Machine-readable inventory](./SESSION_06B_BOARD_INVENTORY.json) contains every verified token, discovery provenance, public API endpoint, per-company yield, profile membership and representative application links. The final snapshot completed at `2026-12-01T14:03:15.041Z`. It comprises two bounded research batches, not an atomic snapshot: 100 requests total, concurrency two, 15-second timeout, 32 MiB response cap, no retries. All 100 boards returned HTTP 200 with active vacancies; none were invalid, empty or unavailable. Invalid/unavailable responses are covered by mocked tests. Availability can change after verification.

Experience columns below count only explicit India or remote-India eligibility. Unknown geography is excluded from those counts. Junior means some early-career evidence, potentially requiring prior experience; it does not mean confirmed fresher eligibility.

| Watchlist / classifier | Boards | All vacancies | Relevant engineering | India | Remote India | Unknown geography | Intern | Entry | Junior | Experienced | Senior | Unknown experience |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Existing / original rules | 14 | 4,804 | 235 | 204 | 19 | 12 | 1 | 0 | 2 | 2 | 200 | 18 |
| Existing / improved rules | 14 | 4,804 | 231 | 204 | 19 | 8 | 1 | 0 | 4 | 3 | 204 | 11 |
| Proposed fresher profile | 8 | 399 | 58 | 58 | 0 | 0 | 8 | 2 | 5 | 5 | 24 | 14 |
| Proposed early-career profile | 23 | 1,918 | 219 | 205 | 10 | 4 | 8 | 2 | 23 | 26 | 137 | 19 |
| Entire verified catalog | 100 | 11,074 | 725 | 645 | 35 | 45 | 8 | 2 | 23 | 59 | 539 | 49 |

The 23-board profile captures all 33 observed internship, entry and junior indications in the catalog. The eight-board profile concentrates all ten internship/entry indications with much less payload. Nine India-eligible vacancies declare internship titles, but one has conflicting two-to-three-year requirements and remains unknown experience. The 100-board catalog is research inventory, not a recommendation to fetch every board.

## Representative verified opportunities

These links are application URLs returned by the board APIs. They establish observed vacancies, not unconditional applicant eligibility or an employment offer.

| Employer | Observed vacancy / application | Material qualification caveat |
| --- | --- | --- |
| CloudSEK | [SDE Intern — Frontend](https://job-boards.greenhouse.io/cloudsek/jobs/6200261004) | Bengaluru internship; check current student/technical requirements |
| Enterpret | [Backend Software Engineering Intern](https://job-boards.greenhouse.io/enterpret/jobs/7847134003) | Bangalore onsite, prior internship and Tier-1 college requirements |
| Enterpret | [Machine Learning Intern](https://job-boards.greenhouse.io/enterpret/jobs/7723230003) | Specialist ML requirements |
| HackerRank | [Software Development Engineer Intern](https://job-boards.greenhouse.io/hackerrank/jobs/8229735) | Internship; check cohort requirements |
| Karya | [Research Engineering Intern, AI Evaluations](https://job-boards.greenhouse.io/karya/jobs/5469564008) | Research/AI specialization |
| Karya | [Research Intern — AI Evaluations](https://job-boards.greenhouse.io/karya/jobs/5416262008) | Research/AI specialization |
| NK Securities | [Trade Operations Engineer](https://job-boards.eu.greenhouse.io/nksecuritiesresearch/jobs/4634560101) | Gurugram, explicit freshers/0–2 years; Bash/Python operations, contract type unknown |
| Rubrik | [Software Engineer (UI) Winter Intern](https://www.rubrik.com/company/careers/departments/job.8413157?gh_jid=8413157) | 2027 graduates, January–May 2027, Bangalore onsite |
| Schrödinger | [QA Scientist](https://job-boards.greenhouse.io/schrdinger/jobs/8042547003) | Hyderabad, 0–2 years; chemistry/scientific qualification, contract type unknown |
| TrueFoundry | [Frontend Intern](https://app.careerpuck.com/job-board/truefoundry/job/5127144008?gh_jid=5127144008) | Bengaluru; pursuing BE/BTech |

There are few verified generalist non-intern zero-experience vacancies. The two entry-level indications above are specialized scientific QA and trading operations, so the headline counts must not be presented as ten universally suitable graduate software jobs. Search-engine snippets for other employers were not counted without a matching current API vacancy.

## Architecture and classification audit

The existing ingestion path already provides owner-scoped advisory locking, stable provider IDs, canonical URL deduplication, normalized full descriptions, source fingerprints and bounded automatic indexing. These mechanisms remain in use. No separate embedding pipeline, schema, migration, paid service or dependency was introduced.

Discovery and retrieval previously used different eligibility logic. The shared pure classifier now recognizes Software Engineer I, SDE I, associate, graduate, trainee and developer/AI/DevOps internships, required versus preferred experience, numeric and written ranges, and explicit fresh-graduate/no-experience statements. Title-only junior evidence does not invent a numeric minimum. Missing experience remains unknown. Explicit senior titles and required senior tenure take precedence over mentoring junior engineers; company age and degree duration are not work experience. Conflicting evidence remains unknown. Project/internship equivalence is reported without cancelling explicit years requirements. Internship employment type can remain explicit even when experience evidence conflicts.

Geography distinguishes India offices, explicit remote-India eligibility, unclear remote eligibility and excluded/non-India locations. Worldwide/APAC remote alone is unknown. Explicit country exclusions and foreign-only restrictions prevent India eligibility; contradictory office/policy evidence stays unknown. Nonsoftware physical engineering, artistic, content-development and compliance titles are excluded conservatively. Engineer–Dev titles are recognized. Unknown employment contracts are not invented as full-time.

The provider retains complete relevant normalized descriptions while dropping irrelevant normalized documents after counting valid records. This reduces retained payload; it does not truncate evidence. Per-fetch concurrency is two, bounded at three; the existing process-wide ceiling of three also protects overlapping owner fetches. Timeout, body cap, rate cooldown and partial-company failure behavior remain intact. App requests select at most 25 boards. Catalog validation rejects duplicate/unsafe tokens, missing verification metadata, invalid profiles and unknown explicit overrides before any request.

`summary.coverage` and each company result's `coverage` add relevantEngineering, india, remoteIndia, unknownGeography, declaredInternships and indiaExperience buckets. Existing summary fields remain compatible. The fetch summary shows country coverage and experience buckets, and states that junior roles may require experience. No automatic generation, new frontend network requests or redesign was added. Broad React/TypeScript searches can still return senior jobs: this change improves available coverage and explicit eligibility filtering, not natural-language query policy.

Existing stored metadata is not mass-backfilled. Shared retrieval checks inspect source evidence; a later authorized fetch updates changed classification fingerprints through normal ingestion. Historical documents are not deleted when absent from the current public snapshot; this session adds no closure reconciliation.

## Resources and projected workload

Public research consumed 39.26 seconds of active two-batch elapsed time and peaked at 343.75 MiB sampled RSS. The model was not loaded. The following fresh-process measurements replay captured public responses offline with two workers, no network, database or model. Bytes describe serialized raw job arrays, not compressed network traffic. RSS is process memory, not an estimate of complete production deployment memory.

| Profile | Replay duration | Raw array bytes | Retained documents | Retained description characters | Sampled peak RSS | OS max RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 6.773 s | 54,157,647 | 231 | 1,506,035 | 271.45 MiB | 276.55 MiB |
| fresher | 0.967 s | 4,052,373 | 58 | 307,098 | 96.30 MiB | 99.06 MiB |
| early_career | 5.745 s | 22,725,113 | 219 | 1,340,757 | 200.81 MiB | 211.79 MiB |

Read-only identity/fingerprint comparisons against the existing 243 Greenhouse documents project the following workload. This is not a performed ingestion or an exact future backlog guarantee.

| Profile | New | Changed metadata only | Unchanged | Projected pending | Changed source text / URL conflicts |
| --- | ---: | ---: | ---: | ---: | ---: |
| baseline | 4 | 9 | 218 | 13 | 0 / 0 |
| fresher | 42 | 1 | 15 | 43 | 0 / 0 |
| early_career | 130 | 3 | 86 | 133 | 0 / 0 |

Metadata-only changes can reuse valid chunk embeddings through the existing indexer. No embeddings were regenerated in the original database. Existing indexing remains one document per turn, approximately two-second pacing, 128 automatic chunks per document, four-chunk embedding batches and embedding concurrency one. Foreground retrieval shares the existing expensive-operation gate. Forty-three pending documents imply roughly 84 seconds of inter-document pacing alone, and 133 imply 264 seconds, plus inference, SQL and foreground contention; these are not completion deadlines.

At the configured 15-second per-board timeout and two workers, eight boards can consume four timeout waves (60 seconds) and 23 boards twelve (180 seconds), before ingestion. The 25-board cap bounds this at 195 seconds plus ingestion. A small deployment's proxy timeout and combined model/server RSS still require operational monitoring. Measurements here do not certify production memory headroom or real-network fetch latency.

## Validation and data preservation

- Backend: 214 passing tests, retaining the 203-test suite and adding 11 classification/configuration/research/concurrency/coverage cases. One old expectation was corrected: generic worldwide remote is unknown rather than India-eligible.
- Frontend: all nine unit tests and 36 mocked browser checks passed (35 existing plus coverage reporting), 57 intercepted requests, zero browser errors. No browser calls reached real Greenhouse or Groq.
- Production frontend compilation passed: 49 modules, JavaScript 197.13 kB (62.31 gzip), CSS 36.27 kB (8.05 gzip). Prisma validation passed; schema unchanged.
- [Disposable integration results](./SESSION_06B_INTEGRATION.json): unique database `ghostapply_s06b_1796134168865`, existing six migrations, 20 mocked boards with partial 404 failure, 38 relevant documents, owner isolation, strict India hybrid search, automatic indexing, unchanged-refetch zero embedding work and one changed-source reindex. Synthetic embeddings only: 39 generated chunks, 689 ms ingestion, 7.323 seconds total. This measures control flow, not MiniLM inference. Database retained for inspection.
- The original database was accessed read-only for preservation and workload projection. Before/after row counts and sorted whole-row hashes match for every public table, including historical vectors and migration history. No original database writes, migrations, profile activation, private environment edits, live ingestion or Groq calls occurred.

| Original table | Rows | Matching before/after row hash |
| --- | ---: | --- |
| jobs | 533 | b94bf5379779b9fb4050eb5208e1c969 |
| job_document_chunks | 1,893 | 2059b587b8444dfeb7873c564fb76be1 |
| resumes | 3 | f61b5fa7ca665b8b962c3c93a0b0bd38 |
| users | 4 | 8164be7fae76a578c504b8cd05fe9198 |
| _prisma_migrations | 6 | 0a4891f993f59a630d6efb89cb39f1c7 |
| rag_index_attempts, outreach_logs, schedules | 0 each | Empty before and after |

Public research responses remain ignored local cache; only verification metadata and vacancy links are committed. English rule-based classification is conservative, not a guarantee of degree, visa, graduation-year or skill suitability. Some qualifying jobs may be missed; unknowns remain visible in coverage rather than being promoted to fresher eligibility. Board validity and job yield require periodic explicit re-verification.

## Recommended first controlled fetch

After separate authorization to ingest, set `GREENHOUSE_BOARD_PROFILE=fresher` and clear/unset `GREENHOUSE_BOARDS` (explicit overrides take precedence), then restart the backend and perform one Fetch Jobs action. The eight tokens are `cloudsek,enterpret,hackerrank,karya,nksecuritiesresearch,rubrik,schrdinger,truefoundry`. Observe discovery coverage and existing automatic indexing until pending work settles; use explicit internship/entry-level and India constraints to assess results. No CLI indexing is required. Consider the 23-board `early_career` profile later if junior roles requiring experience are useful. Neither profile was activated in this session.

The read-only research CLI requires explicit consent flags: `node src/scripts/researchGreenhouse.js --public-read-only --limit 8 --profile fresher` from the backend directory. It imports no database, embedding or Groq service. The inventory mode allows at most 100 requests and two workers; application fetching remains capped at 25 selected boards.

## Exact changed files

- [.env.example](../.env.example), [backend/.env.example](../backend/.env.example): safe profile examples.
- [README.md](../README.md), [RAG_ARCHITECTURE.md](./RAG_ARCHITECTURE.md): configuration and architecture documentation.
- [greenhouse.js configuration](../backend/src/config/greenhouse.js), [greenhouseBoards.json](../backend/src/config/greenhouseBoards.json): verified catalog, profiles and bounds.
- [researchGreenhouse.js](../backend/src/scripts/researchGreenhouse.js), [verifyGreenhouse.js](../backend/src/scripts/verifyGreenhouse.js): bounded research and accurate valid-record totals.
- [greenhouse.js provider](../backend/src/services/greenhouse.js), [ingestion.js](../backend/src/services/ingestion.js): bounded retention/concurrency and additive coverage.
- [jobEligibility.js](../backend/src/services/jobEligibility.js), [jobDocument.js](../backend/src/utils/jobDocument.js), [jobClassification.js](../backend/src/utils/jobClassification.js), [discoveryCoverage.js](../backend/src/utils/discoveryCoverage.js): shared evidence rules and counts.
- [earlyCareer.test.js](../backend/test/earlyCareer.test.js), [greenhouse.test.js](../backend/test/greenhouse.test.js), [earlyCareer.integration.js](../backend/integration/earlyCareer.integration.js): regression and isolated integration coverage.
- [FetchSummary.jsx](../frontend/src/components/FetchSummary.jsx), [browser.mjs](../frontend/test/browser.mjs): coverage presentation and mocked browser assertion.
- [This report](./SESSION_06B.md), [board inventory](./SESSION_06B_BOARD_INVENTORY.json), [integration results](./SESSION_06B_INTEGRATION.json): requested deliverables.

## Per-company verified yield

Every row below is a valid active board. Experience columns count confirmed India/remote-India roles only. Full token/provenance and metadata examples are in the inventory JSON.

| Company / verified API | Vacancies | Engineering | India | Remote India | Unknown geo | Intern | Entry | Junior | Experienced | Senior | Unknown experience |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [6sense](https://boards-api.greenhouse.io/v1/boards/6sense/jobs?content=true) | 36 | 8 | 7 | 0 | 1 | 0 | 0 | 0 | 1 | 6 | 0 |
| [Abacus Insights](https://boards-api.greenhouse.io/v1/boards/abacusinsights/jobs?content=true) | 16 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| [Abnormal](https://boards-api.greenhouse.io/v1/boards/abnormalsecurity/jobs?content=true) | 86 | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 2 | 5 | 0 |
| [Adyen](https://boards-api.greenhouse.io/v1/boards/adyen/jobs?content=true) | 237 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| [Agoda](https://boards-api.greenhouse.io/v1/boards/agoda/jobs?content=true) | 323 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| [Airbnb](https://boards-api.greenhouse.io/v1/boards/airbnb/jobs?content=true) | 192 | 4 | 0 | 2 | 2 | 0 | 0 | 0 | 1 | 1 | 0 |
| [AlphaSense](https://boards-api.greenhouse.io/v1/boards/alphasense/jobs?content=true) | 166 | 3 | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Anaplan](https://boards-api.greenhouse.io/v1/boards/anaplan/jobs?content=true) | 135 | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 5 | 10 | 5 |
| [Apollo.io](https://boards-api.greenhouse.io/v1/boards/apolloio/jobs?content=true) | 41 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Appian Corporation](https://boards-api.greenhouse.io/v1/boards/appian/jobs?content=true) | 156 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 |
| [AppViewX](https://boards-api.greenhouse.io/v1/boards/appviewx/jobs?content=true) | 17 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Avathon](https://boards-api.greenhouse.io/v1/boards/avathon/jobs?content=true) | 55 | 12 | 12 | 0 | 0 | 0 | 0 | 1 | 1 | 8 | 2 |
| [BitGo](https://boards-api.greenhouse.io/v1/boards/bitgo/jobs?content=true) | 60 | 7 | 7 | 0 | 0 | 0 | 0 | 1 | 3 | 2 | 1 |
| [Bitwarden](https://boards-api.greenhouse.io/v1/boards/bitwarden/jobs?content=true) | 41 | 16 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 15 | 1 |
| [Black Duck Software](https://boards-api.greenhouse.io/v1/boards/blackduck/jobs?content=true) | 49 | 3 | 3 | 0 | 0 | 0 | 0 | 1 | 0 | 2 | 0 |
| [Bloomreach](https://boards-api.greenhouse.io/v1/boards/bloomreach/jobs?content=true) | 56 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| [Boku](https://boards-api.greenhouse.io/v1/boards/boku/jobs?content=true) | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Celonis](https://boards-api.greenhouse.io/v1/boards/celonis/jobs?content=true) | 252 | 17 | 13 | 0 | 4 | 0 | 0 | 1 | 1 | 11 | 0 |
| [Cloudflare](https://boards-api.greenhouse.io/v1/boards/cloudflare/jobs?content=true) | 538 | 4 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 2 | 2 |
| [CloudSEK](https://boards-api.greenhouse.io/v1/boards/cloudsek/jobs?content=true) | 18 | 2 | 2 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 1 |
| [Cockroach Labs](https://boards-api.greenhouse.io/v1/boards/cockroachlabs/jobs?content=true) | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Cognite - AI for Industry](https://boards-api.greenhouse.io/v1/boards/cognite/jobs?content=true) | 54 | 7 | 7 | 0 | 0 | 0 | 0 | 1 | 3 | 3 | 0 |
| [Cohere Health](https://boards-api.greenhouse.io/v1/boards/coherehealth/jobs?content=true) | 49 | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 2 | 8 | 1 |
| [Coinbase](https://boards-api.greenhouse.io/v1/boards/coinbase/jobs?content=true) | 251 | 6 | 0 | 6 | 0 | 0 | 0 | 1 | 1 | 4 | 0 |
| [CommerceIQ](https://boards-api.greenhouse.io/v1/boards/commerceiq/jobs?content=true) | 14 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| [Commvault](https://boards-api.greenhouse.io/v1/boards/commvault/jobs?content=true) | 57 | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 1 |
| [Conga](https://boards-api.greenhouse.io/v1/boards/conga/jobs?content=true) | 41 | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 1 | 4 | 0 |
| [Contentstack](https://boards-api.greenhouse.io/v1/boards/contentstack/jobs?content=true) | 12 | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 1 |
| [Coupang](https://boards-api.greenhouse.io/v1/boards/coupang/jobs?content=true) | 666 | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 1 | 16 | 0 |
| [Coursera](https://boards-api.greenhouse.io/v1/boards/coursera/jobs?content=true) | 34 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| [Crunchyroll, LLC](https://boards-api.greenhouse.io/v1/boards/crunchyroll/jobs?content=true) | 91 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 |
| [Databricks](https://boards-api.greenhouse.io/v1/boards/databricks/jobs?content=true) | 883 | 32 | 28 | 0 | 4 | 0 | 0 | 0 | 1 | 27 | 0 |
| [Datadog](https://boards-api.greenhouse.io/v1/boards/datadog/jobs?content=true) | 389 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [DeepIntent](https://boards-api.greenhouse.io/v1/boards/deepintent/jobs?content=true) | 24 | 13 | 13 | 0 | 0 | 0 | 0 | 2 | 2 | 9 | 0 |
| [DigiCert](https://boards-api.greenhouse.io/v1/boards/digicert/jobs?content=true) | 47 | 4 | 4 | 0 | 0 | 0 | 0 | 1 | 1 | 2 | 0 |
| [Druva](https://boards-api.greenhouse.io/v1/boards/druva/jobs?content=true) | 18 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Dunnhumby](https://boards-api.greenhouse.io/v1/boards/dunnhumby/jobs?content=true) | 55 | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 |
| [EarnIn](https://boards-api.greenhouse.io/v1/boards/earnin/jobs?content=true) | 27 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| [Elastic](https://boards-api.greenhouse.io/v1/boards/elastic/jobs?content=true) | 366 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| [Endor Labs](https://boards-api.greenhouse.io/v1/boards/endorlabs/jobs?content=true) | 37 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 |
| [Enterpret](https://boards-api.greenhouse.io/v1/boards/enterpret/jobs?content=true) | 16 | 5 | 5 | 0 | 0 | 2 | 0 | 0 | 0 | 2 | 1 |
| [Five9](https://boards-api.greenhouse.io/v1/boards/five9/jobs?content=true) | 84 | 16 | 10 | 3 | 3 | 0 | 0 | 0 | 0 | 13 | 0 |
| [Fivetran](https://boards-api.greenhouse.io/v1/boards/fivetran/jobs?content=true) | 185 | 17 | 16 | 1 | 0 | 0 | 0 | 1 | 1 | 15 | 0 |
| [Forward](https://boards-api.greenhouse.io/v1/boards/forwardnetworks/jobs?content=true) | 20 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [FourKites](https://boards-api.greenhouse.io/v1/boards/fourkites/jobs?content=true) | 9 | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| [GitLab](https://boards-api.greenhouse.io/v1/boards/gitlab/jobs?content=true) | 241 | 14 | 12 | 1 | 1 | 0 | 0 | 0 | 0 | 8 | 5 |
| [Glance](https://boards-api.greenhouse.io/v1/boards/glance/jobs?content=true) | 22 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| [GoDaddy](https://boards-api.greenhouse.io/v1/boards/godaddy/jobs?content=true) | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [GoGuardian](https://boards-api.greenhouse.io/v1/boards/goguardian/jobs?content=true) | 8 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 |
| [Graviton Research Capital](https://boards-api.greenhouse.io/v1/boards/gravitonresearchcapital/jobs?content=true) | 20 | 4 | 4 | 0 | 0 | 0 | 0 | 2 | 2 | 0 | 0 |
| [Groww](https://boards-api.greenhouse.io/v1/boards/groww/jobs?content=true) | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [HackerRank](https://boards-api.greenhouse.io/v1/boards/hackerrank/jobs?content=true) | 33 | 9 | 9 | 0 | 0 | 1 | 0 | 1 | 2 | 4 | 1 |
| [Harness](https://boards-api.greenhouse.io/v1/boards/harnessinc/jobs?content=true) | 69 | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 |
| [HighRadius](https://boards-api.greenhouse.io/v1/boards/highradius/jobs?content=true) | 61 | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 1 |
| [IMC](https://boards-api.greenhouse.io/v1/boards/imc/jobs?content=true) | 147 | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 4 | 1 | 0 |
| [InMobi](https://boards-api.greenhouse.io/v1/boards/inmobi/jobs?content=true) | 65 | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 1 | 4 | 1 |
| [Instawork](https://boards-api.greenhouse.io/v1/boards/instawork/jobs?content=true) | 53 | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 1 |
| [JFrog](https://boards-api.greenhouse.io/v1/boards/jfrog/jobs?content=true) | 85 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Jumio](https://boards-api.greenhouse.io/v1/boards/jumio/jobs?content=true) | 17 | 4 | 1 | 2 | 1 | 0 | 0 | 0 | 1 | 1 | 1 |
| [Jump Trading](https://boards-api.greenhouse.io/v1/boards/jumptrading/jobs?content=true) | 82 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Karat](https://boards-api.greenhouse.io/v1/boards/karat/jobs?content=true) | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Karya](https://boards-api.greenhouse.io/v1/boards/karya/jobs?content=true) | 24 | 7 | 7 | 0 | 0 | 2 | 0 | 1 | 1 | 1 | 2 |
| [Legion](https://boards-api.greenhouse.io/v1/boards/legion/jobs?content=true) | 25 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 1 |
| [LogicMonitor](https://boards-api.greenhouse.io/v1/boards/logicmonitor/jobs?content=true) | 44 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 2 | 1 | 1 |
| [MongoDB](https://boards-api.greenhouse.io/v1/boards/mongodb/jobs?content=true) | 421 | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 3 | 8 | 1 |
| [Nasuni](https://boards-api.greenhouse.io/v1/boards/nasuni/jobs?content=true) | 19 | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 2 |
| [Neo4j](https://boards-api.greenhouse.io/v1/boards/neo4j/jobs?content=true) | 60 | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Netradyne](https://boards-api.greenhouse.io/v1/boards/netradyne/jobs?content=true) | 37 | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 8 | 0 |
| [Netskope](https://boards-api.greenhouse.io/v1/boards/netskope/jobs?content=true) | 123 | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 1 | 6 | 0 |
| [New Relic](https://boards-api.greenhouse.io/v1/boards/newrelic/jobs?content=true) | 39 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| [NK Securities Research](https://boards-api.greenhouse.io/v1/boards/nksecuritiesresearch/jobs?content=true) | 15 | 7 | 7 | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 5 |
| [Observe.AI](https://boards-api.greenhouse.io/v1/boards/observeai/jobs?content=true) | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Okta](https://boards-api.greenhouse.io/v1/boards/okta/jobs?content=true) | 361 | 62 | 62 | 0 | 0 | 0 | 0 | 0 | 0 | 62 | 0 |
| [OneTrust](https://boards-api.greenhouse.io/v1/boards/onetrust/jobs?content=true) | 90 | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 0 | 18 | 0 |
| [Prodigal](https://boards-api.greenhouse.io/v1/boards/prodigal/jobs?content=true) | 13 | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 7 | 0 |
| [Project44](https://boards-api.greenhouse.io/v1/boards/project44/jobs?content=true) | 14 | 2 | 2 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 0 |
| [PubMatic](https://boards-api.greenhouse.io/v1/boards/pubmatic/jobs?content=true) | 80 | 21 | 19 | 2 | 0 | 0 | 0 | 0 | 0 | 21 | 0 |
| [Razorpay](https://boards-api.greenhouse.io/v1/boards/razorpaysoftwareprivatelimited/jobs?content=true) | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [Reltio](https://boards-api.greenhouse.io/v1/boards/reltio/jobs?content=true) | 29 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Rubrik](https://boards-api.greenhouse.io/v1/boards/rubrik/jobs?content=true) | 235 | 16 | 16 | 0 | 0 | 1 | 0 | 1 | 0 | 11 | 3 |
| [Sahaj Software](https://boards-api.greenhouse.io/v1/boards/sahajsoftware/jobs?content=true) | 17 | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 13 | 0 |
| [Schrödinger](https://boards-api.greenhouse.io/v1/boards/schrdinger/jobs?content=true) | 37 | 6 | 6 | 0 | 0 | 0 | 1 | 1 | 1 | 3 | 0 |
| [Scopely](https://boards-api.greenhouse.io/v1/boards/scopely/jobs?content=true) | 165 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Sezzle](https://boards-api.greenhouse.io/v1/boards/sezzle/jobs?content=true) | 212 | 26 | 0 | 2 | 24 | 0 | 0 | 0 | 0 | 2 | 0 |
| [SingleStore](https://boards-api.greenhouse.io/v1/boards/singlestore/jobs?content=true) | 40 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Smartsheet](https://boards-api.greenhouse.io/v1/boards/smartsheet/jobs?content=true) | 77 | 16 | 15 | 0 | 1 | 0 | 0 | 0 | 2 | 12 | 1 |
| [StarTree](https://boards-api.greenhouse.io/v1/boards/startree/jobs?content=true) | 5 | 3 | 2 | 1 | 0 | 0 | 0 | 1 | 0 | 1 | 1 |
| [StockX](https://boards-api.greenhouse.io/v1/boards/stockx/jobs?content=true) | 22 | 5 | 5 | 0 | 0 | 0 | 0 | 1 | 3 | 1 | 0 |
| [Stripe](https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true) | 765 | 6 | 4 | 0 | 2 | 0 | 0 | 0 | 0 | 4 | 0 |
| [Sumo Logic](https://boards-api.greenhouse.io/v1/boards/sumologic/jobs?content=true) | 26 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| [Careers at Tide](https://boards-api.greenhouse.io/v1/boards/tide/jobs?content=true) | 99 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| [Toast](https://boards-api.greenhouse.io/v1/boards/toast/jobs?content=true) | 286 | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 |
| [Together AI](https://boards-api.greenhouse.io/v1/boards/togetherai/jobs?content=true) | 81 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 |
| [Tower Research Capital](https://boards-api.greenhouse.io/v1/boards/towerresearchcapital/jobs?content=true) | 92 | 7 | 7 | 0 | 0 | 0 | 0 | 2 | 3 | 1 | 1 |
| [Truecaller](https://boards-api.greenhouse.io/v1/boards/truecaller/jobs?content=true) | 33 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| [TrueFoundry](https://boards-api.greenhouse.io/v1/boards/truefoundry/jobs?content=true) | 21 | 6 | 6 | 0 | 0 | 1 | 0 | 0 | 1 | 3 | 1 |
| [Twilio](https://boards-api.greenhouse.io/v1/boards/twilio/jobs?content=true) | 114 | 7 | 1 | 5 | 1 | 0 | 0 | 0 | 0 | 6 | 0 |
| [YugabyteDB](https://boards-api.greenhouse.io/v1/boards/yugabyte/jobs?content=true) | 19 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| [Zenoti](https://boards-api.greenhouse.io/v1/boards/zenoti/jobs?content=true) | 49 | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 |
| [Zscaler](https://boards-api.greenhouse.io/v1/boards/zscaler/jobs?content=true) | 389 | 54 | 52 | 2 | 0 | 0 | 0 | 1 | 0 | 53 | 0 |
