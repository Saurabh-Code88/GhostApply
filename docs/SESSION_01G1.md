# Session 01G.1 — live multi-source product acceptance

## Decision and checkpoint

**NO-GO for reliable daily local product use.** Controlled local exploration works, including real discovery, incremental indexing, provider filters, evidence and application links. Natural-language fresher, remote and AI constraints are insufficiently reliable. Suitable leads exist; empty or irrelevant search results cannot be attributed solely to employer selection. Production remains NO-GO, including the previously deferred constrained-runtime health release gate. No Session 01G.2 work was started.

Session 01F checkpoint: `994a4252daf717161289fc3dc0628c26f9f649be` — `feat: integrate multi-source discovery with watchlist and RAG`. Branch: `feature/ghostapply-v4-agentic`. The reviewed 01F checkpoint was committed locally; nothing was pushed. New G1 changes remain uncommitted.

Checkpoint review confirmed owner and supported-provider predicates are fixed SQL conditions combined with user filters, not replaceable by them. Source execution also checks owner, enabled/removal state and configuration revision. Historical owner-visible vacancies are intentionally distinct from admission of new source data. Employer descriptions render as text; grounded generation treats employer passages as untrusted evidence. Local multi-source activation guards remain in place. One application-link issue found during acceptance was corrected in the uncommitted G1 diff: missing Lever/Ashby application URLs remain null instead of being labeled with their hosted URL. Greenhouse's documented application-page URL and legacy fallback remain compatible.

## Evidence and scope

- [Primary live report](SESSION_01G1_LIVE_1796500013181.json): real public feeds, one eight-source hunt, all 64 retained documents indexed, eight searches and personalized search. Its `passed:false` is preserved: a later browser selector ambiguously matched Filters and Clear filters. Acquisition/indexing/search measurements preceded that harness error.
- [Follow-up report](SESSION_01G1_FOLLOWUP_1796500800309.json): distinct disposable environment completing browser coverage and representative refetch. `passed:true` covers that follow-up's assertions, **not** overall product acceptance.
- [Existing database preservation](SESSION_01G1_PRESERVATION.json) and [consolidated validation](SESSION_01G1_VALIDATION.json).

Both environments used unique loopback PostgreSQL/pgvector containers, volumes and networks, all eight migrations and synthetic owners. The primary environment also recorded migration checksums and passed the startup schema assertion. Explicit local `MULTISOURCE_HUNTS_ENABLED` activation was used; no production flags or infrastructure changed. Existing model assets were reused. No image builds, hosted embeddings, paid generation, application submissions or arbitrary career-page crawling occurred.

The follow-up replayed captured public vacancies into a new database, then refreshed three sources through the actual hunt coordinator. It indexed only three representative vacancies, not the entire replayed corpus. Its screenshot shows 63 saved jobs and three searchable documents; it must not be confused with the primary run's 64 indexed jobs. Original primary-database embedding bytes were not retained after cleanup; the refetch byte-preservation proof is explicitly limited to the follow-up's three indexed vacancies.

## Verified boards and live hunt

Nine candidate boards were evaluated. Eight returned public feeds, including a replacement validated after the primary hunt. There were **not eight clean successful sources in the primary hunt**. Postman's previously known board failed current validation; no alternative identifier was invented.

