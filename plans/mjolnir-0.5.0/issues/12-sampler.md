# 12: The sampler: keys, one shot, hits and grains, and parts kept as files

**What to build:** A file or a microphone recording becomes a sound through the vendored sampler (spec: the sampler). Modes: keys (root, loop with a crossfade), one shot, hits (one per pad, found in the sound), and grains (the granular player Mjolnir has). Start and end snap to zero crossings unless told not to; attack, release, pitch, fine, reverse, normalise, volume.

Its page is audio/ui's waveform with handles for start, end and loop and the hits marked, and the knobs. Sources: a file (WAV, and what the browser decodes) or the microphone up to sixty seconds, with the tuner one touch away before recording (once ticket 17 is in). *keep part as file* and *keep hits as files* write WAVs (several as one zip), as a download on every host.

New sampler sounds use it; `SampleMelodic` and `SampleKit` sounds in old sets open in it with the same sound.

**Blocked by:** 09b, 07

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A recorded note played in keys mode holds with no click at the loop's seam (engine test)
- [ ] A known drum break in hits mode gives the expected number of pads
- [ ] Start and end land on zero crossings; reverse and normalise do what they say (engine tests)
- [ ] An old set with a sliced recording and one with a melodic recording open and render the same
- [ ] A part and a set of hits arrive as files on the web, the desktop and Android
- [ ] The page works with a thumb at 360 wide
