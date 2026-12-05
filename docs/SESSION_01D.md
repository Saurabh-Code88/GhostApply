# Session 01D — isolated Ashby public provider

## Decision and checkpoint

**GO for isolated development and implementation review; NO-GO for production deployment.** Ashby and Lever remain unregistered. Greenhouse is the only active discovery provider. No ingestion endpoint, database/schema write, frontend, RAG predicate, scheduler, LLM call, dependency, image build or health optimization was added. Stop before 01E.

The approved four-file Lever diff was reviewed, explicitly staged, checked for whitespace errors and scanned for connection secrets, API tokens, private keys and excluded artifacts. No unrelated files, credentials or private validation logs were staged. Session 01C was committed locally as requested:

`d2de26a` — `feat: add bounded Lever job discovery adapter`

Nothing was pushed or merged. The working branch remains `feature/ghostapply-v4-agentic`; the v3.0.0 tag and production branches were not changed. The 01D files remain unstaged and uncommitted for review.

## Official public API contract

Consulted the [official Ashby public Job Postings API documentation](https://developers.ashbyhq.com/docs/public-job-posting-api). The supported board input and internally constructed request are:

```text
https://jobs.ashbyhq.com/<JOB_BOARD_NAME>
GET https://api.ashbyhq.com/posting-api/job-board/<JOB_BOARD_NAME>?includeCompensation=false
```

Board inputs may have one trailing slash. Compensation is deliberately not requested. The response is one object with current string `apiVersion: "1"` and a `jobs` array; unknown/missing versions and malformed envelopes fail closed. This API does not document pagination, so the adapter adds no pagination/cursor/offset parameters and makes one request per source.

The API documents `isListed` as public board visibility and `isRemote` as true for both Remote and Hybrid. It defines `workplaceType` separately and describes `publishedAt` as the **last** publication time. Missing source metadata is not filled from assumptions.

The public response documentation does not guarantee an explicit posting `id`. The adapter preserves a bounded string ID when supplied. Otherwise, it uses the opaque posting segment from a supported hosted job URL, recording `identityProvenance: "hosted_url_path"`. This fallback is an explicit adapter identity policy, not a claimed documented ID field. Conflicting supplied ID and hosted path fail validation.

## Architecture and supported link policy

[ashby.js](../backend/src/services/ashby.js) exports `createAshby`, `canonicalAshbyBoard`, `parseAshbyUrl` and `normalizeAshby`. The factory exposes the existing provider convention: `provider`, `parseSupportedUrl`, `canonicalBoard`, `validateBoard`, `normalize`, `retrieve`. Validation reuses bounded retrieval and distinguishes a valid empty feed from HTTP failures.

Canonical board identity is `ashby:global:<token>`, preserving case. `global` is an internal identity namespace, not a claim about data residency. Tokens permit 1–80 ASCII letters, digits, underscores or hyphens; string posting IDs permit the same characters up to 128. Board slugs never become verified employer names. Optional configured labels carry `configured_label` provenance; only explicitly supplied trusted mappings carry `configured_verified_mapping`. Missing employer labels remain null/unknown.

Returned hosted links are accepted conservatively as exact HTTPS `jobs.ashbyhq.com/<same-board>/<posting-id>`. Application links must identify that same board/posting and end in `/application` or `/apply`. These are supported link-layout policies; the documentation's example links are schematic, not a complete URL grammar guarantee. Unsupported layouts are rejected rather than guessed. Present validated URLs retain their original queries and are never fetched. Missing links remain null if a valid supplied posting ID establishes identity; missing both ID and usable hosted URL is an invalid identity. Percent-encoded/traversing/credentialed/fragmented/explicit-port links are rejected.

The [active registry](../backend/src/services/providers.js), [ingestion facade](../backend/src/services/ingestion.js) and all persistence/RAG code remain unchanged. Only the shared [transport endpoint policy](../backend/src/services/providerTransport.js) is extended for Ashby. No import/registration activates its adapter in application workflows.

## Visibility, enumeration and completeness

Identity collection precedes visibility, normalization and relevance filtering. Snapshot `identities` includes bounded identities observed in all records; `listedIdentities` separately identifies unambiguously listed records. These internal identities do not expose unlisted descriptions or make them discoverable. Direct `normalize` also rejects any record whose `isListed` is not exactly true.

Unlisted jobs are skipped before description normalization. Missing/non-boolean visibility is counted as invalid/unknown and excluded. Duplicate IDs are counted and normalized once. Any duplicate ID with conflicting visibility is excluded in either order, with `CONFLICTING_VISIBILITY`; a later listed record cannot promote an earlier unlisted one. Irrelevant listed jobs still contribute identities. Failed sources return no normalized jobs; another source can still succeed.

Snapshots record enumeration/identity completeness, pages/bytes/terminal state, identity lists, invalid/duplicate/unlisted/unknown-visibility counts, truncation, budget/transport/storage failures and consistency warnings. A fully processed one-response feed supplies terminal enumeration evidence, including an empty array. Invalid IDs make identity completeness false; bad descriptions can leave identity complete while incrementing invalid records. Neither condition becomes lifecycle authority. Identity completeness describes observed identities, not an independent proof of enumeration.

**`lifecycleAuthoritative` is always false.** No missing-vacancy reconciliation, deletion, closure, application status/history mutation or database storage exists. A failed, malformed, truncated or over-budget fetch cannot authorize a lifecycle conclusion. `reportedTotal` remains null; no count or snapshot-consistency guarantee is invented. Byte evidence counts a completed response, not an unavailable byte count for a rejected stream.

## Normalized job decisions

The core fields match the other adapters: source/provider/region, canonical board identity, provider ID, employer evidence, title/company/description/location/department/team, employment/role/experience/geographic classification, distinct hosted/application links, dates, location metadata, document hash, bounded provider metadata and relevance.

* Prefer `descriptionPlain` without HTML parsing, preserving programming literals such as C++ `<vector>` and qualification paragraph boundaries. Normalize control characters/line endings only. Use the existing safe HTML-to-text converter for HTML fallback, preserving readable lists and suppressing executable/style content. Do not append both versions or preview-truncate a required description. All output remains untrusted text; future UI/LLM integration must escape it and retain employer provenance.
* Map explicit FullTime, PartTime, Intern, Contract and Temporary values to existing employment enums; unknown/missing values stay unknown. Reuse existing deterministic role and experience classifiers without inventing experience requirements or using employment type as proof of tenure.
* Preserve primary display location, secondary labels and structured primary `address.postalAddress` and secondary `address` evidence. Keep locality/region/country strings as supplied, not fabricated geocodes. Duplicate identical secondary entries are suppressed. Country is not coerced from Ashby's example three-letter codes into a guessed two-letter country.
* Map explicit Remote/Hybrid/OnSite to `remote`/`hybrid`/`on-site`. Preserve broad `isRemote` separately; it never supplies a fully remote fallback. Explicit hybrid/onsite overrides generic remote wording for normalized eligibility. Unknown workplace stays unknown. Global remote alone remains geographically uncertain; explicit India sites/country or suitable restrictions are needed. Foreign-country versus description-only India evidence remains uncertain. Denials remain ineligible.
* Store valid timezone-bearing publication input as `postedAt`, with `publishedAtSemantics: "last_published"`. Calendar-invalid dates, date-only strings and missing timezone/dates stay null. No current timestamp or provider update timestamp is invented. This field must not be presented as first publication during integration.
* Fingerprint the deterministic normalized document/classification fields. URLs, structured provider metadata and publication timestamps are not part of that legacy-shaped document hash. No embeddings are generated; no model/chunking version changes occur. Coordinated document serialization must decide how new structured eligibility evidence affects future RAG fingerprints.

## Security, reliability and resource bounds

Transport allows only exact HTTPS `api.ashbyhq.com`, the constructed public job-board path and `includeCompensation=false`. Arbitrary supplied URLs, credentials, explicit ports, traversal, encoded separators, additional parameters, redirects and private/cloud-metadata targets are rejected. Existing validated DNS lookup pins the connection address and retains TLS verification. Mixed public/private DNS answers fail closed. Existing IPv6 rejection remains unchanged; no Greenhouse or Lever policy is weakened.

The transport retains the global maximum of three active HTTP requests and its bounded queue. Ashby source requests are serial within one retrieval, using source-level cancellation for queued admission/in-flight transport and checks between normalization operations. Default cooldown is shared across Ashby instances and isolated from Greenhouse and both Lever regions. Seconds and HTTP-date Retry-After are honored without an automatic immediate retry. HTTP 403/404/5xx are failures, never empty-board evidence. Errors are sanitized existing classifications; no raw exception/body/secret is logged.

| Bound | Default / maximum |
| --- | --- |
| Sources per invocation | 25 |
| Requests per source | Exactly one attempted public request, no retries/pagination |
| Source response bytes | 16 MiB default, configurable up to 32 MiB; additionally limited by smaller transport `maxBytes` |
| Request timeout | Existing 15-second maximum/default, configurable downward |
| Source execution deadline | 30 seconds default, configurable up to 60 seconds |
| Feed records | 10,000 maximum/default, configurable downward |
| Retained normalized JSON characters | 16 Mi characters across all sources, configurable downward |
| Individual description | 256 Ki characters, rejected rather than truncated |
| Text metadata / secondary entries / URLs | 1,000 characters per text input / 100 entries / 2,000 characters per link |

Streamed bytes are checked regardless of missing/false Content-Length. JavaScript parse/conversion cannot be preempted mid-operation; field/response bounds constrain that work. These are logical budgets, not measured memory/CPU guarantees. No resource-constrained run or image build was performed in this session; production resource acceptance remains 01G.

## Validation and preservation

* Focused mocked provider suite: **65/65 passed**, including **27 new Ashby tests**, all Lever tests and common Greenhouse/provider tests.
* Complete backend suite: **328/328 passed**, zero skipped/cancelled, using `node --test --test-concurrency=1 test/*.test.js` outside the sandbox; approximately 80.02 seconds. All original assertions/deadlines remain intact.
* The first serialized sandbox run passed 327/328 and encountered an existing local login-fixture HTTP failure. Its private log is retained in ignored cache. The unchanged outside-sandbox serialized suite passed; no causal claim beyond observed environment sensitivity is made. An initial targeted geography test caught the foreign-country/description conflict and led to the conservative unknown result.
* Tests cover strict input/endpoint policy, redirects/private DNS, listed/unlisted/unknown/conflicting visibility, identity fallback, malformed structures/records, duplicate IDs, description/literals/HTML, employment, structured locations/countries, workplace distinctions, India eligibility, original links, publication semantics, missing metadata, deterministic fingerprints, stream/record/retention/time budgets, cooldowns/transient failures and registry isolation. All HTTP is mocked; no live employer request or new database integration run was used.
* Guarded read-only local preservation capture is byte-identical to the historical baseline: SHA-256 `B314489355C3C4F1A277CB1009AC5ECCC3BDC40A80B2E645B986CF75A785FA51`. Existing owner-scoped records, document/chunk hashes and embedding bytes remain unchanged. No migration, existing-data write, re-embedding, production access or deployment occurred.
* `git diff --check` and JavaScript syntax checks pass. No private logs or credentials are staged. Prior successful/failed health evidence remains retained unchanged; Session 01G still owns that release blocker.

## Contract inconsistencies to resolve deliberately in 01E/01F

| Area | Existing difference | Required integration decision |
| --- | --- | --- |
| IDs and provenance | Greenhouse positive integer strings; Lever opaque IDs; Ashby optional supplied ID or hosted-path fallback | Persist owner/provider/region/board identity plus explicit ID provenance; verify hosted-layout assumptions with approved fixtures before activation. Never deduplicate by ID alone. |
| Result counters | Successful Greenhouse/Lever have `validRecords`; Ashby has visibility-specific snapshot counts and no equivalent aggregate because unlisted documents are intentionally not normalized | Define fetched/identity-valid/listed/normalized/relevant/invalid/duplicate counters and public projection consistently. Do not equate success with zero malformed records. |
| Snapshot authority | Greenhouse may internally label a complete feed authoritative; Lever/Ashby always false | Keep all lifecycle reconciliation disabled; 01E must define source capabilities and authoritative evidence independently of status. |
| Normalized shape enforcement | Object convention, no shared runtime/type schema; Greenhouse lacks some additive fields | Validate a common required core with explicit unknown values while preserving legacy facade output and hashes. Do not rewrite Greenhouse merely to fill future metadata. |
| Employer labels | Verified Greenhouse catalog versus optional configured/verified labels for new providers | Trusted mapping provenance, durable owner-scoped sources and no legal identity inferred from token. |
| Locations | Greenhouse flattened offices; Lever string secondary locations and usually ISO-2 country; Ashby structured addresses/country strings | Preserve original evidence and define country normalization/conflict semantics explicitly. Do not silently lose secondary eligibility evidence. |
| Workplace and eligibility | Existing eligibility review can recompute from flattened `location`/description and ignore normalized workplace metadata | Consume explicit provider workplace metadata during coordinated eligibility integration; do not reinterpret a hybrid job's raw remote wording as fully remote. |
| Publication | Greenhouse first-published; Ashby last-published; Lever unknown | Distinguish publication semantics in storage/UI instead of treating all `postedAt` values as identical evidence. |
| Hashing and document updates | Legacy-shaped hashes omit new structured metadata; future RAG needs evidence-aware serialization | Coordinate document version/fingerprint, chunk reuse, citation verification and indexing predicates in 01F without re-embedding unchanged legacy documents. |
| Unknown/link policy | Greenhouse catalog company/URL required; Lever/Ashby allow unknown labels/links with valid IDs | Define storage and UI handling before activation. Do not invent employer labels or construct missing application URLs. |

01E must add owner-authorized watchlist/source selection, trusted mappings, durable fetch/error state and a consistent source identity/result projection. 01F must coordinate all three providers' storage, duplicate handling, original application links, document serialization, indexing, hybrid retrieval, citations, eligibility, company intent and UI before enabling non-Greenhouse ingestion/RAG. No temporary public route is justified by this adapter session.

## Known limitations and rollback

No live API, unsupported hosted URL variants, unguaranteed ID field, arbitrary company website, IPv6-only connectivity, cross-provider deduplication or production resource behavior is certified. Current API version/link grammar is intentionally conservative. Unknown visibility is excluded; unlisted jobs never enter normalized results. No snapshot absence authorizes closure.

Rollback only the uncommitted Ashby adapter/test/doc and Ashby transport-policy diff to Lever checkpoint `d2de26a`. No data rollback is necessary. Do not remove earlier checkpoint commits, health assertions or historical reports. Session 01D is not committed until reviewed; 01E has not begun.
