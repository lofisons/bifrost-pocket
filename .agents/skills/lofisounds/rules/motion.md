# Motion

How a lofisounds part moves, after Emil Kowalski's design-engineering rules
(github.com/emilkowalski/skills, `emil-design-eng`). The sheets already do
all of this. An app's own CSS follows the same rules.

- **Should it move at all?** Something done hundreds of times a day, or
  opened by a key, does not move: the command palette, a pad, a step, a key
  of the keyboard, a knob's value. Motion is for what is seen rarely: a
  menu, a dialog, a toast, a face arriving.
- **The curve is an ease-out.** `--ease` is `cubic-bezier(0.23, 1, 0.32, 1)`:
  it answers at once and settles. `--ease-in-out` is for something already
  on screen that moves. `--ease-drawer` is for a sheet. Never use ease-in.
- **Short.** A key's press takes 160ms, a tooltip 140ms, a menu 180ms and a
  dialog 220ms. A popup leaves faster than it came (120–150ms).
- **A key gives under the hand.** `:active` is `scale: 0.97`.
- **Nothing grows from nothing.** A popup enters from `scale: 0.96` and
  opacity 0, never from `scale(0)`. It grows from the key that opened it
  (`transform-origin: var(--transform-origin)`, which the UI SDK sets). A
  dialog grows from its centre.
- **The UI SDK's hooks.** A popup's first frame is `[data-starting-style]`
  and its last is `[data-ending-style]`. The SDK waits for the transition
  before it takes the popup away, so use transitions, not keyframes. A
  tooltip after the first carries `[data-instant]` and comes at once.
- **Hover only where there is a hover.** A `:hover` that paints goes inside
  `@media (hover: hover) and (pointer: fine)`, so a tap on a phone leaves
  nothing lit behind.
- **Less motion asked** (`prefers-reduced-motion: reduce`): nothing travels
  or scales. Opacity and colour may still fade.
- **Numbers that change hold their width** (`tabular-nums`).
- Square stays square: motion is opacity, `scale` and `translate` only,
  never a radius or a shadow.
