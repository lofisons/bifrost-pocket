---
name: lofisounds
description: Picks, installs, wires and draws lofisons' audio parts (lofisounds): knobs with a ring of ticks, hairline faders with their level, the keyboard, the piano roll, the timeline, the tuner, the scope, icons, and the parts proposed next (xy pad, envelope, EQ curve, waveform with handles, spectrum, readouts, effect panels). Use for any request to add, change or style an audio control or display in a lofisons app (Mjolnir, Bifrost and their siblings), to make a sound, a mixer, a sampler or a player with them, or when a project has `components/lofisounds/` or `lofisounds.css`, even if the user does not name lofisounds.
---

# lofisounds

lofisons' audio parts. The look is lofisons' own: hairlines and ink, square
corners, Geist Mono, light and dark from the system, and colour only where a
thing has a colour of its own (a track's band, as `--tone`). The behaviour is
the headless primitives' (pointer, wheel, keys, typed values, ARIA, change and
commit), on the UI SDK, kept in `lofisounds/primitives/`.

The reference with every part drawn and playable is
`lofisounds/showcase/index.html`. The rules of the theme, the scale and the
bands are in `docs/03-theme.md`.

## Adopting it in an app

Adopting lofisounds is a convention (`docs/00-adopt.md`): follow this skill
and `docs/01-install.md`, take `lofisounds/showcase/index.html` as the visual
reference, replace every audio control of the app's own or of audio/ui with
lofisounds' parts, and draw a part the app lacks in lofisounds first, never in
the app. Then write the `AGENTS.md` block of `docs/02-agents.md` into the app.

## How it is built: three modules, one seam each

| Module | Interface | What it hides |
|---|---|---|
| `core/geometry.ts` | `knob(size, fraction, anchor)`, `knobSize`, `levelShare(db)`, `levelMarks`, `dbTaper(k)`, `dbText`, `keyboard(low, octaves)`, `blackKey`, `strike`, `rollStep`, `rollNote`, `rulerMarks`, `barBeat`, `padPlace`, `tuning(cents)`, `hertz`, `ease`, `trigger`, `transportLeds`, `clock`, `position` | every number the look is drawn from: tested once, shared by every adapter |
| `primitives/` | the headless `Knob`, `Fader` parts (`Root`, `Control`, `Thumb`, `Value`…) | pointer and touch, wheel, keys, scales, reset, typed values, ARIA, change vs commit, Escape to let a drag go back |
| `react/` (React on `@ui-sdk/react`) | `<Knob value onValueChange onValueCommitted label …>`, `<Fader … taper level>`, `<Level source>`, `<Icon name>`, `<Keys>`, `<PianoRoll>`, `<Timeline>`, `<Pads>`, `<StepLanes>`, `<Tuner>`, `<Scope>`, `<Transport>`, `<Readout>` | the joining of the two: a component is small to use and deep inside |

An app copies lofisounds in (`node tools/lofisounds.mjs <checkout>`) and owns
the copy. It wraps each part once in its own `kit/` (Mjolnir's
`components/kit/Knob.tsx`): the wrapper says the app's units, its
`data-<app>` name, and how a gesture becomes one step of undo. The surfaces
(keys, roll, timeline, pads, step lanes, tuner, scope) take that name through
`rootProps` (`rootProps={{ "data-mjolnir": "song-timeline" }}`); a drag on
any of them, or on a knob or a fader, goes back where it started on Escape.

## Rules by priority

| Priority | Rules |
|---|---|
| 1 · values | [values](rules/values.md): controlled, change vs commit, one gesture one undo, units and scales |
| 1 · sound | [sound](rules/sound.md): ramps, dB, headroom, the audio clock, live data outside the framework |
| 2 · access | [access](rules/access.md): names, keyboard, focus, targets for a finger, silent displays |
| 3 · look | [look](rules/look.md): tokens only, hairlines, `--tone`, square, the anatomy of each part |
| 4 · new parts | [new parts](rules/new-parts.md): how to draw a part lofisounds does not have yet |

## Workflow

1. Read the app: its framework, its `kit/`, its `data-<app>` names.
2. Pick the part from the table below. If it is a proposal, follow
   [new parts](rules/new-parts.md) and add it to lofisounds, not to the app.
3. Use it through the app's `kit/` wrapper; give it a `data-<app>` name.
4. Check: the app's types, its unit tests (geometry's run with Node's runner),
   its browser tests at 360, 412 and 1280 wide, and look at it in light and dark.

| Job | Part | Status |
|---|---|---|
| a continuous setting (gain, cutoff, mix) | `Knob` | in the library |
| pan, detune | `Knob` with `anchor` at the middle | in the library |
| a level set and watched | `Fader` with `taper={dbTaper(k)}` (in dB, unity marked) and `level` | in the library |
| a live level alone | `Level` | in the library |
| an icon | `Icon name=…` (named by what it does) | in the library |
| notes from a keyboard | `Keys` (velocity from where it is struck, the computer keyboard) | in the library |
| notes over time | `PianoRoll` (velocity lane, rows out of key shaded, ghosts, playhead, zoom) | in the library |
| an arrangement | `Timeline` (sections on the ruler, the playhead through every lane, zoom) | in the library |
| tuning | `Tuner` (cents and Hz, A4 said, an eased needle) | in the library |
| the sound as it plays | `Scope` (held still on a rising zero crossing) | in the library |
| two settings at once | xy pad | proposed |
| a shape over time | envelope | proposed |
| an EQ or filter curve | plot | proposed |
| a recording to cut | waveform with handles | proposed |
| how the song's bands sit | spectrum | proposed |
| numbers on a screen | readout (LCD) · `Readout` | in the library |
| a number typed or dragged (tempo, swing, bars) | number box | proposed |
| a master's left and right, a compressor's reduction | stereo meter · gain reduction | proposed |
| each note's velocity, a setting drawn over time | velocity and automation lanes | proposed |
| drums by hand and by step | `Pads` · `StepLanes` | in the library |
| an effect | device panel; a track's effects as a chain | proposed |
| play, stop, record, loop | transport · `Transport` | in the library |

## Not here (yet)

An MCP server that lists the parts and reads their pages is on the roadmap
(`lofisounds/ROADMAP.md`); until then this skill and the showcase are the
reference.
