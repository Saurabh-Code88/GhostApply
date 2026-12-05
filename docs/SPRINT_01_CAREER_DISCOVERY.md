# Sprint 1 — Career discovery engine

## Decision and checkpoint

**GO for bounded personal local use with the limitations below. NO-GO for production.** No production services were accessed or changed. The outstanding constrained-runtime health reliability release gate remains unchanged. No Sprint 2 work, push, merge, paid generation, application submission or runtime-image build occurred.

Approved G1A checkpoint: `f6192d8fdebeef59b5f7ac5066c616c8efd6bdf2` (`fix: enforce search relevance and eligibility constraints`). Sprint implementation remains uncommitted for review. Branch: `feature/ghostapply-v4-agentic`.

## Implemented features

- Ordinary company career-page resolution through direct ATS URLs, official links, iframe embeds, metadata and structured public data. Returns canonical provider/region/board identity, confidence, evidence and actionable unsupported/failure states. Board slugs remain source identities, not verified legal employer identities.
- Owner-bound, expiring signed resolution proofs. Ambiguous and medium-confidence discoveries require explicit confirmation before saving. Direct existing Greenhouse/Lever/Ashby onboarding remains compatible.
- SmartRecruiters public posting adapter, including bounded list pagination and internally constructed detail requests for full descriptions. Reuses the provider transport, durable hunt coordinator, provider-neutral persistence and incremental indexing.
- Custom public JobPosting JSON-LD, structured embedded job records, microdata and conservative single-job HTML extraction. Missing application URLs remain null; unsupported JavaScript-only/listing-only/restricted pages remain unsupported. No unrestricted crawl or script execution.
- CSV and pasted-URL onboarding up to 100 companies, serial five-company resolution/save batches, per-row evidence/results, duplicate detection, retry controls and uncertain-source confirmation. Hunts remain serial and limited to eight sources; the next-batch selector supports larger watchlists.
- Fifty selectable starter catalog entries with explicit verification dates/evidence. Inclusion is not a claim of current hiring or fresher eligibility.
- Provider-aware Jobs/Ask AI filters for the new local providers, with existing ownership, trusted-source, hash, relevance and eligibility predicates preserved.
- Persistent, separate loopback-only personal v4 database and guarded Windows startup/migration helper.
- Corrected a real resume-upload multipart boundary failure discovered by browser acceptance. One PDF, no text fields and the 5 MiB limit remain enforced; real HTTP regression tests cover extra files/fields and temporary-file cleanup.

## Supported sources and boundaries

| Source | Supported behavior | Limits |
|---|---|---|
| Greenhouse | Existing public boards and career-page links/embeds resolving to them | Existing adapter/serialization preserved |
| Lever Global/EU | Existing regional public APIs and resolved official links | Regions remain distinct identities |
| Ashby | Existing listed public postings and resolved official links | Unlisted jobs excluded |
| SmartRecruiters | Public company postings and individual posting details | 100 summaries/page; default five pages, 30 requests, 8 MiB and 60 seconds/source |
| Custom public page | Declared JobPosting/embedded records, microdata, conservative single-job detail HTML | One source page; no closure authority; no fabricated job or application URLs |
| Workday | Explicit unsupported explanation and manual-use guidance | No documented anonymous public interface suitable for this integration was established; no private CXS dependency implemented |

