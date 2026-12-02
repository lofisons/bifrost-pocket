# 09a: The instrument, the mixing engine and the tuner are in the tree

**What to build:** Copy into `crates/vendor/` the eight crates the release is built on, each with its tests and a standalone Cargo.toml: `valkyria-engine` (its `mjolnir` feature pointing at `mjolnir-sounds`), `freya-engine`, `lazy-core`, `heimdall`, `muninn`, `loki`, `draupnir`, `sindri`. `crates/vendor/README.md` has a row for each (crate, from, revision, licence) and says they are now Mjolnir's to edit. `SAMPLES.md` gains the piano recordings' source and licence. (`sources.md` has the inventory and what is not taken.)

Make them fit: all build for `wasm32-unknown-unknown`; the instrument's `Service` is driven by `tick()`; the tuner parses its tunings once, not in `process`; the sampler takes and gives bytes instead of opening and writing files. Nothing is wired into the app yet.

**Blocked by:** 08

**Status:** done

**Spec:** `../spec.md`

- [x] `cargo test --workspace` runs every vendored crate's tests and they pass (valkyria-engine, freya-engine, heimdall)
- [x] `cargo build --target wasm32-unknown-unknown --release` builds all of them
- [x] A no-allocation test covers the instrument (its own `tests/realtime.rs`), the tuner (`heimdall/tests/realtime.rs`) and the mixing engine's live path (its own `live_realtime.rs`); the sampler and the three effects move to 09b
- [x] `crates/vendor/README.md` lists them with revisions; no URL of an upstream repository appears anywhere else in the tree outside `plans/` (and `SAMPLES.md`, which names the piano recordings' source)
- [x] No third-party crate is added to the audio path

## Comments

**Split.** Five of the eight crates (`lazy-core`, `muninn`, `loki`, `draupnir`, `sindri`) live in lofisons/volundr, which this session could not attach or fetch. The three that could be reached are in (09a); the five are 09b, and the tickets that need them (12 the sampler, 13 the effects) now wait on 09b, while 10, 14 and 17 wait only on 09a.

- `valkyria-engine` (Valkyria `55b03ab`): `mjolnir` feature on `mjolnir-sounds` by path; the code's `mjolnir_engine::` became `mjolnir_sounds::`. Its `Service` already has `tick()`; `spawn` returns no thread in wasm and is documented as native only. All its tests pass (16 + 16 + 16 + 16 + 9 + 1).
- `freya-engine` (freya `88a1dd8`): unchanged. 17 + 1 + 6 tests.
- `heimdall`: the tuner is taken from lofisons/heimdall's `core` (`4f58bf2`), which is the same detector and table the plan describes in Volundr's copy (YIN at about 12 kHz, 4096 samples, 27 to 550 Hz, thirteen tunings with both languages; the plan says twelve, the table has thirteen because the acoustic guitar has its own row). Its `detect_pitch` allocated a buffer per call; `Tuner` now owns its buffers and averages any input rate down, `tunings()` parses the table once, and two tests were added (every string of every tuning within ±2 cents at 44.1 and 48 kHz; no allocation while listening).
- `SAMPLES.md` gained the piano recordings (VSCO-2 CE, CC0).
