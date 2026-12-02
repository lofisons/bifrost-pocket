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

## Changes made here

- `valkyria-engine`: its `mjolnir` feature points at `crates/sounds` (`mjolnir-sounds`) instead of a git revision of this repository; the code says `mjolnir_sounds::` where it said `mjolnir_engine::`. Its `Service` is driven by `tick()` from the control side in a browser (there is no thread there); `spawn` stays for native hosts.
- `heimdall`: `Tuner` listens to a live input without allocating (it averages the input down to about 12 kHz, keeps the last 4096 samples, and runs YIN with buffers it owns), and `tunings()` reads the table once. A test reads every string of every tuning within two cents, another counts allocations.
- `freya-engine`: none.
- Each `Cargo.toml` states its version, edition and licence instead of inheriting the old workspace's.

## Not yet here

The plan (`plans/mjolnir-0.5.0/sources.md`) also takes five crates from lofisons/volundr at `def0d2d`: `lazy-core`, `muninn` (sampler), `loki` (pitch shift), `draupnir` (tape echo) and `sindri` (lo-fi). That repository could not be reached from the session that vendored the rest; ticket 09b brings them.
