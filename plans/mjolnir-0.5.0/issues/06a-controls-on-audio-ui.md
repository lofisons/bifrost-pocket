# 06a: Knobs, faders, meters and menus are audio/ui's

**What to build:** Every control is audio/ui's, in Svelte (ADR 0004), and every part of the interface has a name.

First list which audio/ui parts have a Svelte adapter and which only a web element, and write the list in this ticket; a missing one is built headless on ui-sdk and noted. Then copy in knob, fader, meter, XY pad, envelope and plot under `ui/src/components/audio-ui/`, and keys, toggles, sheets, menus, listboxes and dialogs on ui-sdk's Svelte package under `ui/src/components/ui/`. Make `ui/src/components/kit/`, the one place Mjolnir's parts meet them, and move every use of the home-made `Knob`, `Fader`, `Menu` and sheet to it. Give every part a `data-mjolnir` name (`data-mjolnir="strip-level"`) and its states as data attributes; move the Playwright tests to find parts by them.

Controls behave as the standard says: change while dragging and commit on release (one step of undo per gesture), a wheel over a control changes it and does not scroll, arrows and Page keys, shift for fine, double click or Enter to type a value in its unit, double click on the label to reset. Undo says what it undid on the status line; Escape cancels a drag.

**Blocked by:** 05

**Status:** done

**Spec:** `../spec.md`

- [x] The list of adapters is in this ticket, with what was done for each missing one
- [x] A knob turns by pointer, wheel, arrows and typing, shows its value in its unit, and one drag is one step of undo
- [x] Pan is a bipolar knob anchored at its centre; a level is a fader with its meter, and the meter does not re-render the app
- [x] The home-made `Knob`, `Fader` and `Menu` components are gone
- Moved to 06b: every interactive element named with `data-mjolnir`; keys, toggles and sheets on ui-sdk; tests finding parts only by `data-mjolnir`

## Comments

**Split.** This ticket was two: the controls themselves (this one, 06a), and naming every part of the interface and moving sheets and the tests onto the names (06b). The second touches every component and every test and is not needed by the controls, so it was split off rather than half done.

**The adapters** (audio/ui's registry, read at the time of this ticket):

| Part | Svelte primitive | Styled Svelte element | Lyra sheet |
|---|---|---|---|
| knob, fader, meter, xypad, envelope, pad, piano, sequencer | yes | yes | yes |
| plot, waveform, piano-roll | yes | no | yes |
| timeline | yes | no | no |
| transport bar, LCD | no | no | no |

For plot, waveform and the piano roll the primitive is used with the lyra sheet and our own markup; the timeline's primitive gets Mjolnir's own sheet (ticket 07). The transport bar is React only: Mjolnir keeps its own transport keys on the scale (ticket 07 says how). Menus are ui-sdk's Svelte `Menu`, opened at the point of a press (`menu.open({ anchor: {x, y} })`).

**How they came in.** `npx @audio-ui/cli add` could not be run in this session (running a package fetched from the network was refused), so `tools/audio-ui.mjs` does what the CLI's documentation says it does: it reads each item and its dependencies from the registry (`/r/<name>-element-svelte.json`, `/r/<name>-svelte.json`) and the lyra sheet (`/css/lyra/<name>.css`), and writes them under `ui/src/components/audio-ui/` with `css/index.css`. The files import `$lib/components/audio-ui/...`; `vite.config.ts` and `tsconfig.json` point `$lib` at `ui/src`. Packages: `@ui-sdk/core` and `@ui-sdk/svelte` at `0.1.0-beta.17`, as the primitives pin.

**kit/.** `Knob` (vertical drag, shift for fine, wheel, arrows and Page keys, a double click on the dial or its word resets, the readout takes a typed number in the unit it shows through `range`; `onstart` before the first change of a gesture and `onend` at its commit, so one gesture is one step of undo), `Fader` (horizontal, with its `Meter` under it fed by `lib/meters.ts`, a source outside Svelte's reactivity that the engine's status pushes to), `Menu` (ui-sdk). Each carries `data-mjolnir` and `data-value`. On a touch screen a knob is never smaller than 44 and a fader's target is the row. A readout hidden at rest no longer takes the pointer: it covered the mute key next to a fader on a phone.
