# 20: Mjolnir plays what it can of a Bifrost project, and says what it can't

**What to build:** A project made in Bifrost opens, plays as far as Mjolnir can, and says once what it can't (the table in `lf-mapping.md`).

Play: audio tracks with plain clips (placed, offset, gain, fades, muted), read from the file on demand and held as 16-bit; the loop region; time signatures; automation of level, pan, tone, drive and echo; lanes' mute, solo and level. Show: markers on the timeline's ruler; audio lanes with their waveform; what is not played, greyed or hatched with its reason as its hint. Build the loops grid for a project that has no `scenes`.

The notice is one sheet, shown once per opening, listing each thing in a line and ending "they are still in the file → open it in Bifrost to hear them". Limits: sixteen tracks play; ten minutes of recordings on a phone, thirty on a desktop.

**Blocked by:** 19

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A fixture using only what Mjolnir plays bounces within 1.5 LU of the `preview.wav` Bifrost put in it
- [ ] A fixture with a plugin, a comp, a stretched clip and an unknown effect opens with four lines in its notice, plays the rest, and saves with all four intact
- [ ] An audio clip with a fade and an offset plays as placed (a render test)
- [ ] A project with no `scenes` opens with a grid built from its markers or its patterns
- [ ] A seventeenth track is listed, greyed and kept
- [ ] The notice is in English and Spanish and is not shown for a project that needs none
