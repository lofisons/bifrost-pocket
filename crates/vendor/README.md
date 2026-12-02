# Vendored crates

Code from other lofisons projects that Mjolnir is built on, copied in whole
with its tests. The repositories they came from are being retired: these
copies are now Mjolnir's to change, and are changed here like any other code.
All are MIT, © lofisons. Each builds alone and for `wasm32-unknown-unknown`,
uses only `std`, its listed crates and the crates beside it, and is a member
of the workspace, so `cargo test --workspace` runs its tests.

| Crate | What Mjolnir uses it for | From | Revision | Licence |
|---|---|---|---|---|
| `valkyria-engine` | the instrument: pianos, organs, a wavetable synth and Mjolnir's own sounds as one set of parameters and programs | github.com/lofisons/Valkyria, `crates/engine` | `55b03ab` | MIT; piano recordings CC0 (see `SAMPLES.md`) |
| `freya-engine` | mixing: loudness, analysis, notes, the presets by genre and role, `auto_mix`, `fit_master`, the per-track chain | github.com/lofisons/freya, `crates/engine` | `88a1dd8` | MIT |
| `heimdall` | the tuner: the tunings, YIN pitch detection, the reference tone | github.com/lofisons/heimdall, `core` | `4f58bf2` | MIT |
| `lazy-core` | what the four below share: parameters and their values, the DSP pieces, WAV reading and writing | github.com/lofisons/volundr, `crates/lazy-core` | `def0d2d` | MIT |
| `muninn` | the sampler: keys, one shot and hits, zero crossings, hits found in a sound, parts cut and shaped | github.com/lofisons/volundr, `crates/muninn` | `def0d2d` | MIT |
| `loki` | pitch shift | github.com/lofisons/volundr, `crates/loki` | `def0d2d` | MIT |
| `draupnir` | tape echo | github.com/lofisons/volundr, `crates/draupnir` | `def0d2d` | MIT |
| `sindri` | lo-fi | github.com/lofisons/volundr, `crates/sindri` | `def0d2d` | MIT |

## Changes made here

- `valkyria-engine`: its `mjolnir` feature points at `crates/sounds` (`mjolnir-sounds`) instead of a git revision of this repository; the code says `mjolnir_sounds::` where it said `mjolnir_engine::`. Its `Service` is driven by `tick()` from the control side in a browser (there is no thread there); `spawn` stays for native hosts.
- `heimdall`: `Tuner` listens to a live input without allocating (it averages the input down to about 12 kHz, keeps the last 4096 samples, and runs YIN with buffers it owns), and `tunings()` reads the table once. A test reads every string of every tuning within two cents, another counts allocations.
- `freya-engine`: none.
- `muninn`: takes and gives a sound as bytes (`Sample::from_bytes`, `Sample::wav_bytes` in 16 or 24 bits); opening a file by its path (`Sample::open`, and a long sound found again by its path) is for native hosts only. `tests/realtime.rs` plays every mode counting allocations, and sends a sound through bytes and back.
- `lazy-core`: `wav::write` (a file by its path) is for native hosts only.
- `loki`, `draupnir`, `sindri`: none but `tests/realtime.rs`, which runs `process` counting allocations.
- Each `Cargo.toml` states its version, edition and licence instead of inheriting the old workspace's.
