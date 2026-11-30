# Session 04E — Evidence-first generation

## Outcome

Started clean on `feature/ghostapply-v3-rag` at `d8c8d95`. Replaced model-authored qualification lists with selection of server-issued evidence IDs. No technology dictionary additions, provider/model changes, dependency changes, schema changes, data edits or reindexing.

**Two real provider responses passed selection validation. The internship answer also passed manual evidence review.** The second answer exposed conservative heading-recognition gaps, corrected offline after the two-request budget was exhausted. Historical live snapshots remain unchanged; no third call or retry occurred. This is evidence-selection RAG with deterministic factual rendering, not unrestricted generated prose.

## Root cause and offline replay

Session04C asked the model to reproduce employer facts and candidate skills, leading to unsupported candidate matches, preferred-to-required promotion and invented specialization. Session04D constrained prose but still asked the model to recreate skill lists within a closed vocabulary. Its source-supported GraphQL entry then invalidated the complete response unnecessarily.

Read Session04/04D documentation, parent04D evidence and the actual recorded response. Retained the sanitized04C fixture and added a sanitized04D response fixture. Both raw historical responses remain rejected under the new schema; they are not retrospectively declared successful. Correct GraphQL/gRPC and other unfamiliar source passages are represented by exact evidence records without dictionary changes. Tests also verify invented technologies cannot be submitted as model factual fields, and invented evidence IDs fail completely.

## Model contract

The model emits only:

```json
{
  "recommendations": [
    {
      "jobId": "supplied-job-id",
      "evidenceIds": ["J1-C1-E1", "J1-C2-E2"],
      "concernEvidenceIds": ["J1-C2-E2"]
    }
  ]
}
```

One to10 distinct jobs,1-12 evidence IDs per job,0-6 concern IDs, concerns a subset of that job's selected evidence. Unknown fields, prose, classification overrides, skill arrays, URLs, salary, percentages and suitability claims are not accepted model outputs. The entire content must parse as JSON, with no prose before/after it. No arbitrary model prose is repaired. Any invalid material selection rejects the complete AI result; no optional-invalid-field omission policy is currently implemented.

The installed SDK's response-format type exposes text/json_object. Retained existing JSON-object mode plus strict local validation; no unsupported structured-output parameters or dependency upgrade. Model remains `openai/gpt-oss-20b`,2048 output tokens,30-second timeout,maxRetries0,one request per ordinary Ask.

## Evidence and validation boundaries

Each server record retains evidenceId, parent jobId, sourceId/sourceIds, exact extractive text, required/preferred/unknown/responsibility classification, retrieval session, chunk ID, document hash and optional recognized-skill metadata. Identifiers are stable within the bounded retrieval snapshot. The model selects records; it cannot author their text, status or provenance.

- Validate every evidence ID against the active server Map, including job relationship, source relationship, session, chunk ID and document hash. Reject duplicates, invented IDs, cross-job selection and invalid concerns.
- Preserve existing real owner-scoped database reads and before/after-generation source freshness checks. On changed sources, discard the AI result and rebuild fallback summaries from only reverified remaining jobs. Resume-version changes also discard the answer and remove stale resume-based overlap.
- Application URLs still come from reverified database records, never model output. Existing HTTPS URL safety/rendering remains.
- Required/preferred status comes from the existing conservative clause classifier, using actual headings/explicit qualification language rather than recognized-technology presence. Mixed/negated or ambiguous clauses remain uncertain. Company descriptions are not promoted to requirements.
- Added coverage for keyword-in-company prose, Minimum Requirements headings and marked-up Required/good-to-have headings. Original source text and indexed vectors are unchanged. Recognized vocabulary remains useful only for normalization/ranking/local overlap; unfamiliar terms stay visible in their source clauses.
- Candidate overlap is computed locally from selected evidence. Query relevance and resume evidence have distinct basis labels. No resume means no resume-proficiency or missing-skill claim; no explicit query skills means no query-match claim. Missing means absent from selected resume evidence, and is limited to recognized mandatory skills, excluding conflicting preferred evidence and alternatives lists.
- No resume text, passages or extracted resume skill list is sent in the selection prompt. Local personalization still affects ranking and deterministic overlap. The compatibility envelope has untrustedResume:null.

Context remains bounded to16000 characters,10 jobs,2 chunks/job and40 exact clauses/chunk. Evidence omitted by these bounds is not claimed absent from the full employer document. The classifier is deliberately bounded; semantic completeness and legal eligibility are not proven.

