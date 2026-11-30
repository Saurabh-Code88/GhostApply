# Session04: Hybrid retrieval and grounded RAG generation

## Git and safety boundaries

Started clean on feature/ghostapply-v3-rag at `00a9260`. Completed in one local commit on that
same branch; obtain its exact hash with git log -1 --oneline. The preservation branch
archive/ghostapply-v2 remains cd0f2cb. No branches were merged/switched/pushed; no deployment.
No dependencies, models, vector dimensions, old migrations or live metadata were changed.
No new migration or index was created/applied. No historical data was deleted. No live Groq
request, model download, employer fetch, scraper or resume-content read occurred in live evaluation.

## Exact file inventory

Added:
- [backend/integration/hybrid.evaluate.js](../backend/integration/hybrid.evaluate.js)
- [backend/integration/hybrid.integration.js](../backend/integration/hybrid.integration.js)
- [backend/src/db/hybrid.js](../backend/src/db/hybrid.js)
- [backend/src/services/hybridRag.js](../backend/src/services/hybridRag.js)
- [backend/src/services/jobEligibility.js](../backend/src/services/jobEligibility.js)
- [backend/src/services/queryIntent.js](../backend/src/services/queryIntent.js)
- [backend/src/services/ragContext.js](../backend/src/services/ragContext.js)
- [backend/src/services/ragGeneration.js](../backend/src/services/ragGeneration.js)
- [backend/src/services/ragRanking.js](../backend/src/services/ragRanking.js)
- [backend/test/hybrid.test.js](../backend/test/hybrid.test.js)
- [docs/SESSION_04_DB_VERIFICATION.json](../docs/SESSION_04_DB_VERIFICATION.json)
- [docs/SESSION_04_RETRIEVAL.json](../docs/SESSION_04_RETRIEVAL.json)
- [frontend/src/components/AskPanel.jsx](../frontend/src/components/AskPanel.jsx)
- [docs/SESSION_04.md](../docs/SESSION_04.md)

Modified:
- [.env.example](../.env.example)
- [README.md](../README.md)
- [backend/.env.example](../backend/.env.example)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/db/rag.js](../backend/src/db/rag.js)
- [backend/src/routes/rag.js](../backend/src/routes/rag.js)
- [docs/RAG_ARCHITECTURE.md](../docs/RAG_ARCHITECTURE.md)
- [frontend/src/App.jsx](../frontend/src/App.jsx)
- [frontend/src/index.css](../frontend/src/index.css)

Removed: none. All122 existing regression tests and their files retained. No package manifest
or lockfile edits were needed. Added 35 focused offline tests in hybrid.test.js.

## Implemented architecture

```mermaid
flowchart TD
 UI[Existing React dashboard + new AskPanel] --> API[Authenticated /api/rag/search and /ask]
 API --> GATE[Owner rate limit + shared single-operation gate]
 GATE --> INTENT[Deterministic queryIntent]
 INTENT --> META[Owned/current parents + SQL metadata filters]
 META --> ELIG[Read-only conservative eligibility review]
 ELIG --> VECTOR[Cached MiniLM query / pgvector cosine]
 ELIG --> FTS[English PostgreSQL FTS / technology folding]
 VECTOR --> RRF[Unique-job RRF]
 FTS --> RRF
 RES[Optional owned resume literal skills] --> RRF
 RRF --> CONTEXT[Bounded untrusted context / source allowlist]
 CONTEXT --> GROQ[Explicit Ask only: lazy Groq, one request]
 GROQ --> VALIDATE[Strict JSON + citation/job/skill checks]
 VALIDATE --> CHECK[Recheck current ownership/source/resume version]
 CHECK --> RESULTS[Real jobs + verified links + answer or retrieval-only fallback]
```

Existing Greenhouse ingestion, incremental chunk publication and GET /api/rag/status are
preserved. db/rag.js now exports its existing ready/validChunk SQL predicates so indexing,
old retrieval and new search share exactly the same current-generation contract. No duplicate
business-orchestration framework, worker queue, LangChain/LangGraph or vector database was added.

