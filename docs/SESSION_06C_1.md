# Session 06C.1 — Eligibility correctness patch

Baseline: `583bc577811fd610bdb47bc8684501e9d6a8b227`, branch `feature/ghostapply-v3-rag`.

## Root cause and reproduction

Eligibility was calculated from selected qualification passages, then overwritten after `buildContext()` using only the evidence that fitted the shared 16,000-character generation context. Four qualification passages per job, display clause limits, ranking and the context shared across jobs could therefore remove a mandatory cohort requirement. Ask generation repeated this overwrite. Earlier synthetic checks compared isolated selected passages and did not exercise this crowded response path.

Read-only evaluation of the actual stored documents with a synthetic confirmed 2026 graduate reproduced the UI internship failure: broad searches returned Needs verification without its mandatory graduation check. The same broad baseline query already returned a CPD conflict; this particular synthetic profile did not exactly reproduce the reported authenticated CPD result. Both roles showed a conflict when isolated to Rubrik. A crowded-context regression run against baseline orchestration with the current pure extraction helpers did reproduce CPD incorrectly becoming Needs verification. That negative control failed the new expected-conflict assertion as intended.

After the patch, CPD and UI Winter Intern results both retain a cited mandatory 2027 graduation conflict in broad limit-five, broad limit-ten and Rubrik-only searches. The user's actual confirmed profile was neither read for evaluation nor modified. The machine-readable before/after results and current source references are in [the evaluation report](./SESSION_06C_1_VALIDATION.json).

## Implementation and API behavior

Eligibility scans the complete current owner-scoped employer description independently of semantic ranking, displayed qualification limits and generation context. Relevant clauses are matched literally to existing current passages from the same document and fingerprint. Mandatory academic cohort and CGPA clauses receive citation priority. No embeddings are regenerated.

Each shortlisted job retains at most eight eligibility citation passages in addition to four qualification passages. Citation verification accepts at most 120 references across ten jobs. Existing passage reads remain bounded to the first 128 passages per document. Requirements without a complete matching current passage, or beyond the citation budget, explicitly remain verification checks with a citation limitation; they cannot establish a conflict. Stale eligibility references invalidate the result using the existing owner/fingerprint checks.

Search responses add `eligibilityEvidence`; extra sources use `Jn-Rm` identifiers, while existing qualification sources retain `Jn-Cm`. Requirement checks expose `citationUnavailable`. Sources are accessible in the existing source panel. Candidate decisions survive context trimming and are rechecked after Ask source validation. Candidate facts and independent eligibility sources are not added to the Groq prompt. Non-personalized search does not load the profile.

Academic enrollment, degree, field of study, institution, geography, onsite availability, internship dates and duration are separate checks. Enrollment remains unknown because the existing profile has no confirmed enrollment field. Literal matching academic fields can be consistent; unconfirmed equivalences remain unknown. General internship availability is deduplicated separately from dates and duration. Equivalent checks share a normalized requirement/field/outcome key; distinct requirements remain separate.

The UI uses readable field names, Yes/No and comma-separated lists. Generic company history, funding, milestones and marketing are suppressed from primary qualification facts; original source passages remain accessible. There is no interface redesign or schema migration.

## Validation

