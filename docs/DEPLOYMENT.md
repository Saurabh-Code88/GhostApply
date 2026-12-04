# GhostApply production deployment and rollback runbook

For the selected zero-cost Render/Neon target, use the [Session 07 provider runbook](./RENDER.md) and its measured limitations. The persistent-cache and 1 GiB recommendations below describe the earlier generic baseline.

Session 06D prepares artifacts only. No provider, account, paid resource, remote database or deployment was created. Session 07 must resolve the release gates in [the readiness report](./SESSION_06D.md).

## Proposed architecture

```mermaid
flowchart LR
  U[Browser over HTTPS] --> F[Static React hosting or non-root nginx]
  U --> E[Trusted HTTPS ingress]
  F --> E
  E --> B[One Node 24 backend process]
  B --> P[Private PostgreSQL with pgvector]
  B --> M[Persistent local public MiniLM cache]
  B --> G[Greenhouse public endpoints: explicit fetch only]
  B --> Q[Optional Groq: explicit Ask only]
```

Prefer static hosting plus one persistent backend container and managed PostgreSQL. A same-origin edge route for `/api`, `/auth` and `/health` avoids browser CORS configuration when available. Otherwise compile the exact HTTPS backend origin into the static frontend and permit only the exact frontend origin in the backend. No particular provider or free allowance is assumed.

For a single host, [production Compose](../compose.production.yml) provides the existing static nginx proxy plus the backend, with no database port or database container. It needs an external trusted TLS ingress; the loopback-only HTTP listener is not public production HTTPS. PostgreSQL must have private network access/firewall controls. Do not use development Compose as a public production database service. The existing local container was observed bound to all interfaces on 5433; this session did not modify it. Keep that local port firewalled and do not copy that exposure to production.

Serving React inside Express could remove one small proxy process, but requires separate SPA routing, HTML caching and CSP handling from the current API's restrictive headers. It does not remove the memory cost of inference or the HTTPS ingress. It is deferred under feature freeze; static hosting or the already validated nginx proxy is the simpler release path.

## Resource requirements

Use **one backend replica/process**, one vCPU, **1 GiB RAM as the initial provision**, persistent model storage and enough image/build disk (allow at least 5 GiB runtime disk and additional build workspace). This is a conservative initial recommendation, not a production load certification. PostgreSQL has a separate memory/storage budget, at least ten available connections for the app plus operator/migration headroom, and capacity for text, vectors, indexes and backups. Avoid serverless request-only hosts that suspend background workers or discard model caches.

Cached core-workload tests passed at 256, 512 and 1024 MiB, but used synthetic payloads and excluded the complete API/ORM process. The full API was validated at 1 GiB with a small synthetic corpus. Neither 256 nor 512 MiB is certified for all live workloads. Keep the measured 23-board synthetic payload and earlier real-response replay limitations in mind; the per-board maximum response allowance is much larger than typical fixtures. Review [resource results](./SESSION_06D_RESOURCES.json) before changing limits.

Production admits one active ingestion run per process, two board workers (process network ceiling three), one background indexing operation, one inference operation, one expensive foreground RAG operation, bounded foreground/background admission and no unbounded queue. Discovery also caps retained normalized descriptions at 16,777,216 UTF-16 code units per fetch (up to 32 MiB for string storage, excluding object overhead); a board exceeding that budget fails as a whole with a visible capacity error, preserving previous records. Raw pg pool maximum is six; Prisma `connection_limit` must be explicitly 1–4 (recommend three), with bounded `pool_timeout`. Keep query timeouts and the 45-second shutdown deadline; provide at least 60 seconds termination grace.

Horizontal scaling is unsupported without redesigning admission/rate-limit coordination: per-process rate limits, model memory, background retry scanning and expensive-operation gates multiply across replicas. Owner advisory locks protect publication, but are not a cluster resource quota or a distributed fairness guarantee. Do not increase replica count to solve a memory problem.

## Environment reference (no secret values)

