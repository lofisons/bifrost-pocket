# 21: A shelf of 226 ready-made loops, in the song's key

**What to build:** Bifrost's loop library, copied as it is into `ui/src/lib/loops/` behind one shim (`host.ts`) that gives it Mjolnir's ticks and note shape, with its tests (spec: ready-made loops). A new action `write_loop {track, slot, bars, notes}` writes a placed loop as one step of undo. Mjolnir's nine grooves join the same shelf, first, as *essentials*.

The shelf opens from an empty loop (*start from a loop*) and from *edit → start from*, already filtered to what fits the track; then genre chips, part chips and a field to type in. A touch auditions the loop with the track's sound, in the song's key, tempo and time; *keep* writes it; *next* tries another like it. A harmony loop kept into a section sets the section's chords, and the shelf then lists first the loops that agree with them and places others over them. A loop in another meter is cut to the song's bars where the library can, or greyed with the reason.

**Blocked by:** 10, 07

**Status:** done

**Spec:** `../spec.md`

- [x] The library's own tests pass against the shim, in every key and meter it has
- [x] Every one of the 226 loops places without error in each of Mjolnir's scales and nine meters, with every note inside the key (unit test)
- [x] Auditioning never stops the song and never changes the project; *keep* is one step of undo
- [x] A bass loop and a chords loop kept into one section play the same chords
- [x] A kept loop is ordinary notes: a step toggles, a note drags
- [x] The shelf is usable with a thumb at 360 wide: no more than two rows of chips before the list

## Comments

**Taken ahead of its blockers** (10 and 07): the library, its placing, the action and the shelf need neither the instrument nor audio/ui's surfaces. A loop is heard with whatever sound the track has; when ticket 10 puts the instrument on the track it is heard with that, with no change here.

**The library.** Bifrost's `lib/bifrost/loops/` (`midi.ts`, `drums.ts`, `harmony.ts`, `index.ts`) and `music/theory.ts`, from Bifrost's `main`, copied as they are into `ui/src/lib/loops/` but for their import lines; `index.ts` leaves out `fittingSound`, which reads Bifrost's sound shelf. `host.ts` is the shim: the few constants, types and pattern makers they import from Bifrost's model and meter, with ids from a counter (`seedIds`) instead of random ones. Bifrost's own `midi.test.mjs` runs against the shim unchanged (but for its imports) and passes. `tsconfig.json` allows `.ts` in import paths, which the copied files and Node's runner both need.

**Placing.** `place.ts`: the library's `placeLoop` in the song's key and meter (Mjolnir's meter, 6/8 as six eighths, becomes the library's quarters to a bar), then Mjolnir's notes: ticks ×2 (48 → 96), a kit's lanes on the pads Bifrost plays Mjolnir's kits with (`DRUM_PAD`, from Bifrost's `engine/src/sounds.rs`), levels as velocities, chance and repeats kept. Mjolnir's thirteen keys go to the library's six (lydian and mixolydian to major, phrygian, locrian, the harmonic and melodic minors and blues to minor). `place.test.mjs`: all 226 loops in all thirteen keys and nine meters either place inside their bars or say why not (`fits`, `why`); a kit's loop lands on the kit's pads; a lead stays in the key it is placed in; a bass line and a chords loop of the same progression give the same chords.

Greyed, with the reason, because a loop here is 1, 2, 4 or 8 whole bars: in 4/4, 9 of 226 (the 12-bar blues halves and the like); 3/4 6; 2/4 8; 6/8 6; 7/8 9; and about half in 5/4, 6/4, 7/4 and 12/8 (the library writes four-beat bars; only its own odd-metre loops fill those). "Every note inside the key" holds for leads; chord progressions that borrow chords (bVII, the Creep progression's major III) play notes outside the key on purpose, as the library writes them.

**The action.** `write_loop {track, slot, bars, notes}` makes the loop if the cell is empty, sets its length and its notes: one step of undo (`Controller::write_loop`).

**The shelf.** `LoopShelf.svelte`, from an empty or full cell's menu (*start from a loop*) and from *edit* inside a drum or an instrument track. A kit sees beats, Mjolnir's own grooves first under *essentials*; an instrument sees bass, chords, arp or lead. One row of genre chips, one row of part (or role) chips, a field to type in: no more than two rows of chips before the list at 360 wide. A touch plays the loop live on the track, at the song's tempo, round and round, writing nothing (`audition.ts`: note on and off by the clock, not sample-timed); *next* tries the next one that fits; *keep* writes it. A chords loop kept into a section remembers its chords for that section (`app.chords`) and the shelf lists first what agrees with them. Playwright: a chords loop is heard with the project unchanged, kept as ordinary notes, and taken back by one undo.

Not done (then): a loop kept over a section's chords is not re-voiced onto them (the library places a progression as written; agreeing loops are only listed first); the section's chords are remembered for the visit, not in the project; and auditioning starts at once rather than on the song's next bar.

**The three left, done (1.0.0).**

- *Re-voiced over the section's chords.* A loop of harmony (the library's chords, bass lines and arpeggios are one progression played in a style) kept into a section that has chords is placed with the section's progression in place of its own, in its own style (`place.ts`: `onto`, `place(loop, song, over)`): the bass follows their roots (a test checks the lowest note of every bar's first beat is the chord's root, for every bass line over the axis progression), the chords and the arpeggio take them, and its length becomes the progression's (so the 12-bar blues halves, six bars, fit over a four-bar section). A lead is a melody written over chords of its own: it stays as written, in the key (re-voicing a tune onto other chords would need a re-harmonisation the library does not do, and a melody in the key already sits over any of the key's chords well enough to start from); a beat has no chords. The shelf shows a switch, *over this section's chords* with their names (`loop-over`, a hint, en/es), on by default when the section has chords: switched off, loops play as written and those that agree with the section's chords are listed first, as before.
- *The section's chords in the project.* `Scene.chords: Option<Chords {mode, bars}>` in the engine (degrees on the major scale from the tonic, one entry a bar, as the library writes a progression, so they follow the song's key), written as the scene's extra field `chords` in the file (`lf-mapping.md`, proposed as lf/1.1). A loop of harmony kept as written sets them in the same step of undo as its notes (`write_loop` takes `section` and `chords`); kept over the section's chords, it leaves them. A lead or a beat never sets them. Tests: `door.rs` (kept, saved, opened again, one undo takes back the loop and the chords), the every-feature round trip in `tests/lf.rs`, `place.test.mjs`, and a Playwright test (a chords loop kept, then a bass line of another progression heard and kept over them, its first bar on C, one undo).
- *Auditioning on the next bar.* While the song plays, a loop heard comes in on the song's next bar (`untilBar` in `audition.ts`, from the status's tick and how old it is; at once when stopped). Unit-tested; the moment itself is still the clock's (`setTimeout`), not sample-timed.

Still not done: the section's chords stay when the loop that set them is deleted or the row is cleared (they are the section's, not the loop's); there is no way to set them other than keeping a loop; a lead is not re-voiced.
