# Session 06C — candidate eligibility and evidence intelligence

Baseline: `feature/ghostapply-v3-rag`, `f1daafc7b675209603497e9c202bfc41edca88cf`. Verified clean before implementation. The final commit hash is provided in the delivery message. No push, merge, deployment, real job fetch, live Groq request, original-database write or original-corpus embedding regeneration occurred.

## Verified starting state

Read-only checks found 285 available and indexed Greenhouse documents, 2,113 valid current passages, zero pending and zero stale documents, and unchanged 384-dimensional MiniLM processing version `rag-v1-04eaebe99a6b80b830b2efc5b526d84a1740e5d54ecc0d6d1c19ba7781f0cdfa`. The underlying database contains 575 historical jobs, three resumes, four users and six applied migrations. The direct indexing status service does not track worker failures; its `failedDocuments: null` is not evidence of tracked zero failures. The retry table itself was empty. No model is loaded by status inspection.

The implementation reuses the architecture reviewed in Sessions 02, 03, 04E, 06A and 06B: existing owner-scoped PostgreSQL reads, current-manifest checks, hybrid retrieval, cached local query embeddings, bounded source context, explicit optional generation and the automatic indexer.

## Query intent failures and changes

The previous nested ternary chose only one role: Backend won before Full Stack could be considered. QA/testing had no query intent branch. General software engineering was only a ranking phrase, allowing unrelated jobs through experience/location constraints. Technologies such as React and Kubernetes could become role assumptions. A department-derived software category also admitted Trade Operations Engineer to a general software query.

The parser now collects explicitly named role alternatives with OR semantics. Backend plus full stack becomes `roleCategories: ["backend", "full_stack"]`; QA, quality engineering, quality assurance, software testing, SDET and test engineer map to QA. Title classification also recognizes Quality Engineering Intern, Software Tester and Test Automation Engineer. General software engineering maps to software/backend/frontend/full-stack alternatives; it does not silently include AI research or QA science. A read-time title check prevents nonspecific trade operations from satisfying that software category. React/TypeScript or Kubernetes alone remain technology preferences with no hard role constraint. Other broad semantic searches remain broad.

Explicit `roleCategory` or `roleCategories` replaces inferred roles, including explicit null clearing intent. Supplying both is rejected. Existing explicit experience selection replaces inferred experience and its associated numeric bounds unless those bounds are explicitly supplied. Range syntax accepts hyphen, en/em dash and “to”, rejects reversed/out-of-range values, and exposes both bounds. Numeric bounds describe acceptable employer minimum-experience requirements, not an inferred candidate's tenure. Unknown minima cannot pass an explicit numeric range. Existing exclusion, country and employment constraints remain mandatory. No zero-result query is widened automatically.

All returned constraints are displayed, including `Backend OR Full stack` and minimum/maximum employer years. The single-role UI selector remains available; multiple alternatives can be expressed in the question or API without a new large filter interface.

## Evidence extraction and provenance

Stored chunks deliberately overlap and can start/end inside sentences. Re-parsing only the top two chunks lost section context and sometimes displayed headings, partial clauses, culture text and former intern testimonials. Splitting an “and” list also detached qualification fragments from their governing requirement.

Evidence selection now parses the complete current parent description for section context, recognizes additional requirement/responsibility/preference headings and quotation/testimonial/culture boundaries, and matches each selected clause verbatim against a current chunk from that same owned document. Clauses spanning chunk boundaries without a complete supporting passage are omitted. No neighboring text is fabricated or reconstructed. This is a retrieval-time change: chunking, processing version, manifests and embeddings remain unchanged.

Exact normalized duplicates and long overlapping clauses with the same classification are suppressed. Mandatory, preferred, responsibility and uncertain evidence stay distinct; negation, mixed qualification modifiers and uncertain alternatives are not promoted to mandatory. Company prose without recognized substantive skill evidence is reduced, and known testimonial/culture sections are suppressed until a real requirement heading resets context. Lists are not split merely at “and”. Unknown English headings or paraphrased duplicates can still escape these heuristics.

