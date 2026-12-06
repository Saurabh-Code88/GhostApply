<!-- Approved personal activation supersedes historical pending-approval notes below. -->
# Sprint 2 — Automated Match Agent

## Decision and checkpoint

**GO for personal local Match Agent use. Production remains NO-GO.** The requested approval was presented after a verified backup and successful disposable migration/replay. No Sprint 2 migration has been applied to the retained personal database at this checkpoint.

Sprint 1 checkpoint: `34e5fbe` — `feat: complete career discovery and bulk company onboarding`. The final Sprint 1 review script was rerun with an explicit exit-code check: exit 0, no private-file/value findings; all 22 targeted smoke tests passed and diff check exited 0. Sprint 2 remains uncommitted; nothing was pushed or merged. Branch: `feature/ghostapply-v4-agentic`.

The existing production health reliability blocker is preserved. No runtime optimization, image build, live employer fetch, paid API call, Research Agent, scheduler or application submission occurred in Sprint 2.

## Implemented features

- Persistent user-confirmed match preferences: target roles, primary/secondary technical skills, location/workplace/employment preferences, salary expectations, company/role exclusions and configurable weights. Existing graduation, degree, CGPA and professional/internship experience controls are reused.
- Existing resume suggestions remain editable and unsaved until confirmed. Match preferences do not replace the confirmed candidate profile. Primary/secondary skills require an explicit confirmation checkbox in the interface; preference locations do not establish citizenship or work authorization.
- Provider-neutral, eligibility-first deterministic matching over stored vacancies. It reuses existing classification, full-document qualification extraction, candidate eligibility checks, visibility predicates and MiniLM vectors. No rewrite of the retrieval engine.
- Separate eligibility status, score, evidence coverage and semantic readiness. Strong compatibility never includes a confirmed conflict, excluded preference, pending semantic score or unrelated target role.
- Durable PostgreSQL match runs/items, execution leases, recovery, cancellation, handoff receipts, unique versioned results and cached resume vectors. Existing jobs/application histories/embeddings are not repurposed as match storage.
- Automatic matching after successful/partial durable hunts, including previously interrupted handoffs. Index-completion events resume pending scores. Resume/profile/preferences changes enqueue rematching; users can manually rematch stored vacancies.
- Dedicated Matches workspace: ranked results, strong/compatible/verification/conflict/saved views, score components, skill overlap/missing requirements, original employer evidence, source attribution, original links, save/dismiss/review actions, execution progress and preferences.
- Infrastructure identity/backup verification and an explicit approval guard for the retained personal database migration.

## Database and execution architecture

[Migration](../backend/prisma/migrations/20261208000000_match_agent/migration.sql): `20261208000000_match_agent`, the tenth migration. It creates six tables and one additional unique index on existing job IDs/owners; it performs no historical-row rewrite or deletion.

| Table | Purpose |
|---|---|
| `candidate_match_preferences` | Owner-keyed confirmed preferences, revision and timestamp |
| `match_runs` | Owner, candidate context version/snapshot, algorithm, state, counts, execution lease, deadline and cancellation |
| `match_run_items` | Durable selected job/fingerprint and per-job pending/index-wait/done/failure progress |
| `job_matches` | Unique owner/job/context/job-fingerprint/algorithm result, score, explanations, readiness and review status |
| `match_resume_vectors` | One owner/resume-content/model/processing-version vector cache; existing resume/job embeddings untouched |
| `match_hunt_receipts` | Durable terminal-hunt handoff acknowledgments for crash recovery |

Composite foreign keys enforce owner consistency between matches/items and jobs, and between items/receipts and their runs/hunts. The additional `jobs(id, userid)` unique index supports these constraints; existing job identity constraints remain intact. Parameterized `pg` handles the coordinator and bounded transactions. Prisma models document the new tables; no new dependency is required.

Candidate context version hashes the confirmed profile, validated preferences, resume content hash, model/processing version and matching algorithm. The job-match fingerprint includes the existing RAG source fingerprint **plus structured provider metadata and original URLs**. A structured workplace change therefore invalidates matching even if RAG text is unchanged. Existing RAG document hashes, processing version and embeddings are not changed.

