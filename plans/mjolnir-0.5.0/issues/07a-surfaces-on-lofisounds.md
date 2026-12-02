# 07a: Pads, keys, lanes, the roll, the timeline, the tuner and the scope are lofisounds'

**What to build:** The playing surfaces and the editors are audio/ui's parts: pads (lit as hard as they are struck), the piano (a glide under a held finger, playable from the computer keyboard), the sequencer for drum lanes, the piano roll, the timeline, and the waveform. Where a part must look or behave as Mjolnir's own (the roll showing only the notes of the key; a touch that travels scrolling and writing nothing; hold for a step's level, chance and repeats; lanes that appear when a pad is played), it is the headless primitive with Mjolnir's sheet, and the behaviour is kept exactly.

One wheel scheme for the roll and the timeline (wheel scrolls; ctrl wheel zooms on the pointer; shift wheel goes sideways). A readout beside the pointer while a note or a clip is dragged (bar.beat). The transport and the readouts on the screen are the transport bar and LCD.

Then look at everything: every face and sheet, at 360, 412, 1280, 1440 and 1920 wide, light and dark, and fix what reads in one and not the other.

**Blocked by:** 06a

**Status:** done

**Spec:** `../spec.md`

- [x] Every gesture in `guide/GUIDE.md` still does what the guide says, on touch and with a pointer
- [x] The roll, the drum lanes and the timeline keep their Playwright tests, finding parts by `data-mjolnir`
- [x] Scrolling the roll with a finger still writes nothing
- [ ] Screenshots of every face and sheet at the five widths in both themes are kept, and a person has looked at them (moved to 07b)
- [x] No home-made control or surface component is left that lofisounds has a part for

## Comments

**Split in 0.8.0** (read "audio/ui" as lofisounds, `plans/mjolnir-0.8.0/README.md`). This half, 07a, **extracts** Mjolnir's surfaces into lofisounds and uses them back; **07b** keeps what needs parts lofisounds has only as proposals (the transport bar and the LCD readouts on the screen) and the screenshots at 1440 and 1920.

**In lofisounds** (the standard's repository): `react/Keys.tsx`, `PianoRoll.tsx`, `Timeline.tsx`, `Pads.tsx`, `StepLanes.tsx`, `Tuner.tsx`, `Scope.tsx`, their look in `lofisounds.css`, and their numbers in `core/geometry.ts` with tests (`blackKey`, `strike`, `computerKey`, `pitchName`, `rollSizes`, `rollStep`, `rollAt`, `rollNote`, `zoomBy`, `rulerMarks`, `barBeat`, `padPlace`, `hertz`, `ease`, `trigger`). The look is Mjolnir's, kept as it was; with it, what the DAW review asked of each part:

- keys: velocity from where a key is struck; a finger glides; the computer keyboard plays them;
- roll: a velocity lane under the notes (drag a bar), rows outside the key shaded, the other melodic tracks' notes of the section as ghosts, the playhead, zoom by ctrl-wheel and pinch, shift-wheel sideways, a readout beside a dragged note (pitch · bar.beat, or its length);
- timeline: the sections named on the ruler where the song first plays them, the playhead through every lane, zoom by ctrl-wheel and pinch, a readout beside a dragged clip;
- tuner: Hz beside cents, A4 said, the needle eased over about 100 ms;
- scope: held still on a rising zero crossing;
- pads: lit as hard as they are struck; step lanes: a long press or a right click picks a step.

**In Mjolnir**: `components/kit/Keys.tsx`, `kit/Roll.tsx`, `kit/Pads.tsx` (the drum face's and an instrument's pads, each learnable) are the thin wrappers; the song face draws `Timeline`, the drum face `StepLanes`, the tuner `Tuner`, the screen `Scope`. `Keys.tsx`, `Roll.tsx`, their sheets and the rules the other sheets kept for the lanes, clips, pads and steps are gone. The Playwright tests find these parts by `data-mjolnir` and lofisounds' `data-slot` (`roll-note`, `keys-white`, `step`, `timeline-clip`, `timeline-lane`), and all pass at the three sizes; the "notes says what to fix" test was given two minutes (`test.slow()`): it bounces the whole song and each track, and took 33 s on this container's one core. Screenshots at 360, 412 and 1280 in both themes were taken and looked at (`tests/shots/`); the instrument's pads were cut short at 360 and were fixed.
