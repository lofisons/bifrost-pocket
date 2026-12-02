import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { BANDS, bandHue, bandOf, bandShift, bandStyle, nextHue, nearestHue, toneColor, trackHue } from "./bands.ts"

test("the n-th thing made takes the n-th band, round and round", () => {
  assert.equal(bandHue(0), BANDS[0].hue)
  assert.equal(bandHue(BANDS.length), BANDS[0].hue)
  assert.equal(bandHue(-1), BANDS.at(-1).hue)
})

test("every band has a hue of its own, so a thing's hue says which band it is", () => {
  assert.equal(new Set(BANDS.map((b) => Math.round(b.hue))).size, BANDS.length)
  for (const b of BANDS) assert.equal(bandOf(b.hue), b)
})

test("another colour is the next band, and a hue from before the bands goes to the nearest", () => {
  assert.equal(nextHue(BANDS[0].hue), BANDS[1].hue)
  assert.equal(nextHue(BANDS.at(-1).hue), BANDS[0].hue)
  assert.equal(nextHue(90), BANDS.find((b) => b.name === "yellow").hue)
})

test("yellow is drawn lighter than cobalt; a hue that is no band moves nothing", () => {
  const yellow = bandShift(BANDS.find((b) => b.name === "yellow").hue)
  const cobalt = bandShift(BANDS.find((b) => b.name === "cobalt").hue)
  assert.ok(yellow.dl > 0 && cobalt.dl < 0)
  assert.deepEqual(bandShift(200), { dl: 0, k: 1 })
  assert.equal(bandStyle(200)["--hue"], 200)
})

test("eight new tracks take the seven bands and then the first again", () => {
  const hues = Array.from({ length: 8 }, (_, n) => bandHue(n))
  assert.equal(new Set(hues.slice(0, 7)).size, 7)
  assert.equal(hues[7], hues[0])
})

test("the engine gives new tracks the same bands in the same order", () => {
  const rs = readFileSync(new URL("../../../crates/engine/src/model.rs", import.meta.url), "utf8")
  const m = rs.match(/BAND_HUES: \[f32; \d+\] = \[([^\]]+)\]/)
  assert.ok(m, "BAND_HUES in model.rs")
  assert.deepEqual(m[1].split(",").map((x) => Math.round(parseFloat(x))), BANDS.map((b) => b.hue))
})

test("a track from 0.4.0 keeps recognisably its colour", () => {
  // amber, blue, violet, teal, pink, lime, sky, orchid
  const names = [0, 1, 2, 3, 4, 5, 6, 7].map((id) => BANDS.find((b) => b.hue === trackHue({ id })).name)
  assert.deepEqual(names, ["yellow", "cobalt", "lilac", "green", "ember", "green", "cobalt", "lilac"])
  assert.equal(trackHue({ id: 3, hue: 52 }), 52)
  assert.equal(nearestHue(355), 35)
})

test("in the dark the yellow is not white and the cobalt is not black", () => {
  const l = (s) => parseFloat(s.slice(6))
  assert.ok(l(toneColor(85, true)) < 0.95)
  assert.ok(l(toneColor(260, true)) > 0.6)
  assert.ok(l(toneColor(260, false)) > 0.3)
})
