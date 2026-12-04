# Final repository release gate — blocked

Baseline: `419d81b8a20516095be1ac0a56c9c354ce0f3149`, branch `feature/ghostapply-v3-rag`. No push or deployment was performed. The conditional push authorization has not been activated: unresolved high-severity image findings remain. This report supersedes the historical Session 07 image/dependency assessment.

## Dependency investigation and bounded fixes

The application path was `@huggingface/transformers@3.8.1 → onnxruntime-node@1.21.0 → tar@7.5.24`. The [security inventory](./RELEASE_GATE_SECURITY.json) records all 19 associated GHSA IDs and affected ranges. Most require 8.0.0; [GHSA-7c32-79xj-j3jp / CVE-2026-140240](https://github.com/advisories/GHSA-7c32-79xj-j3jp) requires **8.0.2**. A narrow ONNX-scoped override pins that minimum aggregate patched version. Production backend `npm audit --omit=dev` now reports zero vulnerabilities. No forced audit fix or broad dependency upgrade was used.

ONNX imports tar only in its optional CUDA artifact installer. The supported production CPU path explicitly sets `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` at build and runtime. The [tar 8 changelog](https://github.com/isaacs/node-tar/blob/v8.0.2/CHANGELOG.md) changes stream APIs: this override is **not a claim of CUDA installer compatibility**. Do not enable CUDA without a separately reviewed upstream dependency change. Node 24 satisfies tar's Node >=22 requirement. The new [dependency contract](../backend/integration/release.dependencies.mjs) verifies the skip installer, exact dependency versions, network-disabled native CPU inference, 384 dimensions, and absence of the tar parser from active inference modules. Transformers, ONNX, model revision, q8 assets and processing version remain unchanged.

Six available Debian package updates were also applied: four PAM packages for CVE-2025-6020, libzstd1 for CVE-2026-124851, and zlib1g for [CVE-2026-85091](https://security-tracker.debian.org/tracker/CVE-2026-85091). Exact versions are recorded in the inventory. No private cache or data entered the image.

## Image scan and release decision

Official Aqua Trivy 0.77.0, pinned by digest, scanned exported final production image `sha256:201e0c3b1cfe018ec655053e2c678c3db01d5039f12c31e857845e3d34ada017`. The final scan used a local vulnerability database with networking disabled. No image, SBOM or private data was uploaded to a scanning service. No findings were suppressed.

| Target | Baseline HIGH | Final HIGH | Final CRITICAL |
| --- | ---: | ---: | ---: |
| Debian packages | 89 | 83 | 1 |
| Node packages in image | 37 | 19 | 0 |

These are package/advisory occurrences, including duplicate advisories across binary packages. The complete severity counts, inventory, scanner digest and database timestamps are in the [security report](./RELEASE_GATE_SECURITY.json).

The remaining Node HIGH findings belong to the image's **separate global npm tar@7.5.22**, not the patched application dependency. This is build/operator tooling retained in the image; it is not called by application request handling. It remains unpatched. Changing that tar to a new incompatible stream API without validating npm would be unsafe.

The raw CRITICAL is CVE-2023-45853. [Debian's tracker](https://security-tracker.debian.org/tracker/CVE-2023-45853) says Bookworm's zlib source does not build the affected MiniZip code. Neither minizip nor libminizip1 is installed in the final image. This vendor assessment explains the source-package false positive without concealing the scanner row.

Remaining OS HIGH findings include ncurses memory corruption and curl/library issues; many lack a fixed Bookworm version in this scan. Some other findings concern daemons or local tools absent from normal API execution. A complete evidence-backed reachability clearance was not established. **These findings remain a release blocker; no blanket waiver is asserted.** A reviewed base-image/tooling remediation and rescan are required before a push can be authorized by this gate.

The frontend audit also retains one HIGH Vite and one MODERATE esbuild package finding, with advisory detail in the inventory. These affect development/build server tooling, not execution of the compiled static site. Never expose Vite dev/preview servers as production services. No blind major frontend toolchain upgrade was made during this bounded remediation.

## Validation

- 260 backend tests passed in the final Linux production dependency image with networking disabled.
- 12 frontend tests and the production build passed; JavaScript 203.24 kB (64.27 kB gzip), CSS 36.27 kB (8.05 kB gzip).
- All 40 mocked browser checks passed, with no browser errors.
- Bundled offline MiniLM inference passed after a fresh container start with no network, 512 MiB, 0.1 CPU and no swap.
- Fresh disposable PostgreSQL/pgvector validation applied all seven migrations, verified sanitized unmigrated startup, private registration, authentication and profile isolation, company-constrained LLM-free search, automatic indexing, evidence citations, unchanged-vector preservation, provider fallback, restart recovery and graceful shutdown.
- Current official Render Blueprint JSON-schema validation passed. The existing free Docker/static-site Blueprint, SPA route, build directories and separate migration procedure remain applicable.

The [integration report](./RELEASE_GATE_INTEGRATION.json) records synthetic constrained measurements: startup 25.08 s, peak 127.86 MiB, idle 37.89 MiB, warm 122.1 MiB, fixture indexing 38.00 s, concurrent mocked fetch/search 2.06 s, and shutdown 1.83 s without OOM. Eight mocked boards supplied 32 fixture jobs. These are local constrained measurements, not provider performance guarantees. The final image is 1,195,816,575 bytes. The dependency-test installer timeout was increased from 10 to 60 seconds for 0.1 CPU; application timeouts were not relaxed.

## Data and release audit

The [preservation check](./RELEASE_GATE_PRESERVATION.json) confirms unchanged original table fingerprints, vectors, indexes and migrations: 575 historical jobs, 285 indexed Greenhouse documents, 2,113 passages, three resumes and the existing candidate profile. No original database writes, migrations, re-embedding, employer requests or Groq requests were performed. Disposable fixture data remains local; temporary test containers and network were removed.

The [outgoing Git audit](./RELEASE_GATE_GIT_AUDIT.json) scans tracked files, outgoing Git blobs relative to locally available remote refs and non-ignored working files. Database URL matches receive contextual synthetic/placeholder review. It is a redacted heuristic audit, not proof of absence of every secret or personal fact. Docker context exclusions were reviewed for credentials, backups, uploads and caches.

## Remaining provider checks after security clearance

Follow the [Render runbook](./RENDER.md). Verify actual free-tier availability and quotas, image pull/cold-start behavior, health deadlines, assigned PORT, proxy trust, exact HTTPS frontend origin and CSP/API URLs. Create only a fresh Neon database using its direct session-affine endpoint and strict certificate verification; confirm pgvector, pool limits, suspend/compute behavior and backups. Run migrations separately using the documented operator procedure; keep registration closed except for controlled first-account bootstrap. Do not import local private data. None of these provider operations was performed here.

## Changed files

- [Backend dependency manifest](../backend/package.json) and [lockfile](../backend/package-lock.json).
- [Production Dockerfile](../backend/Dockerfile).
- [Offline dependency contract](../backend/integration/release.dependencies.mjs).
- [Render runbook](./RENDER.md).
- This report, [security inventory](./RELEASE_GATE_SECURITY.json), [validation summary](./RELEASE_GATE_VALIDATION.json), [integration measurements](./RELEASE_GATE_INTEGRATION.json), [preservation results](./RELEASE_GATE_PRESERVATION.json), and [Git audit](./RELEASE_GATE_GIT_AUDIT.json).

The local commit containing this report is the release-gate remediation commit; its exact hash is provided in the final handoff. No branch was pushed.
