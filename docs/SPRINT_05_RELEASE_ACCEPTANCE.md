# Sprint 5 — Release Acceptance

## Current checkpoint and decisions

Sprint 4 activation and technical smoke passed; local checkpoint **`9f07ae6`** (`feat: complete durable agent orchestration and application tracking`). No push. Branch remains `feature/ghostapply-v4-agentic`.

The approved migration `20261210000000_tracker_orchestration` was the only pending migration applied to personal v4. Container `ghostapply-v4-personal-postgres`, database `ghostapply_v4_personal`, owner `ghostapply_v4`, loopback port **5434**, external volume `ghostapply_v4_personal_data` and retained pre-migration backup were reverified. All **24 preexisting table fingerprints**, including jobs, resumes, application packages, matches, historical application evidence and embedding bytes, remained unchanged. See [activation evidence](SPRINT_04_PERSONAL_ACTIVATION.json). Personal v4 now has twelve migrations.

Docker Desktop was initially stopped; the first identity check failed before database writes. Docker Desktop was started, and existing resources were reused. No original-v3 container/database was modified, stopped or recreated. No infrastructure pruning or new disposable resources were needed for activation.

**GO: complete local application startup and real-user onboarding.**

**PENDING: personal product acceptance with the user's actual resume/profile and approved live hunt.** Existing synthetic fixtures were used only for technical smoke and previous isolated validation, not as personal acceptance evidence.

**NO-GO: production deployment.** Production activation, migration rehearsal, two strict resource/health passes, final security validation and deployment approval remain outstanding. The prior CPU-related health blocker is preserved. No Sprint 5 runtime build or remediation iteration has occurred.

## Application is running

- Frontend: **http://127.0.0.1:5180/** — HTTP 200; actual sign-in/registration page opened in the integrated browser.
- Backend: **http://127.0.0.1:3002**.
- Health: **http://127.0.0.1:3002/health** — database `up`, vector `ready`.
- Hunt, incremental Index, Match, Research, Application Preparation, Tracker and Workflow Agent enabled locally.
- **Recurring schedules disabled.** No live hunt, external schedule, application submission or recruiter outreach started.

Backend/frontend were launched as persistent hidden processes with ignored private logs under the backend cache. They were deliberately left running for the user. Do not run duplicate startup commands while these ports are occupied. Docker Desktop must remain running.

### Exact Windows PowerShell commands for future startup

The personal database already exists and is migrated. Do not run Compose recreation or additional migrations for ordinary startup. In a new PowerShell terminal:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\backend'
node src/scripts/v4Infrastructure.mjs verify --sprint04
node src/scripts/localV4.mjs start --workflow
```

In another PowerShell terminal:

```powershell
Set-Location 'C:\Users\SAURABH PRAMANIK\Desktop\My Projects\ghostapplyV2\ghostapply\frontend'
$env:VITE_API_URL='http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Read-only availability checks:

```powershell
Invoke-RestMethod 'http://127.0.0.1:3002/health'
(Invoke-WebRequest 'http://127.0.0.1:5180/' -UseBasicParsing).StatusCode
```

Credentials and private database configuration remain in ignored local files. No credentials or real resumes belong in this report or Git.

## Real-user onboarding guide and acceptance checklist

1. Open the frontend. **Create an account** for actual personal use, or sign in to your own existing account. Keep credentials private. Do not use the synthetic validation identity/profile as personal evidence.
2. Open **My Resume** and upload your actual readable PDF, up to 5 MB. Confirm the extracted text is correct. Scanned/image-only PDFs may require a text-based export.
3. Review and confirm candidate facts: education, graduation year, professional experience, academic facts and skills. Correct inferred details; leave unstated facts unknown.
4. Open **Matches** and configure target roles, confirmed primary/secondary skills, experience, locations, workplace/employment preferences and exclusions. Save your choices.
5. Open **Discover Jobs → Company Watchlist**. Use the starter catalog or supported career URLs to add companies. Catalog inclusion is historical verification, not proof of current hiring or personal eligibility. Validate the intended sources in bounded batches.
6. In **Daily review**, save automation preferences, select a small initial source batch and keep recurring execution disabled. Automatic research/preparation are optional; only compatible, fully scored matches above the threshold qualify. Company-wide facts require a previously confirmed official website; otherwise unknowns remain visible.
7. **Stop here and explicitly approve one bounded personal live hunt.** Tell the assistant that onboarding is complete and identify the selected company count/desired batch. Do not share your password or raw resume in chat.
8. After approval, run the manual workflow and inspect **Matches → Research → Applications**. Confirm uncertain requirements and check original employer evidence. Zero confirmed opportunities is an acceptable outcome.
9. Review each draft individually. Open the original employer page and submit manually if you choose. Update **Tracker** explicitly after submitting, and add interview/follow-up dates. Opening a link never marks Applied.

