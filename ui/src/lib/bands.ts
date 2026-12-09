// The bands of an app: the colours a thing of its own can have (a track, a
// pad, a voice, a lane, a preset). Each lofisons app draws its palette from
// its icon (Bifrost's are the nine lines of its rainbow road, below); the
// rest of the interface stays in the theme's black and white. A thing keeps
// its colour as a hue; a band is a hue with how light and how strong the
// icon paints it, measured in OKLCH. The theme's own lightness for tones
// (light or dark, colors.css) is where each band starts from.
//
// Make an app's palette: sample its icon's colours in OKLCH (the guide shows
// how), list them in the order the icon draws them, give each a hue of its
// own (two bands with one hue can't be told apart), and keep MID_L / MID_C
// near their average.

export type Band = { name: string; hue: number; l: number; c: number }

export const BANDS: readonly Band[] = [
  { name: "cobalt", hue: 262, l: 0.53, c: 0.2 },
  { name: "sky", hue: 248, l: 0.71, c: 0.14 },
  { name: "lilac", hue: 322, l: 0.8, c: 0.1 },
  { name: "violet", hue: 299, l: 0.65, c: 0.17 },
  { name: "green", hue: 158, l: 0.66, c: 0.15 },
  { name: "lime", hue: 135, l: 0.76, c: 0.14 },
  { name: "yellow", hue: 92, l: 0.87, c: 0.16 },
  { name: "orange", hue: 50, l: 0.72, c: 0.18 },
  { name: "red", hue: 34, l: 0.67, c: 0.21 },
]

// The lightness and strength every band is measured against.
const MID_L = 0.68
const MID_C = 0.15
// How much of a band's own lightness is kept over the theme's. All of it since
// 2.0: a band is printed as its own flat ink, the same on paper and on ultramarine.
const KEEP_L = 1

/** The band a hue is, if it is one (a thing from before the bands may have any hue). */
export const bandOf = (hue: number): Band | undefined => BANDS.find((b) => Math.abs(b.hue - hue) < 2)

/** The hue of the n-th band, round and round: the colour of the n-th thing made. */
export const bandHue = (n: number) => BANDS[((n % BANDS.length) + BANDS.length) % BANDS.length].hue

/** The next band's hue after this one: another colour for a thing, or for its copy. */
export const nextHue = (hue: number) => {
  const at = BANDS.findIndex((b) => b === bandOf(hue))
  if (at >= 0) return BANDS[(at + 1) % BANDS.length].hue
  // Not a band yet: the band nearest round the circle.
  const near = BANDS.reduce((best, b) => (Math.abs(((b.hue - hue + 540) % 360) - 180) < Math.abs(((best.hue - hue + 540) % 360) - 180) ? b : best))
  return near.hue
}

/** How far a band moves from the theme's tone lightness, and how much stronger it is. */
export const bandShift = (hue: number) => {
  const band = bandOf(hue)
  return band ? { dl: +((band.l - MID_L) * KEEP_L).toFixed(3), k: +(band.c / MID_C).toFixed(3) } : { dl: 0, k: 1 }
}

/** The style that makes an element and what is in it drawn in its colour (see colors.css). */
export const bandStyle = (hue: number) => {
  const { dl, k } = bandShift(hue)
  return { "--hue": hue, "--band-dl": dl, "--band-k": k } as Record<string, number>
}

// ---- Bifrost Pocket's

/** The colours tracks had before the bands (0.4.0's --id-0..7), as hues: a track from then goes to the nearest band. */
const OLD_HUES = [83, 261, 297, 186, 351, 120, 228, 324]

/**
 * The band a track is drawn in: the band nearest its own hue (a track keeps the
 * hue it was given, from 1.x's palette or another app's), or, for a track from
 * before the bands, the band nearest its old colour.
 */
export const trackHue = (t: { id: number; hue?: number | null }) => nearestHue(t.hue ?? OLD_HUES[t.id % OLD_HUES.length])

/** The band nearest a hue round the circle. */
export const nearestHue = (hue: number) =>
  BANDS.reduce((best, b) => (Math.abs(((b.hue - hue + 540) % 360) - 180) < Math.abs(((best.hue - hue + 540) % 360) - 180) ? b : best)).hue

/** bandStyle as a style attribute. */
export const bandCss = (hue: number) =>
  Object.entries(bandStyle(hue))
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ")

/** A band's tone as a plain colour, for a canvas (which can't do the sheet's arithmetic): the numbers colors.css uses (2.0: the same in both themes). */
export const toneColor = (hue: number, _dark: boolean) => {
  const { dl, k } = bandShift(hue)
  const [l, c] = [0.68, 0.15]
  return `oklch(${(l + dl).toFixed(3)} ${(c * k).toFixed(3)} ${hue})`
}
