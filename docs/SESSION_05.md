# Session 05 — Discovery and evidence workspace

## Result and scope

Redesigned the React frontend around Overview, Discover Jobs, Ask AI and My Resume. The Express APIs, authentication security, Greenhouse ingestion, embeddings, retrieval, Groq configuration and database schema are unchanged. No dependencies were added, removed or upgraded.

Starting state: clean `feature/ghostapply-v3-rag` at `ab3709d205b80c32ffb6e42289f463df2038b35b`. The completed local commit is identified in the delivery message and `git log -1`. No push, merge or deployment was performed.

Reviewed the Session 04, 04D and 04E implementation reports, existing frontend, and actual job/auth/resume/RAG route contracts before implementation. Backend provider boundaries and validated evidence-selection behavior are retained.

## Design and navigation

- Near-black background `#09090b`, dark surfaces, subtle borders and moderate radii. Indigo is reserved for primary actions, selection and references; restrained green/amber/red communicate status.
- Clean system sans-serif stack with Inter/Geist fallbacks. No external font requests, stock imagery, fabricated logos, charts or trends. Company marks use initials.
- Compact desktop sidebar supports collapse, active destinations and account sign-out. Mobile uses a native modal navigation drawer with explicit Tab cycling, Escape dismissal and focus restoration.
- Semantic main landmarks, skip link, labelled controls, visible focus and reduced-motion rules. No unsupported Settings destination.
- Overview distinguishes first discoveries today in IST, all saved jobs, companies with stored jobs, latest successful fetch and indexed documents. Missing counts are unavailable rather than invented zeros.
- Discover defaults to Fetched Today, retains a 20-job page limit and uses a desktop list/detail split. Mobile details have Back/Escape navigation with card focus restoration.
- Job dates distinguish first discovery, latest successful fetch and provider publication/update, where supplied. Fetch date is never presented as publication date. Original descriptions remain plain text.
- Filters apply explicitly, display active constraints and clear together. No requests on every keystroke; metadata requirements are never silently broadened.

## Evidence and privacy behavior

Ask AI is a dedicated question workspace, not a simulated persistent chatbot. Suggestions populate the question without submitting it. Search calls only `/api/rag/search`; Ask AI explicitly calls `/api/rag/ask`. Neither action automatically retries.

Accepted output is presented as AI-selected evidence with server-rendered wording. Required, preferred, responsibility and uncertain clauses remain distinct and attributed to individual jobs. Empty sections and standalone qualification headings are hidden; full original passages remain available. Unselected retrieved jobs retain their deterministic retrieval evidence. Duplicate jobs do not produce duplicate cards.

References use readable Source numbers. Selecting a reference opens, focuses and scrolls to its original passage. Application URLs are checked before rendering. Raw evidence IDs and JSON are not displayed as UI content. Stored references do not independently verify that a vacancy remains open.

Query relevance and locally supported resume skills are separate. Missing selected resume evidence is never described as proof of a missing skill. Eligibility labels are not guarantees and there are no manufactured match percentages.

Personalization defaults off. The current backend keeps resume evidence local during Ask AI and sends the question and public job passages to Groq. The UI states this accurately while warning that other explicitly invoked AI features can use selected resume evidence externally. No resume contents were used in this session's browser fixtures.

Resume UI uses only existing capabilities: metadata, PDF upload/replace (5 MB), extracted-character count returned after upload, and explicit local embedding. GET metadata does not report embedding readiness or extracted skills; the UI does not infer either. Replacing text clears the old vector. No ATS scores, inferred profiles or unsupported download/delete actions were introduced.

## Honest failure states and indexing lifecycle

The workspace distinguishes no eligible jobs, embedding-unavailable keyword retrieval, Groq unavailable, rate limit, rejected selection, changed sources, busy retrieval, missing resume and pending indexing. Retrieval cards and citations remain useful when generation fails. No automatic provider retry or background generation was added.

