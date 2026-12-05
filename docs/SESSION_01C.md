# Session 01C — isolated Lever provider

## Decision and scope

GO for continued isolated development, subject to implementation review. **NO-GO for production deployment**: the unchanged strict health release gate is deferred to 01G. Lever is not registered, persisted, exposed through an endpoint, or enabled for retrieval/RAG. No frontend, schema, scheduler, LLM, dependency, image-build or constrained-runtime changes were made in 01C. No employer API was contacted; only official documentation was read.

## Approved 01B checkpoint

Local commits, not pushed:

1. `1ec329c` — Introduce unified provider foundation with Greenhouse compatibility.
2. `607d5df` — Verify provider storage compatibility and preserve validation evidence.
3. `d91e56e` — Retain lightweight health probe and document deferred release blocker.

Targeted reversions restored pre-listen bootstrap, synchronous chunking and RAG scheduling exactly to the audited baseline. The lightweight probe and synchronous golden chunk fingerprint test remain; no health assertion was weakened. All successful/failed evidence remains versioned. The historical component diagnostic conditionally measures its experimental export when used against the preserved experimental image, without restoring that runtime code.

Checkpoint regression: **274 passed**, zero failures/skips (one fewer than 275 because experimental warmup coverage was removed). An initial reversal run caught a leftover event-loop assertion; it was removed from the synchronous golden test, not worked around in runtime code. The source was clean after these commits and Git stat refresh. Checkpoint staging was explicit, reviewed and scanned for connection secrets/private keys/API tokens and excluded files; no private cache/log, environment file, credential or user-data artifact was staged. [Checkpoint note](./SESSION_01B_CHECKPOINT.md) and [01B.2 reports](./SESSION_01B2.md) retain their historical context.

## Official API and supported inputs

