import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { dbTaper, dbText, knob, knobSize, keyboard, levelMarks, levelShare, tuning, SWEEP, START } from "./geometry.ts";
import { ICONS, TUNING_FORK } from "./icons.ts";

test("a knob has eleven ticks, three of them long, around its ring", () => {
  const k = knob(44, 0.5);
  assert.equal(k.ticks.length, 11);
  assert.deepEqual(k.ticks.filter((t) => t.long).length, 3);
  assert.equal(k.ring.r, 15);
  assert.equal(knob(32, 0.5).ticks.length, 3, "a small knob keeps its three long ticks");
});

test("the travel grows from the anchor, and is empty at it", () => {
  assert.equal(knob(44, 0).travel, "");
  assert.match(knob(44, 1).travel, /^M.* A15 15 0 1 1 /, "the whole sweep is the large arc");
  assert.equal(knob(44, 0.5, 0.5).travel, "", "a pan in the middle draws nothing");
  assert.notEqual(knob(44, 0.2, 0.5).travel, "");
});

test("the travel's sweep is the headless knob's own", () => {
  // read the primitive's constants as it defines them, not as we remember them
  const src = readFileSync(new URL("../primitives/knob/core.ts", import.meta.url), "utf8");
  const gap = Function(`return ${src.match(/ANGLE_GAP_RAD = ([^;]+);/)[1]}`)();
  const toDeg = (r) => (r * 180) / Math.PI;
  const startAngle = 90 + toDeg(Math.PI / 2 + gap);
  const sweepAngle = toDeg(2 * Math.PI - 2 * gap);
  assert.ok(Math.abs(sweepAngle - SWEEP) < 1e-9, `sweep ${sweepAngle}`);
  assert.ok(Math.abs(((startAngle - START) % 360 + 360) % 360) < 1e-9, `start ${startAngle}`);
  // the thumb turns the upright needle by START + SWEEP × percent: it lands on the travel's end
  const k = knob(40, 0.3);
  const turn = ((START + SWEEP * 0.3) * Math.PI) / 180;
  const [x, y] = k.needleUp.to;
  const rx = 20 + (x - 20) * Math.cos(turn) - (y - 20) * Math.sin(turn);
  const ry = 20 + (x - 20) * Math.sin(turn) + (y - 20) * Math.cos(turn);
  assert.ok(Math.abs(rx - k.needle.to[0]) < 1e-9 && Math.abs(ry - k.needle.to[1]) < 1e-9);
});

test("a value outside the travel, or not a number, draws at an end and never breaks the path", () => {
  assert.equal(knob(44, 2).travel, knob(44, 1).travel);
  assert.equal(knob(44, NaN).travel, "");
  assert.ok(!knob(44, NaN, NaN).travel.includes("NaN"));
});

test("a finger gets at least 44", () => {
  assert.equal(knobSize(28, true), 44);
  assert.equal(knobSize(28, false), 28);
});

test("levels and tuning map onto their rulers", () => {
  assert.equal(levelShare(-80), 0);
  // the last 20 dB get half of the length to 0 dB: where a mix is judged
  assert.ok(Math.abs(levelShare(-20) - 0.45) < 1e-9);
  assert.ok(levelShare(0) - levelShare(-6) > 0.12, "−6 to 0 is read easily");
  const marks = levelMarks();
  assert.deepEqual(marks.map((m) => m.db), [-40, -20, -12, -6, 0]);
  assert.ok(marks.every((m, i) => i === 0 || m.share > marks[i - 1].share));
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

test("a fader in dB: square-law travel, unity where it belongs, readable values", () => {
  const t = dbTaper(1.5);
  assert.ok(Math.abs(t.max - 3.52) < 0.01);
  assert.ok(Math.abs(t.scale.from(t.scale.to(-6)) + 6) < 1e-9, "to and from undo each other");
  assert.ok(t.unity > 0.8 && t.unity < 0.83, `unity at ${t.unity}`);
  assert.equal(t.scale.from(0), -60);
  assert.equal(dbText(-3.46), "−3.5");
  assert.equal(dbText(0), "0.0");
  assert.equal(dbText(1.2), "+1.2");
  assert.equal(dbText(-60), "−∞");
});
