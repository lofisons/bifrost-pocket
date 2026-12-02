# 08: The sound makers are a crate of their own

**What to build:** Split `crates/engine` so that the instrument can depend on Mjolnir's sounds and the engine on the instrument without a cycle (spec: the cycle).

New crate `crates/sounds` (`mjolnir-sounds`): `instruments.rs`, `macro_synth.rs`, `granular.rs`, `piano.rs`, `sampling.rs`, `sound.rs`, `library.rs`, `dsp.rs`, the sound enums and specs now in `model.rs` (`DrumKitId`, `SynthPreset`, `TextureKind`, `InstrumentSpec` and what they need), and `assets/`. `crates/engine` keeps the project, the sequencer, the controller, the mix, the shared effects, capture and export, and depends on `mjolnir-sounds`. Find first exactly what the instrument uses of `mjolnir-engine` (`valkyria-engine/src/library.rs`) and make sure all of it lands in `mjolnir-sounds`.

No behaviour changes: nothing is renamed that a saved set stores.

**Blocked by:** 02

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] `mjolnir-sounds` builds alone, for the host and for `wasm32-unknown-unknown`, and depends on nothing of `mjolnir-engine`
- [ ] Every test that passed before passes, moved where its code went
- [ ] The three demos render byte for byte as before (a test keeps their hashes from before the split)
- [ ] `examples/parts`, `sounds` and `bench` still run
