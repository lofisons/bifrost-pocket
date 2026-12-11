# Vendored crates

Code from other lofisons projects that Bifrost Pocket is built on, copied in whole
with its tests. The repositories they came from are being retired: these
copies are now Bifrost Pocket's to change, and are changed here like any other code.
All are MIT, © lofisons. Each builds alone and for `wasm32-unknown-unknown`,
uses only `std`, its listed crates and the crates beside it, and is a member
of the workspace, so `cargo test --workspace` runs its tests.

| Crate | What Bifrost Pocket uses it for | From | Revision | Licence |
|---|---|---|---|---|
| `valkyria-engine` | the instrument: pianos, organs, a wavetable synth and Bifrost Pocket's own sounds as one set of parameters and programs | github.com/lofisons/Valkyria, `crates/engine` | `55b03ab` | MIT; piano recordings CC0 (see `SAMPLES.md`) |
| `freya-engine` | mixing: loudness, analysis, notes, the presets by genre and role, `auto_mix`, `fit_master`, the per-track chain | github.com/lofisons/freya, `crates/engine` | `88a1dd8` | MIT |
| `heimdall` | the tuner: the tunings, YIN pitch detection, the reference tone | github.com/lofisons/heimdall, `core` | `4f58bf2` | MIT |
| `lazy-core` | what the four below share: parameters and their values, the DSP pieces, WAV reading and writing | github.com/lofisons/volundr, `crates/lazy-core` | `def0d2d` | MIT |
| `muninn` | the sampler: keys, one shot and hits, zero crossings, hits found in a sound, parts cut and shaped | github.com/lofisons/volundr, `crates/muninn` | `def0d2d` | MIT |
| `loki` | pitch shift | github.com/lofisons/volundr, `crates/loki` | `def0d2d` | MIT |
| `draupnir` | tape echo | github.com/lofisons/volundr, `crates/draupnir` | `def0d2d` | MIT |
| `sindri` | lo-fi | github.com/lofisons/volundr, `crates/sindri` | `def0d2d` | MIT |

## Changes made here

- `valkyria-engine`: its `mjolnir` feature points at `crates/sounds` (`pocket-sounds`, named `mjolnir-sounds` before Bifrost Pocket 1.0) instead of a git revision of this repository; the code says `pocket_sounds::` where it said `mjolnir_engine::`. Its `Service` is driven by `tick()` from the control side in a browser (there is no thread there); `spawn` stays for native hosts.
- `heimdall`: `Tuner` listens to a live input without allocating (it averages the input down to about 12 kHz, keeps the last 4096 samples, and runs YIN with buffers it owns), and `tunings()` reads the table once. A test reads every string of every tuning within two cents, another counts allocations.
- `freya-engine`: `auto_mix_tracks` is `auto_mix` without `fit_master` (each track's chain, level and place, the room, the echo, the genre's master), for a host that fits the master on its own: *mix it* fits it on Mjolnir's master, so the mixing engine's own fit was work thrown away. The compressor answers its makeup gain at once when nothing is cut (the same number, without working out a gain of one per sample).
- `muninn`: takes and gives a sound as bytes (`Sample::from_bytes`, `Sample::wav_bytes` in 16 or 24 bits); opening a file by its path (`Sample::open`, and a long sound found again by its path) is for native hosts only. `tests/realtime.rs` plays every mode counting allocations, and sends a sound through bytes and back.
- `lazy-core`: `wav::write` (a file by its path) is for native hosts only. The master bus's warmth works out its filter and drive only when the warmth moves, not every sample (the same numbers).
- `loki`, `draupnir`, `sindri`: none but `tests/realtime.rs`, which runs `process` counting allocations.
- Each `Cargo.toml` states its version, edition and licence instead of inheriting the old workspace's.