Completed current results are reused. A repeated run with unchanged inputs selects zero jobs; preference changes reuse the resume vector, while changed resume content generates one new cached vector. Historical match versions remain stored; current-list queries require current owner/context/job fingerprint/algorithm and trusted job visibility. Review status is retained within a result version; a changed candidate/job version creates a new reviewable result.

### State machine and event flow

`queued → running → succeeded / partial / failed / cancelled`, with `running → waiting_index → running` when current job embeddings are unavailable.

1. Durable hunt finishes; committed successful/partial observations remain independent of failed sources.
2. A bounded handoff enqueues current new/changed/unmatched jobs. A receipt is recorded only after successful enqueue (or a known no-resume skip). Startup/event recovery checks up to 20 recent unacknowledged completed hunts; no recurring scan is introduced.
3. One worker globally acquires a PostgreSQL advisory lock. Each run selects at most 500 jobs, reads keyset batches of 20, uses a 120-second lease and a 15-minute execution deadline. Additional unmatched jobs can be selected by a subsequent rematch.
4. Deterministic checks run from current owned employer evidence. Current vector readiness uses the **existing full RAG manifest verification**, not a guessed equivalence between adapter and RAG hashes.
5. Scores needing embeddings remain null/pending. Existing indexer completion notifications wake matching; no HTTP request needs to remain open.
6. Per-job commits fence the current lease, owner and job fingerprint. Progress reflects committed items. Cancellation and changed candidate contexts fence further writes. Interrupted leases can be reclaimed; one-shot lease/deadline wakeups are allowed, with no permanent idle polling.

Match event listeners are isolated from indexer failure reporting. Match failure does not roll back a successful hunt or completed index. New tables/index are local-only until production release acceptance is separately authorized.

## Matching and scoring

Algorithm: `match-v1-eligibility-first-1`.

Checks apply eligibility first, then role, experience, technical overlap, geography/workplace, semantic similarity and optional preferences. Employer clauses and user-confirmed facts establish requirements; the score never overrides confirmed mandatory conflicts.

| Component | Default weight | Evidence |
|---|---:|---|
| Role | 25% | Direct title/domain classification and saved target roles; incidental AI mentions do not make a QA internship an AI role |
| Skills | 30% | Literal required/preferred technical clauses and confirmed skills; missing confirmation is not proof of inability |
| Experience | 20% | Explicit employer minimum and confirmed professional years, excluding academic projects/internships |
| Semantic | 15% | Cosine similarity between one cached resume vector and existing current job-chunk centroid |
| Location/workplace/preferences | 10% | Structured/textual India evidence, explicit workplace type and saved location/employment preferences |

Weights are configurable via validated preferences and must total 100. Unknown components are null, unpenalized and excluded from the denominator; the UI shows known-weight coverage. No score is emitted until semantic indexing is ready. These are heuristics, not calibrated hiring probabilities.

Eligibility is one of:

- **Compatible with known requirements:** no supported mandatory conflict or unresolved detected requirement. It is not guaranteed eligibility.
- **Needs verification:** missing candidate/employer facts, uncertain numeric/academic/location evidence, unconfirmed required skills, equivalent/flexible experience routes or contradictory workplace evidence.
- **Confirmed conflict:** explicit mandatory evidence conflicts with confirmed candidate facts, including professional tenure, graduation cohort or comparable-scale academic requirements.

Strong compatibility requires score ≥75, compatible known requirements, meaningful target-role alignment, a completed semantic score and no explicit exclusion. Saved preferences can lower alignment without being mislabeled as legal/academic ineligibility. Salary is stored but unscored when comparable employer salary evidence is absent.

Full stored descriptions are scanned independently of semantic shortlist passages. Explanations retain literal employer text and current job/fingerprint attribution. User interfaces render source descriptions as text; employer content cannot execute instructions or change matching policy. Original links come from the owned stored vacancy, never generated text.

The first bounded resume window is token-checked against the existing model context; overlong resumes are truncated for semantic similarity only. Full saved resume/profile data remain available and unchanged. This v1 semantic summarization is intentionally simple and disclosed as a limitation.

## API contract and local gating

All endpoints require existing authentication and derive ownership from the verified token. Rate limit: 60 Match API requests/minute/owner, plus existing application limits. CORS intentionally permits PUT for the preferences endpoint.