Fetch summaries use the existing server wrapper and actual new/updated/duplicate/invalid/company counts, including partial failures and rate limits. Fetching is a manual write action; it was intercepted in every browser test and never executed against the real backend.

Fetching does **not** index new documents. The authenticated status endpoint supplies available/indexed/pending/stale/chunk counts. The UI explains the operator indexing step and does not expose an indexing button or pretend that fetched jobs are immediately AI-searchable. When zero documents are indexed, Search/Ask are disabled and browsing remains available.

The existing operator lifecycle is:

```powershell
# Reference only; NOT executed during Session 05.
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
npm run rag:index -- '<your-user-id>' --dry-run
# This next command writes derived index data; run only when intentionally authorized.
npm run rag:index -- '<your-user-id>' --limit 100
```

Deployment still needs a deliberate bounded indexing lifecycle, owner scoping, failure monitoring and a writable/persistent local model cache. No new worker, unbounded endpoint or speculative schema was added here.

## Exact file inventory

Paths below are relative to the repository root.

Added:

- `docs/SESSION_05.md` — implementation, validation and limitations report.
- `frontend/src/components/AppShell.jsx` — desktop/mobile shell and account navigation.
- `frontend/src/components/Overview.jsx` — backend-derived overview and functional actions.
- `frontend/src/components/JobsWorkspace.jsx` — bounded discovery list, selection and responsive details.
- `frontend/src/components/JobCard.jsx` — compact, non-fabricated job metadata.
- `frontend/src/components/JobDetails.jsx` — original description, timestamps and application link.
- `frontend/src/components/JobFilters.jsx` — explicit, accessible query/metadata filters.
- `frontend/src/components/AskWorkspace.jsx` — dedicated retrieval/generation workspace and failure states.
- `frontend/src/components/QualificationEvidence.jsx` — per-job evidence, skills and concerns.
- `frontend/src/components/SourcePanel.jsx` — source passages and citation navigation.
- `frontend/src/components/ResumeWorkspace.jsx` — supported resume operations and privacy explanation.
- `frontend/src/components/KnowledgeBaseStatus.jsx` — real indexing coverage and readiness.
- `frontend/src/components/FetchSummary.jsx` — manual fetch control and real summary presentation.
- `frontend/src/components/ui.jsx` — shared icons, feedback, empty/loading states and primitives.
- `frontend/src/hooks.js` — abortable read resources and guarded explicit fetching.
- `frontend/src/presentation.js` — shared labels, dates, safe filters, deduplication and status formatting.
- `frontend/src/styles/theme.css` — palette, typography and shared controls.
- `frontend/src/styles/shell.css` — application shell, overview and knowledge-base styling.
- `frontend/src/styles/workspaces.css` — job discovery and evidence workspace styling.
- `frontend/src/styles/auth-resume.css` — authentication and resume styling.
- `frontend/src/styles/responsive.css` — responsive layouts and reduced motion.
- `frontend/test/presentation.test.js` — nine offline formatting/API-contract tests.
- `frontend/test/browser.mjs` — isolated mocked browser interaction and screenshot runner.
- `frontend/test/fixtures/internships.json` — recorded public Session 04E employer evidence; synthetic job IDs.
- `frontend/test/fixtures/engineering.json` — recorded public Session 04E employer evidence; synthetic job IDs.

Modified:

- `frontend/index.html` — accurate product title/description and theme color.
- `frontend/package.json` — unit/browser test scripts only; dependencies unchanged.
- `frontend/src/App.jsx` — focused workspace composition and navigation; existing JWT/session contract retained.
- `frontend/src/api.js` — optional Vite environment access also works in Node tests; API behavior unchanged.
- `frontend/src/components/AuthForm.jsx` — redesigned secure registration/sign-in, labels and password visibility.
- `frontend/src/index.css` — central style imports replacing obsolete panel styles.

Removed:

