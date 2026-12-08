# 10: Every melodic sound is a program of one instrument

**What to build:** **Measure first.** Before anything else, run the instrument in the wasm build and report the cost (spec: cost) on a desktop and on a real phone, in this ticket. If the budget is missed, apply the spec's fallbacks and report again. Stop and write to the owner if it cannot be met.

Then: a melodic track plays an instance of the instrument and keeps its whole state; a drum track keeps the kit player. The shelf is one list by kind with no maker (`crates/sounds/shelf.json`; spec: the shelf), drawn in `Sound.svelte` with the picker's manners: pressing a sound plays it and puts it on the track with the shelf still open; arrows try the next. A 0.4.0 track opens on the program that plays the same sound; sounds the instrument does not carry keep loading through `mjolnir-sounds`. A program's own reverb is bypassed while its track sends to the room.

The piano's recordings leave the wasm module: a separate file fetched on the first piano, decoded off the audio path, cached for offline, carried inside the desktop and Android packages; the track shows "loading" until it sounds.

**Blocked by:** 09a

**Status:** in-progress

**Spec:** `../spec.md`

- [ ] The cost on the reference phone and on a desktop is written here, against the budget, with the device named
- [ ] Every program and every library sound is on exactly one shelf (a test), and no maker's name or suffix is shown
- [ ] Each 0.4.0 sound renders the same before and after (a test compares renders)
- [ ] The three demos open and sound as before
- [ ] The wasm module is not more than 1 MB larger than before; the piano file is fetched once and works offline afterwards
- [ ] A set with a kit and eight instrument tracks plays on the reference phone without a dropped block for a minute

## Comments

**Measured first** (this ticket's first step). `crates/bench` is the budget's load: a kit playing sixteenths and eight tracks of the instrument, each holding a four-note chord (Soft Felt, Warm Pad, Deep Sub, Super Saw, Jazz Organ, Tine Tremolo, Glass Pluck, Night Strings), each program's own reverb off as it is while sending to the room, 48 kHz, blocks of 128. `cargo run --release -p mjolnir-bench --example bench` runs it natively; `node scripts/bench-wasm.mjs` builds it as WebAssembly and times it in Node's V8 (the engine the app's worklet runs in); `--example programs` prints what each of the 48 programs costs alone, with and without its effects.

On the machine this ran on (a cloud container, one core of an Intel Xeon at 2.3 GHz, slower per core than a typical desktop):

| | kit + 1 track | kit + 8 tracks | budget |
|---|---|---|---|
| native | 0.9 % | 10.3 % | — |
| WebAssembly (V8) | 1.2 % | **20.3 %** | desktop 15 %, phone 50 % |

What it says: the cost is in the voices, not in the effects (each program's effects add 0 to 0.3 points; Super Saw and Warm Pad, with their unison stacks, cost 2 to 2.4 % natively each; the felt piano 0.8 %; organs 0.3 to 0.7 %). So the spec's fallbacks help little at four notes a track: capping polyphony at 8 changes nothing for a four-note chord, and limiting effects to two saves under a point. What would help: capping unison on a phone (the stacks are where the cost is).

**Not measured: the reference phone and a real desktop.** A 2.3 GHz server core is not the spec's desktop, and the 50 % budget is for a mid-range Android of 2022, which by the usual ratios runs this kind of code two to four times slower than this core: from 40 % to 80 %. That is the number that decides whether to go on, and it needs a person with the phone: open the built app's bench page (or run `scripts/bench-wasm.mjs`'s module in the phone's browser) and write the number here. Until then this ticket stays in progress, as its first line asks.

The integration (the instrument on every melodic track, the shelf, old sounds, the piano file out of the module) is not started: the module with the instrument and the piano is 15.6 MB against today's 8.6 MB, so moving the piano out is required either way.

**2026-12-08: what stands between this copy and Valkyria's (ADR 0008).** Valkyria 1.0.0 (`4a4b56c`) is ahead of the copy in `crates/vendor/valkyria-engine` (`55b03ab`) in what this ticket needs: `piano::give_pack` (the piano's recordings handed over at run time, with an `embedded-piano` feature to leave them out of the module) and section gains that do not fade a first note in. But it cannot be copied over as it is: Valkyria plays Mjolnir's sounds through `mjolnir_engine::player`, the player of Mjolnir 0.4.0's plugin, which Valkyria carries as `crates/mjolnir-engine`; Mjolnir 0.5.0 removed the plugin and moved its sounds into `crates/sounds` (`mjolnir-sounds`), which has no `player` and whose `Sampler::process` takes no tempo. The order that keeps ADR 0008's rule (a change goes to Valkyria first):

1. In Valkyria: `crates/engine/src/library.rs` plays Mjolnir's sounds through `instruments::Instrument` (as this copy does), and Valkyria carries Mjolnir's `crates/sounds` in place of 0.4.0's whole engine.
2. Here: `scripts/sync-valkyria.sh` copies `crates/engine` as Bifrost's does (Bifrost's `scripts/sync-valkyria.sh`, `--check` included), and the build leaves the piano out (`default-features = false, features = ["mjolnir"]`) and hands the pack over from a file fetched on the first piano.

Neither is started: the ticket's own first line holds until the reference phone's number is in. **Waiting on a person**: the bench on the reference phone.
