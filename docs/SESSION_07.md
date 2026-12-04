# Session 07 — Render Free deployment preparation

Baseline: `2e4a9e1a02c8eebb501d5bf70c7b9df2c830ff75`, branch `feature/ghostapply-v3-rag`; initial worktree clean. Read the deployment runbook and all Session 06D validation reports. No provider account, remote database, paid resource, push or deployment was created.

## Assessment

The complete backend **passes the bounded synthetic fixture at 512 MiB, 0.1 CPU, no swap**. This supports evaluating a small, registration-closed Free private beta. It does not certify worst-case workloads or the actual Render/Neon deployment. **Release remains gated** by the new high-severity transitive `tar` advisory, OS/native image scanning, actual-host health/proxy/origin verification, strict Neon TLS testing and production backup validation. Do not push or deploy before reviewing this report.

Use the [Render/Neon runbook](./RENDER.md) for dashboard settings, environment variables, direct database initialization, separate migrations, first-account registration, backup and rollback. The [Blueprint](../render.yaml) is validated against Render's official JSON schema, sets a Free Docker backend and static frontend, disables automatic deploys, and includes no paid disks/database/services. Its secret and exact HTTPS-origin placeholders require operator configuration; there is no one-click claim that unknown assigned URLs have already been configured. CSP needs the actual backend origin in the static site's dashboard before publishing.

## Changes and reasons

- The backend image bundles only four verified public MiniLM assets, pinned to Xenova revision `751bff37182d3f1213fa05d7196b954e230abad9`. Their SHA-256 checksums match the existing local public cache and the pinned upstream files; the ONNX hash also matches upstream LFS metadata. The four files total 23,685,047 bytes. Build-time checksum failure stops the build. The pinned Apache-2.0 model card, canonical license text, attribution and licensing checksums are included; LF attributes preserve byte verification across platforms.
- Model assets reside at immutable image path `/opt/ghostapply-models`. No private cache, environment file, resume, backup or user database is copied. Runtime cached-only inference succeeds with networking disabled and without a model mount. `Xenova/all-MiniLM-L6-v2`, q8, 384 dimensions and processing version `rag-v1-04eaebe99a6b80b830b2efc5b526d84a1740e5d54ecc0d6d1c19ba7781f0cdfa` are unchanged.
- `RAG_IDLE_MODE=on_demand` replaces empty periodic scans for this deployment: scan at startup, wake after successful ingestion, rotate one owner/document per turn, and schedule the earliest real durable retry deadline. Empty/permanently failed queues have no polling timer. Wakeups during scans are retained. Other deployments retain the existing `poll` default. Out-of-band DB writes require restart/wake; the supported ingestion route wakes automatically. Durable fingerprint retries, cooldowns, atomic publication, search priority and existing locking remain in use.
- `HEALTHCHECK_MODE=liveness` returns explicit `database=not_probed`, `vector=not_probed`; repeated infrastructure health checks do not wake Neon. Startup still verifies real schema/vector readiness, and now explicitly connects Prisma before listening or starting inference. Authenticated KB status exercises the live database. The default readiness health contract is retained for other environments.
- Production rejects ordinary Neon `-pooler` hostnames because existing session advisory locks require a direct endpoint. Strict certificate verification remains mandatory. Recommended Prisma settings are `connection_limit=2&pool_timeout=10`; raw pg remains bounded at six. No migration was added or applied to the original database.
- Replaced the separate Node-process Docker health probe with native curl and a bounded startup grace interval. The application still binds `0.0.0.0`, accepts Render's assigned port, uses its production entrypoint, exact CORS origins, closed registration, a single process and optional Groq.

## Linux resource and runtime results

[Full constrained API integration](./SESSION_07_INTEGRATION.json) uses a uniquely named local disposable database, ordinary Linux Prisma generation/migrate deploy, two synthetic accounts, a synthetic profile and **mocked** Greenhouse responses injected only through a guarded test preload. The preload is not copied into the production image. All seven migrations passed on a fresh DB; unmigrated startup failed safely.

| Measurement | Result |
|---|---:|
| Hard limit / CPU / swap | 512 MiB / 0.1 CPU / none |
| Full API startup including Docker startup, excluding image pull | 51.43 s |
| Idle / model-warm Docker-reported charged memory | 36.75 / 122.5 MiB |
| Full-container cgroup peak across measured stages | 127.54 MiB |
| Restart + durable recovery + indexing one synthetic document/four passages | 89.60 s |
| Concurrent authenticated mocked fetch + hybrid search | 15.64 s |
| Mocked fetch alone, eight boards / 32 retained vacancies | 14.988 s |
| Sampled health response times during indexing | 38.52–100.49 ms |
| Observed DB connections including observer | 4 |
| Graceful stop while backlog exists | 23.14 s, exit 0, no OOM |
| Backend image size | 1,192,289,263 bytes |

