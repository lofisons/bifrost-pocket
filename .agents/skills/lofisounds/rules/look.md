# The look (priority 3)

- **Tokens only.** Every colour is a theme token (`--ink`, `--soft`,
  `--faint`, `--line`, `--edge`, `--ground`, `--screen`, `--go`, `--warn`,
  `--stop`) or a thing's own (`--tone`, `--tone-fill`). Never a hex, `rgb()`
  or a palette class.
- **Hairlines and ink.** Edges are 1 px of `--edge` or `--line`; what is set
  (a travel, a needle, a cap) is ink; heavier only where it is the value.
- **Colour means "this thing".** A track's band, as `--tone`, on what is that
  track's: a knob's travel, its level line, its notes and clips. Signal
  colours only on what signals (an LED, clipping, in tune).
- **One handle.** Whatever is dragged on a drawing (a point, a band, a velocity, a breakpoint) is an 8 × 8 square of ink on the ground, filled while dragged, with a 44 px target. A position across a whole drawing (a sample's start and end, a playhead) is a line with that square at its foot.
- **Square.** Corners are square; a knob, an LED and a needle's pivot are round. The switch is square too. Never shadcn's `components/ui/` or a `rounded-*` class: the interface's parts are lofisounds' (`react/ui`, `ui.css`).
- **Type.** Geist Mono for everything, Geist for headings; legends 10 px,
  controls 12, body 13, titles 16, numerals 24; the tuner's note is the one
  thing larger (72).

## Anatomy

| Part | Drawn as |
|---|---|
| knob | eleven ticks (ends and middle long, in `--edge`; the short ones between `--line` and `--edge`), a hairline ring, the travel as a 1.5 px arc in `--tone` (ink without one), a 2 px needle in ink; the word under it; the value on a small ink label while turning |
| fader | a 1 px groove with a tick at unity (0 dB on a `dbTaper`), a 2 px travel, a 3 × 20 cap in ink; the value in dB at its end; the level under it on the meter's curve in `--tone`, a held peak tick, a clip latch in `--stop` until touched |
| keys | Bifrost Pocket's, as they are: every key outlined in `--edge`, white keys on `--ground`, black keys on `--screen` (outlined, never solid), 0.64 of a white key wide and 58 % of its height; the key's notes carry a dot, its root two; each C and the root named with its octave; a pressed key turns ink |
| piano roll | a names column (each C in bold ink), rows outside the key shaded, hairline rows, a heavier line each bar, notes as `--tone` blocks as strong as their velocity with a darker end, the playhead in ink |
| timeline | a ruler with every fourth bar long and the sections on it, lanes with a 3 px `--tone` edge, clips in `--tone` with their notes drawn small, the playhead in ink |
| tuner | the note at 72 px with its octave, cents and Hz under it, a ±50 ruler with a long middle tick and a 3 px needle smoothed ~100 ms; `--go` within ±5; the reference pitch (A4) said and settable |
| scope | Bifrost Pocket's screen, as it is: one-pixel grains of uneven weight (alpha 0.35–1, about one in six left out) on `--ground` with a long exposure (0.22 a frame), held on a rising zero crossing, the zero line dotted every 8 px in `--faint`; ink, or `--tone` inside a track; four readings in its corners, the bottom two centred on one line |
| key | square, 1 px `--edge`, 12 px words, 32 high (24 dense, 40 big and under a finger), icons 16 (12 dense); `primary` and pressed are inverted (ink ground, ground ink), one primary to a view; `ghost` shows only a wash under the pointer; `destructive` says it in its word and edge, never a red fill; an LED beside its word |
| keys side by side | a segmented choice or a transport: the keys share their edges, the chosen one inverted |
| switch | square: a 1 px `--edge` box 32 × 18 (24 × 14 small, 40 × 22 under a finger) with a square slider 3 px in; off, the slider left in `--edge` on the ground; on, the box ink and the slider, in the ground's colour, right, in 140 ms. Never a pill |
| checkbox · radio | both square, 16 with a 40 px target, the word part of it; a checkbox checked is inverted with a tick; a radio shows an 8 × 8 square of ink |
| field | a 1 px `--edge`, 32 high, 8 px in; its word engraved above at 10 px, help under it fainter; typing turns the edge ink (no glow); an error in words beside the red LED, the edge in `--stop`; a unit engraved inside |
| menu · select's list | Bifrost Pocket's: a hairline box on the popover, the title engraved above a line, rows of 32 (40 under a finger) parted by lines, a wash under the pointer, the chosen one on a 2 px rule of ink in bold, the shortcut engraved at its end, the red LED on what cannot be put back |
| tabs | words on a hairline, the open one ink, bold, on a 2 px rule; or keys (`variant="keys"`) |
| tag · kbd · tooltip | a tag 18 high, 10 px, outlined (inverted when it is the news, its LED for a state, its band for a track); a kbd a small outlined cap; a tooltip an ink label like the knob's readout, no arrow |
| panel · dialog · message | a hairline box, no shadow, no radius; a panel's word engraved in its head; a dialog's title in Geist at 16, keys at its foot, the safe one first; a message's LED its only colour |
| progress | the fader's groove without a cap, the travel 2 px in ink (or `--tone`); unknown, a block that steps |