## Useful fallback and frontend

Every ordinary search and Ask result includes `evidenceSummary` with origin=retrieval, per-job qualification records and deterministic query/resume overlap. No Groq request is needed for this summary. On provider failure or rejected generation, real job cards, required/preferred/other passages and original links remain available. Empty corpora make zero provider calls.

Accepted generation adds an AI selection with server-rendered answer text, selected source records, derived source citations and concern excerpts. Validation explicitly reports accepted/evidence_selection/modelProseAccepted=false. Frontend labels accepted AI selection separately from source-backed retrieval summaries, provider unavailable and generation rejected. Empty sections are hidden. Source/application links and existing interactions remain; no redesign.

## Offline validation

**196 tests passed,0 failed** (174 prior behavioral tests with required schema-fixture updates;22 new evidence-selection tests). No prior test file removed. The intentional closed-vocabulary employer-output assertion now tests that arbitrary model skill fields are rejected while the source clause remains available.

New tests cover historical04C/04D replay, GraphQL/gRPC/other unfamiliar terms, fabricated claims/IDs, preferred promotion, mixed/unknown clauses, heading recognition, per-job attribution, session/version mismatch, concern constraints, candidate evidence, local overlap, stable provenance, injection boundaries, provider-failure summaries, empty results, other-owner isolation and stale-summary removal. Retained tests cover one-call generation, invalid JSON, cooldown, authenticated HTTP guards and strict tenant/version behavior.

Final backend suite duration9323.198ms. Syntax77 JS files across backend/frontend utility scope;224 relative imports resolved. Prisma schema valid. Frontend production compilation37 modules passed in memory,with env-file loading/output writing disabled (JS161706B,CSS1536B,HTML607B). Final review repaired a local encoding regression in apostrophe/bullet patterns and added Unicode coverage. No schema migration required. Current commit is in the companion parent report.

## Actual live validation

Approved outbound access; existing provider/key/model; read-only PostgreSQL sessions; cached local embedding inference; useResume=false. Existing `createHybridRag().ask()` executed real retrieval, selection, local validation and source freshness checks. No fabricated auth session or browser token.

| Measurement | Internship query | React/TypeScript query |
|---|---:|---:|
| SDK attempts / HTTP responses | 1 / 1 | 1 / 1 |
| HTTP status / finish reason | 200 / stop | 200 / stop |
| Retrieved and selected jobs | 2 | 3 |
| Selected evidence / cited sources | 14 / 3 | 22 / 3 |
| Retrieval latency | 903ms | 1430ms |
| SDK generation latency | 2098ms | 2455ms |
| Entire Ask wall time | 3214ms | 4085ms |
| Prompt / completion tokens | 1779 / 1616 | 2622 / 1700 |
| Total tokens | 3395 | 4322 |
| Reasoning tokens (included in completion) | 1363 | 1416 |
| Selection validation | accepted | accepted |

**Total:2 generation requests,2 HTTP200 responses,0 retries,7717 tokens** (4401 prompt,3316 completion,including2779 reasoning). No new model-list request. Second request was made only after first passed structural validation and manual review. No rate limit/auth/transport error observed.

### Accepted internship answer and evidence

The server-rendered answer to the model's accepted selection was:

> AI selected 2 jobs from current retrieved evidence. Qualifications below quote each employer separately; candidate eligibility has not been established.

Distinct recommendations:

- Rubrik Software Engineer (CPD) - Winter Intern, job275e22a9-a748-4901-bd1e-87843fa25670, [original application](https://www.rubrik.com/company/careers/departments/job.8166537?gh_jid=8166537).
- Rubrik Software Engineer (UI) - Winter Intern, job9f2a9ab8-3b30-429d-9663-6e2e9809bc9e, [original application](https://www.rubrik.com/company/careers/departments/job.8413157?gh_jid=8413157).

Required criteria preserved separately per job: CGPA8+,2027 Circuital-branch graduates,and January-May2027 onsite availability in Bangalore, no remote option. Example IDs CPD J1-C1-E6/E7/E8 and UI J2-C1-E5/E6/E7, cited to J1-C1/J2-C1.

CPD J1-C1-E4 exactly retains “Bachelor’s or Master’s degree, preferably in Computer Science”; it is not an exclusive CS requirement. Its one-or-more-language proficiency clause remains uncertain rather than asserting every language mandatory. UI J2-C1-E2 exactly quotes JavaScript,TypeScript,React and **GraphQL** under preferred evidence. UI J2-C2-E5 preserves the CS-or-related degree-in-progress requirement. Source citations J1-C1,J2-C1,J2-C2 all identify current owned chunks. matchedSkills=[] and missingSkills=[].

Manual review compared every selected identifier,text and classification with the actual supplied records and original employer passages. No invented vacancy,salary,percentage,specialization or candidate guarantee observed. Source pages were not refetched to independently prove vacancies still accept applications today.

### Second result and classification caveat

Accepted selections: Okta Principal UI Software Engineer, Twilio Tech Lead /Sr. Principal Engineer (L6), Okta Staff Software Engineer. Citations J1-C1,J2-C1,J3-C2. Actual source clauses included senior experience thresholds and React/TypeScript expertise; no senior role was represented as an eligible fresher role. All five overlap entries were query_relevance, never resume_evidence; missingSkills remained empty.

Manual review verified source quotes/provenance and found a classification recall gap: Minimum Requirements: and *Required: headings left following clauses unknown in the live snapshot. Final parser recognizes these forms with regression coverage. This correction was tested **offline after live validation**; historical response/context snapshots were not rewritten and no third provider request was made. Do not claim full classification acceptance of that original second response or a live retest of the final heading fix. The accepted internship result already demonstrates the core live contract.

## Files changed

Added:

- `backend/src/services/evidenceSelection.js`: strict selection validation, deterministic rendering and local overlap.
- `backend/test/evidenceSelection.test.js`:22 focused tests.
- `backend/test/fixtures/groq-04d.json`: sanitized historical vocabulary-rejection fixture.
- `docs/SESSION_04E.md`: this report.

Modified:

- `backend/src/services/qualificationEvidence.js`: remove obsolete model-facing canonical skill aggregation; improve reliable heading recognition/mandatory cues.
- `backend/src/services/ragContext.js`: bounded, session-scoped evidence records and compact selection prompt; keep resume data local.
- `backend/src/services/ragGeneration.js`: validate selections and render facts server-side, retaining request limits/cooldown.
- `backend/src/services/hybridRag.js`: always-useful retrieval summaries and refreshed fallback after source/resume changes.
- `backend/test/hybrid.test.js`: revised wire-schema fixtures, same behavioral protections.
- `backend/test/qualifications.test.js`: revised contract assertions, retained17 test cases.
- `frontend/src/components/AskPanel.jsx`: compatible accepted-selection/fallback labels and always-available qualification sections.

## Preservation, health and remaining checks

All full-row fingerprints and counts unchanged before/after:

```text
jobs530; chunks/chunk vectors1875; resumes3; resume vectors1; legacy whole-job vectors270
jobs   700120615e5c43b4e3d6498f4f4e937d
chunks cc56fdba1340ac6ed15a26bd6b3552a1
resume f61b5fa7ca665b8b962c3c93a0b0bd38
```

The existing240-document knowledge base was queried, not fetched/reindexed. No private resume was transmitted or printed. No migrations, database modifications, dependency upgrades, vocabulary-only patch, push, merge or deployment.

Backend was unavailable during final health checks and was started with the normal dev command: health200 db=up/vector=ready. Existing frontend5173 returns200; API proxy correctly returns401 without authentication. The shared browser shows normal sign-in; no credentials/storage/JWTs extracted and no authenticated screenshots fabricated.

Owner manual check: sign in normally, open Search/AskAI, keep resume off. Search to inspect source-backed required/preferred/uncertain sections and links without provider usage. The two-call allowance is exhausted; do not click AskAI under this allowance. Authenticated accepted-selection presentation requires a separate explicit request budget or offline UI fixture. Verify loading/empty/rejected/provider-failure states and citation/application navigation. Compilation is not authenticated visual acceptance.

The commit skill is used for one local descriptive commit; obtain the exact hash from the parent evidence report or `git log -1 --oneline`. Working tree must be clean afterward. Temporary diagnostic scripts/ledgers remain ignored, outside the committed implementation.

**Session05:** the live evidence-selection generation blocker is resolved and UI work can proceed. Authenticated browser acceptance, classifier coverage beyond these bounded English rules and deployment verification remain open. This is not a claim of complete production acceptance or unlimited natural-language grounding.
