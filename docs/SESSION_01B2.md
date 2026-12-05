# Session 01B.2 — constrained health reliability

**Decision: NO_GO_HEALTH_RELIABILITY.** One full strict pass was obtained, but the unchanged candidate failed the repeat run. The required two successful strict runs have not been established. Stop here; do not begin 01C or release this candidate.

## Scope and evidence

Validation used synthetic, disposable PostgreSQL/pgvector databases and mocked employer responses. No production services, existing-database migrations, live employer APIs, commits or deployments were used. Branch: `feature/ghostapply-v4-agentic`. Earlier failed reports remain alongside this report, including all 01B.1, INITIAL, COOPERATIVE and FINAL attempts.

## Measured diagnosis

The [paired isolation report](./SESSION_01B2_ISOLATION.json) compares preserved v3 and pre-fix v4 sequentially at 512 MiB, 0.1 CPU and zero swap with the same cached MiniLM fixture and no network. The fixture disables scheduled Docker probes only to isolate manual measurements; full acceptance enables the actual Docker health check.

* Idle v3 Node HTTP probes took 3.64–9.62 seconds, versus Bash 1.44–2.58 seconds. Idle v4 Node probes took 5.14–5.20 seconds, versus Bash 1.17–1.33 seconds. Even `docker exec true` cost roughly 1.2–2.5 seconds.
* Under inference load, v3 Node probes reached 19.31 seconds and v4 reached 12.39 seconds; real event-loop maxima reached 15.80 and 8.23 seconds respectively. Roughly 97–99% of active CPU quota periods were throttled. The provider transport was not exercised by this fixture.
* These measurements demonstrate process-launch overhead and real event-loop contention in both versions. Sequential Docker Desktop measurements do not establish that v4 is intrinsically faster, or assign an exact fraction of latency to host scheduling.
* [Component measurements](./SESSION_01B2_CPU_COMPONENTS.json) show cached model/tokenizer initialization at 13.80 seconds wall/1.38 seconds CPU, and short inference at 0.50 seconds wall/0.048 seconds CPU. Synchronous and cooperative chunking produced identical chunks; this small four-chunk benchmark did **not** demonstrate a latency improvement from cooperative chunking (1.31 versus 2.31 seconds wall). Eligibility operations were small in this fixture. Existing inference thread bounds remain unchanged.

## Targeted changes

1. [Dockerfile](../backend/Dockerfile) runs the new [healthcheck.sh](../backend/src/scripts/healthcheck.sh) through existing GNU timeout/Bash. It uses literal loopback, a validated numeric port, a four-second deadline and requires an actual HTTP 2xx response. Redirects, failed connections and stalls fail. No DNS, database access, new executable/package, npm or migration tooling is introduced. Non-root and existing image restrictions remain.
2. [Server bootstrap](../backend/src/index.js) initializes the existing local-only singleton model/tokenizer before listening. It performs no embedding or indexing. Missing assets retain the existing degraded availability behavior with a sanitized warning. This moves cold initialization out of the first serving request; startup remains a measured tradeoff.
3. [Document chunking](../backend/src/services/jobDocuments.js) shares one unchanged algorithm between synchronous and cooperative drivers. [RAG indexing](../backend/src/services/rag.js) yields between tokenizer operations. Golden fingerprints, chunk content/order and model/processing versions remain unchanged. This does not preempt an individual tokenizer/native operation or guarantee latency for arbitrary document sizes.

Health endpoint semantics remain database independent. No second ingestion path, new provider, lifecycle reconciliation, schema migration or worker infrastructure was added.

## Harness corrections and retained failures

[Runtime integration](../backend/integration/render.integration.js) now uses the existing 120-second Docker startup grace as an absolute readiness deadline instead of a variable iteration count that cut off measured 74–77-second startups. Runtime deadlines were not increased. Serving HTTP samples still require 200 within four seconds; manual probes retain a 15-second wall budget and an internal four-second socket deadline.

Serving samples use fresh, fully drained native HTTP connections and are stopped/awaited before an intentional restart. This removes pooled-client and restart-window ambiguity; it does not prove all earlier failures were client artifacts. A recorded 180-second Docker restart control-plane timeout remains an unsuccessful attempt. Diagnostic successes do not replace strict failures.

[Acceptance orchestration](../backend/integration/health.acceptance.mjs), [telemetry](../backend/integration/health.telemetry.mjs), [probe contract](../backend/integration/health.probe.mjs), [isolation fixture](../backend/integration/health.workload.mjs), [isolation runner](../backend/integration/health.isolation.mjs) and [component benchmark](../backend/integration/health.cpu.mjs) use disposable synthetic resources only. Telemetry is fixture-mounted, not shipped in the runtime.

## Regression and preservation

Backend regression: **275 passed, zero failed/skipped**, including successful/degraded warmup, exact synchronous/cooperative chunk equality, event-loop service and a pre-change golden document fingerprint. The probe contract independently passed 200/204, rejected 302/503, invalid ports and closed sockets, and timed out a stalled response at approximately 4.11 seconds.

