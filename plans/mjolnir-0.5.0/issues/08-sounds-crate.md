# 08: The sound makers are a crate of their own

**What to build:** Split `crates/engine` so that the instrument can depend on Mjolnir's sounds and the engine on the instrument without a cycle (spec: the cycle).

New crate `crates/sounds` (`mjolnir-sounds`): `instruments.rs`, `macro_synth.rs`, `granular.rs`, `piano.rs`, `sampling.rs`, `sound.rs`, `library.rs`, `dsp.rs`, the sound enums and specs now in `model.rs` (`DrumKitId`, `SynthPreset`, `TextureKind`, `InstrumentSpec` and what they need), and `assets/`. `crates/engine` keeps the project, the sequencer, the controller, the mix, the shared effects, capture and export, and depends on `mjolnir-sounds`. Find first exactly what the instrument uses of `mjolnir-engine` (`valkyria-engine/src/library.rs`) and make sure all of it lands in `mjolnir-sounds`.

No behaviour changes: nothing is renamed that a saved set stores.

**Blocked by:** 02

**Status:** done

**Spec:** `../spec.md`

- [x] `mjolnir-sounds` builds alone, for the host and for `wasm32-unknown-unknown`, and depends on nothing of `mjolnir-engine`
- [x] Every test that passed before passes, moved where its code went
- [x] The three demos render byte for byte as before (a test keeps their hashes from before the split)
- [x] `examples/parts`, `sounds` and `bench` still run

## Comments

What the instrument uses of `mjolnir-engine` (read in its `library.rs`): `macro_synth::PRESETS`, `model::{DrumKitId, InstrumentSpec, SynthPreset, TextureKind}` and `instruments::Instrument`. All of it is in `mjolnir-sounds` now, with everything those need (`dsp`, `granular`, `piano`, `sampling`, `sound`, `library`, the constants `DRUM_BASE_NOTE`, `DRUM_PADS`, `MAX_PARTS`, `SampleId`) and `assets/`. The sound types sit in `mjolnir_sounds::model`, so the moved files did not change a line; `mjolnir_engine::model` re-exports them and `mjolnir_engine` re-exports the moved modules, so no other path changed either.

`crates/engine/tests/demos.rs` was written before the move and holds the FNV hash of each demo's whole render (22.05 kHz): the same three hashes after. 103 unit tests before (82 + 21 now, split by where their code went), plus the integration tests, all pass. `mjolnir-sounds` builds for `wasm32-unknown-unknown` and depends on `serde`, `serde_json` and `hound` only. `examples/parts`, `sounds` and `bench` run.