| Endpoint | Behavior |
|---|---|
| `GET /api/matches/preferences` | Current owner preferences/revision |
| `PUT /api/matches/preferences` | Validate/save explicitly confirmed preferences and enqueue rematch when a resume exists |
| `POST /api/matches/runs` | Empty body, HTTP 202 durable owner-scoped run; no arbitrary owner/job override |
| `GET /api/matches/runs/latest` | Latest owner run/progress |
| `GET /api/matches/runs/:id` | Owned run only |
| `POST /api/matches/runs/:id/cancel` | Cancel owned active run |
| `GET /api/matches?category=…&page=…` | 25 current versioned matches/page, safe fixed categories |
| `PATCH /api/matches/:id` | `reviewStatus`: new/saved/dismissed/reviewed |

Activation requires both existing isolated-local multi-source activation and `MATCH_AGENT_ENABLED=true`. Production always gates the Match Agent off. Missing migration returns an explicit actionable error rather than silently changing schema. UI status polling occurs only during an active run, every five seconds; it ends when the run terminates.

## Historical practical acceptance

[Final integration report](./SPRINT_02_INTEGRATION.json). The dataset is the captured Sprint 1 snapshot, not fresh vacancy availability. It was restored from the private personal-v4 backup into a newly named disposable database; no live employer APIs were requested.

Synthetic profile: 2026 B.Tech CSE graduate, zero professional experience; JavaScript, TypeScript, React, Node.js, Express, Python, SQL, MongoDB and basic AI/RAG academic work. Skills/preferences are explicitly saved; no professional AI/production tenure or academic credentials were invented.

**60 real historical vacancies:** 28 confirmed conflicts, 32 needing verification, **zero strong/confirmed compatible opportunities**. This empty confirmed shortlist is retained honestly. The engine does not force a positive recommendation.

| Historical example | Score | Eligibility | Practical meaning |
|---|---:|---|---|
| Rubrik Software Engineer (UI) — Winter Intern | 88 | Confirmed conflict | Explicit “2027 graduates of Circuital branches only” conflicts with confirmed 2026; high skill/similarity score cannot override it |
| Hevo SDE I | 82 | Needs verification | Promising technical/role overlap; unresolved employer requirements remain visible |
| Hevo Associate SDE Intern | 82 | Needs verification | Internship relevance retained; no unsupported academic/availability confirmation |
| Hevo Associate SDE | 76 | Needs verification | Potential early-career fit; requires review |
| Drivetrain Software Engineer (Data Engineering) | 70 | Needs verification | Experience wording contains a preferred/flexible interpretation; no invented mandatory threshold |
| Drivetrain Gen AI Engineering Intern | 61 | Needs verification | Relevant AI internship title; unknown requirements are not converted to confirmed compatibility |

Senior/manager and explicit one-/two-year professional requirements are checked against confirmed zero tenure. Exact graduation-year and same-scale CGPA conflicts are separate tests. Generic worldwide remote does not establish India eligibility; structured hybrid remains hybrid. QA internships do not become AI-role matches from incidental descriptions.

The initial replay before the flexible-tenure correction reported 38 conflicts/22 verification cases. That evidence is retained in its timestamped report. The corrected final result is 28/32; explicit mandatory tenure/cohort/academic conflict tests remain intact. Flexible targets are verification checks, not fabricated mandatory thresholds.

A **separately labeled synthetic Greenhouse positive-control job** was added only inside the disposable environment. It verifies that a genuinely compatible zero-experience backend role can score about 90 and appear correctly. Screenshots after that addition show 61 records, including this fixture; it is **not a live opportunity** and is excluded from the 60-job historical counts above. The fixture was then genuinely changed and re-indexed to validate the full browser hunt handoff.

## Validation results

