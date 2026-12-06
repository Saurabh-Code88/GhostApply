# Sprint 3 — Company Research and Application Preparation

## Checkpoint and safety

Branch: `feature/ghostapply-v4-agentic`. Sprint 2 checkpoint: `9f0c2e9` (`feat: implement automated eligibility-first match agent`). No push or production access. Sprint 3 remains uncommitted for review.

The approved Sprint 2 personal activation verified the designated container, database, loopback port and external volume, checked the retained backup, applied only the pending Match Agent migration, and exercised actual startup and matching. The 60 historical vacancies produced 60 matches. Existing pre-migration table fingerprints were unchanged. See [activation evidence](SPRINT_02_PERSONAL_ACTIVATION.json).

The explicitly approved Sprint 3 personal migration is now applied: personal v4 has eleven migrations and Research/Applications are enabled. The retained ten-migration backup was reverified before applying only migration eleven. The original v3 container was never stopped, recreated or modified. No live employer or paid LLM requests were made.

## Implemented workflow

Saved/current matches can be selected individually or in batches of up to eight. Research and Applications are separate workspaces, linked directly from Matches. These actions save the opportunity before starting work. Durable run IDs, committed per-job progress, cancellation, lease recovery, independent failures and active-only polling reuse PostgreSQL and the existing single backend process.

Research records contain source-stated company overview, products/services, industry, engineering work, explicitly documented technologies, published recruitment contacts and source timestamps. Job-specific responsibilities and qualification clauses remain separate. Missing facts stay unknown. A board slug is never treated as verified legal employer identity.

An optional official website must be explicitly confirmed by the user. The existing secure career-page transport enforces public HTTPS destinations, DNS validation and connection pinning, redirect checks, robots/access restrictions, request/time/byte budgets and private-network rejection. Research reads one supplied page; it does not crawl arbitrary links, bypass access restrictions or guess recruiter email addresses. Previous confirmed company sources can be reused for the same owned vacancy. Company facts cache for seven days; failed reads use a one-minute negative cache. Refresh is explicit.

Application packages contain all six editable documents: tailored resume, cover letter, outreach email, LinkedIn introduction, interview topics and suggested application-question responses. The original application URL remains separate from the hosted listing. Nothing sends messages or submits applications.

Tailoring prioritizes confirmed skills and exact resume project passages, retaining the original resume as the factual foundation. Users select/order projects by supplying verbatim passages. The original resume record is never changed. Unknown work authorization is not invented; academic projects do not become professional employment. Eligibility conflicts and uncertainties remain visible independently of editable drafts. Export reattaches conflict warnings when required.

## Persistence and execution architecture

The additive [migration](../backend/prisma/migrations/20261209000000_research_applications/migration.sql) introduces:

| Table | Purpose |
|---|---|
| `company_research` | Owner-scoped company cache and source facts |
| `job_research` | Immutable, fingerprinted job/company evidence snapshots |
| `preparation_runs` | Durable kind, options, state, lease, deadline and counters |
| `preparation_items` | Independent per-job progress and sanitized failures |
| `application_packages` | Input-versioned generated originals, current drafts, eligibility and review state |
| `application_package_edits` | Revision archive before user edits/reset |

One additive match identity index supports composite owner foreign keys. No existing data is rewritten. Owner/job, owner/research and owner/package relationships have composite foreign-key protection.

Runs transition `queued → running → succeeded | partial | failed | cancelled`. A global advisory lock bounds execution; owner-active uniqueness prevents duplicate active work. Each run has a six-minute deadline, a 120-second lease and at most three recovery claims. Retrieval is serial, with six requests/four MiB per company operation through the existing transport. Recovery uses a bounded lease wakeup, not permanent idle polling. Per-item persistence checks the active lease, owner, current job fingerprint and candidate context.

Identical request keys require equivalent options/job selections. Identical package inputs deduplicate by owner, job and input fingerprint. The fingerprint covers candidate context, algorithm, job, research, project ordering and instructions. Changed inputs produce another version. Existing edited packages are never replaced by regeneration; reset requires explicit confirmation and the current revision. Optimistic revision checks reject stale edits.

## API and implementation

Authenticated, local-gated endpoints under `/api/preparation`:

