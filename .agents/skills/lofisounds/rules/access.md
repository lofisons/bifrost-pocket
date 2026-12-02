# Access (priority 2)

- **A name for every part.** `label` on a knob or fader is its accessible
  name and the word under it. An icon key has `aria-label`, and a `title`
  with its shortcut ("undo · ctrl z").
- **The keyboard reaches everything.** Arrows and Page keys on knobs and
  faders, Home and End, Enter or a double click to type a value, Escape to
  give up a drag or a typed value.
- **Focus rings only for the keyboard** (`:focus-visible`), 2 px of ink, 2 px
  out.
- **A finger needs room.** On a touch screen nothing a finger must hit is
  under 40 high, its target at least 44 (`knobSize(asked, coarse)` does it
  for knobs; a fader's cap has a wider invisible target).
- **Displays are silent.** A moving meter or scope is `aria-hidden`; the
  control it belongs to carries the name. A readout that changes announces
  only when its meaning changes ("in tune").
- **Nothing under 10 px** is written.
