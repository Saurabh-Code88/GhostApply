# GhostApply v4 production release acceptance — 2026-12-11

## Decision

**Production release is NOT authorized by the technical gates yet. No production migration, environment change, deployment, merge, v4 tag or push has been performed in this session.**

The user authorized deployment conditional on acceptance. That authorization is retained; no repeat deployment-approval request is required. Provider access and technical acceptance are distinct from permission.

## Release and private-data review

- Remote feature branch verified at `6cd0b179e2029cc47f14e1002b69010026e0c610`.
- Initial working tree was clean. The production-activation and acceptance changes below are local, uncommitted follow-up changes, not part of that pushed commit.
- Compared with remote main `76d5c34a5330326e84cfa739a213a28d4a6c419a`: 364 changed files, including 305 text files and 59 binary assets.
- Scanned all 445 Git blobs introduced across the release history, including intermediate revisions, rather than only the current tree.
- Redacted heuristic scan found no private-key, provider-token or personal-email pattern hits. Database-URL matches were confined to generated local configuration code and synthetic tests; no matched values were printed. Binary screenshots/fonts are not covered by text-pattern scanning; this is not a guarantee against every possible private fact.
- Private environment files, account snapshots and backup data remain ignored and excluded from Docker build context. No real account or synthetic fixture data was imported into production.

Private detailed scan results are under `backend/.cache/release-v4/`, excluded from Git.

## Preserved references and rollback caveat

- Pre-release remote main: `76d5c34a5330326e84cfa739a213a28d4a6c419a`.
- Local preserved reference: `refs/ghostapply/rollback/pre-v4-main`.
- Existing annotated `v3.0.0` tag object: `60600f1f7e1d046919ee077519a4d91b87ed66cb`.
- Tag's commit: `a89ff16d984734378be83639315e67e9f709fd1d`.
- **The actual Render-deployed commit has not been verified:** the Render dashboard is signed out and no Render API credential is available. Do not mistake the Git main/tag references for confirmed provider deployment metadata.

An exact old-v3-image rollback is **not yet proven schema-compatible** after v4 migrations. Old startup rejects unexpected migration history, and the new provider-region uniqueness index changes the old ingestion conflict target. Do not blindly deploy the old v3 binary against the migrated schema.

Before production writes, establish a tested rollback runtime that understands the expanded schema and serves the legacy API with v4 activation disabled, retaining the prior v3 frontend. Disabling v4 requires `V4_PRODUCTION_ENABLED=false`, `MULTISOURCE_HUNTS_ENABLED=false`, and agent flags false, followed by a controlled backend restart. This fallback still requires integration acceptance; it is not claimed verified here.

Never delete migration ledger rows, execute destructive down-migrations, or restore a backup over newer production writes as an automatic rollback. Backup recovery requires a separately reviewed data-loss/recovery plan.

## Production database backup and rehearsal

A read-only, certificate-verified Neon connection confirmed PostgreSQL 18.7 and seven completed v3 migrations. The five pending migrations are:

1. `20261206000000_company_hunts`
2. `20261207000000_career_discovery`
3. `20261208000000_match_agent`
4. `20261209000000_research_applications`
5. `20261210000000_tracker_orchestration`

Backup: `backend/.cache/release-v4/production-v3-pre-v4.dump` (private; never commit).

- PostgreSQL custom format, 1,059,603 bytes.
- SHA-256: `447fba21c338e84bac72ed5bd50e232359553004410c08a9a61377a000a8ced1`.
- PostgreSQL 18 client, `sslmode=verify-full`, explicit public CA roots.
- The first PG16 attempt stopped on server/client version mismatch. A subsequent attempt stopped because the container lacked a CA bundle. Neither failure was worked around by disabling TLS verification.
- Backup was restored successfully into a network-isolated, tmpfs-backed PostgreSQL 18/pgvector container.
- Ordinary Prisma `migrate deploy` applied all five pending migrations to the restored copy; all twelve migrations completed.
- A separate restored baseline was compared using every original column in all eight original tables. Original row counts and full-row fingerprints were unchanged.
- Whole-row comparison initially detected added schema columns in jobs; the corrected comparison excludes new columns and verifies all original values. No data change was concealed or accepted.
- Temporary backup credential configuration was removed after use. The private dump and manifest are retained.

Production migrations remain **unapplied**.

## Explicit activation and recurrence controls

Local changes in [runtime configuration](../backend/src/config/runtime.js), [application wiring](../backend/src/app.js), [workflow agent](../backend/src/services/workflowAgent.js) and the [example configuration](../backend/.env.production.example):

- Production v4 requires BOTH `V4_PRODUCTION_ENABLED=true` and `MULTISOURCE_HUNTS_ENABLED=true`.
- Existing match, preparation and workflow activation flags remain separate explicit stage gates.
- Default production remains v4-off. Development isolation restrictions remain intact.
- Production database TLS verification, exact HTTPS origins, JWT strength, authentication middleware, owner-scoped stores, existing SSRF controls and rate limits are retained.
- Production recurring admission is globally disabled: timer scheduling does not start, due ticks admit no runs, and attempts to enable recurring preferences fail closed. Manual workflows remain supported.
- No Render configuration has been changed.