For at most ten shortlisted jobs, a read-only owner/hash/manifest-checked query retrieves at most the first 128 chunks per document (1,280 total). Up to four substantive passages per job are selected; verification accepts at most 40 references. The existing 16,000-character context cap also limits accumulated raw source characters. Original chunk IDs, document hashes, original application URLs and retrieval-session citations remain intact. Context accepts a clause only if it occurs literally in its cited passage. Sources are revalidated before returning results and after optional generation. No stale evidence is admitted to complete a clause.

## Candidate profile and privacy

The optional candidate profile is one owner-keyed JSONB row, not a replacement for historical user/resume data. Its supported fields are graduationYear, degree, fieldOfStudy, cgpa `{value, scale}`, professionalExperienceYears, internshipExperienceMonths, locationPreferences, onsiteAvailable, internshipAvailable and confirmedSkills. Fields are bounded and type-checked; missing/null/cleared fields are unknown. Professional tenure and internship months are separate. The form explains that professional experience excludes internships and academic projects.

Every saved field is explicitly user-confirmed. Saving replaces the confirmed field set; clearing fields restores unknown. The optional “Suggest skills from saved resume” action returns only local literal technology mentions, changes the editable draft and saves nothing. No academic, experience, age or protected attributes are silently inferred. There is no new PDF parser, external profile extractor or LLM dependency. Existing saved resume text still supplies local skill/project evidence when the user opts into personalization; that evidence is distinct from self-confirmed skills and question overlap.

The My Resume workflow no longer offers the unused legacy embedding button. The active retrieval path reads owned saved resume text and never needs that vector. The backend embed endpoint and historical vectors remain compatible and intact. Resume replacement retains its existing vector invalidation behavior; no real resume was replaced in testing.

Profile and resume details stay out of the external generation payload. `untrustedResume` remains null, and candidate analysis is rendered locally beside jobs rather than included in Groq context. Existing explicit legacy profile extraction remains backend-compatible and is not invoked by the normal resume/profile workflow. Query text itself is sent to Groq only through an explicit Ask AI action; users can still put personal information into their own question. No live generation was exercised here.

## Eligibility decisions and personalization

Each extracted condition carries the exact employer clause, required/preferred/uncertain classification, source identifiers, corresponding confirmed candidate field and comparison outcome. The three job outcomes are:

- **Known eligibility conflict:** a mandatory, unambiguous comparison contradicts a known confirmed field.
- **Needs verification:** relevant facts, interpretation, grading scale, field equivalence, enrollment, institution, geography or specific availability dates remain uncertain; also used when no usable comparison exists.
- **No known eligibility conflicts:** the comparisons available in selected evidence establish no conflict or unresolved mandatory comparison. This never means guaranteed eligibility, complete qualification coverage or hiring probability.

Cohort years accept explicit alternatives and bounded inclusive ranges. Internship calendar dates alone are not graduation requirements. CGPA conflicts require an explicit employer scale identical to the candidate's confirmed scale; no percentage conversion or assumed ten-point scale is used. Alternative Bachelor/Master routes are preserved. Preferred degrees never become mandatory conflicts; equivalent credentials, related fields and cross-field alternatives such as degree OR professional experience remain uncertain when the route cannot safely be established. Explicit professional tenure cannot be filled by internship/project experience. A confirmed zero internship history conflicts with an explicit prior-internship requirement; positive months do not prove the required internship was completed. General availability does not establish the employer's specific date range. Location preferences are not work authorization, nationality or legal eligibility; explicit restrictions are surfaced for verification.

Missing skills are never confirmed mismatches. Profile skill overlap is self-confirmed evidence, separate from resume demonstrations and query relevance. No compatibility percentage is produced.

