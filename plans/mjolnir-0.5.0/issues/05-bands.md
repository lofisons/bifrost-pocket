# 05: Track colours are the icon's bands

**What to build:** A track's colour is one of seven bands measured from the icon; everything else in the interface is black and white.

Copy `bands.ts` and its test from the standard's templates into `ui/src/lib/`, with Mjolnir's bands (spec: the bands; confirm the values by running `sample_palette.py` on the art). A track stores a hue; a new track takes the next band; a track from before (an `--id-n` colour) goes to its nearest band. Everything drawn in a track's colour (its column and loops in the grid, its lane on the timeline, its strip, its notes in the roll) sits inside an element carrying `bandStyle(hue)` and reads `--tone`, `--tone-ink`, `--tone-fill`. Signal colours stay only on what signals (record, clipping, in tune).

**Blocked by:** 04

**Status:** done

**Spec:** `../spec.md`

- [x] `bands.test.mjs` passes: every band a hue of its own, the order round and round, the lightest lighter than the darkest
- [x] Eight new tracks take seven bands and then the first again
- [x] A 0.4.0 set's tracks keep recognisably their colours (nearest band)
- [x] In the dark theme the yellow is not white and the cobalt is not black
- [x] No part outside a track's own is coloured

## Comments

`sample_palette.py` across the head and the sparks confirms the spec's measurements within a few degrees (the head's blues read l 0.37–0.46, c 0.09–0.12, h 261–264), so the spec's table went in unchanged. `bands.ts` is the standard's with Mjolnir's seven, plus `trackHue` (a track's own hue, or the band nearest its 0.4.0 colour), `bandCss` (bandStyle as a style attribute) and `toneColor` (plain OKLCH numbers for the screen's canvas, which can't do the sheet's `calc`). The engine stores `hue` on a track (absent on old sets) and gives a new track `BAND_HUES[id % 7]`; a unit test reads `model.rs` and checks both lists agree.

Old colours go to: amber→yellow, blue→cobalt, violet→lilac, teal→green, pink→ember, lime→green, sky→cobalt, orchid→lilac. Two pairs share a band; that is what nearest means, and the hues stay recognisable.

Everything that drew `--id` now sits inside `trackStyle(t)` and reads `--tone`: the grid's columns and loops, the track's tabs, the timeline's heads and clips, the strips, the roll, and the fader's cap in a strip. The screen's trace inside a track is the track's tone. Signal colours are left on the LEDs only.
