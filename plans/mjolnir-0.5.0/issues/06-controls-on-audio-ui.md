# 06: Knobs, faders, meters, keys, sheets and menus are audio/ui's

**What to build:** Every control is audio/ui's, in Svelte (ADR 0004), and every part of the interface has a name.

First list which audio/ui parts have a Svelte adapter and which only a web element, and write the list in this ticket; a missing one is built headless on ui-sdk and noted. Then copy in knob, fader, meter, XY pad, envelope and plot under `ui/src/components/audio-ui/`, and keys, toggles, sheets, menus, listboxes and dialogs on ui-sdk's Svelte package under `ui/src/components/ui/`. Make `ui/src/components/kit/`, the one place Mjolnir's parts meet them, and move every use of the home-made `Knob`, `Fader`, `Menu` and sheet to it. Give every part a `data-mjolnir` name (`data-mjolnir="strip-level"`) and its states as data attributes; move the Playwright tests to find parts by them.

Controls behave as the standard says: change while dragging and commit on release (one step of undo per gesture), a wheel over a control changes it and does not scroll, arrows and Page keys, shift for fine, double click or Enter to type a value in its unit, double click on the label to reset. Undo says what it undid on the status line; Escape cancels a drag.

**Blocked by:** 05

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The list of adapters is in this ticket, with what was done for each missing one
- [ ] A knob turns by pointer, wheel, arrows and typing, shows its value in its unit, and one drag is one step of undo
- [ ] Pan is a bipolar knob anchored at its centre; a level is a fader with its meter, and the meter does not re-render the app
- [ ] Every interactive element has a `data-mjolnir` name, an `aria-label`, and is reachable by keyboard with a visible focus ring only for the keyboard
- [ ] The home-made `Knob`, `Fader` and `Menu` components are gone
- [ ] Tests find parts only by `data-mjolnir`