With personalization enabled through existing `useResume`, profile facts and optional saved resume text are read only for that owner. A saved profile can be used without a resume. If neither exists, the existing structured resume-not-found category remains actionable. If the new table is not activated or temporarily unavailable, ordinary search still works; resume-only personalization reports the profile state and leaves its facts unknown. The live table is intentionally not activated in this session.

Eligibility orders a bounded relevance shortlist of at most ten jobs: no-known-conflict, then needs-verification, then known-conflict, retaining RRF order inside each category. It does not remove mandatory search filters or hide conflicts. The requested top results include source-linked decisions; a separate expandable lower-ranked list identifies remaining shortlist roles and their original application URLs. Roles outside the bounded relevance shortlist are not exhaustively eligibility-reviewed. Source or confirmed-profile changes during mocked generation invalidate stale conclusions; source changes also discard generated output under the existing contract.

## Read-only before/after acceptance

[Evaluation data](./SESSION_06C_EVALUATION.json) records actual stored public source excerpts, citations, constraints, original application URLs and synthetic candidate decisions. All database sessions default to read-only; network fetch is forbidden. Cached MiniLM is used for query inference only, with no document embedding generation or resume reads. Baseline and changed implementations use the same stored corpus and limit ten.

| Query | Before | After | Explanation |
| --- | --- | --- | --- |
| Entry-level software engineering in India | QA Scientist; Trade Operations Engineer | 0 | Explicit software role family excludes both mismatches |
| Junior backend and full stack, 0–2 years | 0; Backend alone applied | 0; Backend OR Full Stack, minimum 0, maximum 2 applied | No current documents satisfy the full constraints; zero is valid |
| Software engineering internships in India | 9 | 6 | Explicit software family excludes ML/AI research roles |
| Entry-level QA and software testing in India | QA Scientist; Trade Operations Engineer | QA Scientist only | QA is a hard role constraint; scientific domain still requires individual review |

The six internship hits are Rubrik CPD, Rubrik UI, HackerRank Software Development Engineer Intern, Enterpret Backend Software Engineering Intern, CloudSEK SDE Frontend Intern and TrueFoundry Frontend Intern. The excluded ML/research internships remain discoverable through their appropriate role queries.

Synthetic facts for the source-backed eligibility exercise were 2026 graduation, Bachelor/Computer Science, CGPA 7.5/10, zero professional years, zero internship months, no onsite or internship availability, and Python/React skills. These are test facts, not the user's profile, and were never saved to the live database.

| Stored source | Synthetic outcome | Source-supported explanation |
| --- | --- | --- |
| Rubrik CPD and UI Winter Intern | Known conflict | 2027 graduates only, plus onsite/internship availability. “CGPA 8 and above” lacks a scale, so CGPA is verification, not a conflict. Circuital-branch equivalence remains unknown. |
| Schrödinger QA Scientist | No known conflicts in selected comparisons | Master's/scientific qualifications are preferred in the selected clause; no guaranteed academic suitability is claimed. |
| NK Securities Trade Operations Engineer | Needs verification | General experience evidence does not establish professional tenure type; no fabricated academic cohort or degree requirement. |
| Enterpret Backend Intern | Known conflict | Mandatory onsite work and at least one prior internship contradict the synthetic confirmed fields; institution/enrollment still need checking. |
| Enterpret Machine Learning Intern | Known conflict | Mandatory full-time onsite internship availability; project experience is not invented as professional tenure. |
| HackerRank Software Development Engineer Intern | Known conflict | “Please apply only” onsite/full-duration availability contradicts the synthetic fields; specific dates require verification. Former interns' cohort anecdotes are not graduation restrictions. |

## API and migration contract