## Query understanding and constraint rules

queryIntent.js accepts query<=800 characters, limit1-10(default5), filters object and explicit
useResume boolean(defaultfalse). Unknown fields, owner IDs, invalid enums/types/limits are400.
Explicit structured filters replace inferred values; null explicitly clears that inferred field.
An explicit experience selection also removes its inferred numeric cap unless maxExperienceYears
is supplied. Frontend displays effective constraints so inference is observable.

Hard inferred constraints:

- Fresher/entry-level/new graduate/graduate/no experience/minimal professional experience:
  entry_level plus maximum0 stated years. Junior: junior-or-entry with maximum2 stated years.
- A named role in those early-career questions is also strict. A junior ML job must not silently
  replace an unavailable junior backend job. Existing role metadata is used; this can conservatively
  miss mislabeled roles. Explicit role filters override the inferred role constraint.
- Internship is an employment constraint. Non-internship and negated internship phrases do not
  become positive intent; explicit no-internship/no-senior exclusions are enforced. Negated remote
  means remote=false. Known negated technology/geography terms are removed from positive vector/keyword intent; explicit negative India excludes unknown eligibility as well as India. Exclusion-only questions need positive search terms. Negated technology terms do not become positive keyword preferences;
  this does not ban every employer description mentioning that technology.
- India/remote-from-India requests require conservative geographic evidence. Generic remote
  does not imply Indian eligibility. Explicit countries/remote restrictions are not relaxed.
- At most/up to/maximum N years becomes a numeric constraint. Explicit company/location are exact
  metadata matches; fetchedWithinDays0-365 uses lastFetchedAt, not invented provider publication time.
  Today/last24hours currently means fetched within the last1 day, not an IST calendar-date filter.

Other named roles and technology skills are ranking preferences unless an explicit role filter
is selected. Skills are not silently treated as mandatory employer requirements. Structured
filters: roleCategory,experienceLevel,employmentType,locationEligibility,company,location,
remote,maxExperienceYears0-40,fetchedWithinDays0-365. Null clears an inferred field. Unknown
experience/geography is not promoted to a known suitable match. Results never silently relax
constraints or insert broader alternatives.

## Eligibility review and classifier audit

jobEligibility.js reviews current source text without writing any metadata. Senior/staff/
principal/architect/manager/director/lead titles override optimistic early-career interpretations.
Intern/new-graduate/junior title signals remain distinct. Numeric requirements are parsed from
supported experience statements; range lower bounds are minimum requirements. Required versus
preferred qualifiers attach to each clause, including mixed clauses in a single line. Preferred
years do not become mandatory tenure. Conflicting early-career titles and required years, or
ambiguous unparsed numeric-year requirements, are not accepted as suitable early-career evidence.
A generic bachelor's-degree requirement is not a graduate program.

This remains deterministic parsing, not complete legal/eligibility understanding. Unrecognized
wording can cause conservative false negatives; old metadata may also be incomplete. Maximum-year
constraints cannot establish candidate qualifications. The frontend says minimum STATED experience,
not inferred professional tenure or a hiring prediction. Resume dates are not turned into tenure.

Read-only measured review of240 live jobs found one experience-class disagreement:
Demo Engineering Developer was stored unknown but its supported year evidence reviews as senior
(minimum5). The underlying row was **not updated**. Existing211 senior/23 unknown/etc labels were
not bulk reclassified. Fixture tests cover required/preferred conflict, ambiguous years,
non-internship experience, senior titles, degree text and conservative remote India rules.
Recommend a separately reviewed source-labelled fixture expansion and dry-run backfill report
before authorizing ANY live metadata changes; no blanket backfill is recommended now.

## SQL keyword/vector retrieval and indexing decision