Verified against the [official Lever Postings API](https://github.com/lever/postings-api#api-methods), including its regional reference links. The list endpoint uses an ungrouped JSON array with offset pagination:

```text
Board: https://jobs.lever.co/<site>
Board: https://jobs.eu.lever.co/<site>
API:   https://api.lever.co/v0/postings/<site>?mode=json&skip=0&limit=100
API:   https://api.eu.lever.co/v0/postings/<site>?mode=json&skip=0&limit=100
```

An optional trailing slash is accepted on board URLs. API URLs are constructed internally, not accepted as board inputs. No authentication, application POST, scraping, private API or returned-link fetch is involved. Returned `hostedUrl` and `applyUrl` are separate fields; missing links stay null. Only present links with matching regional job host/site/posting and exact detail/application paths are accepted. Original query strings are retained without fetching them.

## Adapter architecture and contract

[lever.js](../backend/src/services/lever.js) exports `createLever`, `parseLeverUrl`, `canonicalLeverBoard` and `normalizeLever`. Factory methods match the existing common convention: `provider`, `parseSupportedUrl`, `canonicalBoard`, `validateBoard`, `normalize`, `retrieve`. `validateBoard` uses the same bounded enumeration; a 200 empty array is a valid empty board, while HTTP failures are not empty boards.

Canonical board key is `lever:<global|eu>:<site>`, preserving site case without assuming case-insensitivity. Tokens are conservatively restricted to 1–80 ASCII letters, digits, underscores or hyphens; opaque posting IDs use the same characters up to 128 characters and must be strings. Region/site/posting form future provider identity; the same token/ID in different regions does not collide. Results carry provider, region and canonical board identity even for empty feeds. These internal objects are not database migrations or public API contracts.

[providerTransport.js](../backend/src/services/providerTransport.js) adds explicit Lever regional path/query policies and regional cooldown keys. Default Greenhouse host, endpoint, request budgets and behavior remain covered by the existing suite. The active [registry](../backend/src/services/providers.js) and [ingestion facade](../backend/src/services/ingestion.js) are unchanged and Greenhouse-only.

## Retrieval, budgets and completeness

Retrieval is serial across sources/pages within an invocation, with the existing process-wide maximum of three HTTP requests shared across providers and bounded transport waiting. At most 25 sources are accepted. There is no retry loop.

| Budget | Default / hard ceiling |
| --- | --- |
| Page size | Fixed 100 |
| Source requests/pages | 20; configurable downward through `maxRequests` |
| Source successful-response bytes | 16 MiB default; maximum 32 MiB via `maxSourceBytes` |
| Individual response bytes | Existing 32 MiB ceiling; optional smaller `maxBytes`, further reduced to remaining source budget |
| Individual request timeout | Existing maximum/default 15 seconds; configurable downward |
| Source execution deadline | 60 seconds; configurable downward through `maxDurationMs` |
| Retained normalized JSON characters | 16 Mi characters across the whole retrieval, configurable downward via `maxRetainedChars` |
| Individual normalized description | 256 Ki characters, rejected rather than truncated |
| Metadata | Text fields ≤1,000 input characters; ≤100 locations and list sections; links ≤2,000 characters |

Character budgets are not a memory/RSS measurement. The shared retention budget includes normalized metadata and descriptions, not only description text. Failed sources return no jobs, release their temporary retained records and preserve diagnostic identity/page evidence; other sources continue. No partial failed source is suitable for ingestion. Enumeration preserves raw identities before relevance filtering. Duplicate IDs are counted/warned and normalized only once; repeated ordered identity pages halt enumeration. Full pages require a following terminal short/empty page. Twenty full pages are incomplete, never implicitly complete at the budget boundary.

The source AbortSignal covers queued admission and in-flight HTTP. Deadline checks also run between normalization operations. JavaScript parsing/conversion cannot be preempted mid-operation; byte/field bounds constrain this work. A serial 25-source invocation has a finite per-source bound, but no promise of interactive latency; future admission/UI must select sources appropriately.

Snapshot evidence includes `enumerationComplete`, `identityComplete`, `lifecycleAuthoritative`, raw `identities`, invalid/duplicate counts, pages/bytes/terminal state, truncation, budget/transport/storage failures and consistency warnings. `reportedTotal` is null; no total is invented. Byte evidence counts completed responses, not an unavailable byte count from a rejected stream. Identity completeness concerns observed records and does not imply full enumeration. Invalid descriptions may leave identity complete but increment invalid records. Malformed IDs make identity incomplete.

**Every Lever snapshot has `lifecycleAuthoritative=false` and `NON_ATOMIC_PAGINATION`.** Terminal offset enumeration is not a transactional snapshot; edits between pages may produce undetectable omissions. No missing-job reconciliation, closure or application-history update exists in this adapter.

## Normalization decisions

* Combined opening/body is included once; split opening/body is used only when combined content is absent. Named lists, salary narrative and additional closing text follow in order. Plain fields preserve literals such as C++ `<vector>`; HTML alternatives/list contents use the existing safe parser, removing executable/style contents and preserving readable list structure. No required content is silently preview-truncated. All future presentation must treat this output as untrusted text and escape it; plain text is not trusted HTML or an instruction.
* Employer name is a supplied label, never inferred from the site token. Provenance distinguishes unknown, configured label and explicitly verified mapping. This is not legal-entity verification. Department and team remain distinct. Deterministic role/experience/geographic helpers are reused without changing Greenhouse serialization.
* Primary and secondary locations are deduplicated and preserved separately with country and explicit workplace mode. Null/unsupported metadata stays unknown. Generic remote does not establish India eligibility; explicit country/restrictions constrain it. Explicit secondary India sites can provide India evidence. Contradictory foreign country versus description-only India eligibility stays unknown. No missing location or experience is invented.
* Explicit commitment maps conservatively to existing employment enums; unsupported values remain unknown with the original bounded commitment in metadata. No internship employment type is invented merely from the title.
* Publication/update dates remain null because the documented list fields do not establish them. No current timestamp is substituted. Deterministic Lever document fingerprints include normalized document/classification fields; Greenhouse IDs, serialization/hashes, model and chunking versions remain unchanged. These fields are internal; no Lever database persistence exists yet.

## Security and failure behavior

Exact HTTPS regional hosts, validated tokens/IDs and internally constructed list paths/query parameters reject host confusion, credentials, explicit ports, traversal, encoded separators, backslashes and unsupported paths. Redirects are rejected. Native HTTPS uses the existing validated DNS lookup for connection pinning and TLS verification; private/special IPv4 and cloud metadata destinations are rejected. Existing IPv6 fail-closed behavior remains unchanged and is an acknowledged limitation.

Actual streamed bytes are bounded even with missing/false Content-Length. Source remaining-byte budgets apply before each request. Abortable admission preserves the shared concurrency ceiling when a waiting source expires. Provider+region default cooldown is shared among adapter instances: global/EU Lever and Greenhouse are independent. Optional injected cooldown state is test-controlled. Seconds/date Retry-After forms are honored; no application-POST rate limit is assumed for GET. Error output uses sanitized existing classifications: TIMEOUT, NETWORK, RATE_LIMITED, HTTP_ERROR, INVALID_RESPONSE, TOO_LARGE, CAPACITY or BUSY. No response body, raw exception or secret is logged. 403/404/5xx remain explicit failures, not evidence of zero vacancies.

## Validation and preservation

Final complete backend command:

```text
node --test --test-concurrency=1 test/*.test.js
```

**301 tests passed, zero failures/skips**, including 27 new [Lever tests](../backend/test/lever.test.js). The final unchanged suite ran outside the sandbox with serialized files in 103.20 seconds. Coverage includes both regions, identity/URL isolation, DNS/redirect policy, empty/multiple/exact-boundary pages, duplicates/repetition, malformed structures/records, identity-before-filtering, description/lists/HTML/literals, unknown metadata, location and commitment rules, original URLs, stable hashes, independent failures, per-region Retry-After, streamed/cumulative/retention/request/time budgets, queue deadline cancellation, maximum 20 pages, and active-registry isolation. Existing Greenhouse, authorization, storage-mock, retrieval/eligibility and golden chunk regressions remain in the full suite.

An earlier default parallel full run and a later serialized sandbox run each hit the existing production-entrypoint subprocess's unchanged 10-second deadline (status null, expected exit 1). Their private failure logs remain retained. One intermediate serialized run passed; the final complete outside-sandbox serialized run also passed without modifying that test, production code, deadline or assertion. This supports host/sandbox sensitivity, not an exact causal attribution. Initial targeted normalization failures led to preserving plain-field literals and honoring foreign country evidence. No automated test makes a live employer request. No new disposable database/Docker run was required for this isolated, non-persisting adapter.

Fresh guarded read-only preservation capture matches the earlier baseline byte-for-byte: SHA-256 `B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`, including existing document/chunk/embedding bytes and owner-scoped records. No user-data write, migration, production access, re-embedding, image build or deployment occurred. Session 01C files remain unstaged/uncommitted for review.

## Known limits and integration requirements

No live-provider or constrained-resource certification is claimed. Conservative token/link grammar can reject unsupported legitimate variants, including percent-encoded tracking parameters. Absent hosted/application URLs remain null and require explicit downstream handling. Offset mutation can evade duplicate detection. No arbitrary career-page discovery, cross-provider deduplication, vacancy lifecycle, salary structure persistence, employer legal verification or IPv6-only connectivity is enabled.

01E must supply owner-authorized, region-aware source registry identity and verified employer mappings, admission/source selection and durable fetch status without converting a slug into legal employer evidence. 01F must coordinate normalized storage/identity/application links, existing-history preservation, all indexing/retrieval/citation/eligibility/company-intent predicates, UI and owner authorization before registering Lever. Current successful/empty/failed adapter results and warnings need deliberate public projection; do not expose them via a temporary endpoint. 01G retains the production health/security/resource gate on the actual integrated image.

Rollback of uncommitted 01C is removal of the Lever adapter/tests and reversal of only the regional transport/abort-budget diff to checkpoint `d91e56e`. No data rollback is needed. Do not remove the checkpoint commits, historical evidence, retained probe or strict assertions. Stop after 01C; Ashby/01D is not implemented.
