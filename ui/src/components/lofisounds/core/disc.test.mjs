import { test } from "node:test"
import assert from "node:assert/strict"
import { disc, RADII } from "./disc.ts"

test("a disc is its outline, its hole and a CD's rings, each inside the one before", () => {
  const d = disc(200)
  const radii = d.rings.map((r) => r.r)
  assert.deepEqual(radii, [...radii].sort((a, b) => b - a))
  assert.equal(d.rings[0].weight, "outline")
  assert.equal(d.rings.at(-1).weight, "outline")
  assert.ok(d.rings.slice(1, -1).every((r) => r.weight === "hairline"))
  // the outline is drawn inside the box: half its 2 px in from the edge
  assert.equal(d.rings[0].r, 99)
  assert.equal(d.rings.at(-1).r, +(99 * RADII.hole).toFixed(2))
})

test("a small disc keeps its outline, the mirror band's edge and its hole, and drops the fine rings and its words", () => {
  const small = disc(64)
  assert.equal(small.rings.length, 3)
  assert.equal(small.words, false)
  assert.equal(disc(190).words, true)
  assert.ok(disc(190).rings.length > 3)
})

test("the picture shows between the mirror band and the data's edge, as fractions of the box", () => {
  const { picture } = disc(300)
  assert.ok(picture.from > RADII.mirror * 0.98 && picture.from < RADII.mirror * 1.02)
  assert.ok(picture.to < 1 && picture.to > 0.95)
})

test("the title bends over the hub and the artist under it, both read left to right, both inside the data", () => {
  const d = disc(200)
  const arc = (path) => {
    const m = /^M([\d.]+) ([\d.]+)A([\d.]+) [\d.]+ 0 0 ([01]) ([\d.]+) ([\d.]+)$/.exec(path)
    assert.ok(m, path)
    return { x0: +m[1], y0: +m[2], r: +m[3], sweep: +m[4], x1: +m[5], y1: +m[6] }
  }
  const over = arc(d.title.path)
  const under = arc(d.artist.path)
  for (const a of [over, under]) {
    assert.ok(a.x0 < 100 && a.x1 > 100, "left to right")
    assert.equal(a.y0, 100)
    assert.ok(a.r > 99 * RADII.mirror && a.r < 99 * RADII.data)
  }
  assert.equal(over.sweep, 1) // clockwise: over the top
  assert.equal(under.sweep, 0) // anticlockwise: under the hub, the letters upright
  assert.ok(under.r > over.r, "the artist's baseline is further out: its letters stand inward")
  assert.ok(d.title.size >= 10 && d.artist.size >= 10, "nothing under 10 px")
})