1. Read owned Greenhouse parents whose complete manifests, source/content fingerprints, model,
   profile and stale flags are current. Apply explicit company/location/role/employment/freshness
   predicates in SQL. Scope cap1000 current jobs; otherwise require narrower filters.
2. Apply remaining conservative experience/geographic constraints BEFORE either ranking query.
3. Pass only eligible parent IDs AND their expected document hashes into parameterized candidate
   SQL. Recheck ownership/source/current manifests, preventing a changed parent from slipping
   between eligibility review and ranking.
4. Vector ranking uses the existing local q8/mean/normalized384 MiniLM query embedding and
   pgvector cosine distance. No old whole-job or resume vector is rewritten/reused as a v3 chunk.
5. Keyword ranking uses English to_tsvector/websearch_to_tsquery. Normalize C++->cpp,C#->csharp,
   Node.js->nodejs,React.js->reactjs in document and query. PostgreSQL/Postgres aliases are query
   terms. Title weightA plus passage weightB; bounded positive terms combined with OR, ranked by
   ts_rank_cd. Fulltext vectors are materialized once per eligible passage per request rather
   than recomputed for matching/ranking. No source HTML is executed.
6. Return at most60 chunk candidates/method, at most2 per candidate job. Model failure/overlong
   embedding context permits labelled keyword_only degradation, with unavailable cosine=null.
   Database failures remain structured503, not fabricated empty successes.

No new GIN migration: correctness works against the already deployed schema. The representative
unindexed FTS plan and observed latency are recorded below. This is a measured prototype, not a
claim that a scan is optimal. Cross-table title weighting cannot simply be covered by a content
expression index. Benchmark the actual candidate plan on a quiet deployment-sized corpus before
choosing a persisted/expression content GIN plus title strategy. Current host load caused variable
latency; a migration/production latency decision needs that separate review. No ANN index was added.

## RRF, aggregation and evidence

For each method first collapse its ordered chunk list to unique jobs, retaining that job's best
position. Score(job)=1/(60+vectorJobRank)+1/(60+keywordJobRank). An absent method contributes0.
With explicit resume use, add0.25/(60+resumeSkillOverlapRank) for candidate jobs having positive
literal skill overlap. This third list never creates a new vacancy or relaxes constraints.
Ties use stable jobId ordering. The score is retrieval rank fusion, not probability/fit percentage.

Each job gets at most one contribution/method, so extra chunks do not accumulate votes.
Selected evidence is at most2 chunks/job, preferring literal technology overlap, relevant keyword
cues and responsibility/qualification sections over marketing/privacy/AI-branding cues. Missing
section labels do not exclude evidence. Source chunk IDs, current document/profile hashes,
original job URL and raw available cosine are retained. No similarity is synthesized for keyword-only hits.

## Resume personalization

Only when useResume=true, read that owner's unique resume (<=200000 characters) through a scoped
read. Missing resume returns404 with an instruction to turn off personalization or upload one.
Ordinary search never reads a resume. Existing legacy resume embeddings have uncertain truncated
input/provenance for this use, so they are not assumed compatible or overwritten.

Extract literal known technology names, plus at most2 bounded project/action or explicit
professional-experience statements<=280 characters each. Remove common email,URL,phone patterns;
exclude contact/header blocks by selecting only action/experience statements. No sensitive
attributes or tenure from dates is inferred. This is common-pattern redaction, not certified
PII anonymization; selected text can still contain context the owner should review. Personalization
is opt-in and the UI states that selected skills/projects are used. No full resume is embedded or
sent to Groq; no silent model-context truncation occurs. Skill overlap influences the third RRF
list; project/experience evidence augments the answer context. Absence from selected resume is
not proof of lacking a skill. Resume version is rechecked after generation; changed evidence
invalidates the generated answer and clears the personalized status.

## Actual prompt structure, output schema and citations

The exact system prompt is [GROUNDED_SYSTEM_PROMPT](../backend/src/services/ragContext.js).
Messages are one trusted system message plus one JSON DATA envelope:

- retrievalSession: server-created random identifier.
- question and effective constraints.
- untrustedJobs: at most10 metadata records with at most2 selected chunks each.
- each chunk: stable Jn-Cm sourceId, optional section and literal source text.
- optional untrustedResume: extracted skills/project statements and explicit uncertainty.

Total envelope<=16000 CHARACTERS, not a claim of an exact Groq tokenizer token count. Question
<=800 characters, output<=2048 tokens, response content<=14000 characters. Prompts/resume text
are not logged. Source instructions cannot change server-side authentication, SQL, schema,
allowlists or source links. This is defense in depth, not a proof that an LLM can never follow
injected text. All retrieved content remains data, never executable instructions.

All JSON fields required, no extras:

| Field | Nested contract |
|---|---|
| answer | nonempty string<=3000 |
| recommendations | <=10 unique {jobId,explanation<=600,sourceIds1-3} |
| matchedSkills | <=16 {canonical skill,sourceIds1-3}; literal source skill plus query/resume evidence |
| missingSkills | <=16 {canonical skill,sourceIds1-3}; employer evidence and explicit resume use; means not evidenced in selected resume |
| eligibilityConcerns | <=10 {jobId,text<=600,sourceIds1-3} |
| citations | <=20 distinct context source IDs |
| limitations | <=8 strings<=400; server adds citation-verification limitation |

A lazy existing Groq client makes **at most ONE request per ordinary Ask**, with existing
GROQ_MODEL_FAST/FAST_MODEL configuration, temperature0,JSON response format,2048 output tokens,
30-second timeout and SDK maxRetries0. The old profile-extraction content-retry helper is not
used for RAG. No new model ID was introduced. Reasoning fields are ignored; only validated
message.content is parsed. Truncated/empty/invalid JSON, unsupported nested recommendations,
unknown/cross-job source IDs, unsupported technology claims, URLs, numeric percentages, salary
currency claims and especially unsafe guarantees are rejected. Existing groqCooldownMs honors
provider Retry-After seconds/ms/date; there is no automatic retry or sleeping queue.

No results means deterministic abstention with **ZERO Groq calls**. Missing configuration or
active cooldown also means0 provider calls;429 or another provider failure makes at most1 and
returns real search results with an explicit generation status. Provider availability and live
answer quality were NOT tested because live calls are not authorized in this session.

Each source ID maps internally to the current retrieval session, actual job/chunk IDs and document
hash. Recheck every displayed source through owned/current SQL after retrieval and again after
external generation; source changes remove affected jobs and discard the AI answer. Resume version
changes also discard it. Display URLs come only from revalidated database records. A model-generated
URL is never trusted. Citation identity/version/ownership validation does **not** verify every
semantic statement in answer prose; the API/UI explicitly says so. Do not claim complete automated
fact checking, candidate eligibility or guaranteed prompt-injection prevention.

## Authenticated API contracts and resource controls

GET /api/rag/status is unchanged. POST /api/rag/search and POST /api/rag/ask accept:

```json
{"query":"React and TypeScript frontend engineering","filters":{"locationEligibility":"india"},"limit":5,"useResume":false}
```

Responses: intent/effective constraints; unique jobs with metadata/eligibility review/rrfScore,
available cosine or null and evidence; verified sources with retrievalSession; retrieval mode,
limits and candidate counts; resumeSummary; answer; generation status/reason and optional validated
output. /search never calls Groq. /ask returns real retrieval results even if generation fails.
Generation states include not_requested,not_needed,generated,unavailable,rate_limited,invalid_output,
source_changed. Empty results do not silently substitute broader jobs.

JWT/current-account authentication is reused. Frontend may not supply owner IDs. Express64KiB
body cap, query800 chars, six expensive requests/owner/minute, shared maximum ONE expensive RAG
operation/process with immediate503 RAG_BUSY instead of queueing, input/candidate/context/output
bounds, SQL8-second statements/1-second lock timeout in read-only transactions and Groq30-second
request timeout. Rate-limit/cooldown metadata is explicit; no secret/provider stack is logged.
Model inference is bounded by input size and concurrency but native ONNX cannot be forcibly
cancelled in-process. Limits are per process, not cluster-wide; multi-replica/global provider
quotas require a deployment-level policy. Source/DB failures remain visible safe503s.

