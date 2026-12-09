# Bifrost Pocket: migration to lofisounds 2.0 (ultramar print)

This file is the handover of the redesign: what the app must look like, what done means, how far it is,
and how to continue. It is written so that somebody (or a model) with no other context can finish the job.
The change is aesthetic only: no feature, action, shortcut, file format, accessible name, string or
`data-pocket` name changes.

## Status

**Done** (2026-12-09): merged into `main` from the branch `claude/jolly-pascal-4da9f9`, on lofisounds
`main` at `4e8b6ec`.

What was done:

- **The print.** lofisounds `main` copied in with `node tools/lofisounds.mjs <checkout>`, which now also
  copies the standard's `theme-plain.css`, `scale.css`, `colors.css` and Geist Pixel into `ui/src/theme/`;
  Dela Gothic One is bundled from `@fontsource/dela-gothic-one`, Geist and Geist Mono were already;
  `data-app` is on the root; the phone's bar is the paper, or the ultramarine in the dark. The bands are
  lofisons' nine (`ui/src/lib/bands.ts` and the engine's `BAND_HUES`): a track keeps the hue it was given
  and is drawn in the band nearest it, so a project from 1.x opens with its colours moved to the nearest
  band and nothing in the file changes. The app's sheets hold no raw colour, grey, blur, radius, soft
  shadow, fade or tint of the interface.
