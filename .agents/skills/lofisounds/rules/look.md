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
- **Square.** Corners are square; a knob, an LED and a needle's pivot are round.
- **Type.** Geist Mono for everything, Geist for headings; legends 10 px,
  controls 12, body 13, titles 16, numerals 24; the tuner's note is the one
  thing larger (72).

## Anatomy

| Part | Drawn as |
|---|---|
| knob | eleven ticks (ends and middle long) in `--edge`, a hairline ring, the travel as a 1.5 px arc in `--tone` (ink without one), a 2 px needle in ink; the word under it; the value on a small ink label while turning |
| fader | a 1 px groove, a 2 px travel, a 3 × 20 cap in ink; the level as a 2 px line in `--tone` under it, `--stop` past 0 dB |
| keys | white keys as hairline cells with their name at the foot, black keys solid ink, a pressed key in `--tone-fill` (white) or `--tone` (black) |
| piano roll | a names column (each C in bold ink), hairline rows, a heavier line each bar, notes as `--tone` blocks with a darker end |
| timeline | a ruler with every fourth bar numbered, lanes with a 3 px `--tone` edge, clips in `--tone` with their notes drawn small |
| tuner | the note at 72 px, cents under it, a ±50 ruler with a long middle tick and a 3 px needle; `--go` within ±5 |
| scope | sand on a long exposure over `--screen`, a dotted zero line; `--tone` inside a track |
| key | square, 1 px `--edge`, 32 high (40 under a finger); pressed is inverted (ink ground, ground ink); an LED beside its word |