- `GET /shortlist`, `/research`, `/packages`, `/packages/:id`.
- `POST /runs` returns HTTP 202 with durable run ID; `GET /runs/latest`, `/runs/:id`; `POST /runs/:id/cancel`.
- `PATCH /packages/:id` saves bounded edits/review state with expected revision.
- `POST /packages/:id/reset` requires confirmation and expected revision.
- `GET /packages/:id/export?format=md|tex|html` downloads an escaped resume export.

Route authentication, owner scoping, bounded inputs and rate limits remain mandatory. The feature requires local Match Agent activation plus `PREPARATION_AGENT_ENABLED=true`; production activation remains prohibited.

Core modules: [research extraction](../backend/src/services/companyResearch.js), [draft grounding/export](../backend/src/services/applicationDrafts.js), [optional synthesis](../backend/src/services/preparationLlm.js), [coordinator](../backend/src/services/preparationAgent.js), [storage](../backend/src/db/preparation.js), [routes](../backend/src/routes/preparation.js), and [workspace](../frontend/src/components/PreparationWorkspace.jsx).

## LLM grounding and fallback

Default execution is deterministic and works without an API key. Optional Groq assistance is limited to two explicitly selected jobs per batch, bounded context and a 20-second cancellation deadline. A rate-limit response establishes a one-minute owner cooldown. Provider response bodies and secrets are not logged.

The model can select/reorder an exact bank of grounded sentence IDs; novel sentences, unknown IDs, missing sentences or extra fields are rejected. Research synthesis similarly arranges source-backed facts. This intentionally limits stylistic flexibility to prevent fabricated skills, tenure, achievements or company facts. Timeout, cancellation, missing key, invalid output and rate limiting retain deterministic functionality. Employer text is untrusted evidence, never executable instructions.

## Working examples

The synthetic positive control is a Bengaluru Backend Engineer requiring a bachelor degree, Python/SQL and no professional experience. Its confirmed synthetic profile supplies those facts. The actual cover-letter excerpt is:

> My confirmed professional experience is 0 years; academic projects and internships are separate.

The package reports compatibility with known requirements while asking the applicant to verify the current listing. The mocked original link is retained as fixture evidence, not advertised as a live vacancy.

Historical Drivetrain examples retain separate outcomes: Engineering Intern – Gen AI for FP&A Platform needs verification; Backend Engineer has a confirmed conflict because its minimum three professional years exceeds the confirmed zero. Preparing a draft does not remove either warning. Historical records are not claimed to be current openings.

## Validation and evidence

- Backend: **396 passed** using serialized test execution; includes **13 focused Sprint 3 tests**.
- Frontend: **15 passed**; production build passed (58 modules).
- Existing mocked browser regression: **40 checks passed**, no browser JavaScript errors.
- Prisma schema validation passed without database migration.
- Disposable integration: **nine groups passed**, producing four versioned packages (two compatible fixture opportunities, one historical uncertain opportunity and one historical conflict). Coverage includes additive preservation, mocked hunt/index/match, source-backed cache reuse even when a later request omits the website, idempotency, edit/reset safety, eligibility warnings, owner isolation, three export formats, cancellation/recovery and actual browser preparation workflow. See [latest report](SPRINT_03_INTEGRATION.json).

The historical resume and vacancies feed real local MiniLM indexing/matching in the disposable environment. Two synthetic compatible jobs provide positive controls; historical uncertain/conflicting jobs provide negative controls. No blanket re-embedding occurs. Package generation does not call the embedding pipeline.

The browser checks the new Matches → Research → Applications path, edit/review, original-versus-tailored comparison, download, original link attribution and mobile overflow. The preceding hunt/index/match stages execute through actual services with deterministic provider feeds; this session does not claim a newly replayed browser resume-upload/preferences/hunt sequence.

Failed evidence is retained: the first fixture run lacked explicitly confirmed SQL and correctly returned uncertainty; the disposable-only synthetic profile was corrected. A concurrent final validation attempt failed PostgreSQL readiness and one existing backend subprocess hit its unchanged ten-second deadline. Serialized backend rerun passed all 396 tests. A stricter screenshot harness initially expected the exact heading `run: succeeded`, while the UI includes the operation kind; correcting the selector and awaiting the HTTP 202 response fixed that test without changing its 30-second deadline. Final integration and browser workflow passed. No deadlines/assertions were weakened. Timestamped integration reports preserve successes and failures; private diagnostics remain ignored.

## Screenshots

