# 07b: The transport and the screen's readouts are lofisounds' transport bar and LCD

**What to build:** The rest of 07 (see `07a`). Draw the **transport** (play, stop, rec, loop; the LED beside rec and play: off stopped, go playing, blinking stop armed or counting in, steady stop recording; the position as bar.beat and time) and the **readout (LCD)** in lofisounds first, from their proposals in its showcase and with its skill's `new-parts` rule, then use them for Mjolnir's foot (play, rec, fx) and the screen's corners (the track, bar, playing, key and tempo). Then take screenshots of every face and sheet at 360, 412, 1280, 1440 and 1920 wide, light and dark, and look at them.

**Blocked by:** 07a

**Status:** done

**Spec:** `../spec.md`

- [x] lofisounds has `Transport` and `Readout`, in its showcase and its skill's table as "in the library"
- [x] Mjolnir's foot and screen use them, keeping their `data-mjolnir` names and their tests
- [x] Screenshots of every face and sheet at the five widths in both themes are kept, and a person has looked at them

**Done.** lofisounds has `<Transport>` (play/stop, rec, loop, back to the start, the position; its LEDs from `transportLeds({playing, armed, countingIn})`, blinking held still under reduced motion; the app's own keys go in as children) and `<Readout>` (a label, a value, its unit and a second line; settable with a dotted underline when it has `onPress`; `size` "screen" or "lcd"), with `clock` and `position` in `core/geometry.ts` and their tests; the showcase and the skill's table say "in the library". Mjolnir's foot is a `Transport` (`transport-play`, `record-notes` kept, the play key still learnable by a controller) with `?`, fx and punch as its children; the screen's corners are `Readout`s (`screen-track`, `screen-position` with the time while playing, `screen-key`, `screen-tempo`). `tests/look.spec.ts` now also takes the desk at 1440 and 1920 and the export and help sheets: 80 pictures in `tests/shots/`, looked at. The UI suite passes at the three sizes (131 passed, 7 skipped).
