import { test } from "node:test";
import assert from "node:assert/strict";
import { effectState, fromKnob, toKnob, valueWords } from "./effects.ts";

const amount = (name, d = 0) => ({ name, min: 0, max: 1, default: d, kind: "amount", unit: "", choices: [] });
const PITCH = {
  id: "pitch_shift",
  latency: true,
  params: [
    { name: "pitch", min: -24, max: 24, default: 0, kind: "whole", unit: "st", choices: [] },
    { name: "fine", min: -100, max: 100, default: 0, kind: "plain", unit: "ct", choices: [] },
    { name: "mode", min: 0, max: 1, default: 0, kind: "choice", unit: "", choices: ["fast", "smooth"] },
    amount("mix", 1),
  ],
};
const ECHO = {
  id: "tape_echo",
  latency: false,
  params: [
    { name: "time", min: 30, max: 2000, default: 380, kind: "plain", unit: "ms", choices: [] },
    { name: "sync", min: 0, max: 7, default: 0, kind: "choice", unit: "", choices: ["free", "1/2", "1/4.", "1/4", "1/8.", "1/8", "1/8t", "1/16"] },
    amount("feedback", 0.45),
    { name: "ping pong", min: 0, max: 1, default: 0, kind: "switch", unit: "", choices: [] },
  ],
};
const LOFI = { id: "lo_fi", latency: false, params: ["tape", "warmth", "vinyl", "crush", "age", "width"].map((n) => amount(n)) };

test("a value goes to its knob and back; a choice and a whole land on whole numbers", () => {
  const pitch = PITCH.params[0];
  assert.equal(toKnob(pitch, 0), 0.5);
  assert.equal(fromKnob(pitch, 0.5), 0);
  assert.equal(fromKnob(pitch, 0.66), 8);
  assert.equal(fromKnob(PITCH.params[2], 0.7), 1);
  assert.equal(toKnob(pitch, 99), 1, "never past the end");
});

test("a value in words", () => {
  assert.equal(valueWords(PITCH.params[0], 7), "+7 st");
  assert.equal(valueWords(PITCH.params[0], -12), "-12 st");
  assert.equal(valueWords(PITCH.params[1], 0), "0 ct");
  assert.equal(valueWords(ECHO.params[0], 380.4), "380 ms");
  assert.equal(valueWords(ECHO.params[1], 4), "1/8.");
  assert.equal(valueWords(ECHO.params[2], 0.45), "45 %");
  assert.equal(valueWords(ECHO.params[3], 1), "on");
});

test("an effect's state in a few words", () => {
  assert.equal(effectState(PITCH, { kind: "pitch_shift", on: true, values: [7, 0, 1, 1] }), "+7 st · smooth");
  assert.equal(effectState(PITCH, { kind: "pitch_shift", on: true, values: [-5, 20, 0, 1] }), "-5 st · +20 ct · fast");
  assert.equal(effectState(ECHO, { kind: "tape_echo", on: true, values: [380, 4, 0.45, 1] }), "1/8. · ping pong");
  assert.equal(effectState(ECHO, { kind: "tape_echo", on: true, values: [250, 0, 0.45, 0] }), "250 ms");
  assert.equal(effectState(LOFI, { kind: "lo_fi", on: true, values: [0.2, 0, 0.6, 0, 0, 0.5] }), "vinyl · tape");
  assert.equal(effectState(LOFI, { kind: "lo_fi", on: true, values: [0, 0, 0, 0, 0, 0.5] }), "clean");
});

import { MIX, bandValues, mixBands, mixKnob, mixWords } from "./effects.ts";

test("a mix chain's values read as four bands and two cuts, and a band's move writes back", () => {
  const v = new Array(24).fill(0);
  Object.assign(v, { [MIX.lowHz]: 90, [MIX.lowDb]: 2, [MIX.mid1Hz]: 420, [MIX.mid1Db]: -3.5, [MIX.mid1Q]: 1.2, [MIX.highHz]: 9000, [MIX.highShape]: 1, [MIX.highQ]: 0.8, [MIX.lowCut]: 40 });
  const { bands, cuts } = mixBands(v);
  assert.deepEqual(bands.map((b) => b.kind), ["low", "bell", "bell", "bell"], "the high band is a bell when its shape says so");
  assert.equal(bands[1].hz, 420);
  assert.deepEqual(cuts, { low: 40, high: 0 });
  assert.deepEqual(bandValues(1, { kind: "bell", hz: 433.4, db: -2.04, q: 1.234 }), [[MIX.mid1Hz, 433], [MIX.mid1Db, -2], [MIX.mid1Q, 1.23]]);
  assert.deepEqual(bandValues(0, { kind: "low", hz: 120, db: 1 }).map(([p]) => p), [MIX.lowHz, MIX.lowDb], "the low shelf has no Q");
});

test("a mix chain's cuts sit on a log travel, off at the end", () => {
  const cut = { name: "low cut", kind: "plain", min: 0, max: 500, default: 0, unit: "Hz", choices: [] };
  const k = mixKnob(cut, MIX.lowCut);
  assert.equal(k.to(0), 0);
  assert.equal(k.from(0), 0, "the start is off");
  assert.ok(Math.abs(k.from(k.to(80)) - 80) <= 1);
  const high = mixKnob({ ...cut, name: "high cut", max: 20000 }, MIX.highCut);
  assert.equal(high.to(0), 1, "no high cut is the end of the travel");
  assert.equal(high.from(1), 0);
  assert.ok(Math.abs(high.from(high.to(8000)) - 8000) <= 10);
  assert.equal(mixWords(cut, 0), "off");
  assert.equal(mixWords(cut, 12500), "12.5 kHz");
});

test("the mix chain's curve is what its filters make: flat when they do nothing, up at a bell, down past a cut", async () => {
  const { mixResponse } = await import("./effects.ts");
  const flat = [{ kind: "low", hz: 100, db: 0 }, { kind: "bell", hz: 1000, db: 0, q: 1 }];
  assert.ok(Math.abs(mixResponse(flat, {}, 1000)) < 0.01);
  const bell = [{ kind: "bell", hz: 1000, db: 6, q: 1 }];
  assert.ok(Math.abs(mixResponse(bell, {}, 1000) - 6) < 0.2, "a bell gives its gain at its frequency");
  assert.ok(mixResponse(bell, {}, 100) < 1, "and little far from it");
  assert.ok(mixResponse([], { low: 200 }, 50) < -12, "a low cut takes the lows away, 24 dB an octave");
  assert.ok(Math.abs(mixResponse([], { low: 200 }, 5000)) < 0.1);
  assert.ok(mixResponse([], { high: 5000 }, 15000) < -6, "a high cut the highs");
});