![Company research](screenshots/sprint03/01-company-research.png)
![Application package](screenshots/sprint03/02-application-package.png)
![Editable draft and original comparison](screenshots/sprint03/03-edited-comparison.png)
![Mobile application workspace](screenshots/sprint03/04-mobile-applications.png)

## Preservation, backup and cleanup

[Read-only preservation evidence](SPRINT_03_PRESERVATION.json) compares original v3 table hashes and 20 index definitions to historical baselines, and personal v4 job identities/document hashes/application links/embedding bytes to Sprint 1. Personal historical job/vector SHA256 remains `cc4629f4661512221c93d9896b7dfef0ee60fb6b942ec428c8089d16aefbf583`.

The disposable restore/migration preserves all 19 existing tables and 43 existing indexes. Resource names use a unique `ghostapply-sprint03-<timestamp>` prefix and ownership labels. Each run records created/removed container, volume and network names in its report. Existing application containers, personal volume, v3 volume, Redis and reusable images are preserved. No image builds or global pruning.

Across six retained validation attempts, all **18 created resources were removed** (six containers, six volumes and six networks). The [final review](SPRINT_03_REVIEW.json) records the branch/checkpoint, 396 passing backend tests, nine passing integration groups, 40 browser checks, clean diff check, no staged files and no configured secret/private-file findings. Screenshots contain only the synthetic validation candidate.

The [pre-Sprint-3 backup verification](SPRINT_03_V4_IDENTITY_BACKUP.json) identifies only `ghostapply-v4-personal-postgres`, database `ghostapply_v4_personal`, owner `ghostapply_v4`, port 5434 and volume `ghostapply_v4_personal_data`. Backup SHA256 is `dcf893b7c20b8d65e14a9df0fd054e698131834803243eaf6314e78765fef68e`. The dump is private/ignored and was restored successfully into disposable resources. The user separately approved Sprint 3 activation. See [personal activation](SPRINT_03_PERSONAL_ACTIVATION.json). API research/preparation/export and actual browser Research/Applications smoke checks passed. Temporary browser-origin and preservation-harness mistakes were retained in ignored diagnostics; the migration was applied once. New research records and an explicitly saved match are expected smoke-test changes; existing jobs, resumes, profiles, history and embedding bytes remain unchanged.

## Personal startup

From the repository root, in PowerShell, existing personal Match Agent use remains:

```powershell
Set-Location .\backend
node src/scripts/localV4.mjs start --matches
```

After explicit personal Sprint 3 migration approval and backup verification, apply the one pending migration and start preparation:

```powershell
node src/scripts/localV4.mjs migrate --approve-preparation-migration
node src/scripts/localV4.mjs start --preparation
```

In another PowerShell terminal:

```powershell
Set-Location .\frontend
$env:VITE_API_URL='http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Use the existing local account at `http://127.0.0.1:5180`. Upload/review resume facts and preferences, run or reuse matches, save an opportunity, then Research/Prepare. Confirm a known official company URL if company-wide facts are needed. Review warnings and every draft before copying/exporting or opening the employer application page. No private account credentials belong in this report.

## Limitations and readiness

- Company discovery/identity verification is deliberately conservative: the owner attests the supplied official page; no automatic guessing or general web research crawl.
- Technology/contact extraction uses explicit contextual evidence and may leave legitimate facts unknown. Research is a source-stated summary, not an independent corporate due-diligence claim.
- Templates and constrained Groq arrangement prioritize factual safety over rich prose. Tone options do not promise materially different writing styles. User instructions remain review notes and cannot establish new candidate facts.
- Very long drafts fail bounded input checks (20,000 characters tailored resume, 8,000 other fields, 48,000 total); originals remain untouched.
- PDF requires browser Print → Save as PDF from escaped HTML. Markdown/LaTeX are complete editable exports; no server PDF compiler was added.
- Current package lists are bounded, not a full paginated document-management product. Research generation is on demand for saved/current matches, not all retrieved jobs.
- No live company fetch or actual Groq generation was needed for acceptance; network behavior reuses the existing transport and mocked failure coverage.
- Personal Research/Applications activation and browser smoke passed. **GO for personal local Sprint 3 use with human review.** Existing Hunt/Match remains enabled. Production remains **NO-GO** pending the preserved constrained-runtime health/release gate. No Sprint 4 work has begun.