Copy [the production template](../backend/.env.production.example) privately to `backend/.env.production`, or inject equivalent values through the host secret store. Never commit it. Do not copy the local user's database or profile to a provider.

| Variable | Production rule / default |
|---|---|
| `NODE_ENV` | Exactly `production`; only development/test/production accepted |
| `DATABASE_URL` | Required PostgreSQL URL with credentials, database identity, `sslmode=require&sslaccept=strict&connection_limit=3&pool_timeout=5`; URL-encode credentials privately |
| `JWT_SECRET` | Required strong independently generated secret, at least 32 bytes; placeholders/repeated weak values rejected. Generate 48 random bytes through a secret manager |
| `FRONTEND_URL` | Required comma-separated exact HTTPS origins, no paths, wildcard, credentials or trailing slash. Loopback HTTP is reserved for local validation |
| `PORT` | Usually host-assigned or 3001; avoid port 0 outside tests |
| `TRUST_PROXY` | 0, 1 or 2 exact trusted hops. Default 0; determine from actual network path |
| `REGISTRATION_ENABLED` | Strict `true`/`false`; defaults false in production, true in development. Production Compose forces false |
| `DB_SSL_REJECT_UNAUTHORIZED` | Keep true; production refuses false |
| `DB_ALLOW_INSECURE_LOCAL` | Default false. Explicit true permits plaintext only for `postgres`, localhost or loopback with no sslmode; for isolated internal/local tests only, never managed public DB access |
| `EMBEDDING_PROVIDER` | Production local only; no hosted fallback |
| `DATA_DIR` | Writable persistent directory, image default `/app/data` |
| `EMBEDDING_CACHE_DIR` | Recommended `/app/data/models`; otherwise DATA_DIR/models, then backend-relative `.cache/models` |
| `RAG_EMBEDDING_CONCURRENCY` | Production one |
| `RAG_EMBEDDING_BATCH_SIZE` | Default four, validated 1–8; retain four |
| `RAG_CHUNK_TOKENS`, `RAG_OVERLAP_TOKENS` | Defaults 224/24. Changes invalidate processing manifests; do not change existing corpus settings casually |
| `RAG_EMBEDDING_VERSION` | `minilm-l6-q8-mean-l2-v1`; change only for reviewed asset/version changes |
| `GREENHOUSE_BOARD_PROFILE` | Recommend `fresher` for first separately authorized production fetch; baseline/early_career supported |
| `GREENHOUSE_BOARDS` | Optional explicit unique verified token subset, maximum 25; overrides profile. Leave unset unless deliberately controlled |
| `GROQ_API_KEY` | Optional. Absent key leaves discovery, indexing and LLM-free retrieval available |
| `GROQ_MODEL_FAST`, `GROQ_MODEL_QUALITY` | Existing model selections; runtime uses fast model for Ask; no new service |
| `VITE_API_URL` | Frontend build-time setting: empty for same origin, otherwise exact HTTPS backend origin. Never a credential. Runtime env cannot change the compiled URL |
| `API_CONNECT_ORIGIN` | nginx CSP runtime origin must agree with compiled VITE_API_URL; empty for same origin |
| `ONNXRUNTIME_NODE_INSTALL_CUDA` | Build uses `skip`; no GPU required |

JWT purpose/issuer/audience, HS256 and one-hour expiry are fixed in code. Password hashes use bcrypt cost 12; accepted passwords are at least 12 characters and at most 72 UTF-8 bytes on registration. There is no password-reset or verified email invitation feature.

Prisma's Rust-engine TLS certificate policy differs from node-postgres. Require `sslaccept=strict` as well as `sslmode=require` ([Prisma TLS documentation](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql)). The pg pool independently enforces certificate verification. A private-CA provider requires a separately tested trust mount for both clients; do not disable validation to resolve certificate errors. Provider-specific TLS connectivity is a Session 07 gate.

## Fresh initialization and release checklist