[Preservation evidence](./SESSION_01B2_PRESERVATION.json) matches all nine historical table fingerprints and all 20 index definitions. Read-only before/after aggregate captures have identical SHA-256 `B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`. Existing totals remain 575 jobs, 3 resumes, 1 profile and 2,113 chunks. Whole-row and embedding-byte aggregates are included in the capture; no personal records or credentials are published here. Disposable integration verifies unchanged refetch document/index metadata and vector bytes, job identity, application history, owner isolation and advisory locking. Existing local data was never migrated.

## Limits and rollback

This certifies only the measured synthetic local workload, not Render/Neon production, live provider behavior or arbitrarily large documents. Heavy CPU throttling and host scheduling remain observable. Prewarming lengthens readiness; unavailable model assets still allow degraded health/discovery. Roll back the three runtime changes and their focused tests together to restore the former probe/bootstrap/chunk scheduling, retaining the provider foundation. No data rollback is required. Do not commit or deploy until review.

## Final strict results

Both runs used runtime image `sha256:0a7e0aa7a2c662b9ecab310bdb1b66495eb9665430721d3a44abf8d11ff29470`, 512 MiB hard memory, 0.1 CPU and zero swap. See the [combined validation and resource ledger](./SESSION_01B2_VALIDATION.json), [complete passing run](./SESSION_01B2_FINAL_RUN2_INTEGRATION.json) and [failed repetition](./SESSION_01B2_REPEAT_RUN1_INTEGRATION_FAILURE.json).

| Measurement | Full pass | Repeat (failed) |
| --- | ---: | ---: |
| Cold readiness | 41.81 s | 83.54 s |
| Peak memory | 129.37 MiB | at least 124.98 MiB from telemetry; no final peak capture |
| Eight-board mocked ingestion | 2.16 s | 8.40 s |
| Concurrent ingestion/retrieval | 2.18 s | 8.49 s |
| Manual probe maximum host wall | 2.62 s | 8.21 s |
| Serving HTTP samples | 23/23 passed | 43/47 passed |
| Serving HTTP failures | 0 | 4 deadline expirations at 4.01–4.02 s |
| Post-restart probe backlog | 30, 29, 29 documents | 30, 28, 27 documents |
| Serving event-loop maximum | 2.40 s | 7.50 s |
| Post-restart event-loop maximum | 0.90 s | 1.70 s |
| Graceful shutdown | 0.93 s, exit zero | not reached before assertion failure; fixture cleanup removed container |

All seven manual probes passed in the repeat, including three consecutive post-restart probes with pending work, and Docker reported healthy with failing streak zero. Nevertheless, one warm-idle and three active-indexing HTTP samples expired. The endpoint handler itself remained short (observed maxima about 0.20 s in the passing run and 0.50 s in the repeat), which does not measure time queued before the handler. Repeat indexing telemetry reported 919 throttled periods out of 921; serving event-loop stalls exceeded the HTTP budget. Startup event-loop delay after restart reached 14.91 seconds before readiness. These observations establish remaining scheduling/CPU sensitivity; they do not uniquely assign each external timeout to backend versus host/client scheduling. The image-contract check overlapped the tail of the repetition, so host contention was not perfectly controlled; no assertion is discounted on that basis.

The lightweight probe reduces process overhead, but does not solve general serving responsiveness. Cooperative yielding cannot preempt individual tokenizer/native calls. Further remediation requires isolated per-operation profiling on a quieter host and bounded foreground/background scheduling evidence; increasing deadlines or repeated retries until a pass would not establish reliability.

## Cleanup and changed-file inventory

The resource ledger lists every acceptance PostgreSQL container, network and volume created, with matching removal entries. Runtime/temporary migration containers were removed by the harness; isolation, CPU, probe and image-contract containers used unique names and were removed. Logs were collected before cleanup. Existing application PostgreSQL/Redis containers, volumes and all preserved v3/pre-fix/candidate images remain intact. No global prune was used.

Runtime changes: [Dockerfile](../backend/Dockerfile), [.gitattributes](../.gitattributes), [shell probe](../backend/src/scripts/healthcheck.sh), [bootstrap](../backend/src/index.js), [chunk driver](../backend/src/services/jobDocuments.js), [indexing caller](../backend/src/services/rag.js). Tests: [foundation](../backend/test/foundation.test.js), [RAG](../backend/test/rag.test.js). Harness changes and added diagnostic scripts are linked above; [historical fingerprint helper](../backend/integration/providerHistorical.mjs) now accepts a validated report prefix to preserve older reports. Other dirty provider-foundation files predate this health session and remain uncommitted. No frontend changes were necessary. Proposed commit message, after review and resolution of the blocker: `fix(runtime): reduce health probe overhead and yield during indexing`.
