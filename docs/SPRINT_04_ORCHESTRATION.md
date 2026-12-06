# Sprint 4 — Tracker, Scheduler and Agent Orchestration

## Checkpoint and activation boundary

Branch: `feature/ghostapply-v4-agentic`. Sprint 3 was activated under explicit user approval and committed as **`cd94b6a`**, `feat: implement company research and application preparation agents`. No push. [Sprint 3 activation evidence](SPRINT_03_PERSONAL_ACTIVATION.json) records the one approved migration, verified retained backup, API and actual browser smoke, and preserved historical data.

Personal v4 is now at **twelve migrations**, after separate explicit approval and successful activation smoke. All local agents are enabled; recurring schedules remain disabled. See [activation evidence](SPRINT_04_PERSONAL_ACTIVATION.json). No production access, external schedule deployment, paid services, live employer requests, automated application submission or outreach occurred. The original v3 container was never stopped, recreated or modified.

## Implemented features

- Owner-scoped application tracker with Kanban/list views, company/role/note search, status filters, basic statistics, details, user-provided contacts, notes, application/interview/follow-up dates and append-only event history.
- Ten tracker statuses: Discovered, Shortlisted, Preparing, Ready to apply, Applied, Interview scheduled, Assessment, Offer, Rejected and Withdrawn.
- Original employer application links and associated resume/package references. Opening a link is a read-only navigation action. Only an explicit user update records Applied and its date.
- Durable workflow: **Hunt → incremental Index → Match → Select → Research → Prepare → human review queue**. Independent successful source results survive partial hunts.
- Local daily/weekly scheduling with timezone/time, company selection, thresholds and bounded source/shortlist/research/drafting budgets. Recurrence defaults to disabled and requires explicit consent.
- Daily review dashboard with actual source/job/match/research/package counts, review actions, upcoming interviews/follow-ups and workspace navigation.
- Persisted in-app completion/failure/package/compatible-match/reminder notifications with read/unread state. No external delivery.
- Prepared, owner-scoped external due-schedule trigger capability; not deployed or enabled externally.

## Schema and preservation

[Migration `20261210000000_tracker_orchestration`](../backend/prisma/migrations/20261210000000_tracker_orchestration/migration.sql) adds five tables:

| Table | Purpose |
|---|---|
| `application_tracker` | Unique owner/job record, independent application state, package/resume references, dates, notes, contacts and optimistic revision |
| `application_tracker_events` | Append-only owner-scoped creation/status/edit history |
| `automation_settings` | Config, explicit consent, enabled flag, durable next occurrence and hashed external trigger credential |
| `workflow_runs` | Owner, trigger key, immutable configuration snapshot, stage/child IDs, selections/counters, lease, deadline, cancellation and failure state |
| `agent_notifications` | Unique owner/event key, target workspace/entity, details and read timestamp |

Composite job/package/tracker owner foreign keys protect relationships. Package association also checks the same job in application code. Resume ID and content fingerprint retain the original factual association; existing package evidence keeps its immutable resume snapshot. Existing legacy application/outreach records are never rewritten or reclassified. `SENT` is treated as historical outreach evidence, not proof that an application was submitted. Legacy unowned jobs remain unowned.

The migration uses a transaction and bounded lock/statement timeouts. It does not update, delete, recreate or re-embed existing records. Disposable restore validation preserved **25 existing tables and all 59 existing index definitions**. Prisma schema validation passes. Existing MiniLM model, dimensions, document fingerprints, chunking and incremental indexing remain unchanged.

## Durable execution architecture

[Coordinator](../backend/src/services/workflowAgent.js), [store](../backend/src/db/workflow.js), [policy](../backend/src/services/automationPolicy.js) and [routes](../backend/src/routes/workflow.js) reuse the existing hunt, indexer, matcher and preparation services.

Only one workflow can be active globally, enforced by a partial PostgreSQL unique index. Atomic claims use row locks and a 120-second execution lease. Stage updates require the live lease token, deadline, non-cancelled state and expected run. No database connection is held while waiting for a child agent to finish. Existing Hunt/Match/Preparation concurrency guards remain in force.