- **383 backend tests passed**, serialized, zero failures/skips: existing 370 plus 13 focused matching/scoring cases.
- **15 frontend tests passed**; final production build passed. Main JS 235.47 kB / 73.52 kB gzip; CSS 39.89 kB / 8.72 kB gzip. The match list scrolls independently and the detail panel does not stretch into an unnecessarily tall blank page.
- **40 existing mocked browser checks passed**, zero browser errors, zero live provider calls.
- **Eight new disposable Match Agent integration groups passed**. They cover additive migration/data preservation; actual MiniLM historical replay; idempotency; owner isolation/composite FKs; cancellation, lease recovery/global locking; post-hunt/index event execution; authenticated HTTP 202/filter boundaries; and the real browser workflow.
- Existing-job matching used **one resume embedding and zero job re-embeddings**. A second resume-content version generated exactly one additional resume embedding. Only the new synthetic fixture and its genuinely changed version generated job chunks (two total).
- No duplicate current match records on unchanged rematch; selected count was zero. Existing job ID/document/vector/application-history aggregate remained unchanged during the initial historical replay.
- Disposable migration preserved **all 13 pre-existing snapshot tables and all 32 pre-existing index definitions**. New schema was applied only in disposable databases.
- A negative personal migration-guard invocation refused without the explicit approval flag and made no schema change.
- Prisma schema validation passed against a synthetic nonconnecting URL. Final [change/privacy review](./SPRINT_02_REVIEW.json) passed, including ordinary `git diff --check`, private-value/path checks, unstaged state and cleanup checks. No acceptance assertion was relaxed to handle Windows line endings.
- Successful and failed development evidence remains retained. The first focused hybrid fixture conflicted with its own remote location text; it was corrected to a genuine hybrid location, retaining the assertion that hybrid is not remote. No acceptance deadlines were increased and no existing assertion was removed.

### Browser screenshots

- [Ranked Matches workspace](./screenshots/sprint02/01-ranked-matches.png)
- [Candidate preferences](./screenshots/sprint02/02-preferences.png)
- [Saved shortlist](./screenshots/sprint02/03-saved-shortlist.png)
- [Confirmed conflict and employer evidence](./screenshots/sprint02/04-conflict-evidence.png)
- [Mobile layout](./screenshots/sprint02/05-mobile-matches.png)
- [Automatic rematch after actual PDF replacement](./screenshots/sprint02/06-rematched-resume.png)
- [Browser-triggered mocked hunt](./screenshots/sprint02/07-browser-hunt.png)
- [Post-hunt automatically updated Matches](./screenshots/sprint02/08-post-hunt-matches.png)

Browser acceptance used normal form authentication against the restored disposable database, actual PDF upload, preference saving, a browser-triggered mocked provider hunt, indexing and automatic matching, ranked review, save actions and original link attribution. Desktop and 390-pixel mobile layouts passed overflow checks. No external application was submitted.

## Infrastructure safety, backup and preservation

The Sprint 1 Compose naming incident was reviewed. **Sprint 2 never recreated, stopped or modified the original v3 container.** No generic Compose command or project inference was used. The existing personal Compose project/name/port/volume assertions remain in place.

[Infrastructure helper](../backend/src/scripts/v4Infrastructure.mjs) verifies the exact configured loopback database/user, Compose project/service label, container identity, mounted volume and port before backup or personal migration. Required target:

| Field | Exact identity |
|---|---|
| Compose project | `ghostapply-v4-personal` |
| Container | `ghostapply-v4-personal-postgres` |
| Database / owner | `ghostapply_v4_personal` / `ghostapply_v4` |
| Published address | `127.0.0.1:5434` |
| External volume | `ghostapply_v4_personal_data` |

The explicitly designated external volume's historical creation label is not used to select any other resource. Its exact name/mount plus the connected database owner/name are checked. Disposable resources use unique `ghostapply-sprint02-<timestamp>` names, a unique database and ownership labels; cleanup rechecks the label before removing each created resource.

[Verified private backup report](./SPRINT_02_V4_IDENTITY_BACKUP.json): personal database at **nine migrations**, 1,018,609-byte custom-format archive, validated with `pg_restore --list`. SHA256:

`f2ca200071b119ba9e812b28d7fecf609093dce06c38fbe889a23d954b5b9c09`

The archive and credentials remain ignored/private under the backend cache; no dump/log/credential is part of the reviewed deliverable. A report-path error after the first successful backup was corrected; both private backups are retained, and the verified report identifies the reviewed one. No restore was performed into the personal database.

Final read-only [personal preservation check](./SPRINT_02_PERSONAL_PRESERVATION.json) matches the Sprint 1 live report's aggregate job-ID/document-hash/application-URL/chunk-embedding fingerprint exactly: `cc4629f4661512221c93d9896b7dfef0ee60fb6b942ec428c8089d16aefbf583`. All 60 jobs and 375 chunk vectors remain unchanged, and the database still has nine migrations. No missing historical resume/profile fingerprint is fabricated; no Sprint 2 writes were made to those personal records.

