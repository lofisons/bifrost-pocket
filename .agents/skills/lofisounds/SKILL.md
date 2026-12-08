---
name: lofisounds
description: Picks, installs, wires and draws lofisons' audio parts and interface parts (lofisounds): keys, toggles, the square switch, checkbox, radio, fields, select, menus, tabs, tags, tooltips, panels, dialogs, toasts, progress, number boxes, knobs with a ring of ticks, hairline faders with their level, the keyboard, the piano roll, the timeline, the tuner, the scope, icons, and the parts proposed next (xy pad, envelope, EQ curve, spectrum, stereo meter, lanes). Use for any request to add, change or style an audio control or display in a lofisons app (Bifrost Pocket, Bifrost and their siblings), to make a sound, a mixer, a sampler or a player with them, to add or restyle any button, switch, field, menu, tab or dialog in a lofisons app (never with shadcn's components/ui), or when a project has `components/lofisounds/` or `lofisounds.css`, even if the user does not name lofisounds.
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
| `react/` (React on `@ui-sdk/react`) | `<Knob value onValueChange onValueCommitted label …>`, `<Fader … taper level>`, `<Level source>`, `<Icon name>`, `<Keys>`, `<PianoRoll>`, `<Timeline>`, `<Pads>`, `<StepLanes>`, `<Tuner>`, `<Scope>`, `<Transport>`, `<Readout>`, `<Device>`, `<Chain>`, `<Waveform>` | the joining of the two: a component is small to use and deep inside |
| `react/ui/` + `ui.css` (1.1) | `<Button variant size>`, `<Toggle>`, `<ToggleGroup>`, `<ButtonGroup>`, `<Led signal>`, `<Switch size>`, `<Checkbox>`, `<RadioGroup>`/`<Radio>`, `<Field orientation>` and its parts, `<Input>`, `<InputGroup>`/`<InputAddon>`, `<Textarea>`, `<Select>`/`<SelectTrigger>`/`<SelectItem>`, `<Menu>`/`<MenuItem danger on>`, `<Tabs>`/`<TabsList variant>`/`<TabsTab>`, `<Badge variant>`, `<Kbd>`, `<Tooltip>`, `<Card>` and its parts, `<Separator>`, `<Dialog>`/`<DialogHeader>`/`<DialogFooter>`, `<AlertDialog>`/`confirm`, `<Alert variant>`, `<ToastRegion>`/`toast`, `<Progress>`, `<NumberBox label unit>` | the UI SDK's behaviour (focus, keys, ARIA, popups) drawn in Bifrost Pocket's hand with lyra's sizes; `ui.css` selects on `data-slot`, the names shadcn uses too |

An app copies lofisounds in (`node tools/lofisounds.mjs <checkout>`) and owns
the copy. It wraps each part once in its own `kit/` (Bifrost Pocket's
`components/kit/Knob.tsx`): the wrapper says the app's units, its
`data-<app>` name, and how a gesture becomes one step of undo. The surfaces
(keys, roll, timeline, pads, step lanes, tuner, scope) take that name through
`rootProps` (`rootProps={{ "data-pocket": "song-timeline" }}`); a drag on
any of them, or on a knob or a fader, goes back where it started on Escape.

## Rules by priority

| Priority | Rules |
|---|---|
| 1 · values | [values](rules/values.md): controlled, change vs commit, one gesture one undo, units and scales |
| 1 · sound | [sound](rules/sound.md): ramps, dB, headroom, the audio clock, live data outside the framework |
| 2 · access | [access](rules/access.md): names, keyboard, focus, targets for a finger, silent displays |
| 3 · look | [look](rules/look.md): tokens only, hairlines, `--tone`, square, the anatomy of each part |
| 3 · motion | [motion](rules/motion.md): what moves and what does not, the ease-out, press, popups from their key, hover only where there is one, less motion |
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
| an action | `Button` (`default` outlined, `primary` one to a view, `ghost`, `destructive`, `link`; sizes `sm` 24, 32, `lg` 40, `icon`) | in the library (1.1) |
| a mode that stays on (click, count-in, snap) | `Toggle` with a `Led` beside its word | in the library (1.1) |
| one choice of a few (grid 1/8 · 1/16) | `ToggleGroup`, or `TabsList variant="keys"` for faces | in the library (1.1) |
| a setting that acts at once | `Switch` (square) | in the library (1.1) |
| a setting that waits for a save; one of a list | `Checkbox`; `RadioGroup` (both square) | in the library (1.1) |
| a name, a number typed, notes | `Field` + `Input` / `InputGroup` + `InputAddon` / `Textarea` | in the library (1.1) |
| one of many | `Select` | in the library (1.1) |
| what can be done with a thing | `Menu` (`MenuItem danger`, `on`) | in the library (1.1) |
| faces of one place | `Tabs` | in the library (1.1) |
| a state or a name in small | `Badge`, `Kbd` | in the library (1.1) |
| a word for an icon | `Tooltip` | in the library (1.1) |
| a group with a name | `Card` (a plate) | in the library (1.1) |
| a question, a form over the page | `Dialog`, `AlertDialog` / `confirm` | in the library (1.1) |
| a message | `Alert`, `toast` | in the library (1.1) |
| how far a long job is | `Progress` | in the library (1.1) |
| a number typed or dragged (tempo, swing, bars) | `NumberBox` | in the library (1.1) |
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
| a recording to cut | `Waveform` (start, end and loop handles on the UI SDK's slider, hits dotted, readings in the corners, a loupe under a finger) | in the library |
| how the song's bands sit | spectrum | proposed |
| numbers on a screen | readout (LCD) · `Readout` | in the library |
| a number typed or dragged (tempo, swing, bars) | number box | proposed |
| a master's left and right, a compressor's reduction | stereo meter · gain reduction | proposed |
| each note's velocity, a setting drawn over time | velocity and automation lanes | proposed |
| drums by hand and by step | `Pads` · `StepLanes` | in the library |
| an effect | device panel · `Device`; a track's effects as a chain · `Chain` | in the library |
| play, stop, record, loop | transport · `Transport` | in the library |

## Not here (yet)

An MCP server that lists the parts and reads their pages is on the roadmap
(`lofisounds/ROADMAP.md`); until then this skill and the showcase are the
reference.
