# Session 01G.1A — search relevance and eligibility correction

## Decision and scope

**GO for local daily discovery within the validated search contract, with employer and candidate requirements still requiring verification. Production remains NO-GO.** The four observed failures are corrected, positive controls remain discoverable, and the final historical replay has zero known hard-constraint violations. This is evidence about the captured corpus and supported intent forms, not a guarantee about arbitrary natural language or current vacancy availability.

G1 checkpoint: `54ade82367d4e10df549b1ec6b711330b2e0eda6` — `fix: preserve original application evidence and record live acceptance`. Reviewed and committed only the approved G1 code, public/synthetic reports and screenshots. No credentials, private cache, raw dumps or personal records were staged. No push occurred. G1A implementation remains uncommitted on `feature/ghostapply-v4-agentic`.

The G1 missing-application correction remains intact: Lever/Ashby missing application links stay null; hosted links remain available under their actual meaning. Greenhouse preserves its documented application-page URL and legacy compatibility. Applying Jobs filters collapses their panel; no unrelated redesign was introduced. Earlier G1 successful and failed reports were preserved.

## Root cause trace

| Failure | Intent and metadata stage | Retrieval/ranking consequence | Correction |
|---|---|---|---|
| Manager returned for “freshers” | Intent recognized singular `fresher`, but not plural `freshers`. No entry-level or zero-year constraint reached eligibility. | SQL fetched backend candidates; vector/lexical ranking correctly ranked an incorrectly broad eligible set. | Recognize fresher/fresh graduate/recent graduate/entry-level/no experience/zero-experience forms. Require evidence of an employer minimum of zero for zero-experience requests. Known senior/manager conflicts remain excluded; unknown numeric requirements are unconfirmed. |
| Onsite jobs returned for remote India | Geography and remote parsing shared an `else if` chain. Finding India prevented the broader remote branch from running. | Neither workplace nor remote was constrained before both ranking paths. | Parse geography and workplace independently, including WFH, hybrid, onsite and supported city phrases. Explicit user filters override corresponding inferred constraints. |
| UI/QA internships returned for AI internships | AI role patterns recognized “machine learning”, “artificial intelligence” and “AI/ML”, but not ordinary “AI engineering”. Only internship employment was constrained. | All internships could rank regardless of discipline. | Require direct AI/ML/GenAI/LLM/RAG role evidence. Incidental description technology mentions do not establish a role. QA/testing and business/GTM roles cannot satisfy AI intent. |
| Structured India-remote evidence lost | Review started with `reviewLocation('India', description)`, producing `india`; provider remote metadata changed only the boolean. Stored `india_remote` was not preserved. | Structured India-remote filtering under-recalled proven roles; generic remote evidence remained a different problem. | Preserve India geography plus explicit normalized remote workplace evidence through read-time review. Country restrictions override optimistic metadata; structured/text contradictions produce verification/conflict evidence and cannot satisfy disputed hard filters. |

Embedding quality and LLM behavior did not cause these four failures. Deterministic intent and eligibility gates precede either semantic or lexical ranking. No model, chunking, provider transport or document-serialization changes were needed.

Additional inspection found two related gaps, corrected in the same narrow scope: word-number ranges such as “up to two years” were missed; and generic “software jobs” / “developer roles” did not impose the software role family. Explicit structured Jobs filters also used persisted classifications directly, so they now share the evidence review.

## Implementation and constraint contract

