# 06b: Every part has a name, and the tests find parts by it

**What to build:** The rest of 06 (see `06a`'s comments). Give every interactive element and every part a hint or a lesson may point at a `data-mjolnir` name (`data-mjolnir="strip-level"`) and its states as data attributes; draw keys, toggles, sheets and listboxes on ui-sdk's React package under `ui/src/components/ui/`; move the Playwright tests to find parts by `data-mjolnir`. Undo says what it undid on the status line; Escape cancels a drag.

**Blocked by:** 06a

**Status:** done (0.8.0)

**Spec:** `../spec.md`

- [x] Every interactive element has a `data-mjolnir` name, an `aria-label`, and is reachable by keyboard with a visible focus ring only for the keyboard (a Playwright test walks the faces)
- [x] Keys, toggles, sheets and lists are ui-sdk's, in `ui/src/components/ui/`
- [x] Tests find parts only by `data-mjolnir`
- [x] Undo names what it undid

## Comments

**Done in 0.8.0.**

- **Names.** Every button, field and select has a `data-mjolnir` name. A part
  repeated in a list keeps one name, and its place and state are data
  attributes: `loops-cell` with `data-section`, `data-track`, `data-filled`,
  `data-live`, `data-queued` and `data-picked`; `loops-track` with
  `data-picked` and `data-muted`; `set-row` with `data-open`; `face` with
  `data-value`. The containers a test or a hint points at are named too:
  `shell`, `status-sentence`, `loops`, `track`, `note-detail`, `loop-sheet`,
  `screen`, `mix-strip`, `mix-master` and `sound-name`. lofisounds' surfaces
  take the name through `rootProps`, for example `song-timeline`,
  `step-lanes`, `pads` and `screen-scope`.
- **ui-sdk** (`ui/src/components/ui/`):
  - `Toggle` is used for mute, solo, the metronome, snap, loop, follow, the
    punch strip and export's choices.
  - `Sheet` is ui-sdk's dialog drawn in place. It is used for export and for
    how to play.
  - `List` is ui-sdk's listbox. It is used for a shelf's sounds.
  - `keys.ts` puts the app's keys on ui-sdk's shortcuts. **Tab now moves
    the focus**: it no longer turns the face, and `[` and `]` do that
    instead. The help says so.
  - The roll's pads and keys were already lofisounds'.
- **Keyboard.** `tests/keyboard.spec.ts` walks the five faces at the three
  sizes. Every focusable element must have a name and a label, Tab must reach
  new parts, and the focus ring must show. A pointer press leaves no ring.
- **Undo** says what it took back on the status line, for example
  "undid · set bpm" or "redid · set bpm". The engine keeps a name beside each
  step. A gesture's `checkpoint` names its whole step, such as `tempo`, a
  knob's label, or `master level`.
- **Escape** lets a drag go back to where it started. This works on
  lofisounds' knob and fader (ui-sdk's `cancelOnEscape`), the roll and the
  timeline. A test drags a clip and presses Escape.
- **Tests** reach parts by `data-mjolnir`, or by `data-slot` inside a
  lofisounds part. Two kinds of query stay:
  - Role and label queries (`getByRole`) stay, because they test the labels.
  - lofisounds' own class names (`.lofi-timeline-scroll`, `.lane`) stay
    when scoped under a Mjolnir name, because they are the library's
    contract.