V3 preservation: all nine historical table fingerprints and 20 index definitions match the trustworthy baseline. Aggregate SHA256 remains:

`B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`

[Preservation report](./SPRINT_02_PRESERVATION.json). Existing v3 remains at seven migrations, 575 jobs, three resumes, one profile and 2,113 chunks. No v3 write or re-embedding occurred.

Every disposable run collected its report/logs and removed its own container, network and volume; the timestamped reports list exact created/removed names. Existing v3/v4/Redis resources and reusable images remain retained. Browser, Vite and disposable application workers were closed. No global pruning occurred.

## Personal local startup — approval gate

The personal database is backed up and ready for review, but **still unmigrated for Sprint 2 pending approval**. No approval is inferred from elapsed time or the existence of a CLI flag. The migration helper now refuses to apply the pending Match Agent migration unless explicitly authorized; it also checks infrastructure identity and the private backup fingerprint.

After the user approves the specified personal-v4 migration, use PowerShell:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
# Read-only identity check; does not touch v3.
node src/scripts/v4Infrastructure.mjs verify
# Only AFTER approval. Re-check/retain the private backup first.
node src/scripts/localV4.mjs migrate --approve-match-agent-migration
# Explicit isolated-local activation; refuses if match schema is absent.
node src/scripts/localV4.mjs start --matches
```

If the personal container is stopped, verify its existing identity before using the explicitly named project to start it; never issue a default-project Compose command. Retain the external volume/private configuration. The existing Sprint 1 database is already running; no restart/recreation is needed for this upgrade.

Frontend, second terminal:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
$env:VITE_API_URL = 'http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180
```

Open `http://127.0.0.1:5180`, create/access your own local account, upload a readable PDF in My Resume, confirm candidate facts, then open Matches → Candidate job preferences. Save only verified skills/facts. Run an enabled-source hunt or choose Rematch stored jobs; matching proceeds automatically and resumes as indexing finishes. Review uncertainty/conflicts and original employer links before applying. No LLM key is required.

Until approval, the existing Sprint 1 local workflow can still start without `--matches`; the Match Agent endpoint remains gated. Do not migrate the original v3 database or use production connections.

## Limitations and remaining blockers

- Personal v4 migration/activation requires the pending explicit user approval. Disposable acceptance is GO; personal Match Agent activation is not claimed complete while that gate remains outstanding.
- Zero strong matches in this captured sample is an honest outcome. Historical openings may no longer be available; no fresh job-availability claim is made.
- Matching is a transparent initial heuristic, not a calibrated hiring score. Numeric/academic equivalence, legal eligibility, unrecognized technical terms, enrollment/dates and flexible clauses can require human review.
- Semantic scoring uses a bounded resume prefix and existing chunk centroids. It does not create a new resume summarizer or re-embed all jobs. Skill aliases/taxonomy remain deliberately limited and deterministic.
- Salary preference is stored but unscored without comparable employer evidence. Per-vacancy LLM explanations are not implemented or required.
- Runs cap selection at 500 jobs and have bounded deadlines; manual rematch handles remaining jobs, terminal model failures or timeouts. A single process/advisory lock controls matching; no Redis/additional worker/scheduler exists.
- Review status belongs to a candidate/job result version. New relevant facts create a new reviewable result while preserving old records.
- No automated Research Agent, applications or vacancy closure. Original application URLs remain original evidence, not guaranteed currently accessible forms.
- Production remains **NO-GO** until the separately deferred health, constrained-resource and release acceptance gates pass. No production compatibility claim is inferred from these local results.

Stop after Sprint 2; no Sprint 3 or deployment is started automatically.

## Approved personal activation closure

The user explicitly approved the personal Sprint 2 migration and local activation. Exact container/project/volume/port/database identity and retained archive SHA256 were reverified. Only `20261208000000_match_agent` was applied, taking migration history from nine to ten. All twelve pre-existing data-table fingerprints (including jobs, resumes, candidate profiles, application histories and chunk embedding bytes) matched before migration, after migration and after smoke matching. Startup returned HTTP 200 and 60 matches completed successfully. `MATCH_AGENT_ENABLED=true` is saved in ignored personal configuration. The smoke application was closed after validation; no original v3 container/database operation occurred. [Activation evidence](./SPRINT_02_PERSONAL_ACTIVATION.json).