- [Query intent](../backend/src/services/queryIntent.js): independent experience, workplace, geography, city and role constraints; zero/one/two word numbers; expanded supported role phrases. Explicit experience selection replaces inferred experience caps as before. Explicit workplace/remote selection removes its corresponding inferred counterpart; derived India-remote is reduced to India when that workplace conjunction is explicitly replaced.
- [Eligibility review](../backend/src/services/jobEligibility.js): read-only role and location evidence, numeric requirements, conflict flags, and confirmed/uncertain/excluded constraint assessment. No persisted job is reclassified or rewritten. Role review recognizes overlapping direct backend/AI evidence without using incidental descriptions as occupation proof. QA/testing takes precedence over generic SDE wording; employer department/team can still explain generic engineering titles.
- [Hybrid metadata store](../backend/src/db/hybrid.js): exact owner/provider/company-source/company/freshness fences remain SQL predicates. Derived role, workplace and city interpretation happens in the shared review, preventing stale labels from prematurely excluding legitimate LLM/RAG titles or Bangalore/Bengaluru aliases. Scope remains capped at 1,000 metadata candidates; oversized scope fails explicitly.
- [Hybrid orchestration](../backend/src/services/hybridRag.js): only confirmed hard-constraint candidates enter the frozen ID/hash list used by vector and lexical SQL queries. Fusion also discards chunks outside that set. Keyword fallback uses that same set. Ask AI receives only those results and retains existing citation/session allowlist validation; generation failure cannot broaden search. Structured/text location conflicts remain visible in personalized eligibility.
- [Jobs API](../backend/src/routes/jobs.js): explicit derived filters use the same review before pagination, producing honest totals and an additive `appliedFilters` / `constraintSummary`. Identity and owner fences remain fixed; user input cannot replace them. Unfiltered listing retains legacy database pagination. Derived-filter reads stop at 1,001 and require narrower source/provider/text scope if over budget.
- [Ask UI](../frontend/src/components/AskWorkspace.jsx): applied constraints remain visible; a small pre-ranking summary distinguishes confirmed search evidence, uncertainty and exclusion. Disputed location evidence is flagged. Unknown candidates are not offered inside confirmed results. No source URLs are substituted.

“Confirmed” here concerns the applied search constraints, not all hiring qualifications. A known employer minimum of two years can match an early-career request allowing two, but cannot match a zero-experience fresher request. Junior or graduate title wording alone does not establish numeric tenure. Internship evidence is independent from numeric experience, and academic cohort restrictions remain separate candidate checks. Missing or worldwide remote metadata does not prove India eligibility.

The Discover Jobs text box remains its documented company/title/description text filter. Natural-language intent belongs to Search/Ask AI; typed metadata filters in both interfaces use evidence review. The legacy low-level vector-store helper is not a natural-language public endpoint; public vector and lexical candidate retrieval are both constrained through the hybrid coordinator.

## Historical replay evidence

Final [historical replay](SESSION_01G1A_REPLAY_1796502746370.json), [structured HTTP/Prisma integration](SESSION_01G1A_STRUCTURED_1796503180581.json), [preservation report](SESSION_01G1A_PRESERVATION.json) and [validation summary](SESSION_01G1A_VALIDATION.json).

Reused the private captured G1 snapshot: 64 public vacancy descriptions and their original source/application identities. No employer API requests, live revalidation or paid model calls occurred. This is historical data, not a fresh listing. The snapshot did not retain original chunk vectors or the persisted role-category column; replay reconstructs that column deterministically from captured title/team. The original eight “before” counts below come from the preserved actual G1 report, not reconstructed guesses. Additional-query old metadata counts in JSON are explicitly diagnostic replays, not past live measurements.

All eight SQL migrations were applied only in uniquely named disposable PostgreSQL/pgvector databases. Since G1 vectors were not archived, each full replay performed a **first index in an empty test database**, with `force:false`; no existing local documents were re-embedded or rebuilt. Final first-index measurement: **64 documents, 418 chunks, 418 real cached MiniLM embeddings, 48,575 ms**, zero failed jobs and zero pending/stale documents. Model, 384 dimensions and processing version are unchanged. The basic store status does not track historic failure counts (`failedDocuments:null`); the index run itself reports zero failures.

No-op indexing and all searches generated zero additional document embeddings and preserved every replayed job/document/application identity and chunk vector byte. Combined fingerprint before/after:

`7515d0abc49d5c8947e208fd4a18759415a5aa4f856a107d5c6b530df86b0f07`

Two full replays were run: the first verified the initial corrections; manual review then identified the generic software/developer wording and QA-title gaps, which were corrected and validated in the final replay. Both reports remain available. This was not two live employer hunts or a production re-index.

## Before/after queries

Confirmed/uncertain/excluded below partition the full captured 64-job corpus by the hard constraints, before ranking. Returned results are capped at five. API pre-ranking summaries for exact company/provider filters are scoped to their SQL identity candidates, so their totals can differ from this full-corpus diagnostic partition. Detailed parsed intent, applied hard constraints, all uncertainty/exclusion reasons and representative results are recorded for every query in the final JSON.