- `frontend/src/components/JobsPanel.jsx` — replaced by JobsWorkspace, JobFilters, JobCard and JobDetails; existing API functionality retained.
- `frontend/src/components/AskPanel.jsx` — replaced by AskWorkspace, QualificationEvidence and SourcePanel; existing validated response contract retained.
- `frontend/src/components/ResumePanel.jsx` — replaced by ResumeWorkspace; supported upload/embed operations retained.

No backend files, backend tests, lockfiles, environment files, deployment configuration or migrations changed. All 196 backend tests are retained.

## Validation results

| Check | Actual result |
|---|---|
| Existing backend offline suite | 196 passed, 0 failed |
| New frontend Node suite | 9 passed, 0 failed |
| Isolated Chromium fixture suite | 32 checks passed; 42 intercepted mock API requests; no uncaught browser errors |
| Backend/non-JSX syntax and relative imports | 79 syntax files and 265 imports passed |
| Additional frontend test-file syntax | Both test files passed `node --check` |
| Production Vite compilation | 49 modules, 2.36 seconds; no new dependencies |
| Generated JS | 195.57 kB / 61.79 kB gzip |
| Generated CSS | 36.27 kB / 8.05 kB gzip |
| Live provider calls | Zero |
| Real job-fetch/upload/embed requests | Zero |
| Local frontend | HTTP 200 at port 5173; shared normal browser displays sign-in |
| Backend at final HTTP probe | Not running at port 3001; proxied unauthenticated API request consequently returned 500 |

Browser coverage includes registration's generic response, password visibility, mocked normal-form login, sign-out, sidebar collapse, mobile navigation, today/all, search/metadata/clear filters, no requests on typing, fetch loading/partial failure/rate limit, suggestion non-submission, Search versus Ask endpoints, default-off and explicit resume toggle, citation opening/focus, accepted recorded evidence, all four generation fallback statuses, keyword degradation, strict empty results, busy/missing-resume errors, mocked PDF upload and explicit embedding, pending indexing and keyboard focus restoration.

Measured text contrast against the surface: primary 17.61:1, secondary 8.75:1, muted 6.05:1, accent 8.37:1. Primary-button text contrast is 6.29:1. These checks cover essential theme pairs, not a full automated accessibility certification. Browser tests verify visible keyboard focus, logical authentication tab order, native drawer Tab cycling/Escape/focus return, detail Escape/focus return and reduced-motion preference. No horizontal document overflow was found on tested discovery/details/Ask views at 390 px or Ask/resume/overview at 320 px.

Performance observations: no new component framework, font downloads, image requests, polling or automatic LLM calls. Job pages remain bounded at 20 and RAG results at five. Resource GETs are aborted on cleanup and stale job-list responses are guarded. React StrictMode can duplicate initial development GETs through its effect probe; this is bounded and not polling. Mutating fetch requests and RAG requests have explicit in-flight guards.

No Lighthouse, screen-reader, Safari, Firefox, deployed-network performance or authenticated real-owner end-to-end claim is made.

## Actual screenshots

Thirteen PNG screenshots and the browser validation JSON are saved outside Git in [Session 05 Screenshots](../../Session%2005%20Screenshots/). Authentication screenshots show the actual rendered signed-out frontend. Authenticated workspace screenshots use an isolated synthetic form login and mocked API responses, with a visible fixture banner; public employer evidence is replayed from Session 04E, not generated again.

