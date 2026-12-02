# 09: The instrument, the mixing engine and the tools are in the tree

**What to build:** Copy into `crates/vendor/` the eight crates the release is built on, each with its tests and a standalone Cargo.toml: `valkyria-engine` (its `mjolnir` feature pointing at `mjolnir-sounds`), `freya-engine`, `lazy-core`, `heimdall`, `muninn`, `loki`, `draupnir`, `sindri`. `crates/vendor/README.md` has a row for each (crate, from, revision, licence) and says they are now Mjolnir's to edit. `SAMPLES.md` gains the piano recordings' source and licence. (`sources.md` has the inventory and what is not taken.)

Make them fit: all build for `wasm32-unknown-unknown`; the instrument's `Service` is driven by `tick()`; the tuner parses its tunings once, not in `process`; the sampler takes and gives bytes instead of opening and writing files. Nothing is wired into the app yet.

**Blocked by:** 08

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] `cargo test --workspace` runs every vendored crate's tests and they pass
- [ ] `cargo build --target wasm32-unknown-unknown --release` builds all of them
- [ ] A no-allocation test (the counting allocator of `tests/realtime.rs`) covers `process` of the instrument, the tuner, the sampler and the three effects
- [ ] `crates/vendor/README.md` lists the eight with revisions; no URL of an upstream repository appears anywhere else in the tree outside `plans/`
- [ ] No third-party crate is added to the audio path