The API test also verifies private registration, authentication/profile owner isolation, LLM-free strict-company retrieval, automatic indexing, source-cited graduation conflict, absent-Groq fallback, unchanged-refetch vector preservation, restart readiness and pending-work shutdown. The 32 newly fetched fixture jobs are not real vacancies. The test does not wait for the entire final backlog to finish; durable pending state remains in its disposable database. Health times are samples, not a continuous availability SLA. The 45-second process shutdown deadline has limited headroom at this CPU quota; interruption remains recoverable from PostgreSQL.

[Network-disabled fresh-container core benchmark](./SESSION_07_RESOURCES.json), using bundled assets and the same limits:

| Measurement | Result |
|---|---:|
| Model initialization | 14.80 s |
| Four-text embedding batch | 8.40 s, 0.476 texts/s |
| Foreground inference while background work exists | 1.90 s |
| Peak process RSS / cgroup peak | 178.89 / 112.44 MiB |
| Mocked expanded normalization, 23 boards / 1,840 vacancies | 39.29 s |
| Peak mocked network concurrency | 2 |

An earlier full API passing run started in 36.15 seconds and completed concurrent fetch/search in 4.83 seconds; host load and CPU scheduling affect wall-clock timing. An earlier identical-limit core run initialized in 34.00 s, demonstrating cold-load variability. RSS and cgroup charge measure different accounting of mapped/shared memory. The 23-board benchmark excludes the complete API/ORM/database ingestion workload; only the eight-board/32-document run exercises full concurrent ingestion/search. Neither measures a real employer response, remote DB latency, image pull, pathological PDF, maximum payload or the current 285-document owner's complete retrieval cost. No 256 MiB support claim is made. Real Render CPU scheduling may differ.

The original five-second Node-process health probe timed out under cold inference contention. The first full attempts also hit connection/reset and cold ORM status failures. [The failed attempt is retained](./SESSION_07_INTEGRATION_FAILURE.json) and explicitly superseded by the final passing integration. Native probes, explicit ORM startup connection, the documented bounded pool timeout and restart-readiness polling resolved the exercised fixture. Render itself requires a health response within five seconds and may reroute/restart an unhealthy instance; actual-host cold-backlog behavior remains a release gate. Do not treat a Docker startup grace period as overriding Render's health policy.

Provider timeout remains 15 seconds/request and incoming request timeout 120 seconds; neither is represented as a whole-operation response SLA. The mocked fetch passed, but the 39-second expanded normalization measurement and 90-second recovery show why broad fetching should not be assumed interactive. Start with the eight-board `fresher` profile after explicit live-fetch approval; larger watchlists and hostile PDFs are not certified on Free. Do not add keep-alive pings or bypass admission limits.

## Security and release audit

[Current dependency snapshot](./SESSION_07_SECURITY.json): backend production has **one high** finding (`tar` via ONNX runtime); backend development adds two moderate findings (`nodemon`/`minimatch`); frontend build/development retains one high (`vite`) and one moderate (`esbuild`). An existing-range-only tar lockfile update produced no dependency change or fix. No forced/major upgrade was applied. This contradicts no historical result: Session 06D's zero-production-advisory snapshot was taken earlier. Tar is used by upstream native installation tooling, but remains installed; no blanket runtime non-exploitability claim is made. A reviewed fix/override and clean rebuild/native inference validation are required before release. OS/native image scanning is still unperformed. Keep dev/build systems private.

[Release scan](./SESSION_07_RELEASE_AUDIT.json) covers all HEAD tracked files, outgoing objects relative to locally available remote refs, and non-ignored current working files. Fourteen pre-existing outgoing commits and 369 historical/current blobs were scanned before this local preparation commit. No private-key/provider-token/JWT/personal-email pattern or private artifact filename matched. Twelve URL occurrences were reviewed as local defaults or explicit synthetic tests. Model card/license and new reports contain public/synthetic material. Git and Docker ignore rules exclude private environment/cache/upload/data/backup/diagnostic files; the Dockerfile uses explicit copy paths. No remote fetch or source upload occurred. Heuristics and contextual review cannot prove absence of every possible secret or personal fact; verify again before pushing. No private local values are included in scan output.

The public service stays registration-closed. First-account creation uses normal registration in a temporary loopback-only release container, rather than opening the public endpoint or adding an authentication bypass. Optional Groq absence does not prevent discovery or deterministic search. Existing user ownership, JWT, password hashing, rate/admission limits and TLS controls remain intact.

## Regression and preservation