| Original query | G1 returned | G1A returned | Confirmed / uncertain / excluded | Assessment |
|---|---:|---:|---|---|
| Backend developer jobs in India for freshers. | 3 | 0 | 0 / 1 / 63 | Honest empty. Sarvam backend has unconfirmed numeric requirements; manager/senior conflicts are excluded. |
| Software engineering internships in India. | 2 | 2 | 2 / 0 / 62 | Hevo SDE intern and Rubrik UI winter intern remain; candidate cohort eligibility is not implied. |
| Junior full-stack developer roles requiring up to two years of experience. | 0 | 0 | 0 / 0 / 64 | No suitable full-stack evidence in this historical corpus. Positive synthetic full-stack internship remains discoverable. |
| AI engineering internships. | 4 | 1 | 1 / 0 / 63 | Drivetrain Gen AI internship retained; UI, generic SDE and QA internships excluded. |
| Remote software developer jobs that explicitly accept candidates in India. | 5 | 4 | 4 / 0 / 60 | All retained results have India-remote evidence. Onsite Rubrik/Sarvam results removed. |
| Jobs from Rubrik. | 5 | 5 | 17 / 0 / 47 | Exact company/source isolation retained; ranking changes are not an eligibility expansion. |
| Jobs exclusively from Lever. | 5 | 5 | 27 / 0 / 37 | Provider-only filter remains exact; it is not an implicit occupation or experience constraint. |
| Jobs exclusively from Ashby. | 5 | 5 | 20 / 0 / 44 | Provider-only isolation retained. |

| Additional query | Main applied constraints | Returned | Confirmed / uncertain / excluded |
|---|---|---:|---|
| Fresher backend jobs in India. | Backend; zero required years; entry-level; India | 0 | 0 / 1 / 63 |
| Software engineering jobs requiring zero professional experience. | Software family; zero required years; entry-level | 1 | 1 / 10 / 53 |
| Junior backend jobs requiring zero to two years. | Backend; junior/entry; employer minimum within 0–2 | 0 | 0 / 1 / 63 |
| Remote software jobs explicitly accepting candidates in India. | Software family; remote workplace; India-remote | 4 | 4 / 0 / 60 |
| Hybrid developer roles in Bengaluru. | Software family; hybrid; Bengaluru/Bangalore; India | 0 | 0 / 13 / 51 |
| AI engineering internships. | AI/ML role; internship | 1 | 1 / 0 / 63 |
| Full-stack internships. | Full-stack role; internship | 0 | 0 / 0 / 64 |
| Entry-level software jobs in India, personalized to synthetic 2026 B.Tech CSE profile | Software family; zero required years; entry-level; India; owned profile/resume | 1 | 1 / 10 / 53 |

