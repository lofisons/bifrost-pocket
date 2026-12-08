# Bifrost Pocket 1.0.0: what 0.5.0 left

**Bifrost Pocket** is what Mjolnir became on 2026-12-08 (`../adr/0009`):
Bifrost's sketchbook, a lite app for sketching beats on the go that feeds
Bifrost. Read "Mjolnir" in the tickets as Bifrost Pocket. Its scope is a
sketching app's: no AI, no MCP, no controller layout of its own (the FM-1
moved to another project), and one key that hands a sketch to Bifrost
(ticket 31).

0.5.0 was worked as far as one long session could take it, then stopped at
**0.5.0b**: the same release drawn with **lofisounds**, lofisons' own audio
parts, instead of audio/ui's (`plans/adr/0006`). This is the list of what is
left, to be done after 0.5.0b and released as **1.0.0**. Each line points at its
ticket in `../mjolnir-0.5.0/issues/`, where the spec, the checks and the
comments of what was already found are; work them as `../README.md` says.

**Why 1.0.0.** It was planned as 0.5.1, then 0.8.0 to move with the other
lofisons apps' versions. The owner made it **1.0.0**: the release that
finishes this list and adopts **lofisounds** whole (lofisons/lofisounds, 1.1)
is the first whole Bifrost Pocket. Nothing between 0.5.0b and 1.0.0 is released. The tickets keep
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

## Done in 1.0.0

07a the surfaces in lofisounds (keys, roll, timeline, pads, step lanes,
tuner, scope; 07 was split, 07b below) · 09b the sampler, the three effects
and their core in the tree · 06b every part named, tests by name, toggles,
sheets, lists and keys on ui-sdk, undo says what it undid, Escape cancels a
drag · 23 a hint for every part (hover, and hint mode for touch) and the nine
words · 07b the transport and the readouts from lofisounds, pictures at five
widths and of both sheets · lofisounds 1.1's interface parts in place of the app's own · 13 pitch shift, tape echo and lo-fi, on a track and the master (lofisounds' `Device` and `Chain`) · 12 the sampler: keys, one shot, hits and grains through the vendored sampler, old sets in it, up to a minute from the microphone, parts and hits kept as files (lofisounds' `Waveform`) · 15 mix it: one key mixes the song for its genre in a worker while it plays, one step of undo, marks keep what the person moved, a lock per strip, the mix chain on each track and the master with its page (lofisounds' `Plot` and `Reduction`); not met: under ten seconds on a phone (7–9 s for the demos on a desktop core, from 18–27 s: only the pieces it keeps are bounced) · 16 compare: held, every mix chain off and the song as loud as the mix (the gain measured through the master when it is mixed, kept on the project), lit, "as it was"; a long press latches it under a finger. · 19 a project is an lf project: saved and opened as `.lf`, laid over the file it read so nothing unknown is lost, levels, tone and the master calibrated to Bifrost's, the room and the echo as buses, the loops grid as `scenes`, old sets and the browser's 0.4.0 library converted (the old rows left), *project* in the interface; Bifrost's fixtures come back unchanged and Bifrost's own reader reads Bifrost Pocket's files; the song stays in bars (clips at fractions, offsets and audio are ticket 20). · 20 Bifrost's projects play as far as Bifrost Pocket can: recordings on audio lanes (offset, gain, fades, muted, 10 minutes on a phone and 30 elsewhere), loops at fractions of a bar and partway in, the loop region, the song's automation, lane mute, solo and level; markers on the ruler, waveforms, what does not play greyed or hatched with its reason as its hint, and one notice sheet in English and Spanish; 0.72 LU from Bifrost's own render; and the grid built from markers or patterns for a project with no sections, the loops face drawing each row from the row's own slots (a loop that runs through two sections is in both rows, one loop), with an empty slot of its own where a row has no loop of a track. · 21 the shelf's three left: a bass line, chords or an arpeggio kept into a section that has chords is re-voiced onto them in its own style (a lead stays as written, in the key; a switch plays them as written), the section's chords are kept in the project (the scene's `chords`, saved and opened, set in the same step of undo as the loop that set them), and a loop heard while the song plays comes in on its next bar. · 29 one export sheet: the song, a row as a loop, stems, MIDI or the project as `.lf`, in 16 or 24 bits, remembered, with progress and cancel; a bounce that would clip is lowered as a whole and says by how much; the song's first thirty seconds are the project's preview, played from the list (an export from the desktop window and Android not tried). · 25 the desktop app saves files: save, save as, save a copy, the title's dot, closing asks, a recovery copy beside the file offered back after a crash, three dated backups, the projects folder and recent files on the set face, files from the system into the one window, a line when a newer version is out; tested in the real window (`pnpm desktop:test:all`); the Windows and Mac packages need wine, xorriso and rcodesign on the release machine.

Then, on the rename: **31 send to bifrost** (the set face and File → Send to
Bifrost on a desktop: into Bifrost's projects folder and opened in Bifrost;
saved as a `.lf` on a phone or in a browser), the name, the icon (Bifrost's
rainbow bent into a small arch), Mjolnir's data kept where it was; the FM-1's
layout removed (27 narrowed, 28 dropped).

## Started, not finished

| Ticket | What is left |
|---|---|
| [10 one instrument](../mjolnir-0.5.0/issues/10-one-instrument.md) | The instrument is copied from Valkyria (`../adr/0008`), not owned. **First, a number**: the budget's load on the reference phone (`crates/bench`, `node scripts/bench-wasm.mjs`). Measured so far: 20.3 % of the callback in WebAssembly on a 2.3 GHz server core (desktop budget 15 %, phone 50 %); the cost is in the voices. Then the integration: the instrument on every melodic track, `shelf.json`, old sounds through the instrument, the piano file out of the module (it is 15.6 MB with it). |
| [27 MIDI learn](../mjolnir-0.5.0/issues/27-midi-learn.md) | Step lanes learnable. (The FM-1's half is dropped: ADR 0009.) |

## Not started

| Ticket | Blocked by | Note |
|---|---|---|
| [11 four knobs](../mjolnir-0.5.0/issues/11-sound-knobs.md) | 10 | The XY pad is drawn in lofisounds (`XYPad`, 1.4, `9aeccda`): copy it in with the instrument. |
| [24 lessons](../mjolnir-0.5.0/issues/24-lessons.md) | 11 | The nine words are in `lib/hints.ts`. |
| [26 Android and installed web](../mjolnir-0.5.0/issues/26-android-and-installed-web.md) | a phone | Built (the APK, SEND and VIEW, the share sheet, the cache `pocket-v2`); the checks need a phone, and the release APK the owner's signing key. |
| ~~[28 controllers on Android](../mjolnir-0.5.0/issues/28-android-midi.md)~~ | | Dropped (ADR 0009). |
| [30 release](../mjolnir-0.5.0/issues/30-release.md) | all | As 1.0.0. |

## What a person must do

The reference phone's number for ticket 10; fixtures saved from Bifrost; a sketch sent to Bifrost on a computer with both installed; and, at the end,
ticket 30's checks.
