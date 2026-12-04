# Render Free + Neon Free preparation

Read the latest [runtime image security assessment](./RUNTIME_SECURITY.md), which supersedes the historical [repository release gate](./RELEASE_GATE.md). Deployment still requires the provider checks below.

This runbook prepares a fresh private beta. It does not authorize deployment or transfer of the local database. Review [Session 07 results](./SESSION_07.md) before release. The earlier [provider-independent runbook](./DEPLOYMENT.md) still covers backups, rollback and security. No Redis or external embedding service is needed.

## Architecture and limits

Use the [Blueprint](../render.yaml): one Free Docker web service, one Free static React site, and a separately created Neon Free PostgreSQL database in a nearby region. Do not create Render Postgres: its free database expires. Keep auto-deploy disabled and review every release. No paid disks, jobs, services or external database resources are created by this repository.

Render's documented Free service has 512 MB RAM and 0.1 CPU, sleeps after 15 idle minutes, has an ephemeral filesystem, and has neither shell access nor persistent disks. It can restart at any time; background indexing resumes from PostgreSQL on startup. Large backlogs can span restarts; this is not an always-running worker SLA. Cold starts and local inference at 0.1 CPU can be slow. Do not add keep-alive pings to evade suspension. Render explicitly positions Free for previews/hobby use rather than production guarantees.

Render includes 750 instance-hours/workspace/month. Bandwidth, build minutes and service-initiated outbound traffic have separate restrictions. Stay on Free, avoid paid upgrades, review dashboard usage and billing controls, and leave payment details unset if suspension rather than overage charges is required. Zero cost depends on staying within all providers' allowances; suspension remains possible.

Neon's current published Free allowance is 100 CU-hours/month/project, 1 GB storage/project and 5 GB egress, with five-minute idle suspension. At a constant 0.25 CU, 100 CU-hours is about 400 active hours, not an unlimited database. Verify current terms before provisioning. Monitor table/index/vector storage and compute. No local private database is imported.

