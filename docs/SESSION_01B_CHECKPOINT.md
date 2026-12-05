# Approved 01B checkpoint

The 01C authorization approved targeted removal of experimental pre-listen model warmup and cooperative tokenization. Bootstrap, chunking and RAG production code are restored exactly to the audited baseline; the synchronous golden chunk fingerprint test remains. The lightweight shell probe, strict integration assertions and all previous successful/failed reports remain. No health optimization, image build or constrained run was performed.

The historical reports describe their original experimental images, not this reverted source. The component diagnostic now conditionally measures the cooperative export only when run against those preserved historical images. The private experimental patch is retained in ignored local cache; no private logs or credentials belong in checkpoint commits.

The former 275-test suite loses one warmup test when restoring baseline bootstrap coverage and retains the golden fingerprint test: expected count 274, to be verified before committing. One initial reversal test run correctly failed a leftover event-loop assertion, which was removed because synchronous chunking does not promise yielding; production behavior was not changed to satisfy that assertion.

Development GO and production NO-GO remain separate. The [health investigation](./SESSION_01B2.md), [failed repeat](./SESSION_01B2_REPEAT_RUN1_INTEGRATION_FAILURE.json), [evidence manifest](./SESSION_01B_CLOSURE_EVIDENCE.json) and [closure/release gate](./SESSION_01B_CLOSURE_01C_PLAN.md) remain preserved. Revalidate strict constrained health on the actual integrated candidate in 01G. No deadline/assertion is relaxed by this checkpoint. No production access, database migration or existing user-data write is authorized or performed.
