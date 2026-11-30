# Session 04D: Qualification evidence and generation contract

## Result and scope

Started clean on `feature/ghostapply-v3-rag` at `0830eab`. Implemented a conservative extractive generation contract without modifying retrieval ranking, models, vectors, database schema or records. The prior implementation remains in Git history. This session creates one local correction commit; obtain its hash with `git log -1 --oneline` or the companion parent validation report.

**Offline checks pass, but live acceptance remains blocked.** One authorized live generation returned HTTP 200 and improved qualification accuracy, but failed the unchanged canonical-vocabulary restriction by emitting GraphQL as a structured skill. No second request or retry was made. This is not reported as a successful accepted answer.

## Failure reproduced

Read the Session04 implementation/retrieval reports and parent Session04C diagnostic evidence. Added a sanitized fixture of the actual response/context, replacing database job/session identifiers with fixture identifiers. It contains public employer passages, no resume, tokens, credentials or owner identity.

The original question had no technology preferences and resume personalization was disabled. The response incorrectly filled matchedSkills with employer technologies. It also promoted UI good-to-have qualifications to requirements, described a preferred CS degree as mandatory and invented a CPD backend/system-design specialization not established by the supplied excerpts. Valid source identities did not establish prose entailment.

The recorded response still fails the revised validator. Missing new fields, non-extractive answer/recommendation prose, invalid candidate-skill evidence and shapes, and unsupported qualification assertions are not grandfathered into acceptance. The goal was not to make the recorded incorrect response pass.

## Revised response contract

All ten model fields are required, with no unknown fields:

| Field | Meaning and validation |
|---|---|
| answer | Exact server-supplied neutral introduction; no free-form factual synthesis |
| recommendations | Distinct supplied job IDs, exact source-clause explanation, same-job citations |
| requiredSkills | Canonical skill, jobId, classification=required, sourceIds; explicit mandatory evidence |
| preferredSkills | Same shape, classification=preferred; preferred/good-to-have evidence |
| mentionedSkills | Same shape, classification=unknown or responsibility; never promoted to mandatory |
| matchedSkills | Canonical skill, jobId, basis=query_relevance or resume_evidence, sourceIds; explicit basis required |
| missingSkills | Canonical skill, jobId, sourceIds; mandatory employer evidence absent from an explicitly selected resume |
| eligibilityConcerns | Same-job exact source excerpts, not model paraphrases or guarantees |
| citations | Unique source IDs from the current retrieval session |
| limitations | Empty from model; server adds fixed, honest limitations |

The server adds qualificationEvidence after successful validation: exact source clauses, parent job, classification and source IDs. These are used for factual qualification display, including degree/CGPA/experience/availability evidence. No model-generated education requirement is trusted. It is an explicitly documented extractive process; rejected responses are never silently repaired or labelled successful.

Query relevance is not demonstrated candidate proficiency. Empty query/resume skill lists require matchedSkills=[]; no resume requires missingSkills=[]. Missing means not evidenced in selected resume, never proven lack of proficiency. All original owner, freshness, source-session, salary/URL/percentage and no-guarantee checks remain.

## Classification and grounding

- Read actual text headings; stored section labels may cover several headings and do not independently establish mandatory status.
- Required/requirements/minimum eligibility headings establish mandatory context. Preferred, good-to-have, nice-to-have and bonus headings establish preferred context. Responsibilities are distinct. Company/about/benefits sections remain uncertain.
- Split semicolon/but/while and recognizable mixed required/preferred clauses; retain exact source substrings. Inline preference does not become mandatory. Mixed, negated or ambiguous status remains unknown.
- A preferred degree retains the original wording, including preferably and alternatives. Quoted degrees cannot be changed into exclusive educational requirements.
- Conflicting required/preferred classification for the same job/skill becomes unknown; contradictory model classifications are rejected. Same-job evidence is mandatory for every structured skill/concern.
- Classification is conservative and bounded (40 extractive clauses per chunk, clauses at most600 characters). Long clauses may be omitted, never silently truncated and represented as complete. Empty-clause chunks are excluded from generation context. No document preprocessing, backfill or embedding regeneration occurs.
- Exact neutral answer, exact recommendation/concern excerpts and deterministic qualification rendering prevent unsupported free-form educational/specialization claims. They restrict expressive synthesis deliberately; this is an extractive selection response, not unrestricted AI prose.
- This is not proof of every possible natural-language statement. Heading loss at chunk boundaries, complex modifiers, disjunctions and incomplete passages can leave uncertainty. Display original excerpts and source links for review. An alternative-language list must not be interpreted as requiring every language.
- Supported canonical technologies remain the existing bounded vocabulary. GraphQL, HTML/CSS and Scala can appear in exact excerpts, but are not newly added canonical skill entries. No vocabulary expansion was made to force a failed live response to pass.

## Prompt and frontend

The prompt explicitly separates employer requirements from candidate evidence, prohibits preferred-to-mandatory promotion and invented specialization, preserves per-job attribution, treats all retrieved text as untrusted and gives a valid no-personalization JSON example. Runtime context supplies allowed query/resume skill lists, exact clauses, classifications and a neutral answerText. The full serialized context remains bounded to16,000 characters. One generation request per Ask, 2,048 output tokens, existing model,30-second timeout and zero retries remain unchanged.

The existing AskPanel renders per-job required, preferred, responsibilities/mentioned and uncertain qualification sections using server facts. It distinguishes query relevance from selected-resume evidence, labels unevidenced requirements honestly, hides empty skill/concern sections and preserves evidence/application/citation links. No visual redesign.

