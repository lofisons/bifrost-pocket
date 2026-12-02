# 21: A shelf of 226 ready-made loops, in the song's key

**What to build:** Bifrost's loop library, copied as it is into `ui/src/lib/loops/` behind one shim (`host.ts`) that gives it Mjolnir's ticks and note shape, with its tests (spec: ready-made loops). A new action `write_loop {track, slot, bars, notes}` writes a placed loop as one step of undo. Mjolnir's nine grooves join the same shelf, first, as *essentials*.

The shelf opens from an empty loop (*start from a loop*) and from *edit → start from*, already filtered to what fits the track; then genre chips, part chips and a field to type in. A touch auditions the loop with the track's sound, in the song's key, tempo and time; *keep* writes it; *next* tries another like it. A harmony loop kept into a section sets the section's chords, and the shelf then lists first the loops that agree with them and places others over them. A loop in another meter is cut to the song's bars where the library can, or greyed with the reason.

**Blocked by:** 10, 07

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The library's own tests pass against the shim, in every key and meter it has
- [ ] Every one of the 226 loops places without error in each of Mjolnir's scales and nine meters, with every note inside the key (unit test)
- [ ] Auditioning never stops the song and never changes the project; *keep* is one step of undo
- [ ] A bass loop and a chords loop kept into one section play the same chords
- [ ] A kept loop is ordinary notes: a step toggles, a note drags
- [ ] The shelf is usable with a thumb at 360 wide: no more than two rows of chips before the list