## Frontend

Existing jobs dashboard/resume controls remain. Header Search / Ask AI opens a plain functional
panel: natural-language query,Search and explicit Ask buttons,resume toggle,experience/role/India
filters,effective constraints,unique jobs,evidence,source links,AI answer/citations,loading/errors,
empty/degraded/missing-model/missing-Groq/rate-limited states. React renders source text as text,
not HTML. New textarea/select/link colors have explicit readable contrast. No chat persistence,
autonomous agent or final visual redesign. No screenshot of the authenticated panel was captured:
the owner's browser session is unavailable to terminal tests, and no credentials/session were
created or bypassed for screenshots. Browser interaction remains a manual validation step.

## Live read-only baseline versus hybrid

Source: [complete actual retrieval evidence](SESSION_04_RETRIEVAL.json), compared with the parent
Session03 live report. All connections use default_transaction_read_only=on at localhost5433,
verified target ghostapply; fetch is forbidden and cached MiniLM is reused. Live resume content
is not read and Groq is blocked. Job/chunk fingerprints and record counts match before/after.

| Query | Dense distinct jobs | Dense experience-constraint violations (chunk hits) | Hybrid unique jobs | Hybrid constraint violations |
|---|---:|---:|---:|---:|
|Junior backend developer using Node.js and PostgreSQL.|5|5|0|0|
|Software engineering internships in India.|4|2|2|0|
|Entry-level Python developer.|5|5|0|0|
|React and TypeScript frontend engineering.|4|0|5|0|
|AI and machine learning engineer.|5|0|5|0|
|DevOps engineer with Docker and Kubernetes.|5|0|5|0|
|Graduate software engineering opportunities.|5|5|0|0|
|Backend roles requiring minimal professional experience.|5|5|0|0|

Dense violations count hits under the NEW deterministic constraint policy, not human relevance
labels; hybrid counts unique vacancies, so these denominators are different. Empty results are
intentional when strict current metadata/evidence provides no suitable jobs. No precision/recall
or human benchmark improvement is invented. Technical/role/evidence relevance still needs a
manually labelled dataset. Literal technology cues, titles, requirement text, geography, source
IDs/URLs, raw similarity and RRF scores are available for each actual result in the JSON.

Observed title/evidence examples, not claimed human relevance scores:

- Internship: two distinct Rubrik Winter Intern vacancies, compared with repeated UI chunks plus
  Principal/Solutions Architect results in dense top5. India constraints passed.
- React/TypeScript: five unique roles; Principal UI Software Engineer stays first. Several other
  roles remain senior/full-stack. No early-career constraint was requested in that query.
- AI/ML: Principal Machine Learning Engineer,Senior Machine Learning Engineer and other AI/ML
  titles replace the previous Browser/Android generic-AI first hit. Specific duties/evidence
  still need manual review; general company AI text can remain within a selected chunk.
- DevOps: cloud DevOps,Kubernetes SRE and infrastructure titles; this is technical evidence,
  not confirmed India eligibility unless that explicit filter is applied.
- Junior backend/entry-level Python/graduate/minimal-experience backend: no current eligible
  vacancies under the strict policy. Do not invent fresher opportunities to fill the list.

Final recorded read-only evaluation range: 95-4355 ms per query under current host load. Representative unindexed FTS execution: 1189.484 ms; this is not a controlled production performance benchmark.

Other3 live users returned0 chunks. Live stale sources were not manufactured or mutated;
isolated tests changed fixture descriptions/ownership scenarios and verified exclusion.
Current live corpus remained530 jobs,240 owned Greenhouse documents,1875 chunks,270 job vectors,
3 resumes and1 resume vector. No metadata/vector/schema writes occurred during evaluation.

