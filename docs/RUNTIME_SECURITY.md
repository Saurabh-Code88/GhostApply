# Final runtime security pass — GO for personal private beta

Baseline: `2b0fbaa57d3ff26718bde9502a8694307c979e99`, branch `feature/ghostapply-v3-rag`.

**GO for the repository release of this personal, registration-closed private beta.** No unresolved high-risk reachable blocker was identified in the current application. This is not a zero-CVE claim, a general public multi-user security certification, or authorization to deploy. Actual Render/Neon acceptance checks remain below. This assessment supersedes the historical [blocked release gate](./RELEASE_GATE.md).

## Final image and bounded changes

- Supported Node **24.23.0**, Debian **13.8 Trixie slim**, pinned base digest; retain glibc/OpenSSL compatibility rather than switching to Alpine.
- [Dockerfile](../backend/Dockerfile): separate `operator` and default final `runtime` targets. Runtime excludes npm/npx, Yarn/Corepack, Node headers and Prisma CLI/CLI engines. Generated Prisma client and its query engine remain.
- Non-root UID 1000, zero effective capabilities in the tested runtime, and all runtime setuid/setgid bits removed. No privileged/host-namespace operation is required.
- Replace curl with a [local Node HTTP health probe](../backend/src/scripts/healthcheck.js); curl, Kerberos and LDAP libraries are absent from the final package inventory.
- Public MiniLM identifier, immutable revision, verified four-file bundle, q8 configuration, 384 dimensions and processing version remain unchanged. No private cache/data is copied. Tar 8 remains CPU-only with the unused CUDA installer explicitly skipped.
- [Integration harness](../backend/integration/render.integration.js) supports a separate operator image, bounded wait for scheduled Docker health recovery and retaining stopped fixture containers. [Native contract](../backend/integration/runtime.image.mjs) verifies tooling removal, privilege bits, capabilities and linkage; [probe regressions](../backend/test/runtimeImage.test.js) verify success/failure responses.

Final image configuration: `sha256:80bea25b4adc05cca9dc36f0dbf9c845e32a58fecdd8b95dc9218b3b399ae078`.
Local OCI index: `sha256:bdc1a140bbea4fd90cc36e92130739eb64329089510c9fe05af9ac6876ad3ac7`.
Size: **1,144,463,084 bytes**. Deployment image pull/cold-start time remains a provider check.

## Security scan and justified exceptions

Official Aqua Trivy **0.77.0**, pinned digest, scanned the exact final image locally with networking disabled and no image/SBOM upload. Public vulnerability database timestamp: `2026-12-04T07:08:40.772872489Z`. No ignore/suppression file was introduced. The [full inventory](./RUNTIME_SECURITY_SCAN.json) groups every baseline and final HIGH/CRITICAL by unique advisory, package/version, fix availability, reachability and applicability; it also retains lower-severity findings.

| Result | Previous image | Final runtime |
| --- | ---: | ---: |
| OS HIGH occurrences | 83 / 26 unique advisories | **46 / 11 unique advisories** |
| Node HIGH occurrences | 19 | **0** |
| CRITICAL occurrences | 1 | **0** |

Final OS counts also include 72 LOW, 68 MEDIUM and 12 UNKNOWN occurrences. Counts repeat source advisories across binary packages and are not counts of independently reachable exploits. Moving to Trixie removes/fixes baseline issues but introduces seven additional unique source-package advisories; these were assessed rather than omitted.

