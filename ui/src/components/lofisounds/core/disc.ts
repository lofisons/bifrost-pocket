// A disc, as numbers (2.0): one flat CD drawn as its outline. Inside it goes
// its picture; with no picture, its title bends over the hub and its artist
// under it, both on the disc's own curve. Nothing is filled and nothing casts
// a shadow: the outline and the hole are an outline's weight, a CD's rings
// are hairlines.

/** A CD's rings over its radius of 60 mm: the hole, the clear hub, the stacking ring, the mirror band and the data. */
export const RADII = {
  hole: 0.125,
  clear: 0.22,
  stack: 0.275,
  stackOut: 0.295,
  mirror: 0.383,
  data: 0.975,
} as const

export type DiscRing = { r: number; weight: "outline" | "hairline" }
export type DiscWords = { path: string; size: number }
export type DiscDrawing = {
  size: number
  /** The middle of the box. */
  c: number
  /** From the edge inward. */
  rings: DiscRing[]
  /** Where the picture shows, as fractions of the box's half: a band from the mirror to the data's edge. */
  picture: { from: number; to: number }
  /** Whether a disc this size can carry words: under 120 px it is its rings alone. */
  words: boolean
  /** The title's baseline, over the hub, and the artist's, under it; each read left to right. */
  title: DiscWords
  artist: DiscWords
}

const n = (v: number) => +v.toFixed(2)

/** A disc in a box of `size` px. */
export function disc(size: number): DiscDrawing {
  const c = size / 2
  // the outline is 2 px, drawn wholly inside the box
  const R = c - 1
  const fine = size >= 120
  const ring = (f: number, weight: DiscRing["weight"]): DiscRing => ({ r: n(R * f), weight })
  const rings: DiscRing[] = [
    ring(1, "outline"),
    ...(fine ? [ring(RADII.data, "hairline")] : []),
    ring(RADII.mirror, "hairline"),
    ...(fine ? [ring(RADII.stackOut, "hairline"), ring(RADII.stack, "hairline"), ring(RADII.clear, "hairline")] : []),
    ring(RADII.hole, "outline"),
  ]
  // a baseline as an arc from the left of the hub to its right: over it (clockwise) or under it
  const arc = (r: number, sweep: 0 | 1) => `M${n(c - r)} ${n(c)}A${n(r)} ${n(r)} 0 0 ${sweep} ${n(c + r)} ${n(c)}`
  const type = Math.max(10, n(size * 0.053))
  return {
    size,
    c,
    rings,
    picture: { from: n((R * RADII.mirror) / c), to: n((R * RADII.data) / c) },
    words: fine,
    title: { path: arc(n(R * 0.64), 1), size: type },
    artist: { path: arc(n(R * 0.79), 0), size: type },
  }
}