The zero-experience and personalized positive is **Hevo SDE I**, with explicit 0–1 years and Bangalore location. Its original [application URL](https://jobs.lever.co/hevodata/6cbbe304-e065-4711-bf3e-756795d2bc2a/apply) remains unchanged. Candidate assessment is `needs_verification` because the institutional requirement is not established by the synthetic profile; no candidate qualification was invented.

The AI positive is **Drivetrain Engineering Intern – Gen AI for FP&A Platform**, with original [application URL](https://jobs.lever.co/drivetrain/bc1c17bc-86ac-4f00-a1e3-0eb85aae4fdc/apply). Its role/workplace evidence does not establish all academic/project prerequisites for the candidate.

Remote software representatives are Drivetrain Backend Engineer, Frontend Engineer, Software Engineer (Data Engineering) and Security Engineer. The last uses the existing engineering-team fallback for a generic engineering title; exact specialization is a remaining taxonomy limitation. No onsite or hybrid vacancy is admitted as fully remote. Explicit `remote + india_remote` without a role filter finds all eight structured India-remote historical records; QA, AI and SRE roles remain available under their own requested disciplines.

The hybrid developer query is empty because the identified hybrid DevOps role does not satisfy the narrower software-development family; 13 otherwise relevant vacancies have unconfirmed workplace metadata. No onsite or unknown-workplace roles are substituted. All uncertainty and conflict counts concern the tested corpus, not general employer hiring volume.

## Regression and integration results

- Deterministic sanitized [regression fixture](../backend/test/fixtures/relevance01g1a.json): historical failure patterns plus explicit synthetic positive controls, not verbatim employer descriptions or a database dump.
- [New regressions](../backend/test/relevance01g1a.test.js): fresher variants, word-number ranges, known two-year exclusion for zero experience, manager exclusion, missing experience, WFH/remote/hybrid/onsite, city aliases, structured India-remote preservation, contradictory workplace/country evidence, direct AI/LLM/RAG roles, QA exclusion, positive full-stack/AI/remote/junior examples, explicit overrides, adversarial out-of-scope ranking chunks, keyword fallback, personalized/Ask paths, SQL identity fences and actual HTTP structured filtering.
- Full backend suite: **355 tests passed**, zero failed/skipped, serialized execution. No timeouts or assertions about security, output eligibility or rate limits were relaxed.
- Frontend: **15 passed**; production build passed, 53 modules, JS 214.81 kB / gzip 67.56 kB, CSS 37.84 kB.
- Offline browser: **40 passed**, 83 mocked requests, zero live-provider calls, zero browser errors; existing mobile/keyboard/response-state assertions retained.
- Final replay: five integration groups passed, all 16 historical queries validated with real MiniLM/vector/lexical retrieval, keyword-only fallback and owner isolation.
- Structured Jobs integration: two groups passed, including six real Prisma/HTTP filter combinations, authenticated second-owner isolation and exact totals. It requires no embeddings.
- `git diff --check` passed.

One existing backend test failed after the intentional structured-filter change because it asserted the old Prisma role predicate, SQL skip and SQL page size. It now asserts the same requested backend role and returned page/size through the additive response contract, while retaining the fixed owner assertion and adding bounded-read checks. A separate test retains the exact legacy unfiltered SQL pagination assertions. Adversarial positive/negative endpoint tests and disposable real SQL tests cover actual filtering. This is an implementation-contract update, not removal of eligibility, security or deadline checks; the failed log is retained privately.

The first structured integration also failed because its second-owner token had no corresponding user record and authentication correctly returned 401. Added a distinct synthetic owner and asserted HTTP 200 with zero owned results. The [failed report](SESSION_01G1A_STRUCTURED_1796503109045.json) remains preserved alongside the successful rerun. No flaky deadline failures were observed.

## Browser clarity

Actual React + authenticated disposable historical-data backend, no employer navigation:

- [Independent remote/India constraints](screenshots/session01g1a/01-remote-india.png)
- [AI-specific internship result](screenshots/session01g1a/02-ai-internship.png)
- [Honest fresher-backend empty result and uncertainty summary](screenshots/session01g1a/03-fresher-empty.png)

These screenshots depict historical test data, not currently verified vacancies. Applied constraints and missing-result explanations are visible. Existing original-application evidence, résumé opt-in and candidate conflict UI remain intact.

## Existing database preservation and cleanup

Read-only baseline before and after is byte-identical:

`B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`

All nine table fingerprints and all 20 index definitions match the trustworthy historical baseline. Existing 575 jobs, three resumes, one candidate profile, 2,113 chunk/embedding rows and seven local migration records are unchanged. No migration or write was performed against the existing user database. Private owner-level baseline output, diagnostic logs and raw captured descriptions remain ignored and uncommitted.

Each run created and removed one uniquely named PostgreSQL container, one volume and one network:

| Run | Unique resource prefix | Outcome |
|---|---|---|
| Initial replay | `ghostapply-01g1a-1796502481646` | Passed initial checks; preserved |
| Final replay | `ghostapply-01g1a-1796502746370` | Passed final search acceptance |
| Initial structured integration | `ghostapply-01g1a-1796503109045` | Authentication fixture failure; preserved |
| Final structured integration | `ghostapply-01g1a-1796503180581` | Passed |

**12 resources created, 12 removed.** Exact names and cleanup outcomes appear in timestamped JSON reports. Logs/reports were collected before removal. Final inventory contains no session containers, volumes or networks; existing PostgreSQL and Redis remain healthy. App/Vite/browser processes stopped. Existing images/volumes/backups and prior reports were preserved; no global pruning or image builds occurred.

## Limits and release boundary

The validated parser remains deterministic, not a complete natural-language grammar. Related occupations, multiple domains and generic engineering titles can require human review. Historical discovery classifications remain unchanged to preserve hashes; broad provider-only browsing can still include a legacy GTM/business record, which an explicit engineering-role filter excludes. Missing years, workplace or academic facts remain unconfirmed, reducing recall intentionally.

Derived-filter evaluation is bounded to 1,000 metadata candidates. A large owner corpus may require an explicit company/source/provider/text scope before review. This limit is surfaced, not bypassed by fallback. Original G1 vectors were unavailable; this session proves no-op preservation within fresh replay databases and separately proves existing local table/vector preservation. No claim is made about comparing reconstructed vectors with removed G1-database bytes.

No live availability, Lever EU live feed, successful Rubrik application-page access or paid/free hosted generation was revalidated. No infrastructure health optimization or constrained production acceptance was performed. The constrained-runtime health gate, production deployment NO-GO and all original health assertions remain unchanged. No G1A commit, push, merge, deployment or subsequent acceptance session is authorized by this report.
