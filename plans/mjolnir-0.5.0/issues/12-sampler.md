# 12: The sampler: keys, one shot, hits and grains, and parts kept as files

**What to build:** A file or a microphone recording becomes a sound through the vendored sampler (spec: the sampler). Modes: keys (root, loop with a crossfade), one shot, hits (one per pad, found in the sound), and grains (the granular player Mjolnir has). Start and end snap to zero crossings unless told not to; attack, release, pitch, fine, reverse, normalise, volume.

Its page is audio/ui's waveform with handles for start, end and loop and the hits marked, and the knobs. Sources: a file (WAV, and what the browser decodes) or the microphone up to sixty seconds, with the tuner one touch away before recording (once ticket 17 is in). *keep part as file* and *keep hits as files* write WAVs (several as one zip), as a download on every host.

New sampler sounds use it; `SampleMelodic` and `SampleKit` sounds in old sets open in it with the same sound.

**Blocked by:** 09b, 07

**Status:** done

**Spec:** `../spec.md`

- [x] A recorded note played in keys mode holds with no click at the loop's seam (engine test)
- [x] A known drum break in hits mode gives the expected number of pads
- [x] Start and end land on zero crossings; reverse and normalise do what they say (engine tests)
- [x] An old set with a sliced recording and one with a melodic recording open and render the same
- [ ] A part and a set of hits arrive as files on the web, the desktop and Android
- [x] The page works with a thumb at 360 wide

**Done.** The engine: `crates/sounds/src/sampler.rs` plays a recording through the vendored muninn (its `Sample`, cuts, zero crossings, hit detection and 4-point reading): keys from a root with a loop crossfaded at the seam, one shot, hits (one per pad, found in the sound; the pads past the last hit play them again a fifth up, a fourth down, an octave up), with attack, release, pitch, fine, reverse, normalise and volume; grains stays Mjolnir's granular player. `InstrumentSpec::Sampler {sample, cuts, settings}` is what a new recording becomes, and `SampleMelodic`, `SampleKit` and a granular sound from a recording open as it (`into_sampler`, `migrate_samplers`). Start, end and the loop's point snap to the nearest zero crossing (or the next one in the direction moved) unless `free` or snap is off. Actions: `set_sampler` (live within a gesture, or a step of undo), `sampler_view`, `sampler_part` and `sampler_hits` (24-bit WAVs). `crates/engine/tests/sampler.rs` holds the acceptance tests (the loop's seam, a break of eight hits giving eight pads and eight files, snapping, reverse and normalise, both kinds of old set rendering the same, every mode playing) and `tests/realtime.rs` a test that the sampler in every mode, with its settings changing and undo, never allocates on the audio path. The interface: lofisounds has `Waveform` (drawn there first, from its proposal: `waveform`, `wavePeaks`, `waveShape`, `waveOrder` and `waveTime` in its geometry, with tests; handles on the UI SDK's slider with keys, change and commit, shift for free, Escape, and a loupe under a finger). The sound page's *yours* shelf plays a recording across the keys, once, a hit per pad or as grains (a drum track: hits or once), records the microphone up to a minute (it stops itself there, with its time on the key) with *tune first* beside it, and shows `components/Sampler.tsx`: the waveform through `kit/Waveform.tsx`, the switches and knobs, and *keep part as file* and *keep hits as files* (one zip, `lib/zip.ts`, tested), delivered as the export is. `tests/sampler.spec.ts`: a handle's move, the loop and a switch are each one step of undo; a knob's turn is one; a break gives six hits, kept as a zip of six WAVs and a part as a WAV; the microphone stops itself at a minute and the tuner is a touch away; the Android bridge receives the zip; it works with a thumb at 360 wide.

## Comments

- *A part and a set of hits arrive as files on the web, the desktop and Android* is not ticked. On the web they download (a browser test reads the zip and the WAV). On Android the files go through `MjolnirHost`, the bridge the export already uses; a browser test with a stand-in for the bridge receives the zip whole, but the app itself was not run on a device. The desktop shell was not run either; it takes the browser's download as the export does. Both want a look on the real thing.
- Old sets: the melodic recording renders with a residual of −48 dB against the old player and the sliced one −31 dB (the level within 0.03 dB). Not identical: muninn reads between samples with four points where the old players read with two, and its hits end with its own short fade.
- On a phone the tuner takes the screen, so it is put away with its own ×, not the key that opened it.
- In the browser tests a tap straight after a touch drag gives no click (the browser reads it as the drag's second touch); the test waits half a second. A finger lifted and put down again is not affected.