- **The parts.** Pocket's copy of lofisounds was a fork whose parts had drifted from lofisounds `main`.
  The kit (`ui/src/components/kit/`) now meets `main`'s parts: `Scope` (the screen, its readings in its
  corners), `Tuner`, `TransportKeys`, `Keys`, `Pads`, `StepLane`, `Plot` (the EQ, its response drawn from
  the app's own `mixResponse`, tested), `Waveform`, `PianoRoll`, `Timeline`. What `main` lacked was drawn
  in lofisounds first (lofisounds `main`, commit "Device and Chain in the library, and the hooks Bifrost
  Pocket needs to take 2.0"): `Device` and `Chain` (printed as board 07's chain), and optional props on
  `Pads`, `Plot`, `Waveform` and `Timeline` so the app keeps its names and its gestures.
- **The composition**, after board 07 (Bifrost Pocket has no board of its own; it is Bifrost's sketchbook
  and follows its print): the top bar with the app's name in lowercase in its corner, the faces as keys of
  one choice, the tuner and the history as outlined keys; the screen as a plate of the shell, its four
  readings in the scope's corners, the bar and the tempo in Geist Pixel; the side panel's head, the
  sound's name, as the view's loud word (`Display`), or the track's name on the screen where no panel
  shows it; the loops grid printed as lofisounds' `LoopGrid` (a loop in its band over the cream, its notes
  in the ultramarine, an empty place a dashed hairline, the loop in hand outlined twice); the track in
  hand, the project open and the loop being heard in the ink negative; keys of one choice in one outline
  (the sections, keys and pads, mute solo lock); the keys that add a thing dashed (`variant="add"`); play
  the one lifted key; groups headed by legends in capitals; dialogs titled in Dela Gothic One; the
  welcome's word printed off register.
- **What 2.0's parts lacked for Pocket**, drawn in lofisounds `main` first (commits `a78e907` and `4e8b6ec`):
  the timeline's readout beside a dragged clip (1.x had it) and its length handle only where the app takes
  a length; the piano roll keeps its layers inside it (its velocity lane was over the sheet's veil); under a
  finger, keys of one choice, keys-tabs and a choice with its word are 40 tall themselves; `Plot`'s reading
  has its slot, and `bandKey` lets Pocket keep its own keys on an EQ band (arrows a step, shift ten, Page
  Up and Down, Home and End, `-` and `+` for a bell's width).
- **The demos** (`ui/public/demos/*.lf`) were made again with `cargo run -p pocket-engine --example demos`:
  only their tracks' hues change, to the nine bands; they play the same (the engine's tests compare them).
- **Fonts as files.** Vite inlined small fonts as `data:` URLs, which the page's `font-src 'self'` refused;
  fonts are never inlined now, and only Dela Gothic One's latin subsets are bundled.

What was looked at: every face (loops, a track's notes, a drum track's steps and pads, the sound, the
timeline, the mix, settings), the tuner, the punch strip, the tempo and key sheets, a step's detail, the
loop shelf, mix it, export, help and the welcome, light and dark, at 360 × 740, 412 × 800, 1280 × 800,
1440 and 1920 wide, and in a phone lying down (915 × 412), beside boards 07, 02 and 03.

What differs from the board on purpose:

- Bifrost Pocket is a phone first: its faces are reached by keys in the top bar, not by Bifrost's browser,
  and the sound panel stands at the right only from the width of a desk.
- The drum editor is lofisounds' step lanes over pads (board 03's), not board 07's grid of squares: Pocket
  writes a step with a finger.
- The loops grid's cells are washed in their track's band, as lofisounds' `LoopGrid` draws them.
- The tuner's note reads with its octave (`a2`), as lofisounds' `Tuner` prints it.

Checks run on the merged work, all green: `cargo test --workspace` (under xvfb-run, every suite), `pnpm check`,
`pnpm test:unit` (135), `pnpm build && pnpm test:ui` (188 passed, 28 skipped by their projects, of 216),
`pnpm desktop:test:units` (10) and `pnpm desktop:test:all` (6 of 6 files, under xvfb-run).
`SHOTS=1 pnpm test:ui -g look` refreshed `tests/shots/`.

Tests changed only where they read the old parts' markup or the old look: the parts' slots (`piano-roll-*`,
`timeline-*`, `wave-*`, `tuner-name`, `[data-selected]`), a radio is round in 2.0, a waveform handle's
target is the 44 px square round its hairline, keys of one choice are a row tall with their outline, the
stretched clip is hovered on its body (its right edge is now the length handle), and the chord is written
low enough on the roll for 2.0's finger-tall rows.

What remains:

- `guide/img/` (the guide's screenshots) and `docs/app/` (the built site) still show the 1.x look; both
  are made again with the next release, not here.
- lofisounds' showcase does not yet lay its plates out as boards 02 and 03 do (lofisounds' own note).


## What it must look like

The family's approved board (the specification: where the app differs from it, the board is right).
Live HTML: `lofisounds/showcase/reference/07-bifrost.html` in the lofisounds repository.

![The approved board](migration-2.0/07-bifrost.jpg)

Every interface part (keys, switches, fields, lists, tabs, tags, dialogs, the palette), exactly as drawn here
(board 02):

![Board 02: the interface's parts](migration-2.0/02-componentes.jpg)

Every audio part (knob, mixer, keys, disc, piano roll, timeline, tuner, scope, envelope), exactly as drawn
here (board 03):

![Board 03: the audio parts](migration-2.0/03-instrumentos.jpg)

## The specification, in short

The rules are lofisounds' (`https://github.com/lofisons/lofisounds`, branch `main`): `docs/08-design-system.md`
(the rules), `docs/10-migrate-2.0.md` (the steps: the print, then the composition), `docs/09-any-stack.md`
(apps that are not React), `skills/lofisounds/` (the skill), `lofisounds/showcase/index.html` (every part,
playable) and `lofisounds/showcase/reference/` (the approved boards, live HTML and JPG). This is the summary:

- **Two inks and a paper.** Light: ultramarine ink `oklch(0.3947 0.2408 269.33)` on printing paper
  `oklch(0.945 0.032 82)`. Dark: the same two changed over, cream `oklch(0.9619 0.0226 78.22)` on ultramarine.
  Peach is the ink that prints off register and the key held down; vermilion is stop, error, the playhead and
  the keyboard's focus ring. Nothing else is a colour of the interface: no grey, no tint, never a raw colour
  in an app's sheet (tokens only; their one source is lofisounds' `templates/shared/tokens.json`).
- **The paper.** The root carries `data-app`; its ground is `--paper` (one grain tile) with `--paper-edge`
  (a light-only vignette, `none` in dark), both from `templates/shared/scale.css`. Panels stay flat on it.
- **Colour belongs to things.** A track, a pad, a loop, a lane is one of nine flat bands (hues 262, 248, 322,
  299, 158, 135, 92, 50, 34: `bands.ts`, `colors.css`). A key, a field or a panel is never tinted.
- **Two weights of line, no third.** `--edge-w` 2 px of ink is a thing's outline; `--hair-w` 1 px is a
  division inside it. Plates that touch share one outline. Everything with an edge is square
  (`--radius: 0`); round only for a knob, an LED, a pivot, a disc, a radio.
- **No soft shadow, gradient or blur.** The only shadow is hollow and hard: the outline printed again down
  and to the right (`--lift` 4 px on a view's one primary key, 5 px on what floats: menu, dialog, toast,
  palette).
- **Four voices.** Dela Gothic One in capitals for a view's one loud word; Geist Mono for every word of the
  interface, keys in capitals; Geist where a paragraph is read; Geist Pixel for the numerals of a screen
  (the bar, the tempo). Fonts are bundled, never a CDN. No text under 10 px.
- **States.** Pressed, chosen and playing are ink negative (ink ground, paper word); hover is a wash of ink;
  disabled is the same thing at 40 %; focus is the vermilion ring 2 px off; nothing scales when pressed.
- **Sizes.** A key or a field is 32 high, 40 under a finger. Nothing a finger must hit is under 40 px.
- **A view's composition.** Plates sharing 2 px outlines; one loud display word; one lifted primary key;
  pixel numerals for the readings; the thing's band on the thing; the app's name in lowercase in its corner.
- **Parts.** Every audio and interface control is lofisounds' part, used as it is. A part the app lacks is
  drawn in lofisounds first, never in the app. If a lofisounds part looks wrong against boards 02 and 03, it
  is fixed in lofisounds, not restyled in the app.

## What done means

1. **The print.** lofisounds 2.0 is copied in with `tools/lofisounds.mjs` from lofisounds `main`; theme,
   scale and colours are 2.0's; the four faces are bundled; `data-app` is on the root; the app's own sheets
   hold no grey, gradient, blur, radius, soft shadow, raw colour or tint.
2. **The composition.** Every view is composed after board 07 by the rules above.
3. **The parts.** Every audio and interface control is lofisounds' part, looking as on boards 02 and 03.
4. **Behaviour is untouched.** Every check AGENTS.md documents is run and green (`cargo test --workspace`,
   `pnpm check`, `pnpm test:unit`, `pnpm build && pnpm test:ui`, `pnpm desktop:test:all`). Tests change only
   where they assert the old look or the old parts' markup, never to hide a change of behaviour.
5. **Looked at.** Screenshots of every view, light and dark, at 360, 412 and 1280 wide (and 1440, 1920, a
   phone lying down), each beside the board; `SHOTS=1 pnpm test:ui -g look` refreshes `tests/shots/`.
6. **The docs.** AGENTS.md, CONTRIBUTING.md and the README say 2.0. No version release, no installers, no
   deploy: `docs/app/` (the built site) is rebuilt with the next release, not here.

Git: small commits; work in progress is pushed to `claude/jolly-pascal-4da9f9`; `main` receives the work only
when all of the above is true; never a force push, never GitHub Actions, no pull request unless asked.

## This app's own prompt

lofisounds' `docs/11-prompts.md` has no prompt of Pocket's own: Bifrost's says "Bifrost Pocket follows the
same print; compose its views by the same rules and look at them beside the board". This is that prompt,
for this repository:

````text
Redesign Bifrost Pocket to lofisounds 2.0, "ultramar print". The design was approved by the owner on 2026-12-09; nothing in it is open to reinterpretation.

Where the design is:
- Repository lofisons/lofisounds (2.0 is on `main`; check it out beside this repository, and copy the library in again with `node tools/lofisounds.mjs <checkout>` whenever lofisounds has moved).
- The rules: `docs/08-design-system.md`. The steps: `docs/10-migrate-2.0.md`.
- The specification: the approved boards in `lofisounds/showcase/reference/`. Pocket has no board of its own: it is Bifrost's sketchbook, printed as board `07-bifrost`, with boards 02 and 03 for every part.

How to work:
1. Read AGENTS.md, CONTRIBUTING.md and plans/VISION-1.0.md first and keep every convention in them (the kit, the `data-pocket` names, the hints, the two languages).
2. Engineering with Matt Pocock's skills (`tdd`, `codebase-design`, `code-review`); interface and motion with Emil Kowalski's (`emil-design-eng`, `review-animations`, `break-ui`, `fix-layout-shift`), inside lofisounds' rules, which win.
3. A part Pocket needs and lofisounds lacks is drawn in lofisounds first, never in the app.
4. Never GitHub Actions. No pull request unless the owner asks.

Before saying it is done: every check AGENTS.md lists, green; every face, sheet and dialog light and dark at 360, 412 and 1280 wide and in a phone lying down, beside board 07; the checklist at the end of `docs/08-design-system.md`.
````

## To continue

Give an agent this file and say: "Finish the migration this file describes. Read the Status section, compare
the app as it runs with the boards, complete what is missing view by view, run every check, and update the
Status section as you go." Use Emil Kowalski's skills for polish (`emil-design-eng`, `break-ui`,
`fix-layout-shift`, `review-animations`), inside lofisounds' rules, which win; and Matt Pocock's (`tdd`,
`codebase-design`, `code-review`) for the engineering. Never GitHub Actions.