- Search/Ask retain the existing request shape. Filters add `roleCategories` (unique array, one to eight supported categories; OR semantics) and `minExperienceYears` (0–40). Existing `roleCategory` and numeric maximum remain supported. Both role forms together are rejected. Returned intent preferences include all recognized roles, while strict intent is authoritative.
- Personalized jobs add `candidateEligibility`: status, label, requirements, conflicts, unknowns, confirmedSkillMatches and limitations. Each condition includes field, expected, candidateValue, classification, evidence, sourceIds, outcome and reason. Non-personalized jobs omit candidate decisions.
- Search adds `candidateSummary` describing opt-in state, profile availability, bounded ranking behavior, zero eligibility-hidden jobs and lower-ranked role metadata. Existing resumeSummary remains supported.
- Authenticated `GET /api/resumes/candidate` reads the owned profile; `POST` validates and replaces only that owner's confirmed fields. Client-supplied owner fields are rejected. Authenticated `POST /api/resumes/candidate/suggest` returns editable unconfirmed literal skills from that owner's saved resume and persists nothing. These routes use existing auth and resume request limits.
- `CANDIDATE_PROFILE_NOT_ACTIVATED` (503) explicitly reports a missing profile table; `CANDIDATE_PROFILE_UNAVAILABLE` (503) sanitizes other storage failures. No failed save is represented as successful.

The only migration is [20261203000000_candidate_profiles](../backend/prisma/migrations/20261203000000_candidate_profiles/migration.sql): additive table with owner PK/FK, object JSONB check and timestamp, bounded lock/statement timeouts and transactional creation. It was tested only in disposable PostgreSQL. **Live migration remains unapplied pending separate approval.** Do not run migrate reset or schema synchronization. Existing database history remains six migrations. No new indexes beyond the small table's primary key, services or packages are needed.

Prisma schema validation passed. Ordinary client regeneration encountered a locked Windows query-engine DLL even outside the sandbox. The original running application was not stopped. Generating the same schema into an ignored isolated cache directory succeeded. At an approved rollout, stop the backend before ordinary client regeneration, back up and validate the additive migration separately, then restart and verify profile endpoints. Query and evidence code does not rely on the new Prisma model at runtime; profile storage uses parameterized pg queries.

## Validation and resource measurements

- **235 backend tests passed:** all previous 214 retained, plus 21 cases covering role alternatives, QA/technology separation, explicit precedence, ranges, evidence quality, cohort/CGPA/degree/alternative/tenure rules, owner isolation, profile availability, personalized ranking and profile-change privacy. No old test was removed.
- **Nine frontend unit tests passed.** **39 mocked browser checks passed:** existing coverage retained except the intentionally removed legacy embedding action now asserts its absence; new checks cover profile suggestions/confirmation, visible OR-role/numeric constraints and cited candidate conflicts. Sixty-five intercepted requests, zero live provider calls and zero browser errors. Mobile overflow/accessibility and indexing polling cleanup still pass.
- Production frontend compilation passed: 50 modules, JS 202.26 kB (63.84 gzip), CSS 36.27 kB (8.05 gzip).
- [Disposable integration](./SESSION_06C_INTEGRATION.json): 20 mocked boards, partial 404, 38 indexed documents, 39 mock-generated chunks including one changed-source reindex, unchanged-refetch zero embedding work, stale exclusion, strict India retrieval, profile owner isolation/replacement/clearing, source-linked conflicts and preserved historical synthetic resume vector. Seven migrations were applied only inside a unique newly created database; the final fixture database is retained for inspection. No original database writes. Latest run: 624 ms ingestion, 8.282 seconds total. These are synthetic control-flow measurements, not real inference throughput.
- Read-only MiniLM retrieval evaluation peak OS process RSS: **191.08 MiB**, no indexing model workload in parallel. Query times after changes were **510 ms, 72 ms, 1,545 ms and 182 ms**, respectively. Baseline times were 1,053 ms, 36 ms, 312 ms and 252 ms. Each process's first eligible query can include model initialization; runs include local load/SQL variability and are not an isolated speed comparison or latency SLA. More source context adds bounded SQL/CPU work. Original indexing memory/throughput was not re-benchmarked because this session changes no embedding pipeline.
- Displayed clauses fell from 40 to 11 for QA and from 76 across nine internship hits to 63 across six hits. Different role coverage means these totals are descriptive, not a human-labeled precision score.