SmartRecruiters official contracts: [Posting API](https://developers.smartrecruiters.com/docs/posting-api), [endpoints](https://developers.smartrecruiters.com/docs/endpoints). Its list response lacks complete descriptions, so detail requests are necessary. Provider-supplied application URLs may themselves open a hosted listing; the integration preserves them rather than inventing a separate application form URL. Workday investigation used its [official REST directory](https://community.workday.com/sites/default/files/file-hosting/restapi/index.html); lack of an established permitted interface here does not assert that none exists.

The catalog contains 40 boards verified in the approved historical Greenhouse catalog, seven entries backed by approved G1 employer/feed evidence, and three newly checked entries (Freshworks, Bosch, New Street). These dates are retained honestly; all fifty were not freshly fetched in this sprint. New Street's employer page was verified but the final stricter extractor returned unsupported. Catalog entries require current resolution/validation before practical use.

## Security and architecture

[Career transport](../backend/src/services/careerTransport.js) is separate from the existing restricted ATS transport. HTTPS only; no credentials, IP literals, custom ports, traversal, encoded separators or private/internal hosts. Every DNS answer must be public, and the approved address is pinned into the actual connection lookup. Public IPv4 and vetted global IPv6 are supported; mixed public/private DNS, metadata endpoints, mapped/special IPv6 and private networks fail closed.

Every redirect is revalidated and its target robots policy checked. Maximum two redirects; no authentication/CAPTCHA bypass. Robots restrictions, restricted responses, unsupported content and rate limits return explicit errors. Requests use identity encoding, actual streamed-byte enforcement, bounded timeouts, cancellation and operation budgets. Default resolver transport: six requests including robots/redirects, 4 MiB aggregate, 2 MiB per response, 10 seconds/request and 30 seconds/operation. Resolver concurrency is at most two; generic HTTP concurrency at most three, with bounded host cooldown storage and Retry-After handling. No automatic retry of a rate-limited source.

Employer content is parsed as untrusted bounded text/data, never executable instructions. HTML fallback requires a job-detail path, main/article text, role heading, substantive qualification/responsibility text and an explicit supported Apply link; it does not infer vacancies from generic cards. JSON parsing has node/depth/record limits. C++ and plain-text generic terms are preserved.

New discovery requires explicit local multi-source activation. Existing production runtime guards prohibit it in production or against the v3 database/port. Existing Greenhouse registry and synchronous compatibility endpoint remain intact. One global active hunt, source leases, owner authorization, eight-source selection and per-source partial success continue unchanged. All providers remain nonauthoritative for automated vacancy closure.

The ninth additive migration extends the provider check and adds source URL/evidence columns. No historical jobs, resumes, histories or embeddings are rewritten. It was applied only to the designated personal v4 and disposable databases. The v3 database remains at its original seven migrations.

## Actual live acceptance

Observed 2026-12-05 UTC / 2026-12-06 IST. [Machine-readable live report](./SPRINT_01_LIVE.json) contains timings, source outcomes, retrieval evidence and link checks. Public vacancy availability can change after this observation.

Seven submitted URLs produced six resolved boards (85.7%). The sampled New Street HTML page was unsupported by the final conservative extraction rules. Existing restrictions were not bypassed.

| Company | Provider | Retrieved | Retained/inserted | Retrieval seconds | Outcome |
|---|---|---:|---:|---:|---|
| Drivetrain | Lever | 37 | 9 | 3.927 | Partial: one invalid record; valid subset persisted |
| Razorpay | Greenhouse | 16 | 0 | 1.389 | Successful feed; no retained relevance matches |
| Sarvam AI | Ashby | 47 | 19 | 0.411 | Successful |
| Rubrik | Greenhouse | 230 | 17 | 2.178 | Successful |
| Freshworks | SmartRecruiters | 111 | 5 | 2.232 | Successful |
| Hevo Data | Lever | 42 | 10 | 3.372 | Successful |
| **Total** | Four providers | **483** | **60** | Hunt wall time **24.071** | **Partial**, not falsely reported as complete success |

No duplicate provider identities were observed in these six feeds (0/483); one invalid record was reported. This does not establish absence of cross-provider duplicates. No broad live refetch was needed: deterministic database integration verifies refetch idempotency, and the live-data no-op index check verifies unchanged chunk bytes and zero embedding work.

Retained geography: 52 India and eight India-remote according to the eligibility evidence review. Experience: 29 senior, 15 unknown, six junior, five experienced, four internship and one entry-level. One posting has explicit zero-experience evidence. Unknown experience is not counted as confirmed fresher eligibility. Employment classification: 41 full-time, three internship and 16 unknown; four internship experience classifications are a separate measure.

All **60/60** retained jobs indexed, **375 chunks**, **zero pending/stale/failed** documents. Indexing took **141.914 seconds from first commit**, including acquisition overlap and model startup; approximately 2.64 chunks/second over that interval, not isolated inference throughput. The model was the actual cached 384-dimensional `Xenova/all-MiniLM-L6-v2`; existing processing version/model/chunking stayed unchanged. Acceptance-process peak RSS was **389.15 MiB**, including backend/model/Vite but excluding PostgreSQL/browser children. This is not constrained production resource acceptance.

| Query | Confirmed result count (limit five) | Observation |
|---|---:|---|
| Backend developer jobs in India for freshers | 0 | Honest empty, personalized retrieval enabled; no relaxed senior/unknown fallback |
| Software engineering internships in India | 2 | Rubrik UI Winter Intern; Hevo Associate SDE Intern |
| AI engineering internships | 1 | Drivetrain Engineering Intern — Gen AI for FP&A Platform |
| Junior full-stack roles requiring up to two years | 0 | No confirmed qualifying matches |
| Remote software jobs explicitly accepting candidates in India | 4 | Explicit India-remote evidence, including Drivetrain Data Engineering and Frontend roles |
| Jobs exclusively from SmartRecruiters | 5 | Only Freshworks/SmartRecruiters; senior positions are legitimate here because no fresher constraint was requested |

Synthetic resume upload and a confirmed 2026 B.Tech CSE, zero-experience skills profile succeeded through the real authenticated application. No candidate qualifications were invented and no paid/hosted generation was used. Personalized zero-result retrieval is reported separately from LLM generation, which was not requested.

Representative original employer evidence:

- [Hevo Associate SDE Intern application](https://jobs.lever.co/hevodata/993a3ed3-3014-432f-b0f4-28d300d58d9a/apply).
- [Drivetrain Gen AI internship application](https://jobs.lever.co/drivetrain/bc1c17bc-86ac-4f00-a1e3-0eb85aae4fdc/apply).
- [Rubrik UI Winter Intern](https://www.rubrik.com/company/careers/departments/job.8413157?gh_jid=8413157).
- [Sarvam Backend API Team application](https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b/application).

Separate permitted GET checks succeeded for one original Greenhouse, Lever and Ashby link each. SmartRecruiters returned a restricted response; its original API-supplied link was preserved but HTTP accessibility was **not verified**. No form was submitted and no alternative vacancy URL substituted. The exact sample and restriction are in the live report.

## Validation and evidence

- **370 backend tests passed**, serialized; zero failures/skips. Includes 14 new career discovery tests and a real multipart HTTP test. Existing relevance/security assertions and deadlines remain intact.
- **15 frontend tests passed**; production build passed (223.73 kB main JS, 70.30 kB gzip).
- **40 mocked browser checks passed**, zero browser errors; no live provider requests in this suite.
- **21 disposable PostgreSQL/pgvector integration groups passed**: migrations, tenant boundaries, provider-region identities, leases/recovery/cancellation/global admission, partial failures, actual React browser refresh/mobile, new provider persistence/indexing/citations, duplicate-source/proof checks, unchanged IDs/hashes/vector bytes and missing application URLs. [Integration report](./SPRINT_01_INTEGRATION.json).
- Real browser live-data acceptance passed: catalog, CSV import, source resolution/save, actual login/resume upload, hunt progress, unified results and Ask AI retrieval.
- `git diff --check` passed. No credentials, private logs or database dumps staged; Sprint changes remain unstaged/uncommitted.
- The actual personal backend startup path passed a loopback port-3002 smoke check: PostgreSQL up, vector ready, 189 ms measured startup, then graceful cleanup. [Startup report](./SPRINT_01_STARTUP.json). This warm local smoke test is not constrained cold-start acceptance. [Final change review](./SPRINT_01_REVIEW.json) found no private configuration values or forbidden private-file paths among changed/new files; nothing is staged.

Failed evidence was retained: initial malformed synthetic-PDF timeout, the valid-PDF upload failure exposing the multipart bug, an integration harness worker-start timing assertion, initial frontend syntax/build failures and sandbox-blocked build attempt. These are not counted as successful acceptance. The harness now explicitly waits for a 201 resume response and starts queued work before checking completion; application deadlines/assertions were not relaxed. Timestamped JSON reports retain both unsuccessful and successful runs. Private detailed logs remain ignored under the backend cache.

### Actual screenshots

- [Starter catalog](./screenshots/sprint01/00-starter-catalog.png)
- [Bulk detection and unsupported result](./screenshots/sprint01/01-bulk-resolution.png)
- [Live durable hunt progress](./screenshots/sprint01/02-live-hunt-progress.png)
- [Live unified job results](./screenshots/sprint01/03-live-results.png)
- [AI internship relevance/evidence](./screenshots/sprint01/04-search-relevance.png)
- [Synthetic resume](./screenshots/sprint01/05-synthetic-resume.png)
- [Disposable integration mobile layout](./screenshots/sprint01-integration/04-watchlist-mobile.png)

The live results screenshot captured a stale indexing badge while its cached UI status was refreshing; the independently queried final index report proves 60/60 ready. A global Refresh updates it. Improving this refresh behavior is a usability follow-up, not evidence of additional completed indexing.

## Data preservation and Docker resource ledger

Before/after read-only v3 aggregate fingerprint SHA256:

`B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`

Both session fingerprints match byte-for-byte. All nine original table fingerprints and all 20 index definitions match the trustworthy historical baseline. Existing v3: 575 jobs, three resumes, one profile, 2,113 chunks, seven migration records. [Preservation report](./SPRINT_01_PRESERVATION.json). No v3 migration or embedding operation was performed.

**Operational incident:** initial Compose configuration omitted a project name and inadvertently recreated the existing local v3 PostgreSQL container under the default project. Its original `ghostapply_pgdata` volume was preserved. The original v3 container configuration was restored against that same volume; PostgreSQL and Redis are healthy and all original data/index fingerprints match. This violated container-preservation intent even though data remained unchanged. It must not be described as complete container-identity preservation. The corrected v4 compose has an explicit `ghostapply-v4-personal` project, unique container, external named volume and loopback port 5434; a regression test enforces these boundaries.

Retained by explicit user request: `ghostapply-v4-personal-postgres`, `ghostapply_v4_personal_data`, `ghostapply-v4-personal_default`, database `ghostapply_v4_personal`. All nine migrations are applied there; synthetic account/jobs/resume remain isolated there for demonstration. The original v3 database remains on port 5433. Existing Redis, unrelated resources and reusable images were preserved. No global pruning or runtime builds occurred.

Each disposable integration run created one uniquely named PostgreSQL container, network and volume; its report lists matching created/removed resources and collected logs. Every run removed only its own three resources. Browser/Vite/backend acceptance processes were closed. The personal database is deliberately retained, not cleanup debt.

## Windows PowerShell startup and first personal hunt

Prerequisites: Docker Desktop running, existing repository dependencies and cached model assets retained. These commands never target the existing v3 database. Run from the checked-out feature branch.

Backend terminal:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
node src/scripts/localV4.mjs init
docker volume create ghostapply_v4_personal_data
docker compose -p ghostapply-v4-personal --env-file .env.v4.local -f ../compose.v4.local.yml up -d
node src/scripts/localV4.mjs migrate
node src/scripts/localV4.mjs start
```

`init` creates random database/JWT secrets only if the ignored private configuration does not already exist. Never delete/regenerate that file while retaining the database volume. `migrate` checks the exact loopback host, port and database, waits for readiness, and runs the existing Prisma CLI with that explicit connection. It refuses the v3 configuration.

Frontend terminal:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
$env:VITE_API_URL = 'http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180
```

Open `http://127.0.0.1:5180`. Register your own local account with a password of at least 12 characters, or sign into an account you created here. The synthetic demo is a separate account; no credentials are published. User-created accounts begin with their own empty watchlist/jobs.

1. My Resume: upload a readable PDF (up to 5 MiB), review and explicitly confirm candidate facts/skills. Resume text storage does not re-embed job documents.
2. Discover Jobs: enter an official career URL, Detect source, review evidence, confirm ambiguity when required, then Add source. Alternatively open Import companies / starter catalog, select a few entries or import CSV with `name,career_url` headers.
3. Resolve import, inspect failures/duplicates/confidence and confirm uncertain rows. Save reviewed sources. Validate saved sources when needed; detection alone does not imply feed availability.
4. Select at most eight enabled companies and Start hunt. Keep the durable run ID; progress survives refresh. Inspect partial failures rather than repeatedly retrying restricted/rate-limited sources.
5. Allow indexing to finish; Refresh if its status badge is cached. Use provider/company/experience/workplace filters or Ask AI with explicit constraints and resume personalization. Open original employer links manually; GhostApply does not submit applications.
6. Use Select next batch for the next up-to-eight sources. There is no recurring scheduler or permanent idle polling.

Stop application terminals with Ctrl+C. To stop only this database while retaining its data:

```powershell
docker compose -p ghostapply-v4-personal --env-file .env.v4.local -f ../compose.v4.local.yml stop
```

Do not use global prune, remove the external volume, or apply these migrations to the v3 database.

## Limitations and remaining release gates

- Workday is unsupported; generic career-site success is not universal. JavaScript-only, restricted, robots-disallowed and incomplete HTML pages require manual use or a supported direct ATS board. Custom extraction has mocked end-to-end persistence evidence but no successful final live custom-page sample in this sprint.
- Catalog evidence is dated, not a fresh audit of all fifty companies. Company selection heavily affects fresher yield: this sample contained mostly senior or uncertain-experience roles. Zero confirmed fresher results are not broadened into unsuitable matches.
- SmartRecruiters performs bounded detail reads and can yield explicit partial results on large boards. Unsupported/failed boards remain independently retryable. Hosted/apply URLs may be identical in original provider evidence; missing direct application evidence remains unknown.
- Eight sources per hunt, 100 entries per import, owner/API rate limits and model indexing latency are intentional. Fifty-to-100-company onboarding uses batches, not an unbounded job crawl.
- No live cross-provider duplicate merging or lifecycle closure; application histories never transfer between vacancies.
- No paid or hosted generation acceptance; deterministic personalized retrieval was validated. Browser layout/mobile checks cover the existing workflow; future refinement should reduce watchlist vertical space, refresh indexing status consistently and improve selection/retry ergonomics.
- Existing constrained-runtime health reliability remains a **production blocker**. No new constrained-runtime optimization cycle was attempted. Local acceptance metrics do not establish Render Free compatibility or production readiness.

Sprint 1 ends here. The implemented local workflow is usable within these limits; production and Sprint 2 require separate authorization and release validation.
