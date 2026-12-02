# 05: Track colours are the icon's bands

**What to build:** A track's colour is one of seven bands measured from the icon; everything else in the interface is black and white.

Copy `bands.ts` and its test from the standard's templates into `ui/src/lib/`, with Mjolnir's bands (spec: the bands; confirm the values by running `sample_palette.py` on the art). A track stores a hue; a new track takes the next band; a track from before (an `--id-n` colour) goes to its nearest band. Everything drawn in a track's colour (its column and loops in the grid, its lane on the timeline, its strip, its notes in the roll) sits inside an element carrying `bandStyle(hue)` and reads `--tone`, `--tone-ink`, `--tone-fill`. Signal colours stay only on what signals (record, clipping, in tune).

**Blocked by:** 04

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] `bands.test.mjs` passes: every band a hue of its own, the order round and round, the lightest lighter than the darkest
- [ ] Eight new tracks take seven bands and then the first again
- [ ] A 0.4.0 set's tracks keep recognisably their colours (nearest band)
- [ ] In the dark theme the yellow is not white and the cobalt is not black
- [ ] No part outside a track's own is coloured