1. Select a private, empty PostgreSQL database with pgvector support. Confirm the exact target and operator role through a private service file or secret store. Do not import local users, resumes, profiles or jobs.
2. Verify backups/restore policy and retention before allowing production writes. Assign an operator migration role with extension/DDL rights; runtime role should have only required schema reads/writes after setup. Prisma migration history must remain readable.
3. Build the committed images with the lockfiles and pinned base digests:

   ```sh
   docker build -t ghostapply-backend:RELEASE -f backend/Dockerfile backend
   docker build -t ghostapply-frontend:RELEASE -f frontend/Dockerfile frontend
   ```

   Split hosting: pass `--build-arg VITE_API_URL=https://api.example.invalid` when building the frontend. These are example public origins, not deployment targets. Run Linux builds on the deployment architecture; validated architecture is amd64, not ARM. CI should audit npm and scan OS layers before release.

4. Validate the schema and apply only the seven reviewed migrations to the new database using a separately supplied private migration environment:

   ```sh
   docker run --rm --env-file /private/ghostapply-migration.env ghostapply-backend:RELEASE npx prisma validate
   docker run --rm --env-file /private/ghostapply-migration.env ghostapply-backend:RELEASE npm run db:migrate
   ```

   Neither container entrypoint nor Railway start applies migrations. Verify `SELECT extversion FROM pg_extension WHERE extname='vector'`, seven completed migration rows, vector(384) columns, RAG chunks, retries, candidate profile table and existing indexes. Startup checks migration names/checksums/completion and required tables, while health checks vector readiness; this is not an exhaustive schema-drift detector.

5. Create the persistent model volume with UID/GID 1000 ownership for the backend. Populate it only with verified public MiniLM assets, using a reviewed cached copy or an explicitly authorized one-time model download. Do not copy all local cache/data directories or any database backup. A one-time public model initialization command, run only when approved, is:

   ```sh
   docker run --rm -v ghostapply_production_models:/app/data/models ghostapply-backend:RELEASE node --input-type=module -e "import {generateEmbedding} from './src/utils/embeddings.js'; await generateEmbedding.getLocalPipeline({localOnly:false});"
   ```

   This downloads public model assets only and supplies no user input. It was **not run** in Session 06D. Record asset checksums, model identifier, q8 dtype, 384 dimensions and processing version. Runtime RAG uses cached-only access and never silently downloads a missing model. Verify a container restart can reuse the same mounted cache; volume loss degrades readiness for pending work and search to keyword mode.

6. Configure TLS ingress and exact origins. Never expose the backend directly when trusting proxy hops. At a direct trusted edge-to-backend deployment, the edge must overwrite forwarded headers and enforce HTTPS/HSTS. In the nginx example, incoming X-Forwarded-For is overwritten with the immediate peer. If another ingress sits before nginx, configure nginx's real-IP handling for that ingress's exact trusted addresses before relying on per-user IP limits; otherwise all clients share the ingress IP. Do not blindly preserve arbitrary forwarding headers or set trust proxy to true.
7. Keep registration closed. To bootstrap a first account, restrict access to the operator at the ingress, temporarily enable registration in an isolated operator-controlled instance of the same release, register normally over HTTPS, then close registration and restart before removing the network restriction. Production Compose deliberately forces it closed; a separate explicit one-off registration instance/configuration is required. Do not add accounts with SQL or bypass password hashing. Private beta accounts must be created through that controlled flow. There is no invitation/email verification mechanism.
8. Start the backend and static frontend. In a reviewed single-host setup use `docker compose -f compose.production.yml up -d --build`; do not combine this file with development Compose or delete volumes. The volume is persistent across restarts. Secrets are in the private environment file, not the image.
9. Verify `/health`, unauthenticated API rejection, registration 403, normal login, owned browsing/profile isolation, empty KB readiness behavior, model cache access, worker idle/recovery, secure application links and optional-provider fallback. Trigger no job fetch or Groq request until separately authorized. On a fresh database the KB is empty; no local private corpus is preloaded.
10. Run authenticated manual acceptance with a synthetic/approved account. Confirm applied employer/role constraints, source citations and partial KB states. Record image digest, application commit, migration checksums and model asset manifest before enabling a first controlled fetch.

