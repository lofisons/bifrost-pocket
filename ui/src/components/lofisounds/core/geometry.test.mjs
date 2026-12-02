import { test } from "node:test";
import assert from "node:assert/strict";
import { knob, knobSize, keyboard, levelShare, tuning, SWEEP, START } from "./geometry.ts";
import { ICONS, TUNING_FORK } from "./icons.ts";

test("a knob has eleven ticks, three of them long, around its ring", () => {
  const k = knob(44, 0.5);
  assert.equal(k.ticks.length, 11);
  assert.deepEqual(k.ticks.filter((t) => t.long).length, 3);
  assert.equal(k.ring.r, 15);
});

test("the travel grows from the anchor, and is empty at it", () => {
  assert.equal(knob(44, 0).travel, "");
  assert.match(knob(44, 1).travel, /^M.* A15 15 0 1 1 /, "the whole sweep is the large arc");
  assert.equal(knob(44, 0.5, 0.5).travel, "", "a pan in the middle draws nothing");
  assert.notEqual(knob(44, 0.2, 0.5).travel, "");
});

test("the needle points where the headless knob turns its thumb", () => {
  // at 0 the needle points at START, at 1 at START + SWEEP: the primitive's own sweep
  assert.equal(START + SWEEP, 144);
  const k = knob(40, 0.5);
  assert.ok(Math.abs(k.needle.to[0] - 20) < 1e-9 && k.needle.to[1] < 20, "straight up in the middle");
});

test("a finger gets at least 44", () => {
  assert.equal(knobSize(28, true), 44);
  assert.equal(knobSize(28, false), 28);
});

test("levels and tuning map onto their rulers", () => {
  assert.equal(levelShare(-80), 0);
  assert.ok(Math.abs(levelShare(0) - 0.9) < 1e-9);
  assert.equal(levelShare(12), 1);
  assert.deepEqual(tuning(0), { share: 0.5, inTune: true });
  assert.equal(tuning(80).share, 1);
  assert.equal(tuning(-6).inTune, false);
});

test("a keyboard's black keys sit between their white ones", () => {
  const k = keyboard(48, 1);
  assert.deepEqual(k.whites, [48, 50, 52, 53, 55, 57, 59, 60]);
  assert.deepEqual(k.blacks.map((b) => b.pitch), [49, 51, 54, 56, 58]);
  assert.deepEqual(k.blacks.map((b) => b.at), [1, 2, 4, 5, 6]);
});

test("every icon is a path on the 24 grid", () => {
  for (const [name, d] of Object.entries(ICONS)) assert.match(d, /^M/, name);
  assert.match(TUNING_FORK, /^M/);
});
