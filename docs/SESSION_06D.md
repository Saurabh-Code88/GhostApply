# Session 06D — Production hardening and deployment readiness

Baseline: `38750ada67712a9108e22447089cb5397d8ade20`, branch `feature/ghostapply-v3-rag`. The initial worktree was clean. UTC validation timestamps are recorded in the JSON artifacts (2 December 2026 in India).

## Assessment

Prepared for a **controlled single-instance private beta**, subject to the provider-specific TLS/ingress, backup recovery and OS-image scanning gates below. This is not approval for unrestricted public registration or a certification of a free hosting tier. No deployment or external user-data migration occurred.

Recommended initial backend provision: **one vCPU, 1 GiB RAM**, persistent public MiniLM cache, private managed PostgreSQL/pgvector and sufficient image/build disk. Static React hosting can be independent. The existing nginx same-origin proxy is also validated. Neither 256 nor 512 MiB is certified for the complete production workload, although the isolated synthetic core workload passed both limits. No Redis, paid resource or extra AI dependency was introduced.

See [deployment, environment, initialization, backup and rollback runbook](./DEPLOYMENT.md) and [machine-readable validation summary](./SESSION_06D_VALIDATION.json).

## Correctness fixes

Employer names were supported as explicit API filters but never inferred from query wording. Explicit phrases such as “internships at Rubrik” now use known verified catalog names to populate the existing mandatory company filter. Explicit filter values, including null, retain precedence; unknown/ambiguous employers and ordinary technology mentions do not become company constraints. This is a conservative single-company grammar, not a general entity parser or invented alias catalog.

Read-only evaluation of the actual stored corpus returned **2 Rubrik internships and no unrelated companies**, with company, India, internship and software-role alternatives visible in applied constraints. The CPD and UI postings retain source-backed academic restrictions. Evaluation used no personal profile/resume and no Groq. [Results and evidence-cleanup comparison](./SESSION_06D_RETRIEVAL.json).

Display extraction suppresses corporate funding/milestone announcements even after a requirements heading, a bounded set of generic culture passages observed in the stored postings, standalone About headings and clauses ending incompletely in “by”/“for”. Original current passages remain accessible. Independent full-document eligibility/citation logic is preserved; no corpus embeddings or processing manifest were changed. In the read-only comparison, selected CPD clauses fell from 12 to 8, and UI from 12 to 9; these are descriptive counts, not a precision score.

Eligibility labels use an em dash instead of a question mark. Repeated adjacent requirement quotations are displayed once while distinct checks and citations remain visible. Academic, dates, duration and general availability remain separate facts rather than being collapsed into unsupported eligibility assumptions.

## Configuration and security audit

- A dedicated production entrypoint forces production policy and never loads the private development environment. Container/Railway and npm production startup use it.
- Production rejects missing/weak secrets, missing/exact-insecure origins, malformed DB targets, disabled certificate verification, unbounded Prisma connection settings, non-local embedding providers, parallel inference settings and invalid Greenhouse/RAG settings. Diagnostics distinguish invalid configuration, unavailable database, missing/changed migrations and port conflicts without reflecting supplied values.
- Managed database connections require TLS plus Prisma strict certificate verification; raw pg independently enforces verification. A deliberately explicit plaintext exception is limited to local/internal fixture hostnames. Provider-specific TLS certificates remain untested remotely.
- Production registration defaults closed (and production Compose forces closed), preventing arbitrary self-created accounts from acquiring fetch/index/Groq capacity. Controlled operator registration is documented; no authentication bypass, invitation service or profile auto-population was added.
- Existing purpose-bound HS256 JWTs expire in one hour; bcrypt cost 12, generic login/registration responses, hashed-account/IP rate limits, current-user verification and owner-scoped queries remain in place. Existing behavioral owner-isolation tests are retained.
- JSON remains 64 KiB and compressed bodies are explicitly rejected. Uploads remain one 5 MiB PDF with UUID temporary names; multipart fields, parts and headers are bounded and temporary files are removed. Legacy upload/profile/embedding operations now share the existing expensive-operation gate; legacy local embeddings also share foreground inference admission and require cached assets in production.
- Production fetch admission is one run globally per process. Public response limits remain 32 MiB/board, 15 seconds/request, two board workers and three actual requests/process. Retained normalized descriptions are capped at 16,777,216 UTF-16 code units per fetch (up to 32 MiB of string storage, excluding object overhead): a board exceeding that budget fails visibly as a whole, rather than adding truncated documents. Previous jobs remain preserved.
- SQL remains parameterized and owner scoped; candidate profile requests cannot set another owner. Active Groq evidence selection receives public employer evidence rather than candidate facts or resume text. Prompt data is untrusted; evidence IDs, provenance, fingerprint and owner checks remain enforced. The separate legacy resume-profile endpoint is still explicitly externally processed if called with a configured key; this is documented.
- React escapes evidence, unsafe application URL schemes/credentials remain rejected, links use the existing safe external-link behavior, and the static frontend carries a restrictive CSP. Frontend API configuration rejects credentials, paths and insecure non-local production origins.
- No passwords, tokens, database URLs, private profile fields or resume contents are included in logs/reports/images. Private environment, recovery/key material, caches and uploads are excluded from Git/build contexts. Original private environment files were not modified.

