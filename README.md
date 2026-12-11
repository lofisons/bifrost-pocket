# 🌈 Bifrost Pocket

Bifrost's sketchbook: an open instrument for catching a beat the moment it comes, on a phone, in a browser or on a desktop, then carrying it to [Bifrost](https://github.com/lofisons/bifrost) to finish it. Pads, steps, a piano roll, loops and a small timeline. Made for slow, dark, dusty music.

Bifrost Pocket grew out of Mjolnir, which is an app of its own. It is a sketching app and nothing else: no assistant, no AI, no plugin. The project file is Bifrost's own (`.lf`), so a sketch opens in Bifrost as it is, and **send to bifrost** hands it over in one key.

![The loops grid, a drum track, a piano roll and the sound browser on a phone](guide/img/phones.jpg)

![The loops grid on a desktop](guide/img/desk-loops.jpg)

## Get it

| Where | What |
|---|---|
| Any browser | Open the web app and, if you like, install it from the browser's menu. It then works with no network. |
| Linux | An AppImage |
| Windows | An installer, or a portable exe |
| macOS | A disk image for Apple silicon, one for Intel |
| Android | An APK |

Every package is built by one script, on one Linux machine: see [INSTALL.md](INSTALL.md) for how to install each and how to build them yourself.

## What it does

- **Loops first.** Tracks across, eight sections down. A click plays a loop, another stops it, a double click steps inside. A letter plays its whole row.
- **Drums**: sixteen pads and sixteen step keys. Every step has a level, a chance of sounding and a number of repeats.
- **Melody**: a piano roll over a keyboard or pads. Chords write and play the chord of the key on any note.
- **Capture**: keep what you just played, even though nothing was recording.
- **Sounds, by kind.** Kits and one-shots cut from lofisons' own tracks; a soft piano, strings, a flute and other real instruments from a public-domain orchestra; a synth with ten engines (strings, wavetable, FM, a plucked and a bowed string, bells, a vowel…) whose every knob is open; and your own: a file or the microphone becomes a sound.
- **A room for the whole mix**: every track sends to one plate reverb and one tape echo. The pump makes room for the kick. Tape, vinyl and warmth on the master.
- **Punch effects**, held with a finger: loop, stutter, tape stop, filters, crush, dub echo, frozen reverb.
- **A song**: one lane per track; click to place a loop, drag to move it. Export the mix, one file per track, MIDI, or a single row as a loop.
- **Sets** kept on the device, saved to files you own, and three demos to listen to.
- **Send to Bifrost**: on a desktop, the sketch goes into Bifrost's projects folder and opens in Bifrost; on a phone or in a browser it is saved as a `.lf` to open there.
- English and Spanish. Light or dark as your system is. MIDI controllers. Keyboard for everything.

The manual is in [guide/GUIDE.md](guide/GUIDE.md).

## How it is made

| Path | What |
|---|---|
| `crates/sounds` | The sound makers and their data: kits, sampled instruments, the granular player, the felt piano, the synths. |
| `crates/engine` | The sequencer, the project model, the mix and export. Rust, hand-written DSP, real-time safe, tested. |
| `crates/app` | Every action a person can take, as JSON in and JSON out. One door for every host. |
| `crates/web` | The engine as a WebAssembly module with a plain C interface, for an AudioWorklet. |
| `ui` | The interface (React, on the UI SDK), in the lofisons theme. It talks to the engine only through actions. |
| `desktop` | The desktop shell (Electron) around the same web app. |
| `android` | The Android shell (a WebView), built by hand with no Android Studio. |
| `tools` | The scripts that build the sounds, the demos and the icon. |
| `site` | The front page of the public site. |
| `docs` | The built site, ready for any static host: the front page, and the web app under `app/`. |

One engine and one interface run everywhere; a host only lends sound out and files. More in [guide/ARCHITECTURE.md](guide/ARCHITECTURE.md).

## Migration to lofisounds 2.0 (ultramar print)

Done: on `main` since the merge of the branch `claude/jolly-pascal-4da9f9` (2026-12-09), with lofisounds `main` at `4e8b6ec`; every check green. What the app looks like, what done means and what remains are in
[`docs/MIGRATION-2.0.md`](docs/MIGRATION-2.0.md), with the approved boards: Bifrost Pocket is printed as Bifrost's board.

![Bifrost's board, the print Bifrost Pocket follows](docs/migration-2.0/07-bifrost.jpg)

## Work on it

Needs Rust with the `wasm32-unknown-unknown` target, Node 22 and pnpm.

```sh
rustup target add wasm32-unknown-unknown
pnpm install
pnpm wasm      # the engine, into ui/public/pocket.wasm
pnpm dev       # http://localhost:5173
```

```sh
pnpm test      # the engine's tests, the type check, and the app driven in a browser
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Where it comes from

The engine began in Yggdrasil; its project files (`.yggdrasil`) still open here. The sounds: [SAMPLES.md](SAMPLES.md). Code: MIT.