- Backend: **244 passed**, including all 235 existing tests and nine new correctness tests.
- Frontend unit tests: **11 passed**, including all nine existing tests.
- Mocked browser checks: **40 passed**, including all 39 existing checks; 65 intercepted requests, zero browser errors and no live provider requests.
- Prisma schema validation and production frontend build passed. No schema/client-generation change was required.
- New regressions cover full-document cohort extraction beyond display limits, crowded-context search and mocked Ask, Rubrik cohorts, current citations, stale/foreign source rejection, owner isolation, non-personalized behavior, academic/geographic mappings, availability deduplication and marketing suppression.
- Disposable PostgreSQL integration passed using `ghostapply_s06c_1796144469540`. Twenty mocked boards and three fetches made 60 mocked requests with peak concurrency two. The fixture indexed 38 documents and generated 39 mock embedding chunks including one changed-source reindex; unchanged refetch generated none. Profile isolation, cohort/CGPA comparisons, stale evidence, historical synthetic resume vectors and automatic indexing compatibility passed. The disposable database was retained, not restored over the original.
- Disposable fixture ingestion: **475 ms**; total integration: **5,490 ms**. These use mocked board responses and embeddings.
- Read-only real-corpus retrieval with the cached local MiniLM query model took approximately **1,278 ms, 305 ms and 104 ms**, including citation checks; the first includes cached model initialization. Maximum process RSS was **196.05 MiB**. These are local synthetic-profile measurements, not production latency guarantees or document-indexing benchmarks.

No live Greenhouse requests, Groq requests, original-database writes or corpus embedding operations were performed.

## Database preservation and cleanup

Final read-only whole-row fingerprint comparisons matched the pre-patch baseline for every public table, including vector bytes embedded in row serialization:

| Table | Rows | Unchanged fingerprint |
|---|---:|---|
| jobs | 575 | ce8f61fbd5f95f3f9a8211e60b627a11 |
| job_document_chunks | 2,113 | 459e9df7e0805cf1e2ec7ee5fa509ffc |
| resumes | 3 | f61b5fa7ca665b8b962c3c93a0b0bd38 |
| candidate_profiles | 1 | 899429d11ab713237f1c365c59e8cba3 |
| users | 4 | 7b2b01025531a8c9b8b8c599f73f98c5 |
| _prisma_migrations | 7 | 49455054766bef26ba33f9546325f6af |

Outreach logs, schedules and retry attempts remained empty. Knowledge-base evaluation reported 285 indexed documents, 2,113 valid passages and zero pending/stale documents. No DDL, migration, historical deletion or profile mutation occurred.

The temporary isolated frontend on port 5184 was stopped and its port verified free. No temporary backend was started; user-managed servers and PostgreSQL were not terminated.

## Exact changed files

- [backend/src/db/hybrid.js](../backend/src/db/hybrid.js)
- [backend/src/services/candidateEligibility.js](../backend/src/services/candidateEligibility.js)
- [backend/src/services/hybridRag.js](../backend/src/services/hybridRag.js)
- [backend/src/services/qualificationEvidence.js](../backend/src/services/qualificationEvidence.js)
- [backend/integration/eligibilityCorrectness.evaluate.js](../backend/integration/eligibilityCorrectness.evaluate.js)
- [backend/test/eligibilityCorrectness.test.js](../backend/test/eligibilityCorrectness.test.js)
- [frontend/src/components/AskWorkspace.jsx](../frontend/src/components/AskWorkspace.jsx)
- [frontend/src/components/SourcePanel.jsx](../frontend/src/components/SourcePanel.jsx)
- [frontend/src/presentation.js](../frontend/src/presentation.js)
- [frontend/test/browser.mjs](../frontend/test/browser.mjs)
- [frontend/test/presentation.test.js](../frontend/test/presentation.test.js)
- [docs/SESSION_06C_1_VALIDATION.json](./SESSION_06C_1_VALIDATION.json)
- [docs/SESSION_06C_1.md](./SESSION_06C_1.md)

## Remaining limits

Requirement extraction remains conservative and deterministic; unsupported wording, enrollment, institution rules, credential equivalence and uncitable boundary-spanning clauses require human verification. Full-document scanning does not mean every requirement can be cited within the bounded passage budget. No guaranteed eligibility or compatibility percentages are claimed. Stored source evidence does not independently confirm that an employer vacancy remains open. Authenticated acceptance with the user's profile should be repeated after restarting their development servers to load this patch. No live generation was tested.

The exact local commit hash is provided in the delivery response; this report is included in that commit. No push or deployment was performed.