Run states are `queued → running → succeeded | partial | failed | cancelled`. Stages are `hunt`, `match`, `select`, `research`, `prepare`, `review`; `match` includes the existing durable `waiting_index` state. Index readiness uses existing document/chunk markers rather than another competing indexing service. Child run IDs persist before advancing. Hunt/preparation request keys are stable per workflow/stage; recovery finds existing match runs. Existing content/input uniqueness prevents duplicate matches, research or packages.

Selection uses only vacancies **observed in this hunt**, through owner-scoped observation records. The source must still be enabled, not removed and at the observed configuration revision. Matches must be current, compatible with known requirements, semantically ready, not dismissed and above the configured score. Confirmed conflicts and uncertain matches never enter automatic preparation. They remain accessible in Matches for explicit human review.

Candidate or job evidence changes are rechecked before downstream processing. Automatic preparation uses deterministic templates with no LLM call. Human edits survive identical-input refetch/recovery. An already Applied/Interview/Offer tracker record is not downgraded by another workflow. Approving a stale/conflicting package as Ready is rejected. Human status tracking can still record what the user actually did without claiming eligibility.

Execution is bounded by eight companies, eight shortlist entries and eight research/drafting jobs, with a 30-minute overall deadline and existing child-service deadlines. Drafting cannot exceed the research budget. Default limits are four companies, three shortlist jobs, score 75, three research jobs and two drafts; both automatic research and drafting default off. Transient admission/storage errors allow at most three stage attempts. Failed/rate-limited sources are not repeatedly retried by orchestration.

Cancellation fences future transitions and cancels attached child runs. If cancellation wins while a child run is being created, that child is cancelled after its durable creation returns. Expired leases recover after restart; expired overall deadlines fail honestly and cancel attached work. Completion/failure notifications require committed state, and event-key uniqueness prevents duplicate delivery.

## Scheduler design and limitations

Schedules are owner-scoped, disabled by default and enabled only with `confirmRecurring: true`. Saving or starting the application never grants recurring consent implicitly. Manual Run Now works independently of the recurring enabled flag, using the saved bounded configuration.

Timezone calculation uses `Intl.DateTimeFormat` and local calendar dates, not a fixed UTC offset. Tests cover India half-hour offsets, weekly recurrence, DST gaps and repeated-hour dates. Nonexistent local times are skipped; repeated-hour dates execute at most once.

The scheduler checks the nearest due time with a **60–300 second** bounded timer. Active workflows use a three-second progress wake and indexing events; idle workflows do not poll. Upcoming reminders/terminal notifications are reconciled at the bounded scheduler wake or when the dashboard is opened. UI status polling occurs only while a run is active.

Due rows are transactionally locked with `FOR UPDATE SKIP LOCKED`; `(owner, trigger key)` is unique. Fourteen days of downtime coalesce to one due run, then `nextat` is recalculated strictly after the current time. There is no unbounded catch-up backlog. If a workflow is already active, the due occurrence waits; disabled/removed source configurations produce a durable failed run and actionable notification instead of unsafe fetching.

Scheduling works only while the local backend runs. Sleep, stopped processes, host scheduling delays and free-tier suspension prevent exact execution guarantees. External scheduling cannot eliminate that limitation.

### Future free external trigger

Authenticated `POST /api/workflow/trigger-token` issues a random, owner-bound credential once; only its SHA256 digest is stored. Rotation invalidates the previous credential. `POST /api/workflow-trigger/tick` accepts it in `Authorization: Bearer …`, rejects body overrides, applies rate limits and may admit only an already-due, explicitly enabled schedule. It cannot force an arbitrary owner, board, budget or execution time.

For a future approved GitHub Actions setup, keep the credential and HTTPS endpoint in repository secrets, invoke this endpoint with an empty JSON body at a modest interval, suppress credential output and retain the application's own due-time/duplicate checks. Do not place tokens in URLs, source files or logs. Deploying that workflow, granting recurring consent, verifying HTTPS/proxy behavior and opening production activation gates are **outside this sprint**. No Actions workflow or external schedule was created. Production feature gates remain closed until Sprint 5.

## API and user experience

JWT-authenticated `/api/workflow` endpoints:

- `GET /dashboard`, `/preferences`; `PUT /preferences` with validated config and explicit recurrence consent.
- `POST /runs` returns HTTP 202 and durable ID; `GET /runs/latest`, `/runs/:id`; `POST /runs/:id/cancel`.
- `GET/POST /tracker`; `GET/PATCH /tracker/:id`, requiring current revision for edits.
- `POST /packages/:id/approve` records individual human review and Ready state without submission.
- `GET /notifications`; `PATCH /notifications/:id/read`.
- `POST /trigger-token` rotates the separately scoped future trigger capability.

Tracker statuses and user notes are separate from vacancy availability and legacy outreach state. No vacancy closure policy changed. The tracker lists the most recent 250 records, packages the most recent 100, and notifications the most recent 100 (30 displayed in a bounded panel). These are explicit initial local-use bounds, not unlimited pagination.

[Workspace implementation](../frontend/src/components/WorkflowWorkspace.jsx) follows the existing design system. Daily review links to documents and other workspaces. Tracker dates render in the browser's local timezone; the schedule uses its explicitly configured timezone. Source-backed recruitment contacts remain available in research/package evidence; tracker contact editing accepts only explicitly user-provided contacts. No contacts or messages are fabricated or sent.

## Actual deterministic acceptance results

The [integration report](SPRINT_04_INTEGRATION.json) restores the private personal-v4 historical snapshot into uniquely owned disposable PostgreSQL/pgvector resources, applies migration twelve, uses real local MiniLM and deterministic employer feeds, and exercises the actual React frontend.

| First mixed-source workflow | Observed |
|---|---:|
| Companies checked | 2 |
| Successful / failed sources | 1 / 1 |
| New / updated retained vacancies | 3 / 0 |
| Compatible / uncertain / conflicting matches | 1 / 1 / 1 |
| Selected / prepared application packages | 1 / 1 |
| Role research records | 1 |
| Verified company-wide research sources initially | 0 |
| Final workflow result | Partial success |

The positive control is a Bengaluru Backend Engineer with bachelor degree, Python/SQL and no professional experience required. The synthetic 2026 graduate explicitly confirms those facts. A senior five-year role is a conflict; an unstated experience requirement remains uncertain. Neither negative control is automatically prepared. Company-wide facts initially remain unknown without a confirmed website; a later explicitly confirmed synthetic page is fetched once and reused from cache.

Acceptance also verifies delayed indexing, exact refetch identity/vector preservation, no-LLM drafting, human-edit preservation, explicit Applied status, Interview transition, original-link read-only behavior, history, reminders/read state, owner isolation, restart/lease recovery, active cancellation, zero-result runs, duplicate/missed schedules, trigger rotation and HTTP 429 failure. The fixture ends with three packages including retained historical packages; this is not a claim of three new live opportunities. No fresh employer requests or paid LLM calls were needed.

Failed attempts and private diagnostics are retained. They identified redundant matching wakeups during paused indexing, test-drain synchronization, initial-dashboard action state, ambiguous accessible tracker labels and provider-cooldown ordering. Import-time quoting errors created no resources. The original deadlines and assertions remain; corrections fix behavior or make the harness wait for the actual accepted run. Rate-limit acceptance runs last, honoring cooldown instead of bypassing it.

### Working screenshots

![Daily review dashboard](screenshots/sprint04/01-daily-review.png)
![Disabled automation preferences](screenshots/sprint04/02-automation-preferences.png)
![Tracker Kanban and history](screenshots/sprint04/03-tracker-kanban.png)
![Tracker list and application details](screenshots/sprint04/04-tracker-list.png)
![Mobile tracker](screenshots/sprint04/05-mobile-tracker.png)

Screenshots contain only the synthetic validation candidate and synthetic/historical employer evidence, never private credentials or real uploaded candidate data.

## Validation, preservation and cleanup

Backend regression: **407 passed**, including **11 focused Sprint 4 tests**, serialized with unchanged deadlines. Frontend: **15 tests passed**, production build passed (60 modules), and **40 existing mocked browser checks passed**. The actual new-workflow browser checks additionally passed inside the **eleven-group disposable integration**. Final SQL notification changes were covered by that final database integration after the consolidated backend run. See [final review](SPRINT_04_REVIEW.json); raw private logs remain ignored. Prisma schema validation passes. No dependencies or runtime images were added.