## Exact file inventory

Added:

- `backend/src/services/qualificationEvidence.js`: conservative read-only clause classification and per-job canonical evidence aggregation.
- `backend/test/fixtures/groq-04c.json`: sanitized recorded public-job regression fixture.
- `backend/test/qualifications.test.js`:17 new focused tests.
- `docs/SESSION_04D.md`: implementation, validation and remaining limits.

Modified:

- `backend/src/services/ragContext.js`: annotated exact clauses, explicit skill bases, bounded context and revised prompt.
- `backend/src/services/ragGeneration.js`: strict revised schema, per-job classification and extractive validation.
- `backend/src/services/hybridRag.js`: deterministic source-backed qualification summaries after successful output/source validation.
- `backend/test/hybrid.test.js`: schema-dependent valid fixture updates only; all35 original behavior assertions retained.
- `frontend/src/components/AskPanel.jsx`: compatible qualification sections and honest query/resume labels.

No dependencies, migrations, models or configuration secrets changed. No files removed.

## Validation

Final offline suite: **174 tests,174 passed,0 failed**, including all157 original tests and17 new tests; final duration9100.4134ms. Covered recorded failure, no-skill/no-resume cases, query versus resume evidence, mandatory/preferred/good-to-have/bonus, mixed clauses, preferred degree, ambiguity, company text, May-as-month availability, unsupported canonical vocabulary, cross-job attribution, unsupported specialization, invalid/stale citations, injection boundaries and one-call invalid-output fallback. Existing ownership, empty-result zero-call, cooldown, source freshness and provider-failure tests remain green.

Syntax checks:75 JavaScript files across backend and frontend utility scope;220 relative imports resolved. Prisma schema valid. Frontend production compilation passed,37 modules, in-memory build with environment-file loading disabled and no build output. Git diff whitespace check passed.

### Actual live attempt

Question: “Which software engineering internships in India are available in my current job database? Explain the required and preferred qualifications separately, with citations.”

- One SDK generation attempt, one confirmed HTTP200 response, no retries; model unchanged `openai/gpt-oss-20b`.
- Two real Rubrik internship jobs; four current owned context sources. Retrieval900ms; SDK generation2715ms; finish_reason=stop.
- Usage:1942 prompt +1956 completion = **3898 total tokens**; completion includes1443 reasoning tokens.
- Returned matchedSkills=[] and missingSkills=[]. CPD explanation exactly preserved “Bachelor’s or Master’s degree, preferably in Computer Science”. UI explanation quoted the original proficiency clause and structured technologies were classified preferred.
- Original generated answer introduction: “Source-backed qualifications are listed separately for each job. Candidate eligibility has not been established.” This neutral introduction plus structured excerpts was generated but **not accepted**.
- Citations J1-C1 and J2-C1 are valid, current, owner-scoped. Application URLs resolve from database identities, not fabricated model URLs:
  - CPD job275e22a9-a748-4901-bd1e-87843fa25670: https://www.rubrik.com/company/careers/departments/job.8166537?gh_jid=8166537
  - UI job9f2a9ab8-3b30-429d-9663-6e2e9809bc9e: https://www.rubrik.com/company/careers/departments/job.8413157?gh_jid=8413157
- Exact failure: preferredSkills included GraphQL, which is not in the supported canonical vocabulary or fact.skills. Validation rejected it. Offline removal of that single entry makes other structural checks pass; this was diagnostic isolation only. The original returned API result remains invalid_output/retrieval-only. No replacement answer was accepted.
- Manual excerpt review found the prior degree/mandatory/UI-specialization overstatements were not repeated in this sample. No invented salary, vacancy, percentage or candidate guarantee observed. Original employer pages were not fetched to assert present vacancy availability.
- Per authorization, first failure stopped all further provider requests. Optional React request was not made. No live claim of query-versus-candidate presentation is made; that distinction passed offline fixtures only.
- Final company-context/month-name parser refinements were tested offline after the attempt; no additional live call was made against them.

### Preservation and browser

Read-only pool sessions. Before/after jobs530; chunks/vector rows1875; resumes3; resume vectors1; legacy job vectors270. Full-row fingerprints unchanged:

```text
jobs    700120615e5c43b4e3d6498f4f4e937d
chunks  cc56fdba1340ac6ed15a26bd6b3552a1
resumes f61b5fa7ca665b8b962c3c93a0b0bd38
```

The shared browser remained at the normal sign-in page. No JWT, browser storage or credentials were accessed; no authenticated screenshots claimed. Frontend HTTP200; backend was restarted after found unavailable and health verified separately in final checks.

Manual owner check: sign in at http://localhost:5173, open Search / Ask AI, keep resume off and use Search jobs to inspect evidence/application links. Qualification sections require a successfully accepted Ask response; do not consume new live quota without a new explicit allowance. Use mocked responses for further loading/failure-state checks. Do not claim authenticated visual acceptance from compilation.

## Remaining blocker and Session05

The original employer/candidate ambiguity and unsupported prose path have been narrowed with a strict extractive contract and tests. The configured model still violated a canonical-skill instruction on the single live attempt. Future work should improve constrained selection of supplied canonical skill entries, or deliberately review vocabulary coverage as a separate change, without weakening ownership, grounding or citation checks. A new authorized live attempt and normal authenticated UI acceptance are still required. **Session05 full RAG acceptance remains blocked; no successful accepted live answer is claimed.**

No migrations, database edits, reindexing, new fetching, private resume transmission, dependency upgrade, provider/model switch, push, merge or deployment. Stop after this correction, local commit and report.
