# Session 01B.1 — Final acceptance validation

**Decision: NO-GO for full Session 01B acceptance.** Functional integration and data preservation pass. The unchanged runtime's health-probe path fails the constrained reliability gate under indexing/backlog load. No production code was changed to relax this gate, and Session 01C was not started.

Branch: `feature/ghostapply-v4-agentic`; HEAD remains the audited `76d5c34`. Existing uncommitted Session 01B implementation was retained. No commit, push, merge, production connection, deployment, live employer HTTP request or migration against the original local database occurred.

## Evidence

- [Validation/resource ledger and inference measurements](./SESSION_01B1_VALIDATION.json)
- [Complete constrained diagnostic API measurements](./SESSION_01B1_INTEGRATION.json)
- [Preserved strict constrained failure](./SESSION_01B1_INTEGRATION_FAILURE.json)
- [Local and historical preservation comparison](./SESSION_01B1_PRESERVATION.json)

## Local database preservation

The loopback database on port 5433 was queried read-only. It contains 575 jobs, three resumes, one candidate profile, 285 document hashes, 2,113 chunks, 270 job vectors and one resume vector. Owner-scoped counts and whole-row aggregates, plus binary `vector_send` fingerprints for job/resume/chunk vectors, were captured before and after validation. The exact aggregate output files are byte-identical; their SHA-256 is `b314489355c3c4f1a277cb1009ac5eccc3bdc40a80b2e645b986cf75a785fa51`.

All nine table counts/fingerprints match the trustworthy December 4 [historical report](./RUNTIME_SECURITY_PRESERVATION.json), using its exact ordered `md5(to_jsonb(row)::text)` aggregation algorithm. All 20 index definitions also match its SHA-256. Seven migration records are unchanged. This is recovered historical evidence, not a fabricated before-snapshot from the originally blocked Session 01B.

Raw aggregate captures containing opaque owner identifiers remain in ignored local cache; no personal record contents, credentials or connection strings were published.

## Disposable PostgreSQL integration

[Storage validation](../backend/integration/providerStorage.mjs) ran through the real Greenhouse adapter, coordinator and SQL store against a separate pgvector container/database. Only disposable databases received the existing seven migrations.

Passed checks:

1. Unchanged refetch retains job ID, creation date, document hash, application status, draft/sent history, outreach rows, unchanged stale marker and binary pgvector bytes.
2. Separate owners independently store the same provider identity and URL; a nonexistent owner is rejected.
3. Independent database sessions reject overlapping same-owner advisory locks, permit different owners and release locks after completion.
4. Production coordinator rejects simultaneous same-owner work and globally admits only one owner per service instance.
5. Incomplete/failed/storage-failed snapshots cannot delete existing jobs, change application history/status or authorize lifecycle actions. Vacancy closure remains unimplemented.

The full API fixture also passed authenticated discovery, owner-isolated profiles, strict-company hybrid search, actual bundled MiniLM indexing, source-backed eligibility, missing-LLM fallback, unchanged chunk-vector preservation and restart schema readiness.

## Constrained measurements

The exact updated runtime/operator images were built from the current Dockerfile, retaining existing reusable images. Runtime image ID: `73d8f2a519c1a49cb0e20df52ff24e1cf0c1a74a4175067ccfaec14055ce057e`; size 1,144,472,380 bytes. Operator image ID: `dbd5fe49b8decc84c98118ab1b476e72949ae6b9d13496637393f8c0d7d46735`.

Docker/cgroup inspection confirmed memory `536870912`, swap maximum `0`, and CPU quota/period `10000/100000`. The API is a single backend process; no Redis, extra worker or LLM service was introduced.

| Measurement | Strict attempt | Complete diagnostic attempt |
|---|---:|---:|
| Startup, excluding image build/pull | 41.71 s | 56.33 s |
| Idle charged memory | 36.03 MiB | 43.07 MiB |
| Model-warm charged memory | 116.1 MiB | 123.4 MiB |
| Cgroup peak across stages | Not captured before strict abort | 133.29 MiB |
| Restart plus indexing one synthetic document/four chunks | 108.25 s | 91.11 s |
| Eight-board/32-job ingestion | 9.206 s | 4.419 s |
| Concurrent fetch plus hybrid search | 9.91 s | 5.54 s |
| Sampled external health during indexing | Not retained by failed harness path | 10.08–289.34 ms, three samples |
| Direct whole-process probe times | Second probe exited unsuccessfully | 7.81 / 20.21 s |
| Observed database connections, including fixture observer | Not retained | 4 |
| Graceful SIGTERM shutdown | No acceptance measurement | 3.53 s, exit zero, no OOM/forced kill |

