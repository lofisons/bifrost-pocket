# 09b: The sampler, the three effects and their shared core are in the tree

**What to build:** The rest of 09 (see `09a`): copy `lazy-core`, `muninn`, `loki`, `draupnir` and `sindri` from lofisons/volundr at `def0d2d` into `crates/vendor/`, each with its tests and a standalone `Cargo.toml`, with a row each in `crates/vendor/README.md`. Make them fit: all build for `wasm32-unknown-unknown`; the sampler takes and gives bytes instead of opening and writing files. Extend the no-allocation tests to the sampler's and the three effects' `process`.

**Blocked by:** 08, and access to lofisons/volundr from the working session (it could not be attached when 09a was done)

**Status:** done

**Spec:** `../spec.md`

- [x] `cargo test --workspace` runs the five crates' tests and they pass
- [x] They build for `wasm32-unknown-unknown`
- [x] A no-allocation test covers `process` of the sampler and the three effects
- [x] `crates/vendor/README.md` lists them with their revision

## Comments

**Done in 0.8.0**, once lofisons/volundr could be attached (its `main` was still at `def0d2d`). The five crates are copied whole with their tests into `crates/vendor/`, each with a standalone `Cargo.toml` (version, edition, licence of its own) and a row in `crates/vendor/README.md`. All five build for `wasm32-unknown-unknown` without a warning. The sampler takes and gives bytes (`Sample::from_bytes`, `Sample::wav_bytes`); opening a path is left to native hosts. `tests/realtime.rs` in `muninn`, `loki`, `draupnir` and `sindri` counts allocations in `process` (the sampler in keys, one shot and hits, with notes coming and going).