| Remaining advisory IDs | Assessment and evidence |
| --- | --- |
| CVE-2026-76642, CVE-2026-78408, CVE-2026-78409, CVE-2026-78410 | Four privileged mount/nsenter issues repeated across nine util-linux packages (36 occurrences). App never invokes these tools, has zero effective capabilities and no setuid programs. No privileged container or host namespace is required. [Debian mount advisory](https://security-tracker.debian.org/tracker/CVE-2026-76642), [nsenter advisory](https://security-tracker.debian.org/tracker/CVE-2026-78408); stable fixes unavailable. |
| CVE-2026-119373, CVE-2026-119374, CVE-2026-119379 | SQLite FTS5/session heap-corruption paths require crafted SQLite content/operations. App uses PostgreSQL exclusively, imports no SQLite module and accepts no SQLite DB/changeset input. Native inference maps and Prisma dynamic linkage exclude OS libsqlite3. Node's built-in SQLite is not imported. [Debian SQLite assessment](https://security-tracker.debian.org/tracker/CVE-2026-119379); fixed upstream 3.54.0, no stable fix. |
| CVE-2025-69720 | Vulnerable code is `infocmp` CLI analysis, not terminfo data. No request path runs terminal tools; ONNX/Prisma do not link ncurses/libtinfo. [Debian](https://security-tracker.debian.org/tracker/CVE-2025-69720) classifies stable as minor/no-dsa; upstream fix exists. |
| CVE-2026-54369 | Requires privileged pathname-based ACL operations. App is unprivileged, performs no ACL/child-process operations, and native libraries do not link libacl. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-54369) notes ABI-changing fix and stable deferral. |
| CVE-2026-16742 | Affected `systemd-homed` service is absent and not running. Source-package matches on libsystemd/libudev do not establish vulnerable homed functionality in this process. [Debian assessment](https://security-tracker.debian.org/tracker/CVE-2026-16742). |
| CVE-2026-9538 | Affected Perl Archive::Tar module is **not installed**, verified with an offline module-load probe. API never invokes Perl/archive parsing. [Debian component assessment](https://security-tracker.debian.org/tracker/CVE-2026-9538). |

These exceptions apply only to this image and current code paths. Re-review on changes to native dependencies, SQLite/terminal/archive/subprocess features, privilege configuration or exposed services. Do not expose package tools or development servers to users. Do not run the image privileged or mount host namespaces/fstab authorizations.

The baseline MiniZip CRITICAL was a Bookworm source-package false positive; Trixie zlib is vendor-fixed and the final scanner no longer reports it. Baseline curl/GSS/LDAP libraries are removed. The separate operator image **still has global npm tar 7.5.22**: it is a trusted short-lived local migration tool, not the public service. It must consume only the reviewed pinned repository/lockfile, never untrusted archives or arbitrary install commands. `npm run db:migrate` invokes its already-installed Prisma CLI; migrations are never run at app startup.

The historical frontend Vite/esbuild development-server advisories remain outside compiled static-site execution. Do not run dev/preview servers in production. No forced audit fix, blind dependency upgrade or new infrastructure dependency was introduced.

## Final validation and measured limits

- **262/262 backend tests** in the exact final Linux image with networking disabled; includes the previous 260 and two HTTP-probe checks.
- **12 frontend tests**, production build and **40 mocked browser checks** passed. Completed frontend/browser results were reused because frontend code/artifacts were unchanged. No browser errors or real provider requests.
- Fresh-start network-disabled MiniLM inference passed under **512 MiB, 0.1 CPU, no swap**. Verified unchanged ONNX 1.21.0, Transformers 3.8.1 and application tar 8.0.2. No tar parser loaded by native CPU inference.
- Separate operator image applied all **seven migrations to a fresh disposable PostgreSQL/pgvector database**. Runtime Prisma connectivity, owner isolation, private registration, LLM-free company search, cited eligibility, missing-Groq fallback, automatic indexing, unchanged-vector preservation, concurrent mocked fetch/search, restart readiness and graceful shutdown passed.
- Final Docker health is **healthy**, failure streak zero; final scheduled probe entries all passed. Probe startup at 0.1 CPU required a **15-second whole-process budget**; HTTP timeout remains four seconds. Earlier five-second attempts and an intermediate transient timeout are documented as rejected configurations/test observations, not silently discarded. The harness waits for the actual scheduled post-restart probe and permits Docker's normal retry recovery.
- Blueprint validated against the current official schema. No Blueprint change is needed: Render builds the default runtime target. Never select the operator target for the public service.

Local synthetic measurements, not Render performance guarantees:

| Measurement | Final constrained run |
| --- | ---: |
| Startup | 27.01 s |
| Peak application cgroup memory | 131.99 MiB |
| Idle / warm memory | 37.16MiB / 512MiB / 123.1MiB / 512MiB |
| Restart + synthetic four-chunk indexing | 41.46 s |
| Eight mocked boards / concurrent fetch and search | 2.80 s |
| Direct Docker probe wall times | 3.30 / 6.22 s |
| Graceful shutdown | 0.62 s, exit zero, no OOM |

See [complete integration results](./RUNTIME_SECURITY_INTEGRATION.json) and [validation summary/native linkage evidence](./RUNTIME_SECURITY_VALIDATION.json). The sample is bounded (32 mocked jobs); large backlogs, maximum-size PDFs and abusive traffic are not certified. Free-tier sleeping, ephemeral filesystems, CPU latency and quota suspension remain operational limitations.

## Data preservation and cleanup

After Docker recovery and at final verification, [read-only fingerprints](./RUNTIME_SECURITY_PRESERVATION.json) match the original database: 575 historical jobs, 285 indexed documents, 2,113 valid passages, three resumes, existing profile/account rows, all vectors, 20 indexes and seven migrations. Original `ghostapply_pgdata` volume is intact; PostgreSQL and existing Redis remain healthy. No original data writes or unrelated migrations occurred. No live Greenhouse/Groq calls, private exports, re-embedding, deployment or paid resources.

Temporary validation processes are stopped. Containers, their local synthetic fixture databases and scanner cache are retained as requested; no existing containers/volumes were deleted or pruned. Private temporary fixture env files were removed by the harness. Build contexts still exclude secrets, uploads, backups and caches. [Outgoing Git audit](./RUNTIME_SECURITY_GIT_AUDIT.json) covers tracked/outgoing objects and non-ignored working files; its heuristic limits remain explicit.

## Operator procedure and provider-specific acceptance

Use the updated [Render runbook](./RENDER.md): build the operator target separately for workstation migrations, and the default runtime for the service and loopback-only ordinary first-account bootstrap. Keep public registration disabled. No external account/database was initialized here.

Before an actual deployment: verify exact HTTPS API/frontend origins and CSP, proxy/rate-limit behavior, Render startup/health deadlines and image pull, real free-tier availability/quotas, and single-replica operation. Create only a fresh Neon database using direct session-affine strict-TLS connections; verify pgvector, connection limits, suspend behavior, migrations and backups/recovery. Never import the local private database. Actual provider connectivity is not certified by local disposable tests.

## Changed files

[Dockerfile](../backend/Dockerfile), [health probe](../backend/src/scripts/healthcheck.js), [probe tests](../backend/test/runtimeImage.test.js), [constrained harness](../backend/integration/render.integration.js), [native contract](../backend/integration/runtime.image.mjs), [Render instructions](./RENDER.md), this report, [scan inventory](./RUNTIME_SECURITY_SCAN.json), [integration results](./RUNTIME_SECURITY_INTEGRATION.json), [validation summary](./RUNTIME_SECURITY_VALIDATION.json), [preservation results](./RUNTIME_SECURITY_PRESERVATION.json), and [Git audit](./RUNTIME_SECURITY_GIT_AUDIT.json). Exact local commit and branch-only push outcome are recorded in the final handoff.
