# 09b: The sampler, the three effects and their shared core are in the tree

**What to build:** The rest of 09 (see `09a`): copy `lazy-core`, `muninn`, `loki`, `draupnir` and `sindri` from lofisons/volundr at `def0d2d` into `crates/vendor/`, each with its tests and a standalone `Cargo.toml`, with a row each in `crates/vendor/README.md`. Make them fit: all build for `wasm32-unknown-unknown`; the sampler takes and gives bytes instead of opening and writing files. Extend the no-allocation tests to the sampler's and the three effects' `process`.

**Blocked by:** 08, and access to lofisons/volundr from the working session (it could not be attached when 09a was done)

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] `cargo test --workspace` runs the five crates' tests and they pass
- [ ] They build for `wasm32-unknown-unknown`
- [ ] A no-allocation test covers `process` of the sampler and the three effects
- [ ] `crates/vendor/README.md` lists them with their revision