### Dependency findings

Targeted compatible lockfile updates addressed Axios/Express and affected transitive HTTP/build packages. Multer moved from deprecated 1.x to 2.5.0 with the same disk-upload API. A narrowly scoped Sharp 0.35.5 override addresses the native image decoder advisory without a Transformers major upgrade; actual cached Linux text inference passed with Transformers 3.8.1 and that override. See [Sharp advisory](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) and [proxy-addr advisory](https://github.com/advisories/GHSA-jqcg-44mw-7w3h).

Final npm snapshot: **zero known backend production advisories**; backend development tooling retains **two moderate** findings (nodemon/minimatch); frontend build/development tooling retains **one high and one moderate** (Vite/esbuild). These tools are absent from the nginx runtime. No forced audit fix or blind framework major upgrade was performed. Keep build/development environments private and isolated; a reviewed Vite/toolchain major upgrade remains follow-up work, not a claim that the findings are fixed. Npm audit is not an OS/native-library security certification. [Exact advisory inventory](./SESSION_06D_SECURITY.json).

## Docker, Linux and runtime validation

Node **24.23.0** on Linux amd64, Prisma **5.14.0**, glibc, OpenSSL and libgomp passed clean container build/generation/query validation. Base Node/nginx images are digest-pinned, installs use lockfiles, npm build cache is removed, and runtime users are non-root. Functionally repeatable builds are validated; Debian package repositories are not a bit-for-bit frozen OS snapshot. Rebuild and scan a release deliberately.

The first build exposed ONNX's obsolete automatic CUDA artifact download. CPU-only installation now explicitly skips CUDA; no GPU is required. Model weights are not bundled or downloaded at image build/startup. Cached public weights were mounted read-only during inference/indexing tests and reused across containers. The optional one-time public cache initialization command is documented but was not executed.

Fresh disposable database **ghostapply_s06d_1796161404172** received all seven migrations through ordinary Linux Prisma migrate deploy. An unmigrated startup failed safely. Normal fixture login, closed registration, profile isolation, pgvector readiness, compiled React/CSP, /auth and /api routing, idle worker, native cached automatic indexing, cited cohort conflict, missing-Groq retrieval fallback, unchanged-refetch vector preservation, restart readiness and zero-exit SIGTERM shutdown passed. The fixture DB is retained; its containers/network and temporary secret file were removed. [Integration results](./SESSION_06D_INTEGRATION.json).

The worker fault integration also passed durable invalid-document failures, missing-model cooldown, six-attempt exhaustion, fingerprint reset, owner rotation, restart recovery, source-change publication rejection, duplicate index protection and search during inference. Its old pre-role-filter fixture query was corrected to a technology-only query; the test purpose and strict role behavior are preserved. [Worker results](./SESSION_06D_WORKER.json).

## Measurements and interpretation

| Measurement | Observed result |
|---|---:|
| Final full-container time to healthy, including Docker startup | 11.17 s |
| Earlier container startup run | 2.98 s (local load/cache variation; not an SLA) |
| Idle / model-warm container memory | 45.48MiB / 1GiB / 139.8MiB / 1GiB |
| Automatic fixture indexing, including idle recovery delay | 12.37 s for 4 chunks |
| Full-container graceful stop | 1195.22 ms, exit 0, no OOM |
| Observed database connections | 4 including the fixture observer; configured app maximum 6 pg + 3 Prisma |
| Backend / frontend image bytes | 1,144,806,733 / 90,465,129 |
| Frontend JS / gzip | 203.20 kB / 64.26 kB |
| Frontend CSS / gzip | 36.27 kB / 8.05 kB |
| Windows cached worker synthetic throughput | 4.17 documents/s, six small documents |
| Windows native foreground retrieval during indexing | 225.32 ms |
| Windows worker peak process RSS | 169.25 MiB |

The Windows worker batch durations ranged 135.18–411.94 ms, model initialization 480.97 ms and mocked startup recovery 416.88 ms. These use isolated synthetic data and are not production capacity estimates.

Linux hard-limit benchmarks used one CPU, no swap, no network, public cached assets and 23 mocked boards / 1,840 synthetic vacancies while sharing the inference admission path. They exclude the complete API/ORM process and PostgreSQL. RSS and cgroup charge account shared/file-backed memory differently; neither is a promise of worst-case live memory.

| Container hard limit | Core workload | Peak process RSS | Model init | Four-text batch | Foreground during background | Mocked expanded fetch |
|---|---|---:|---:|---:|---:|---:|
| 256 MiB | Passed | 183.72 MiB | 1586.59 ms | 357.41 ms | 65.02 ms | 1309.03 ms |
| 512 MiB | Passed | 181.91 MiB | 602.48 ms | 497.63 ms | 106.96 ms | 1688.95 ms |
| 1024 MiB | Passed | 211.63 MiB | 998.27 ms | 411.73 ms | 131.80 ms | 1780.83 ms |

Do not promote these small synthetic passes into support claims for the 256/512 MiB full-server tiers. The 1 GiB recommendation leaves headroom for ORM, parsing, larger employer responses, indexing and retrieval. Status/retrieval over much larger owner corpora, pathological PDFs, arbitrary public load and maximum-size payloads have not been load-certified. [Raw resources](./SESSION_06D_RESOURCES.json).

## Regression and data safety

**254 backend tests passed** against final Linux production dependencies (all previous 244 retained, ten new production tests). **12 frontend tests passed** (all previous 11 retained). **40 existing mocked browser checks passed** against the compiled production UI, 54 intercepted requests and zero browser errors. Expected separator text and portable cache-path assertions were updated to reflect the intended behavior, without deleting tests. Prisma validation, ordinary Linux generation, production compilation and disposable integrations passed. No live Greenhouse/Groq requests or existing-corpus document embeddings were made.

Every public table's sorted whole-row count/fingerprint matches the initial/previous verified baseline, including private account/profile/resume records and vector bytes. There remain **575 historical jobs, 285 current indexed Greenhouse documents, 2,113 valid chunks, three resumes, one confirmed candidate profile, four users and seven migrations**. Historical vectors: 270 job vectors, one resume vector and 2,113 chunk vectors. Twenty index definitions match the validation index snapshot; no live DDL occurred. Pending/stale counts remain zero and the processing manifest version is unchanged. The raw preservation report's status object intentionally excludes worker enrichment. [Preservation details](./SESSION_06D_PRESERVATION.json).

All temporary application/browser containers and their test network were stopped/removed. No Windows application server was started, and user-managed servers, PostgreSQL and the pre-existing legacy Redis container were not stopped. Redis is absent from application/deployment dependencies. No backup, resume, personal profile or database dump was sent externally. No migration, reset, historical deletion, push, merge or deployment occurred.

## Session 07 release gates and remaining risks

- Select a real provider/region and verify both clients' strict TLS, private DB networking, pgvector/extension privileges and direct or session-affine connections (transaction poolers do not preserve advisory-lock semantics).
- Configure HTTPS/HSTS and the exact proxy chain. With an ingress before nginx, configure real-client-IP handling for that ingress only; otherwise rate limits share the ingress IP. No public HTTPS ingress was provisioned here.
- Complete encrypted backup retention and a restore drill against a fresh production test database; local private data must not be imported. Runbook preparation is not a performed production recovery drill.
- Scan the final OS/native image layers, review remaining dev-tool advisories and keep CI/dev servers private. Vite's major upgrade is deliberately deferred. Native model libraries and the Sharp override need continued compatibility/security maintenance.
- Keep one replica/process and registration closed. Public registration, shared distributed rate quotas, password recovery, email verification and horizontal-scaling guarantees are not added.
- Test approved authenticated flows on the selected host. PDF parsing remains in-process with bounded file/content size and a shared foreground admission gate, but it is not a hostile-document sandbox or a proven CPU/memory bound for pathological PDFs. Native inference is not cancellable mid-call; shutdown has a 45-second termination deadline and durable recovery rather than guaranteed completion of every request.
- Docker image disk usage remains substantial because of native inference/Prisma dependencies; provide runtime/build disk headroom. ARM, remote provider failure drills, real expanded fetching and real generation were not exercised. No model cache or private corpus is preloaded into the deployment image.

The exact local commit is supplied in the delivery response; this report is included in that commit.

## Exact changed files

- [.dockerignore](../.dockerignore)
- [.gitignore](../.gitignore)
- [Dockerfile.railway](../Dockerfile.railway)
- [README.md](../README.md)
- [backend/.dockerignore](../backend/.dockerignore)
- [backend/.env.example](../backend/.env.example)
- [backend/.env.production.example](../backend/.env.production.example)
- [backend/Dockerfile](../backend/Dockerfile)
- [backend/integration/automaticIndex.integration.js](../backend/integration/automaticIndex.integration.js)
- [backend/integration/production.inference.js](../backend/integration/production.inference.js)
- [backend/integration/production.integration.js](../backend/integration/production.integration.js)
- [backend/integration/production.resources.js](../backend/integration/production.resources.js)
- [backend/package-lock.json](../backend/package-lock.json)
- [backend/package.json](../backend/package.json)
- [backend/src/app.js](../backend/src/app.js)
- [backend/src/config/greenhouse.js](../backend/src/config/greenhouse.js)
- [backend/src/config/runtime.js](../backend/src/config/runtime.js)
- [backend/src/config/startup.js](../backend/src/config/startup.js)
- [backend/src/db/client.js](../backend/src/db/client.js)
- [backend/src/index.js](../backend/src/index.js)
- [backend/src/production.js](../backend/src/production.js)
- [backend/src/routes/auth.js](../backend/src/routes/auth.js)
- [backend/src/routes/resumes.js](../backend/src/routes/resumes.js)
- [backend/src/services/greenhouse.js](../backend/src/services/greenhouse.js)
- [backend/src/services/ingestion.js](../backend/src/services/ingestion.js)
- [backend/src/services/qualificationEvidence.js](../backend/src/services/qualificationEvidence.js)
- [backend/src/services/queryIntent.js](../backend/src/services/queryIntent.js)
- [backend/src/utils/dbConfig.js](../backend/src/utils/dbConfig.js)
- [backend/src/utils/embeddings.js](../backend/src/utils/embeddings.js)
- [backend/src/utils/httpError.js](../backend/src/utils/httpError.js)
- [backend/test/embeddings.test.js](../backend/test/embeddings.test.js)
- [backend/test/foundation.test.js](../backend/test/foundation.test.js)
- [backend/test/production.test.js](../backend/test/production.test.js)
- [compose.production.yml](../compose.production.yml)
- [docker-compose.yml](../docker-compose.yml)
- [docs/DEPLOYMENT.md](./DEPLOYMENT.md)
- [docs/RAG_ARCHITECTURE.md](./RAG_ARCHITECTURE.md)
- [docs/SESSION_06D.md](./SESSION_06D.md)
- [docs/SESSION_06D_INTEGRATION.json](./SESSION_06D_INTEGRATION.json)
- [docs/SESSION_06D_PRESERVATION.json](./SESSION_06D_PRESERVATION.json)
- [docs/SESSION_06D_RESOURCES.json](./SESSION_06D_RESOURCES.json)
- [docs/SESSION_06D_RETRIEVAL.json](./SESSION_06D_RETRIEVAL.json)
- [docs/SESSION_06D_SECURITY.json](./SESSION_06D_SECURITY.json)
- [docs/SESSION_06D_VALIDATION.json](./SESSION_06D_VALIDATION.json)
- [docs/SESSION_06D_WORKER.json](./SESSION_06D_WORKER.json)
- [frontend/.dockerignore](../frontend/.dockerignore)
- [frontend/Dockerfile](../frontend/Dockerfile)
- [frontend/apiOrigin.js](../frontend/apiOrigin.js)
- [frontend/nginx.conf](../frontend/nginx.conf)
- [frontend/package-lock.json](../frontend/package-lock.json)
- [frontend/src/components/AskWorkspace.jsx](../frontend/src/components/AskWorkspace.jsx)
- [frontend/test/browser.mjs](../frontend/test/browser.mjs)
- [frontend/test/production.test.js](../frontend/test/production.test.js)
- [frontend/vite.config.js](../frontend/vite.config.js)
- [railway.toml](../railway.toml)