## Validation evidence

- node --test test/*.test.js: **157 passed,0 failed,0 skipped** (7.085 seconds in final run): all122 previous cases plus35 new cases.
- node --check and relative import existence checks: **72 JavaScript files passed**. Dependency manifest/lockfile declarations agree; no install/upgrade.
- npx --no-install prisma validate: schema valid. No Prisma schema/client change or migration was needed for Session04.
- Frontend production compilation: **37 modules**, JS159983bytes,CSS1536bytes,HTML607bytes;7.73seconds. In-memory build with private env loading disabled.
- Local backend started successfully with the existing private configuration; /health returned200 with db=up/vector=ready, unauthenticated live /api/rag/search returned401 and existing frontend returned200. Authenticated owner browser interaction remains manual.
- Complete disposable database integration passed, including a real-SQL/context/citation flow with a MOCKED single provider response. No actual Groq call.
- Actual cached-only local inference/live corpus retrieval completed under database-enforced read-only sessions; all before/after fingerprints/counts matched.
- Live retrieval process peak RSS: 240.0 MB. This is not whole-system memory, a production ceiling or a cluster capacity test.


Isolated PostgreSQL16.13/pgvector integration used synthetic fixture jobs/unit vectors and
mocked auth/Groq responses, explicitly NOT claimed actual model quality. It covered real English
FTS/technology normalization,metadata-first constraints,vector reads,owner isolation,stale source
exclusion,resume scoping,authenticated HTTP,one complete retrieval/context/mock-generation/citation/
freshness flow and unsupported-citation fallback. [DB verification record](SESSION_04_DB_VERIFICATION.json).

Live retrieval evaluation used actual cached MiniLM query inference and existing vectors, not
mock scores. No live LLM call was made. Existing122 tests plus new35 cover parser/negation,
required/preferred/ambiguity,geography,RRF/dedup/evidence,resume/context bounds/injection data,
invalid JSON/citations/cross-session references,source/resume changes,missing providers,429 cooldown,
shared gate,API authentication/owner rate limits,SQL parameterization and no generation on empty
results. The legacy pg SSL-mode warning remains; TLS settings were not weakened.

## Environment and local validation

No new environment variable or dependency is required. Existing required names: DATABASE_URL,
JWT_SECRET; runtime PORT,FRONTEND_URL,TRUST_PROXY,NODE_ENV,DB_SSL_REJECT_UNAUTHORIZED. RAG cache/
profile names remain EMBEDDING_CACHE_DIR,DATA_DIR,RAG_CHUNK_TOKENS,RAG_OVERLAP_TOKENS,
RAG_EMBEDDING_BATCH_SIZE,RAG_EMBEDDING_CONCURRENCY,RAG_EMBEDDING_VERSION. Optional generation
uses GROQ_API_KEY and GROQ_MODEL_FAST. Search/status/dashboard need no Groq key. Local RAG ignores
hosted EMBEDDING_PROVIDER and always uses current cached MiniLM. No private env value was printed.

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
Push-Location backend
node --test test/*.test.js
npx --no-install prisma validate
# No new migration exists: do not run migrate/reset/db push for Session04.
# If the backend is not already running in its own terminal:
npm run dev
# Separate terminal, frontend directory (if not already serving5173): npm run dev
# Owner-run frontend compilation, writing normal local build output: npm run build
```

For a read-only repeated eight-query evaluation (cached model and existing local schema only):

```powershell
# Repository root; explicit actual owner:
node backend/integration/hybrid.evaluate.js --local-read-only u_1780430830695_1282yd
```

Disposable integration only; never point fixtures at the existing local DB:

```powershell
docker run --pull=never --rm -d --name ghostapply-s04-00a9260 --label ghostapply.validation=session04 -p 127.0.0.1:55441:5432 --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=ghostapply_s04 pgvector/pgvector:pg16
# Wait for this exact disposable DB to become ready:
docker exec ghostapply-s04-00a9260 pg_isready -U postgres -d ghostapply_s04
node backend/integration/hybrid.integration.js --disposable-session04
$labels = docker inspect --format '{{json .Config.Labels}}' ghostapply-s04-00a9260 | ConvertFrom-Json
if ($labels.'ghostapply.validation' -ne 'session04') { throw 'Refuse to stop unverified container' }
docker stop ghostapply-s04-00a9260
```

Manual authenticated search: sign in normally at http://localhost:5173,open Search / Ask AI,
run internship,React,AI/ML and a strict fresher query using **Search jobs**. Confirm effective
filters,unique vacancies,evidence/links and truthful empty cases. Do not copy JWTs into reports.
To verify via the existing Vite browser session without printing the token:

```javascript
{
 const {apiRequest}=await import('/src/api.js');
 const result=await apiRequest('/api/rag/search',{
  token:sessionStorage.getItem('ga_v3_token'),method:'POST',
  body:{query:'Software engineering internships in India.',limit:5,useResume:false}
 });
 console.log(result); // public job evidence/status only; never print headers/sessionStorage
}
```

## Separate bounded LIVE generation validation plan (NOT executed)

Requires separate owner authorization. With the existing configured Groq model and normal
owner login,approve **one Ask request only**,limit2,useResume=false,question about a known
retrievable technology such as React/TypeScript. Confirm current sources first with Search.
The code makes at most1 external generation request,2048 output tokens,30s timeout,no retries.
Review answer JSON,citations,explicit requirements,limitations and server source URLs against
original evidence. Verify the final context/source version check. Treat429/unavailable/invalid
output as a safe failure with real retrieval results; do not retry automatically or change model.
If reasoning consumes the output budget and causes length termination,record it and approve
any budget/model adjustment separately. Do not claim successful generation from mocked tests.
Resume-on live generation requires its own explicit decision after reviewing selected evidence
and redaction limits. No request from this plan was executed during implementation.

## Remaining limits and deployment blockers

- Groq configured-model availability,live JSON/reasoning behavior,latency and semantic answer quality
  remain unverified. Citation identity checks cannot prove every prose claim. Source injection
  defenses need adversarial model evaluation after authorization; no guaranteed immunity claimed.
- Authenticated owner browser operation/screenshot remains manual. Compilation and real HTTP/DB
  fixture tests passed; these are not a deployed end-to-end UI test.
- English deterministic intent/eligibility/skills are deliberately bounded and conservative.
  Unknown or unrecognized requirements may yield false negatives; role/location/experience
  metadata needs a larger source-labelled audit before any backfill. No broad alternatives are
  inserted when constraints fail. The current corpus still has no stored entry-level supply.
- Query latency varies under local load. FTS scan and repeated current-manifest/hash validation
  need deployment-sized profiling before larger corpora/GIN changes. The1000-parent cap and
  per-process gate are safeguards,not proof of multi-tenant throughput. Native inference cannot
  be hard-cancelled. Persist model cache and budget RAM beyond23MB weights; see measured RSS JSON.
- In-memory gate/rate limits/cooldown are per process. Multiple replicas need an edge/shared quota
  policy and aggregate memory budget. Existing indexing requires direct/session-affine PostgreSQL.
- Resume contact-pattern redaction is not exhaustive PII anonymization. Explicit user opt-in and
  selected evidence minimization are retained; no live private resume was used in evaluation.
- No production image build,network deployment,paid service,new source or final visual redesign
  was performed. Preserve the existing private backups and all historical records.

Recommended next scope: owner-approved one-request Groq smoke validation,manual evidence-labelled
retrieval review,then Session05 visual/UX work and deployment resource profiling. Address any
observed live generation/schema/prompt issue narrowly before claiming production readiness.
Do not add sources,agents,memory or speculative frameworks. Session04 stops after this report
and its local implementation commit.
