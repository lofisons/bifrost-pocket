# 23: Every control says what it does

**What to build:** A hint for every part and a sentence for each of nine music words (`lessons.md`).

`ui/src/lib/hints.ts` holds a hint per `data-mjolnir` name, in English and Spanish, with the musician's term and the key binding where there is one. The status line at the foot shows it on hover; `?` at the foot turns on hint mode for touch, where a touch shows the hint and does nothing else. The help sheet gains the nine words; it keeps the key bindings.

**Blocked by:** 06b, 07

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A unit test walks the built app's `data-mjolnir` names and fails on one with no hint, or with one language missing
- [ ] In hint mode a touch on a pad makes no sound and shows its hint; leaving the mode restores every gesture
- [ ] No hint is longer than twelve words in English or covers what it describes
- [ ] The nine words read the same in the help sheet and wherever else they appear