**260 backend tests passed** (all previous 254 plus six deployment tests); **12 frontend tests passed**; **40 existing mocked browser checks passed**, 54 intercepted requests, zero browser errors. Prisma validation, ordinary Linux generation, production frontend build (50 modules; JS 203.24 kB / 64.27 gzip, CSS 36.27 kB / 8.05 gzip), official Blueprint schema validation and constrained integrations passed. New tests cover on-demand idle/retry/wakeup behavior, liveness probes that never query DB, invalid operation modes and direct Neon endpoint enforcement; the existing bootstrap test now verifies ORM connection before readiness.

[Original database preservation](./SESSION_07_PRESERVATION.json) confirms whole-row hashes, vector bytes/counts, all twenty index definitions and migration history unchanged: 575 historical jobs, 285 current indexed Greenhouse documents, 2,113 valid passages, three resumes, one confirmed candidate profile, four users and seven migrations. Historical vectors remain 270 job vectors, one resume vector and 2,113 passage vectors; pending/stale remain zero. The raw status report excludes worker enrichment. No original database writes, new fetches, Groq calls, re-embedding, live DDL or private-data exports occurred.

All temporary test containers, networks and the loopback browser server were stopped/removed; ephemeral fixture environment files were removed. Disposable databases were retained. Docker Desktop was initially stopped and was started for validation. PostgreSQL is running healthy; the legacy Redis container was untouched and is not an application dependency. No user-managed application server was stopped.

## Remaining approval and deployment gates

- Review this report and the dependency/OS-image findings before push or deployment.
- Resolve or explicitly review the high tar advisory with evidence; validate any deliberate dependency change rather than using a forced fix.
- Create only fresh approved Neon data; verify strict TLS with both clients, pgvector, direct sessions, compute/storage allowances and a restore drill. No external DB has been contacted here.
- Verify actual Render cold starts, pending-backlog restart, five-second HTTP health checks, forwarded-client-IP rate limits, HTTPS, assigned origins and final CSP. No actual Render service has been created/tested.
- Keep one replica, registration closed and the curated fresher profile. Monitor Free quotas; suspension and cold delays are expected limitations, not defects hidden by an uptime claim.

The local commit hash is provided in the delivery response; this report is included in that commit. See [validation summary](./SESSION_07_VALIDATION.json). Exact changed files follow.


<!-- exact-files -->

- [.gitattributes](../.gitattributes)
- [README.md](../README.md)
- [backend/.env.production.example](../backend/.env.production.example)
- [backend/Dockerfile](../backend/Dockerfile)
- [backend/integration/rag.inference.js](../backend/integration/rag.inference.js)
- [backend/integration/releaseAudit.mjs](../backend/integration/releaseAudit.mjs)
- [backend/integration/render.integration.js](../backend/integration/render.integration.js)
- [backend/integration/render.mock.mjs](../backend/integration/render.mock.mjs)
- [backend/integration/render.resources.mjs](../backend/integration/render.resources.mjs)
- [backend/models/LICENSE-MiniLM.txt](../backend/models/LICENSE-MiniLM.txt)
- [backend/models/MODEL-CARD.md](../backend/models/MODEL-CARD.md)
- [backend/models/NOTICE.md](../backend/models/NOTICE.md)
- [backend/models/download.mjs](../backend/models/download.mjs)
- [backend/models/manifest.json](../backend/models/manifest.json)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/config/runtime.js](../backend/src/config/runtime.js)
- [backend/src/db/automaticIndex.js](../backend/src/db/automaticIndex.js)
- [backend/src/index.js](../backend/src/index.js)
- [backend/src/services/automaticIndex.js](../backend/src/services/automaticIndex.js)
- [backend/test/foundation.test.js](../backend/test/foundation.test.js)
- [backend/test/render.test.js](../backend/test/render.test.js)
- [docs/DEPLOYMENT.md](./DEPLOYMENT.md)
- [docs/RENDER.md](./RENDER.md)
- [docs/SESSION_07.md](./SESSION_07.md)
- [docs/SESSION_07_INTEGRATION.json](./SESSION_07_INTEGRATION.json)
- [docs/SESSION_07_INTEGRATION_FAILURE.json](./SESSION_07_INTEGRATION_FAILURE.json)
- [docs/SESSION_07_PRESERVATION.json](./SESSION_07_PRESERVATION.json)
- [docs/SESSION_07_RELEASE_AUDIT.json](./SESSION_07_RELEASE_AUDIT.json)
- [docs/SESSION_07_RESOURCES.json](./SESSION_07_RESOURCES.json)
- [docs/SESSION_07_SECURITY.json](./SESSION_07_SECURITY.json)
- [docs/SESSION_07_VALIDATION.json](./SESSION_07_VALIDATION.json)
- [render.yaml](../render.yaml)