References checked for this preparation: [Render Free](https://render.com/docs/free), [compute plans](https://render.com/docs/compute-plans), [Blueprint specification](https://render.com/docs/blueprint-spec), [Neon pricing](https://neon.com/pricing), [direct versus pooled connections](https://neon.com/docs/connect/connection-pooling), [pgvector](https://neon.com/docs/extensions/pgvector).

## Image and model

Build from repository root:

```powershell
docker build -t ghostapply-release -f backend/Dockerfile backend
docker build --target operator -t ghostapply-operator -f backend/Dockerfile backend
```

The default final target is the non-root Node 24 Debian Trixie **runtime**. It has no npm, npx, Yarn, Corepack, Prisma migration CLI or Node build headers. Its health probe uses Node HTTP instead of curl. Runtime setuid/setgid bits are removed. Build the **operator** target from the same reviewed commit for migrations; never select that target for the public Render service. It retains package tooling for a short-lived trusted operator command and is not an internet-facing application image. Do not mount uploads or untrusted archives into it. Both targets preserve the same generated native Prisma client and bundled MiniLM assets.

The image downloads exactly four public files from the immutable Xenova MiniLM revision in [the manifest](../backend/models/manifest.json). Each SHA-256 must match before the build succeeds. The quantized ONNX file is 22,972,370 bytes; no other model variants, private cache or training data are copied. The model card declares Apache-2.0; its pinned card and license text are included under `/app/models`. Existing model identifier, q8 inference, 384 dimensions and processing version remain unchanged.

`EMBEDDING_CACHE_DIR=/opt/ghostapply-models` is image-bundled and readable by the non-root runtime. Runtime local inference is cached-only; no model initialization occurs for an empty/ready knowledge base. `/app/data` and temporary uploads are ephemeral. Saved resume text/vectors live in PostgreSQL; temporary upload files are removed. Never mount or upload the local private cache, backups, resumes or environment into the build.

This is a CPU-only image: `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` remains set during installation and at runtime. A narrowly scoped ONNX dependency override pins `tar` to patched `8.0.2`, with Node 24, Transformers 3.8.1 and ONNX 1.21.0 unchanged. Tar 8 changed its stream API; the unused CUDA downloader is **not** compatible with it. Do not enable that installer without a separately reviewed upstream ONNX change. CPU installation and offline native inference are validated separately; no GPU support is implied.

## Fresh Neon initialization (instructions only)

After release approval, create a **fresh** Free Neon project/database. Select the **direct** endpoint (disable the connection-pooling toggle); the hostname must not contain `-pooler`. Session advisory locks and migrations require session affinity. Both pg and Prisma use this same direct target. Do not enable `pgbouncer=true`.

In a private local environment file outside Git/build contexts, set only the new database URL, with percent-encoded credentials:

```text
DATABASE_URL=postgresql://USER:PASSWORD@DIRECT_HOST/FRESH_DATABASE?sslmode=require&sslaccept=strict&connection_limit=2&pool_timeout=10
```

Do not echo the file or put the URL in shell history. Keep CA verification enabled; never set `DB_SSL_REJECT_UNAUTHORIZED=false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, or the local plaintext fixture exception. The existing raw-pg configuration enforces certificate/hostname verification; Prisma uses `sslaccept=strict`. Real Neon TLS connectivity is a release gate until tested with the approved fresh database.

Run the ordinary migration command from the **operator target built from the exact release commit** on the operator's workstation or an explicitly approved CI job. Render Free has no shell, one-off jobs or pre-deploy hook. **Never put migration execution in the application start command.** The default runtime intentionally cannot run npm/Prisma migration commands.

```powershell
docker run --rm --env-file C:/PRIVATE/neon-migration.env ghostapply-operator npm run db:migrate
```

Review all seven migration directories before execution. They initialize a fresh schema and pgvector; do not use reset/db push. If a migration fails, stop and inspect its sanitized diagnostic; do not retry destructive recovery commands. Verify in Neon's SQL editor:

```sql
SELECT extversion FROM pg_extension WHERE extname='vector';
SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name;
SELECT count(*) FROM users;
SELECT count(*) FROM candidate_profiles;
```

Expect seven completed migrations, no rolled-back/unfinished migration, and initially zero users/profiles. The application validates migration names/checksums and vector schema at startup; it performs no startup DDL.

## Dashboard settings and environment

Review Blueprint settings before creation. Backend: Docker context `backend`, Dockerfile `backend/Dockerfile`, Free plan, single replica, health path `/health`, no disks, no pre-deploy/start override, Render-assigned `PORT`. The application already binds `0.0.0.0`. Frontend: root `frontend`, Node 24, `npm ci && npm run build`, publish `dist`, SPA rewrite `/*` to `/index.html`.

| Variable | Setting |
|---|---|
| `NODE_ENV` | `production` (production entrypoint also enforces it) |
| `PORT` | Render assigned; do not hard-code 3001 |
| `DATABASE_URL` | Secret direct Neon URL above, strict TLS; Prisma pool 2 |
| `JWT_SECRET` | Strong generated secret, at least 32 bytes; never expose to frontend |
| `FRONTEND_URL` | Exact assigned `https://FRONTEND.onrender.com` origin, no slash/path |
| `VITE_API_URL` | Frontend build variable: exact assigned `https://BACKEND.onrender.com` origin |
| `TRUST_PROXY` | `1` for direct Render HTTPS ingress; review if adding another proxy |
| `REGISTRATION_ENABLED` | `false` on the public backend |
| `GREENHOUSE_BOARD_PROFILE` | `fresher`; omit explicit `GREENHOUSE_BOARDS` overrides |
| `RAG_IDLE_MODE` | `on_demand`: startup scan, fetch wake, durable retry deadlines; no empty periodic scans |
| `HEALTHCHECK_MODE` | `liveness`: HTTP health probes do not query/wake Neon |
| `EMBEDDING_CACHE_DIR` | Image default `/opt/ghostapply-models`; do not override with ephemeral cache |
| `GROQ_API_KEY` | Optional backend secret only; omit for deterministic search without generation |

The two HTTPS origins depend on assigned Render service URLs: enter the actual URLs at creation, then rebuild the static frontend if its API origin changes. Do not use wildcards, guessed URLs or HTTP. Backend CORS checks remain exact and credentials are bearer tokens, not cross-site cookies. Add a static-site CSP header in Render with the actual backend origin: `default-src 'self'; connect-src 'self' https://BACKEND.onrender.com; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. Replace BACKEND before publishing. The placeholder is deliberately not an active permissive CSP. Verify TLS, forwarded client IP/rate limits and final headers on the actual host before acceptance.

In liveness mode `/health` returns `status=alive`, `checks=liveness`, `database=not_probed`, `vector=not_probed`. This is not continuous DB readiness certification. Startup still verifies real DB/schema/vector readiness; authenticated status/search exercises the actual database. Empty on-demand workers make no timer-driven DB scans after startup. Cooling documents schedule their real retry deadline; permanently failed documents wait for source changes/operator action. Fetch wakeups during active scans are retained. Writes outside the normal ingestion path require restart/wake for discovery. One process/replica remains mandatory; process-local quotas are not distributed limits.

## Secure first account without opening public registration

Keep public Render registration closed. After migration approval, use a temporary **local** release container pointed at the fresh Neon database with a separate private environment file containing the required production settings, `FRONTEND_URL=http://localhost:5173`, `REGISTRATION_ENABLED=true`, `TRUST_PROXY=0`. This file contains only newly configured deployment secrets, never local private data.

```powershell
docker run --rm --name ghostapply-bootstrap --env-file C:/PRIVATE/neon-bootstrap.env -p 127.0.0.1:3002:3001 -e PORT=3001 ghostapply-release
```

Use the normal registration form/API from this workstation to `http://127.0.0.1:3002/auth/register`; enter the intended email and a unique password of 12–72 UTF-8 bytes interactively, not in a recorded command. This is ordinary bcrypt registration, not a bypass. Confirm normal login, stop **only this temporary container** (`docker stop ghostapply-bootstrap`), securely remove its private bootstrap file, and verify public registration still returns 403. Do not create a personal candidate profile automatically. Do not expose port 3002 beyond loopback. The public backend never needs registration enabled.

A local interactive PowerShell registration request (no password literal in history):

```powershell
$firstEmail = Read-Host 'First account email'
$firstPassword = Read-Host 'Unique password' -AsSecureString
$firstCredential = [System.Management.Automation.PSCredential]::new($firstEmail, $firstPassword)
$firstBody = @{ email = $firstEmail; password = $firstCredential.GetNetworkCredential().Password } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3002/auth/register -ContentType application/json -Body $firstBody | Select-Object message
Remove-Variable firstBody, firstCredential, firstPassword, firstEmail
```

## Recovery and release gates

Keep encrypted backups of the **new production database** outside Git/images. Use direct TLS `pg_dump -Fc` with protected credential input, validate `pg_restore --list`, and restore only into a separately named fresh recovery database before considering a backup valid. Free Neon short history is not a durable independent backup policy. Never restore over the existing local GhostApply database. Roll back the immutable backend image and frontend artifact together; retain compatible additive schema, do not reverse migrations blindly. Confirm `/health`, authenticated status, owner isolation, LLM-free search, zero unneeded indexing and source citations after restart.

Do not deploy until constrained measurements, release-history audit, dependency/OS image findings, exact origin/CSP/proxy settings, strict Neon TLS, quota controls and a fresh-production backup drill have been reviewed. PDF parsing remains in-process, inference cannot be interrupted mid-native-call, and abusive/maximum-size workloads are not certified by small synthetic benchmarks.