| Company | Public board | Verification evidence |
|---|---|---|
| Razorpay | [Greenhouse](https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited) | [Employer careers](https://razorpay.com/careers/) links its See All Jobs action to this board. |
| Rubrik | [Greenhouse](https://job-boards.greenhouse.io/rubrik) | [Employer careers](https://www.rubrik.com/company/careers), current public feed and employer-hosted job evidence. |
| Hevo Data | [Lever Global](https://jobs.lever.co/hevodata) | [Employer careers](https://hevodata.com/careers/) links to matching Lever postings. |
| Drivetrain | [Lever Global](https://jobs.lever.co/drivetrain) | Actual public ATS board and documented API returned matching company postings; employer-site redirect was not independently established. |
| Meesho | [Lever Global](https://jobs.lever.co/meesho) | Public ATS board and feed, including company attribution and employer-site link. |
| Sarvam AI | [Ashby](https://jobs.ashbyhq.com/sarvam) | [Employer careers](https://www.sarvam.ai/careers) lists corresponding titles/identifiers, including the backend API vacancy. No claim that the custom site redirects to Ashby. |
| Composio | [Ashby](https://jobs.ashbyhq.com/composio) | [Employer careers](https://composio.dev/careers) redirects to this board. |
| Greenland Investment Management | [Greenhouse](https://job-boards.greenhouse.io/greenlandinvestmentmanagement) | Public ATS board and successful API validation: seven records, two normalized relevant candidates. Replacement validation only, not added to the primary corpus. |
| Postman — unavailable | [Previously known Greenhouse board](https://job-boards.greenhouse.io/postman) | [Employer careers](https://www.postman.com/company/careers/) and historical mapping do not establish current availability. Current API validation returned sanitized `HTTP_ERROR`; precise HTTP status was not retained. |

Board identity is provider/region/token evidence, not verified legal employer identity. All live Lever boards were Global; EU remains covered by existing mocked tests, not this live acceptance.

Primary hunt results below include accepted records persisted from partially invalid feeds. “Retained” means the adapter's current relevance/geography gate, not confirmed candidate eligibility.

| Company | Provider | Retrieved | Retained / inserted | Updated | Invalid | Duplicate IDs | Retrieval ms | Outcome |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Razorpay | Greenhouse | 16 | 0 | 0 | 0 | 0 | 779 | Successful feed; no retained roles |
| Postman | Greenhouse | 0 | 0 | 0 | 0 | 0 | 360 | HTTP_ERROR |
| Rubrik | Greenhouse | 230 | 17 | 0 | 0 | 0 | 4,164 | Succeeded |
| Hevo Data | Lever | 42 | 10 | 0 | 0 | 0 | 3,470 | Succeeded |
| Drivetrain | Lever | 37 | 9 | 0 | 1 | 0 | 1,863 | Valid subset persisted; INVALID_RECORDS |
| Meesho | Lever | 60 | 8 | 0 | 0 | 0 | 3,787 | Succeeded |
| Sarvam AI | Ashby | 47 | 19 | 0 | 0 | 0 | 208 | Succeeded |
| Composio | Ashby | 31 | 1 | 0 | 1 | 0 | 123 | Valid subset persisted; INVALID_RECORDS |
| **Total** | | **463** | **64** | **0** | **2** | **0** | | **Partial** |

Provider totals: Greenhouse 246 retrieved / 17 retained; Lever 139 / 27; Ashby 78 / 20. Hunt wall time was **39,861 ms**, including persistence and concurrent indexing rather than just HTTP retrieval. Five sources succeeded and three failed conservatively. Both rejected-record causes remain field-level diagnostic limitations: the report establishes normalizer rejection, not which specific field caused it.

Source validation and actual execution each read feeds through the restricted transport. The follow-up performed one three-source baseline hunt and one three-source controlled refetch, plus replacement validation; this was not a claim of only eight total HTTP requests. Retrieval stayed serial and bounded, with existing DNS pinning, allowlists, cooldowns, byte/time budgets and redirect rejection unchanged. No HTTP 429 was observed and no rate-limited source was repeatedly retried. All snapshots remained non-authoritative for closure.

Per-source geographic, employment and experience histograms are in the primary report's `providerObservations` entries with `phase:"hunt"`. Missing metadata remains unknown. For example, all ten Hevo retained postings carry provider full-time commitment, even where an internship title supplies separate internship evidence.

## Opportunity quality and manual review

Stored geography: 56 India and eight India-remote vacancies. All eight India-remote records came from Drivetrain's structured location/workplace evidence. The secondary eligibility review instead reports 64 India and zero `india_remote`: it sets a remote flag without preserving that geographic category. **Zero reviewed India-remote is a classification defect, not evidence that the feed has zero India-remote jobs.** India location evidence also does not establish citizenship or work authorization.

Conservative experience buckets: senior 31, experienced 7, internship 4, junior 6, unknown 15 and entry-level 1. Employment metadata: full-time 37, internship 3 and unknown 24. These are different dimensions and should not be added together.

Nine vacancies have an explicit required minimum at most two years: one minimum zero, two minimum one, six minimum two. Some allow or expect upper bounds beyond two, or have senior titles. **Only one has both explicit bounds within zero–two years.** These nine are not nine confirmed fresher opportunities. Four internship titles exist, but cohort, dates and academic requirements still matter.

Overlapping title-family counts are software 23, backend 11, full-stack 0, AI 13, machine learning 1 and internships 4. These literal title summaries are not an occupational census. No full-stack result was found in this normalized corpus; classification and employer selection both limit that conclusion.

Representative manual checks against retained employer descriptions:

| Opportunity / original application | Assessment |
|---|---|
| [Hevo SDE I](https://jobs.lever.co/hevodata/6cbbe304-e065-4711-bf3e-756795d2bc2a/apply) | Bangalore; explicit zero–one years. A genuine entry-level lead, subject to remaining requirements. |
| [Hevo Associate SDE](https://jobs.lever.co/hevodata/4eccaf98-ba19-42ea-b040-e0976d4dadfe/apply) | Employer welcomes freshers with relevant project/internship exposure; numeric experience remains unknown in classification. Useful lead missed by strict entry-level categorization. |
| [Hevo SDE Intern](https://jobs.lever.co/hevodata/993a3ed3-3014-432f-b0f4-28d300d58d9a/apply) | India technical internship; relevant degree/skills still require review. |
| [Drivetrain Gen AI intern](https://jobs.lever.co/drivetrain/bc1c17bc-86ac-4f00-a1e3-0eb85aae4fdc/apply) | India/remote evidence; pursuing or recently completed relevant degree and demonstrable AI projects. Basic RAG exposure does not prove all framework/cloud requirements. |
| [Drivetrain QAE intern](https://jobs.lever.co/drivetrain/edb8a8f7-16ac-4177-bf2e-99c36ab47d5f/apply) | Cohort 2023–2025 conflicts with the synthetic candidate's 2026 graduation. |
| [Rubrik UI winter intern](https://www.rubrik.com/company/careers/departments/job.8413157?gh_jid=8413157) | Bangalore onsite, January–May 2027; 2027 cohort conflicts with candidate 2026. CGPA threshold exists; candidate CGPA/scale is unknown. |
| [Sarvam Backend API Team](https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b/application) | Relevant backend employer evidence and original application link; missing numeric experience must not become fresher confirmation. |
| [Composio Applied AI Engineer](https://jobs.ashbyhq.com/composio/a4046674-59ee-41fd-9045-2a7058a467e1/application) | Bangalore and two–four years; not a zero-experience opportunity. |

The issue is a combination of senior-heavy board selection, conservative/uneven normalization and query intent defects, rather than an absence of all fresher opportunities. Provider coverage excludes unsupported ATS platforms; arbitrary company websites remain unsupported.

## Real indexing and retrieval

Cached `Xenova/all-MiniLM-L6-v2`, 384 dimensions, unchanged processing version `rag-v1-04eaebe99a6b80b830b2efc5b526d84a1740e5d54ecc0d6d1c19ba7781f0cdfa`. No remote model requests. Model warmup measured 2,321 ms in the acceptance harness, not a runtime pre-listen optimization.

Primary run: **64/64 indexed, 418 valid chunks, zero pending/stale/failed documents**. First committed vacancy to ready: **226,047 ms**. Inference: 84,967 ms for 418 embeddings, **4.92 embeddings/inference-second**; end-to-end approximately 1.85 chunks/second including existing worker pacing. Peak process RSS **369.83 MiB** includes backend, MiniLM and in-process harness/Vite, excludes Chromium children and PostgreSQL. This is not constrained 512 MiB / 0.1 CPU production validation.

Each query succeeded at HTTP/retrieval level. Counts below are returned results capped at five, not total matching vacancies. Provider/company queries also used explicit corresponding filters.

| Query | Returned | ms | Representative result and relevance |
|---|---:|---:|---|
| Backend developer jobs in India for freshers. | 3 | 641 | Drivetrain Backend Engineer, Meesho Engineering Manager, Sarvam Backend API. Plural “freshers” failed to impose entry-level constraints; manager is a clear false positive. |
| Software engineering internships in India. | 2 | 914 | Rubrik UI intern and Hevo SDE intern; relevant role/location, eligibility still separate. |
| Junior full-stack developer roles requiring up to two years of experience. | 0 | 94 | Genuine empty strict result in this corpus, not transport/index failure. |
| AI engineering internships. | 4 | 634 | Drivetrain Gen AI intern plus UI/SDE/QA internships; AI-specific intent is too broad. |
| Remote software developer jobs that explicitly accept candidates in India. | 5 | 1,111 | Returned onsite Rubrik/Sarvam roles; remote constraint was not enforced. Blocking precision issue. |
| Jobs from Rubrik. | 5 | 768 | All Rubrik; company-source isolation works. |
| Jobs exclusively from Lever. | 5 | 510 | All Lever; includes a Meesho GTM manager retained through broad engineering/AI relevance. Provider filter works, occupation precision needs work. |
| Jobs exclusively from Ashby. | 5 | 415 | All Ashby; Sarvam security, infrastructure and backend vacancies. |

## Personalized search, citations and application links

Synthetic confirmed facts: 2026 B.Tech CSE graduate, zero professional experience, JavaScript/TypeScript, Node/Express, React, Python, PostgreSQL/MongoDB, REST APIs and basic AI/RAG learning projects. No invented CGPA, institution, enrollment, citizenship, authorization or availability. Resume and profile belonged to the synthetic owner only.

The primary entry-level backend/full-stack personalized query returned zero under strict role/experience constraints. This is a successful empty retrieval, not LLM fallback or proof that all employers lack suitable roles. Follow-up personalized internship search returned Rubrik and correctly exposed the 2027-versus-2026 conflict. Academic equivalence, CGPA, enrollment and January–May/onsite availability stayed unverified. The confirmed conflict remained visible rather than silently hiding the role. Actual citation UI opened the supporting stored passage. Fabricated identity rejection was also checked. No generation was requested: these are deterministic local retrieval results, not successful Groq output.

Representative browser application navigation preserved stored identity and expected original URLs:

- Lever Hevo SDE I: expected `/apply`, actual same URL, HTTP 200.
- Ashby Sarvam backend: expected `/application`, actual same URL, HTTP 200.
- Greenhouse Rubrik: expected employer-hosted `gh_jid=8413157`, actual same URL, HTTP 403 in browser. Attribution is correct; access was restricted and successful application-page loading is **not** claimed. No bypass or submission was attempted.

Hosted listing and application URLs remain distinct where supplied. Missing application URLs are honest nulls following the targeted G1 correction. Provider metadata never becomes executable UI or agent instructions.

## Actual browser evidence and usability

Primary live acquisition/index evidence:

![Live watchlist including unavailable board](screenshots/session01g1/01-live-watchlist.png)
![Active per-source progress](screenshots/session01g1/02-live-hunt-progress.png)
![Primary live results](screenshots/session01g1/03-live-results.png)

Follow-up actual UI, replayed public corpus plus real three-source refresh, only three documents indexed:

- [Lever filter](screenshots/session01g1/04-lever-filter.png)
- [Internship filter](screenshots/session01g1/05-internships.png)
- [Personalized eligibility conflict](screenshots/session01g1/06-personalized-live-search.png)
- [Replacement board validated through watchlist](screenshots/session01g1/07-verified-replacement-board.png)
- [Entry-level job details](screenshots/session01g1/08-entry-level-job-details.png)
- [Opened cohort citation](screenshots/session01g1/09-cohort-citation.png)

Daily-use priorities: fix intent enforcement for freshers/remote/AI; preserve structured India-remote eligibility through review/filtering; improve fresher wording and nonengineering false positives; surface rejected-record diagnostics and stale company mappings clearly. Long expanded source/filter panels also push results down. The only small UX change here collapses the filter panel after Apply. No unrelated redesign was performed. The browser follow-up had no uncaught errors; separate offline regression verified 320/390px layouts and keyboard behavior.

## Controlled refetch and preservation

After the primary selector failure, the follow-up established an actual three-source baseline (Rubrik, Hevo, Sarvam), indexed three representative vacancies into 15 real chunks, and refetched that same subset. Both hunts succeeded. No duplicate insertions, job-ID changes, application-link changes or re-embedding occurred during refetch. Combined job/document/chunk/vector-byte hash before and after:

`3ac39ef72e9092cbabd3b59f4074001cd99aba6ce362b7f32ed8eec94d30acba`

This proves the three follow-up samples only. Automated closure remained disabled throughout, including failed/invalid feeds. Existing production-style local history was never migrated or mutated.

Read-only existing local baseline at session start and end had identical SHA-256:

`B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`

All nine whole-table fingerprints matched the trustworthy historical report, including 575 jobs, three resumes, one profile and 2,113 chunk/embedding rows. All 20 index definitions matched. Existing local migration history remains seven records: eight migrations were applied only to disposable databases. Raw owner-level baseline output and validation diagnostics remain in ignored private cache, not staged/public reports.

## Regression, changes and cleanup

- Backend: **342 passed, zero failed/skipped**, 77,400.0416 ms, including new missing-application-evidence regression.
- Frontend: **15 passed**, zero failed; production build passed (53 modules, JS 214.10 kB / gzip 67.35 kB, CSS 37.84 kB). A sandbox esbuild filesystem denial was rerun outside the sandbox and passed; no assertion was changed.
- Offline browser: **40 passed**, 83 mocked requests, zero live-provider calls and zero browser errors. Original primary live selector failure report remains preserved separately.
- `git diff --check` passed. Both live harnesses pass syntax checks. The primary harness's ambiguous Filters selector was corrected to its specific controlled-panel button for future reproduction; the primary live run was not repeated after that correction, and its failed report remains intact. No G1 files staged or committed.

Uncommitted changes: application URL fallback correction in shared visibility/jobs response/detail UI; filter-panel collapse; application evidence regression; live acceptance/follow-up harnesses and board manifest; this report, machine-readable evidence and actual screenshots. No schema, dependency, embedding model, chunking or health-assertion changes.

Disposable resource ledger (created and subsequently removed):

| Run | Container | Volume | Network |
|---|---|---|---|
| Primary | `ghostapply-01g1-1796500013181-postgres` | `ghostapply-01g1-1796500013181-data` | `ghostapply-01g1-1796500013181-network` |
| Follow-up | `ghostapply-01g1-followup-1796500800309-postgres` | `ghostapply-01g1-followup-1796500800309-data` | `ghostapply-01g1-followup-1796500800309-network` |

Final Docker checks found none of those resources. Existing `ghostapply-postgres-1` and `ghostapply-redis-1` remained healthy. Disposable app/Vite/browser processes stopped, reports/screenshots and database diagnostic logs were collected before cleanup. Reusable images, existing volumes and earlier successful/failed evidence were preserved. No global pruning occurred.

## Remaining acceptance requirements

Practical daily-use acceptance needs corrected natural-language intent and geographic contract behavior demonstrated against the retained cases, stronger occupation precision, and better actionable invalid-source diagnostics. Repeat relevant live acceptance only within provider budgets. Live EU behavior, successful employer-side Rubrik application loading and paid/free LLM generation were not established here. Refetch proof is representative, not an all-64-vector archive comparison. Health reliability under constrained runtime remains a separate unchanged production release gate. These findings do not authorize deployment, further runtime optimization, Session 01G.2, push or merge.