**Health gate failure:** The strict run aborted on a failed Node HTTP health-probe process after restart. The diagnostic run retained measurements instead of aborting: its second direct probe exceeded the 15-second whole-process budget, scheduled probes returned exit code 1, and Docker health remained `starting` at the end of the bounded recovery observation. Failure streak zero was a consequence of the startup grace period and does not mean the probes passed. Recovery after that observation window was not tested.

The handler's sampled external response times do not certify continuous health availability. Process cold-start overhead, event-loop blocking and CPU contention have not been separated experimentally; this is an observed reliability issue, not proof of a new provider regression. No timeout, CPU quota or pass condition was relaxed to produce a GO.

The separate **network-disabled** 512 MiB/0.1 CPU/no-swap inference fixture passed:

- MiniLM initialization: 21.10 s; four-text batch: 17.00 s.
- Foreground query during background inference: 2.50 s.
- Expanded mocked retrieval: 23 boards / 1,840 documents in 48.70 s.
- Cgroup peak: 122.38 MiB; process peak RSS: 183.26 MiB. These use different memory accounting.
- Zero provider/LLM/network requests. This expanded benchmark excludes database ingestion and the full API/ORM workload.

## Security and compatibility review

Backend regression suite was rerun: **273/273 passed**. The existing 12 frontend, 40 browser and successful production-build results from Session 01B remain applicable; frontend code did not change and those checks were not repeated here. Final syntax checks and `git diff --check` pass.

Exact endpoint/host allowlists, token validation, redirect rejection, streamed byte limits, timeout/cooldown behavior and private/metadata address denial remain covered by provider tests. DNS pinning returns vetted addresses directly to the socket while retaining hostname TLS verification. A DNS-only lookup returned four IPv4 records, all accepted; no employer HTTP request was made. Public IPv6 and mixed IPv4/IPv6 answers still fail closed. IPv6 compatibility is a known availability limitation, not a supported feature.

No provider/model/chunking/RAG-production implementation changed during 01B.1. Changes are validation-only: [isolated orchestrator](../backend/integration/providerAcceptance.mjs), storage/historical probes, optional isolated-network and health-diagnostic modes in the [runtime harness](../backend/integration/render.integration.js), and a guarded native HTTPS fixture in the [mock preload](../backend/integration/render.mock.mjs). The native mock is necessary because the new production transport no longer uses global `fetch`; the preload remains outside the runtime image.

## Resource lifecycle

Four isolated attempts used prefixes ending `1796477976519`, `1796478054166`, `1796478123481` and `1796478645324`. Each created its own `ghostapply-01b1-<suffix>-postgres` container, `-data` volume and `-network`; all were removed. The first attempts included fixture/setup failures before the successful storage and strict resource run; retained cache logs and the strict failure remain evidence rather than being counted as passes.

Migration/preflight/inference helper containers used automatic removal. API containers `ghostapply-s07-1796478137179` and `ghostapply-s07-1796478669196` were stopped/removed by the harness. The final resource ledger names the diagnostic helpers. Results/logs were collected before cleanup; final Docker queries found no remaining Session 01B.1 containers, networks or volumes.

Existing `ghostapply-postgres-1` and `ghostapply-redis-1` remain healthy. Their volumes and all previous runtime images were preserved. New `ghostapply-01b1-runtime:validation` and `ghostapply-01b1-operator:validation` images were retained for reproducibility. No global pruning occurred.

## Acceptance and next action

Data preservation, provider compatibility, locking/isolation and functional integration: **PASS**. Bundled inference and memory budget for the tested synthetic workloads: **PASS**. Health reliability at the required CPU quota: **FAIL**. Overall: **NO-GO** for unconditional Session 01B acceptance.

Investigate the health-probe/startup/backlog interaction in a focused follow-up and rerun the strict gate without changing its limits. Actual Render/Neon behavior, real provider TLS/HTTP connectivity, maximum payloads, hostile document sizes and full large-owner search costs remain outside this local mocked validation. No deployment certification is claimed. Stop here; do not start Lever work automatically.