## Focused runtime acceptance

The [existing strict harness](../backend/integration/health.acceptance.mjs) retains 512 MiB, 0.1 CPU, no swap, a 120-second startup deadline, existing probe deadlines and the requirement that every serving-phase sample succeed within four seconds. Failure collection is not used to waive failures.

Acceptance harness updates use all checked-in migrations and explicit production-v4 flags. They also check authenticated v4 route availability. An obsolete empty-database company-intent assumption was corrected by specifying the existing strict company filter; matching logic was not changed.

Preserved series:

- `V4_INITIAL`: two runs stopped at the obsolete fixture assertion, before the intended CPU workload. Not counted as health passes.
- `V4_FINAL`: both runs reproduced serving-phase health failures. Run 1 had four timeouts and peak event-loop p99 9.714 seconds; run 2 had three timeouts and peak p99 4.400 seconds. No OOM occurred. Storage/owner-isolation checks passed. A later healthy Docker status did not override the strict failures.
- **One runtime remediation only:** production-v4 loads the bundled local model before admitting HTTP traffic. It does not download at runtime, alter model/scoring outputs, relax health deadlines, or bypass failure checks. Missing model assets cause startup failure.
- `V4_WARMUP_FINAL`: final two-run series after that one runtime remediation. See the final result recorded below; no further runtime iteration is authorized by this pass.

18 focused unit checks passed across production activation, warmup failure ordering, workflow policy, production TLS/configuration and migration-checksum behavior. No broad unrelated backend suite was run.

Runtime image before warmup: `sha256:c84b97b71887ccfb1e9c0ecd2b96aeef1b81b46dc5ecfac620286586cbb8bda9`.
Warmup candidate runtime image: `sha256:6ec1664e53c76e26a3c833cd6a3d069b918af16c224fbe982142a2bbb28cdbbf`.
These are local images, not deployed commits.

## Provider and authenticated acceptance

- Existing frontend: <https://ghostapply-lrte.onrender.com/> — original sign-in page accessible.
- Existing backend: <https://ghostapply-backend.onrender.com/health> — after Render cold-start wake, returned liveness alive. This does not claim readiness or a strict production load pass.
- Render console remains signed out; no provider deployment history, rollback identity or environment settings have been inspected.
- Production account authentication and live discovery, matching, preparation and tracking have not been exercised. No valid user token was manufactured, and no synthetic production account was created.
- Merge/main push and annotated `v4.0.0` creation remain gated on successful actual production acceptance.

## Outcome at the prior acceptance checkpoint

**Two strict warmup-candidate passes achieved. Deployment remains BLOCKED on authenticated Render operator access and verification/rehearsal of the actual provider rollback configuration.**

- Run 1: startup 35.34 s; peak 131.67 MiB; 28 health samples, zero failures; maximum health 3089.4 ms; shutdown 0.91 s.
- Run 2: startup 37.08 s; peak 132.63 MiB; 37 health samples, zero failures; maximum health 2697.0 ms; shutdown 1.18 s.

No production writes, deployment, merge, tag or push occurred. New release changes remain local and uncommitted. Sign in to the opened Render dashboard to continue; do not put provider credentials in chat. Production-account sign-in will also be needed for genuine post-deployment user acceptance.


## Resumed deployment checkpoint

The completed runtime checks were reused, not rerun. Production activation/warmup changes were committed at `2c0c89e`. The new [rollback compatibility smoke](../backend/integration/v4Rollback.mjs) passed against a disposable empty PostgreSQL 18 database with all twelve migrations and the accepted runtime with v4 flags OFF. It verified normal login, protected legacy endpoints, resume/candidate access and strict RAG search; v4 execution endpoints returned 503. No production connection or account data was used. See [result](V4_ROLLBACK_COMPATIBILITY.json).

Use the accepted schema-aware backend with v4 activation and all agent flags OFF, alongside the preserved v3 frontend, as the compatibility fallback. Do not deploy the old v3 backend binary against the expanded schema or remove migration records. The actual provider rollback revision still needs capture from Render before production writes.

The first rollback-fixture attempt correctly failed production URL validation because its disposable URL omitted a password. Only the fixture was corrected to use a generated password; runtime security policy was unchanged.

Release pushes use Render's documented `[skip render]` commit marker to prevent automatic deployment from the push. Actual service Auto-Deploy settings must still be inspected and set to Off before the manual rollout. Source: [Render deploy controls](https://render.com/docs/deploys).

The browser session available to this agent still redirects the Render dashboard to `/login-next` after navigation, despite the user being signed in elsewhere. The signed-in dashboard must be shared or signed in within this controlled browser. No production migration, environment edit, deployment, main merge or v4 tag has occurred. Deployment authorization is retained; only authenticated operator access is missing.