## Existing database preservation

Before/after counts and sorted whole-row hashes match for every public table, including resume content, historical vectors, chunks, manifests, user records and migration history. The candidate table was not created in the original database. No user profile or resume was modified.

| Table | Rows before / after | Matching row hash |
| --- | ---: | --- |
| jobs | 575 / 575 | ce8f61fbd5f95f3f9a8211e60b627a11 |
| job_document_chunks | 2,113 / 2,113 | 459e9df7e0805cf1e2ec7ee5fa509ffc |
| resumes | 3 / 3 | f61b5fa7ca665b8b962c3c93a0b0bd38 |
| users | 4 / 4 | 7b2b01025531a8c9b8b8c599f73f98c5 |
| _prisma_migrations | 6 / 6 | 0a4891f993f59a630d6efb89cb39f1c7 |
| rag_index_attempts, outreach_logs, schedules | 0 / 0 each | Empty before/after |

## Limitations and rollout

English deterministic rules cannot establish all credential equivalents, project depth, work authorization, university tiers, completed internships, specific availability dates or every experience wording. Ambiguous cases require verification. Qualification scanning is capped at 240 clauses per source, 128 current chunks per selected document, four displayed passages per job and a 16k-character context budget. Unsupported/spanning clauses can be omitted; absence is not eligibility proof. Ranking reviews only a bounded relevant shortlist and does not claim exhaustive global matching. The database's existing stored role metadata is not mass-backfilled; new title synonyms apply on future authorized ingestion, with conservative read-time checks where implemented. Job application pages remain the authority for current availability and full requirements.

No explicit live application restart or migration activation was performed. Candidate profile persistence awaits the separately approved additive migration; no private candidate or resume data left this machine. Existing MiniLM vectors and automatic-indexing orchestration remain unchanged. There is no new paid infrastructure, external embedding service, Redis dependency or frontend redesign.

## Exact files changed

- [schema.prisma](../backend/prisma/schema.prisma), [candidate profile migration](../backend/prisma/migrations/20261203000000_candidate_profiles/migration.sql).
- [app.js](../backend/src/app.js), [resumes.js](../backend/src/routes/resumes.js), [candidateProfile.js](../backend/src/services/candidateProfile.js).
- [queryIntent.js](../backend/src/services/queryIntent.js), [jobEligibility.js](../backend/src/services/jobEligibility.js), [jobDocument.js](../backend/src/utils/jobDocument.js).
- [hybrid.js](../backend/src/db/hybrid.js), [hybridRag.js](../backend/src/services/hybridRag.js), [qualificationEvidence.js](../backend/src/services/qualificationEvidence.js), [ragContext.js](../backend/src/services/ragContext.js), [candidateEligibility.js](../backend/src/services/candidateEligibility.js).
- [candidate.test.js](../backend/test/candidate.test.js), [candidate.integration.js](../backend/integration/candidate.integration.js), [candidate.evaluate.js](../backend/integration/candidate.evaluate.js).
- [AskWorkspace.jsx](../frontend/src/components/AskWorkspace.jsx), [ResumeWorkspace.jsx](../frontend/src/components/ResumeWorkspace.jsx), [CandidateProfile.jsx](../frontend/src/components/CandidateProfile.jsx), [browser.mjs](../frontend/test/browser.mjs).
- [README.md](../README.md), [RAG_ARCHITECTURE.md](./RAG_ARCHITECTURE.md), [this report](./SESSION_06C.md), [evaluation results](./SESSION_06C_EVALUATION.json), [integration results](./SESSION_06C_INTEGRATION.json).