[Preservation evidence](SPRINT_04_PRESERVATION.json) compares every personal-v4 table and index definition with the approved Sprint 3 checkpoint and the original v3 tables/indexes with their historical baseline. The retained pre-activation baseline has eleven migrations; the approved activation separately proves preservation of every preexisting table while advancing to twelve. Original job/document/application/embedding SHA256 remains `cc4629f4661512221c93d9896b7dfef0ee60fb6b942ec428c8089d16aefbf583`.

Every disposable run records created/removed container, volume and network names, checks ownership labels before deletion, and saves results before cleanup. Across eight resource-owning attempts (six retained failures and two successes), **all 24 resources were removed**: eight containers, eight volumes and eight networks. Import-time syntax failures created no resources. Only `ghostapply-sprint04-<timestamp>` resources are eligible. Existing v3/personal-v4 containers, volumes, Redis, backups and reusable images are preserved. No global pruning. The final review aggregates the cleanup ledger across successful and failed reports.

## Personal migration proposal and startup

The verified [pre-Sprint-4 backup](SPRINT_04_V4_IDENTITY_BACKUP.json) identifies:

- Compose project `ghostapply-v4-personal`.
- Container `ghostapply-v4-personal-postgres`.
- Database `ghostapply_v4_personal`, owner `ghostapply_v4`, loopback port **5434**.
- Volume `ghostapply_v4_personal_data`.
- Eleven applied migrations; private archive **1,179,577 bytes**, SHA256 `7ba24ae75a42ffaa8232c16afe05f40822d01797699b71ab45729b1c70f8ef4a`.

The archive directory was validated and the backup restored successfully into disposable validation. **Proposed activation:** apply only migration twelve (the five tables/indexes above), verify existing fingerprints, enable local orchestration and smoke-test. No recurring schedule is enabled as part of feature activation. Personal migration was subsequently approved and applied once; all 24 preexisting table fingerprints were preserved. Authenticated API and browser workspace smoke passed. No live hunt ran.

Existing approved Sprint 3 use, from repository root in PowerShell:

```powershell
Set-Location .\backend
node src/scripts/localV4.mjs start --preparation
```

After separate Sprint 4 activation approval and identity/backup re-verification only:

```powershell
node src/scripts/v4Infrastructure.mjs verify --sprint04
node src/scripts/localV4.mjs migrate --approve-workflow-migration
node src/scripts/localV4.mjs start --workflow
```

In another terminal:

```powershell
Set-Location .\frontend
$env:VITE_API_URL='http://127.0.0.1:3002'
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Use the existing local account at `http://127.0.0.1:5180`. Review resume/preferences, import/select owned sources, save automation preferences with recurrence disabled, and use **Daily review → Run workflow now**. Review documents individually; manually open and submit on the employer website; then explicitly update Tracker and set follow-up/interview dates. Enable recurrence only by your own explicit choice. No Docker Compose recreation is needed for startup.

## Remaining blockers and decision

**GO for local startup and onboarding: personal activation and smoke passed. Real-profile product acceptance remains pending Sprint 5 onboarding and hunt consent. Production remains NO-GO.**

Sprint 5 must revalidate the preserved [health reliability release gate](SESSION_01B2_FINAL_ACCEPTANCE.json), integrated runtime resources/startup/shutdown, production migration/rollback backups, secure external-trigger deployment and any eventual recurring/external consent. This sprint makes no production resource compatibility claim and performs no additional infrastructure optimization.

Local limitations: process-bound timing with minute-level scheduling precision, one active workflow globally, bounded initial lists/batches, no automated review of uncertain requirements, conservative company-source discovery and the existing printable-HTML PDF limitation. Notifications are in-app and refreshed on bounded local wakes or dashboard access. No emails, recruiter outreach or applications are sent. Rollback disables the workflow flag and uses Sprint 3 startup; new additive tables/history can remain intact. Do not drop tables or roll back migrations against personal data without a separately reviewed recovery plan.

Sprint 4 checkpoint commit was explicitly approved after activation; its hash is recorded in the Sprint 5 report. Continue with real-user onboarding before personal live acceptance.