| Screenshot | Content |
|---|---|
| `01-auth-desktop.png` | Actual signed-out layout, 1440 px |
| `02-auth-mobile.png` | Actual signed-out layout, 390 px |
| `03-overview-desktop.png` | Mocked counts/coverage, desktop |
| `04-discover-desktop.png` | Recorded public jobs in list/detail layout |
| `05-ask-empty-desktop.png` | Question workspace before submission |
| `06-ask-results-desktop.png` | Recorded accepted evidence, source-attributed qualifications |
| `07-provider-fallback-desktop.png` | Mocked failure with useful retrieval results |
| `08-resume-desktop.png` | Resume onboarding without private content |
| `09-discover-mobile.png` | Mobile jobs with explicit discovery-rate-limit state |
| `10-job-detail-mobile.png` | Dedicated mobile details |
| `11-ask-mobile.png` | Mobile question workspace with recorded evidence below |
| `12-navigation-mobile.png` | Modal navigation drawer |
| `13-empty-today-desktop.png` | Honest no-discoveries-today state |

The fixture runner blocks all nonlocal static requests, intercepts every auth/API request and rejects unexpected application paths. It never reads the user's browser storage, generates owner credentials or accesses the database. Its synthetic login token is only a test string accepted by the mock route.

## Preservation

Read-only database verification used a PostgreSQL connection with `default_transaction_read_only=on`. Final global counts matched the previous validation: 530 stored jobs, 1,875 chunks with 1,875 vectors, three resumes, 270 legacy job vectors and one resume vector. These are global historical counts; they are not substituted for owner-scoped Greenhouse dashboard totals.

Unchanged fingerprints:

```text
jobs:    700120615e5c43b4e3d6498f4f4e937d
chunks:  cc56fdba1340ac6ed15a26bd6b3552a1
resumes: f61b5fa7ca665b8b962c3c93a0b0bd38
```

No real job fetch, indexing, embedding regeneration, resume mutation, migration, AI call or provider/model change occurred.

## Reproduce locally

```powershell
$project = 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply'
Set-Location "$project\backend"
node --test test/*.test.js

Set-Location "$project\frontend"
npm test
# Optional: uses the already-present backend Playwright package and cached Chromium.
# No package or browser download is performed by this test.
npm run test:browser
npm run build
```

The final build in this session used Vite's programmatic `build({envFile:false})` so environment secrets were not loaded into the compilation. The normal documented build command honors the existing optional `VITE_API_URL`; its value must be a public API origin, never a secret.

For manual normal-session review, in two terminals:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
npm run dev
```

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
npm run dev
```

Open `http://localhost:5173`, sign in with your existing account, and check Overview, Fetched Today/All Jobs, filters, details/application links, My Resume metadata and Search citations. Search remains LLM-free; do not press Ask AI unless intentionally authorizing a provider request. Fetch Jobs, upload/replace and Prepare local embedding are real write actions outside the mock harness; do not invoke them merely for read-only inspection.

## Remaining limitations and Session 06

1. Real-owner browser review remains pending: the shared browser is signed out and the backend was stopped at the final probe. No authentication bypass was attempted. Existing backend behavior is covered offline; authenticated integration with this redesigned frontend still needs your normal session.
2. Job-list API has no dedicated company parameter; Discover uses the supported title/company/description text search and labels it accordingly. Ask's existing metadata filter supports Company explicitly. A dedicated Discover company filter requires a deliberate backend contract extension.
3. Resume GET exposes only metadata, not extracted content or persisted embedding readiness. The UI reports what is known and confirms readiness only after an explicit successful embed response.
4. Browser tests currently reuse an existing extraneous Playwright installation and cached browser. Unit tests/build work with declared frontend dependencies; portable CI browser tooling needs deliberate provisioning in Session 06. Nothing was installed here.
5. The separate bounded operator indexing step is the main deployment lifecycle gap. Define triggering, owner scope, cache persistence, concurrency limits and observable retries before production rollout.
6. Recommended Session 06: normal-owner acceptance testing; production API origin/CORS/auth cookie-or-token handling review; bounded indexing orchestration and readiness monitoring; deployment health/cache/resource checks; reproducible browser CI. Keep model choices, scoring and retrieval architecture stable unless evidence identifies a defect.

Stop point: frontend redesign implemented and validated offline; no deployment or additional features undertaken.
