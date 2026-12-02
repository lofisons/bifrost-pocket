# Mjolnir 0.8.0: what 0.5.0 left

0.5.0 was worked as far as one long session could take it, then stopped at
**0.5.0b**: the same release drawn with **lofisounds**, lofisons' own audio
parts, instead of audio/ui's (`plans/adr/0006`). This is the list of what is
left, to be done after 0.5.0b and released as **0.8.0**. Each line points at its
ticket in `../mjolnir-0.5.0/issues/`, where the spec, the checks and the
comments of what was already found are; work them as `../README.md` says.

**Why 0.8.0 and not 0.5.1.** lofisons' apps now share one set of
conventions, **lofisounds** (the standard's repository, lofisons/lofisounds,
once audio-ui-implementations), and their versions move together: the release
that finishes this list and adopts lofisounds whole is 0.8.0, as the other
apps' next is. Nothing between 0.5.0b and 0.8.0 is released. The tickets keep
their numbers and their files in `../mjolnir-0.5.0/issues/`.

**The interface is React** since 0.5.0b (`plans/adr/0007`): where a ticket
says Svelte, a `.svelte` file or a rune, read React, the `.tsx` beside it and
the store (`ui/src/lib/store.ts`). A component's styles are `Name.css`,
scoped by `data-s="Name"`.

**Read "audio/ui" in those tickets as "lofisounds"**: where a ticket says to
take a part from audio/ui, the part is lofisounds' (from the standard's
repository), and a part lofisounds does not have yet is drawn there first,
following its skill's `new-parts` rule, from the proposal already drawn in
its showcase.

## Done in 0.5.0b

01 tooling · 02 no plugin, no agent door · 03 the hammer icon · 04 the
lofisons theme · 05 bands · 06a controls (now lofisounds) · 08 the sounds
crate · 09a the instrument, the mixing engine and the tuner in the tree ·
14 loudness and notes · 17 the tuner · 18 the `.lf` container · 21 the shelf
of 226 loops · 22 start a beat from a style. Plus: lofisounds' knob, fader,
level and icons, and icons on the transport, undo, redo, the tuner and back.

## Started, not finished

| Ticket | What is left |
|---|---|
| [10 one instrument](../mjolnir-0.5.0/issues/10-one-instrument.md) | **First, a number**: the budget's load on the reference phone (`crates/bench`, `node scripts/bench-wasm.mjs`). Measured so far: 20.3 % of the callback in WebAssembly on a 2.3 GHz server core (desktop budget 15 %, phone 50 %); the cost is in the voices. Then the integration: the instrument on every melodic track, `shelf.json`, old sounds through the instrument, the piano file out of the module (it is 15.6 MB with it). |
| [27 MIDI learn](../mjolnir-0.5.0/issues/27-midi-learn.md) | The FM-1's bindings, from the device (the owner's checklist is in the ticket); step lanes learnable once 07 has the sequencer. |
| [21 loops](../mjolnir-0.5.0/issues/21-ready-made-loops.md) | Re-voice a kept loop over the section's chords; keep the section's chords in the project; start auditioning on the next bar. |

## Not started

| Ticket | Blocked by | Note |
|---|---|---|
| [06b every part named](../mjolnir-0.5.0/issues/06b-every-part-named.md) | — | `data-mjolnir` on every interactive element, tests by it, keys and sheets on ui-sdk. |
| [07 surfaces](../mjolnir-0.5.0/issues/07-surfaces-on-audio-ui.md) | — | Now: **extract** Mjolnir's keys, roll, timeline, pads, scope and tuner into lofisounds (the look stays; behaviour on primitives), and use them back from there, with what the DAW review asked of each (lofisounds `ROADMAP.md`, "What a DAW asks of each part"): velocity, scale shading, C names, playhead, zoom, ghosts, Hz and A4 on the tuner, a scope trigger. |
| [09b Volundr's crates](../mjolnir-0.5.0/issues/09b-vendor-volundr.md) | access to lofisons/volundr | The session could not attach that repository. |
| [11 four knobs](../mjolnir-0.5.0/issues/11-sound-knobs.md) | 10 | The XY pad is a lofisounds proposal: draw it there first. |
| [12 sampler](../mjolnir-0.5.0/issues/12-sampler.md) | 09b, 07 | The waveform with handles is a lofisounds proposal. |
| [13 effects](../mjolnir-0.5.0/issues/13-effects.md) | 09b | The device panel and the effect chain are lofisounds proposals. |
| [15 mix it](../mjolnir-0.5.0/issues/15-mix-it.md) | 13 | The plot (EQ curve) is a lofisounds proposal. |
| [16 compare](../mjolnir-0.5.0/issues/16-compare.md) | 15 | |
| [19 `.lf` as the project](../mjolnir-0.5.0/issues/19-model-takes-lf-shape.md) | 10, 12, 13 | The container is done (18); the model's reshaping is the release's biggest risk. |
| [20 Bifrost's projects](../mjolnir-0.5.0/issues/20-play-what-bifrost-made.md) | 19 | Fixtures written by Bifrost's own `lf.ts` are in `tests/fixtures/lf/`. |
| [23 hints](../mjolnir-0.5.0/issues/23-hints-and-words.md) | 06b, 07 | |
| [24 lessons](../mjolnir-0.5.0/issues/24-lessons.md) | 22, 23, 11, 15, 29 | |
| [25 desktop shell](../mjolnir-0.5.0/issues/25-desktop-shell.md) | 19 | |
| [26 Android and installed web](../mjolnir-0.5.0/issues/26-android-and-installed-web.md) | 19 | `android/build.sh` could not reach Maven Central (429) from the session. |
| [28 controllers on Android](../mjolnir-0.5.0/issues/28-android-midi.md) | 27, a phone | |
| [29 export sheet](../mjolnir-0.5.0/issues/29-export.md) | 19, 15 | |
| [30 release](../mjolnir-0.5.0/issues/30-release.md) | all | As 0.8.0. |

## What a person must do

The reference phone's number for ticket 10; access to lofisons/volundr for
09b; the FM-1 checklist (27); fixtures saved from Bifrost; and, at the end,
ticket 30's checks.
