# 23: Every control says what it does

**What to build:** A hint for every part and a sentence for each of nine music words (`lessons.md`).

`ui/src/lib/hints.ts` holds a hint per `data-mjolnir` name, in English and Spanish, with the musician's term and the key binding where there is one. The status line at the foot shows it on hover; `?` at the foot turns on hint mode for touch, where a touch shows the hint and does nothing else. The help sheet gains the nine words; it keeps the key bindings.

**Blocked by:** 06b, 07

**Status:** done (0.8.0)

**Spec:** `../spec.md`

- [x] A unit test walks the built app's `data-mjolnir` names and fails on one with no hint, or with one language missing
- [x] In hint mode a touch on a pad makes no sound and shows its hint; leaving the mode restores every gesture
- [x] No hint is longer than twelve words in English or covers what it describes
- [x] The nine words read the same in the help sheet and wherever else they appear

## Comments

**Done in 0.8.0.**

- **Where the hints are.** `ui/src/lib/hints.ts` holds about 190 hints. Each
  one gives plain words first, then the musician's term and the key, in
  English and Spanish. The same file holds the nine words (beat, bar, tempo,
  key, scale, chord, swing, loop, section). The help sheet reads them from
  there, so they read the same wherever they appear. Ticket 24's lessons
  will read them from there too.
- **On a desktop**, the part under the mouse says what it does on the status
  line. The frame (the shell, a face, a strip) stays quiet, so the line goes
  on saying what is happening. A press clears the hint, so the line can say
  what the press did, for example "undid · …". Messages and learning take
  precedence over a hint.
- **In hint mode** (`?` at the foot, `hint-mode`), a touch or click on any
  part only shows its hint. The gesture is held back in the capture phase,
  before any part hears it, so a pad makes no sound. Leaving the mode gives
  every gesture back. On a phone the hint takes a line of its own above the
  transport, and only in hint mode, so a hover never moves the buttons.
- **Tests:**
  - `lib/hints.test.mjs` (unit): every name written in the source has both
    languages, no hint runs past twelve words in English, and the nine words
    are there.
  - `tests/hints.spec.ts` walks the built app face by face and sheet by sheet
    at three sizes. It fails on a name with no hint. It also checks that hint
    mode on a pad plays nothing and that leaving the mode restores it, plus
    the mouse hover and the help sheet's words.
- **Names that changed so they no longer follow a translated label:**
  - Knobs: `step-level`, `step-chance`, `step-repeat`, `setup-tempo`,
    `setup-swing`, `strip-room`, `strip-echo`, `master-room`, `master-pump`,
    `master-tape`, `master-vinyl`, `master-warmth`, `sound-macro`,
    `sound-param` and `sound-loose`.
  - A MIDI binding learned on an old `knob-…` name has to be learned again.