## Operations, privacy and recovery

Global requests are capped at 120/minute/process. Login/registration also have IP and hashed-account windows. Fetch is two requests/owner/15 minutes; production allows one active fetch globally. RAG is six requests/owner/minute, one expensive request/process, 800-character questions and bounded SQL/context/source limits. Resume routes are authenticated and rate limited; uploads allow one PDF up to 5 MiB with bounded multipart fields/parts and UUID temporary names. JSON is 64 KiB; compressed JSON request bodies are rejected. Proxy body/time limits must be compatible, never larger without review.

Do not log request bodies, Authorization headers, passwords, SQL parameters, database URLs, candidate facts or resume text. API errors and startup diagnostics are sanitized. Disable provider/SQL debug logging. Ingress access logs should omit query strings and sensitive headers; configure retention and account deletion procedures before broad access. Local bearer storage remains exposed to an XSS compromise; CSP, dependency patches and one-hour expiry reduce but do not eliminate that risk. No automatic private-data transmission occurs in active retrieval. The legacy `/api/resumes/profile` remains an explicit externally processed operation; keep GROQ_API_KEY absent if that is unwanted.

Worker recovery uses durable PostgreSQL pending/retry state and owner keyset rotation. Unchanged fingerprints are skipped; invalid documents stop after tracked permanent failure and retryable failures cool down with bounded backoff. Stale evidence is excluded until atomic publication. Missing model/DB/provider availability does not erase previous vectors. A process terminated during inference can leave work pending; restart scans it. The worker does not provide distributed quotas or guaranteed wall-clock completion. Native inference cannot be cancelled mid-call; 45-second forced termination leaves durable work recoverable.

## Backup and restore drill

Use provider-native encrypted backups/PITR where available plus a tested operator custom-format backup. Keep private backups outside Git, web roots, model volumes and container build contexts. A service file and password file can provide credentials without putting them in command arguments:

```sh
pg_dump --dbname='service=ghostapply-admin' --format=custom --file=/private/backups/ghostapply_TIMESTAMP.dump
pg_restore --list /private/backups/ghostapply_TIMESTAMP.dump
```

Confirm the service points to the intended production database. Restore to a **new uniquely named isolated database**, never over the running original. Configure a separate `ghostapply-restore` service pointing only to that new database, verify `current_database()` first, then:

```sh
pg_restore --dbname='service=ghostapply-restore' --no-owner --exit-on-error /private/backups/ghostapply_TIMESTAMP.dump
```

Compare table counts, deterministic row fingerprints including vector bytes, migrations, index definitions and owned retrieval. Record the restore time and required privileges. Remove only the confirmed drill database after operator review; never use a blanket cleanup or restore over the original. This session performed no backup export and no external data transfer.

## Rollback

Keep the previous image digest, environment version and model manifest. Stop admission, let the backend drain (60-second host grace), and restart the last compatible image with the same database/model volume. Session 06D has no migration, so code rollback does not require a schema rollback. Do not reset migrations, drop historical tables or regenerate the corpus. If a future schema change is incompatible, restore the backup into a new database, validate it and switch the private connection target only through an approved recovery action. A failed startup must not automatically migrate or restore anything.

## Reproduce offline/disposable validation

From backend, after building the two local `ghostapply-s06d-*:local` images:

```sh
node integration/production.resources.js --cached-only
node integration/production.integration.js --disposable-session06d
```

The first mounts only the public cached model, disables container networking and swap, and measures three memory limits with synthetic text/boards. The second validates the original URL identity locally, creates a unique `ghostapply_s06d_*` database, writes only synthetic fixtures there, runs ordinary Prisma migrations in Linux, and stops/removes only its own containers/network. It retains the disposable database for inspection, removes its temporary secret file, and performs no live provider requests. Run only on the documented local Docker/5433 test environment. Existing worker/candidate integration suites remain available for deeper fault/retry coverage.