| Personal acceptance item | State |
|---|---|
| Application and database available | Passed |
| Registration/sign-in interface accessible | Passed; actual user account action pending |
| Real PDF upload and extraction | Pending user |
| Actual confirmed profile and preferences | Pending user |
| Starter catalog import/source selection | Pending user |
| Live-hunt approval | Pending user |
| Complete real personal workflow and representative manual review | Pending approval/onboarding |
| Personal usability fixes, if evidenced | Pending real journey |

## Actual personal workflow results

**Not run.** No personal discovery/match/research/package counts or execution times are claimed. After onboarding and explicit approval, record companies checked/successful/failed, live vacancies, relevant India opportunities, compatible/uncertain/conflicting matches, research records, packages, elapsed time and representative original links. Never relax eligibility to improve counts.

Previous [Sprint 4 validation](SPRINT_04_INTEGRATION.json) used historical data and deterministic feeds with real MiniLM. Its results are technical regression evidence, not the user's personal shortlist. Baseline regression evidence remains 407 backend tests, 15 frontend tests, 40 mocked browser checks and eleven integration groups; these have not been represented as a new Sprint 5 consolidated run.

## Phase 5B status and release gates

The task is paused at the real-user onboarding/live-hunt approval boundary. Independent production acceptance has not been claimed complete.

| Required release evidence | Status |
|---|---|
| Explicit fail-closed production activation configuration | Pending audit/implementation; existing local-only guards retained |
| Disposable deployed-v3 → complete-v4 migration and backup/restore rehearsal | Pending Sprint 5 rehearsal |
| One integrated runtime candidate build | Not built |
| Two reproducible strict 512 MiB / 0.1 CPU / no-swap passes | Not run |
| Current memory, throttling, event-loop, DB, workflow and health measurements | Not measured |
| Focused remediation, if required | None used; maximum one iteration authorized |
| Final complete security/regression/browser validation | Pending |
| External scheduled trigger deployment | Not enabled; preparation below |
| Production migration/deployment approval | Not granted |

Retain [prior strict health evidence](SESSION_01B2_FINAL_ACCEPTANCE.json) and all failures. Keep original health assertions/deadlines. If two strict passes cannot be obtained within the one-remediation limit, report production NO-GO and practical alternatives; no prolonged optimization loop or paid change without approval.

## Scheduler preparation

The existing owner-scoped trigger capability stores only a token digest, supports rotation, accepts no owner/budget overrides, requires explicit schedule consent, admits only due work and coalesces downtime. PostgreSQL trigger-key uniqueness and a global active-run guard prevent duplicate executions. Final production review must additionally validate replay behavior, HTTPS/proxy handling, secret storage and the final production gate.

No GitHub Actions schedule or production trigger was deployed. A future free scheduled workflow must use repository secrets and HTTPS, suppress tokens in logs, keep an empty trigger body and honor the application's due-time/idempotency checks. Sleeping services and external scheduling cannot guarantee exact times. Recurrence requires a separate explicit user decision.

## Deployment runbook — gated outline, not authorization

Before issuing final executable production commands, inspect the actual deployment configuration and complete Phase 5B. Required order:

1. Review a clean checkpoint/release diff and private-artifact scan; obtain push/release approval. Preserve the v3 tag and release history.
2. Verify the actual production database identity read-only, take and verify its backup under explicit authorization; rehearse restoration in disposable resources first.
3. Record pending migrations/checksums and preservation baselines. Obtain separate production migration approval before applying anything.
4. Deploy only the accepted integrated runtime with audited fail-closed activation, existing authentication/registration rules, TLS database configuration, request limits and model assets. Obtain deployment approval first.
5. Deploy the reviewed frontend with its exact backend origin; verify CORS, authentication, health, ownership, citations and original links.
6. Run one explicitly approved bounded production hunt and compare real indexing/matching/package results and preservation evidence.
7. Activate an external schedule only after secure trigger/replay/idempotency testing and explicit owner consent. Keep outreach/submission entirely manual.
8. Roll back activation flags/runtime to the known release if checks fail. Additive tables and historical records should remain; restoring a backup can lose newer writes and needs a separately reviewed recovery plan. Never blindly run destructive down-migrations.

No production credentials, commands against Neon/Render, migration, deployment, push or merge have been executed. Exact production commands will be finalized from inspected configuration after the current onboarding boundary is resolved.
