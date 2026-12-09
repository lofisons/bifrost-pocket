import { test } from "node:test";
import assert from "node:assert/strict";
import { A4, A4_RANGE, NOTE_NAMES, centsText, hzText, hzToMidi, midiToHz, pitch, pitchOf, smoothPitch } from "./pitch.ts";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("A4 is 440 and reads as a4, in tune", () => {
  assert.equal(A4, 440);
  const p = pitch(440);
  assert.equal(p.name, "a");
  assert.equal(p.octave, 4);
  assert.equal(p.midi, 69);
  near(p.cents, 0);
  assert.ok(!Object.is(p.cents, -0), "no minus zero");
});

test("middle C is c4, and the octave turns at C, not at A", () => {
  const c4 = pitch(261.6255653);
  assert.deepEqual([c4.name, c4.octave, c4.midi], ["c", 4, 60]);
  const b3 = pitch(246.9416506);
  assert.deepEqual([b3.name, b3.octave], ["b", 3]);
  assert.deepEqual([pitch(27.5).name, pitch(27.5).octave], ["a", 0]);
  assert.equal(pitch(277.1826).name, "c♯");
  assert.equal(NOTE_NAMES.length, 12);
});

test("cents are against the nearest note, −50 … +50", () => {
  near(pitch(440 * 2 ** (13 / 1200)).cents, 13, 1e-6);
  near(pitch(440 * 2 ** (-20 / 1200)).cents, -20, 1e-6);
  const up = pitch(440 * 2 ** (60 / 1200));
  assert.equal(up.name, "a♯", "60 cents over a is a♯, 40 under");
  near(up.cents, -40, 1e-6);
  for (let c = -300; c <= 300; c += 7) assert.ok(Math.abs(pitch(440 * 2 ** (c / 1200)).cents) <= 50 + 1e-9);
});

test("the reference moves every note with it", () => {
  const p = pitch(432, 432);
  assert.equal(p.name, "a");
  near(p.cents, 0);
  // 440 against 432 is sharp by about 31.8 cents
  near(pitch(440, 432).cents, 1200 * Math.log2(440 / 432), 1e-6);
  near(midiToHz(69, 415), 415);
  near(midiToHz(hzToMidi(523.25, 442), 442), 523.25, 1e-9);
  assert.deepEqual(A4_RANGE, [415, 466]);
});

test("nothing heard, or not a pitch, is null", () => {
  for (const hz of [null, undefined, 0, -3, NaN, Infinity]) assert.equal(pitch(hz), null, String(hz));
  assert.equal(hzToMidi(440, 0), null, "a reference of nothing");
});

test("the needle follows within about 100 ms, and jumps to a new note", () => {
  // a step of 20 cents: after 100 ms, 63 % of it; after 300 ms, 95 %
  let m = 69;
  for (let t = 0; t < 100; t += 10) m = smoothPitch(m, 69.2, 10, 100);
  near(m, 69 + 0.2 * (1 - Math.exp(-1)), 1e-9);
  for (let t = 0; t < 200; t += 10) m = smoothPitch(m, 69.2, 10, 100);
  assert.ok(69.2 - m < 0.2 * 0.06, `${m}`);
  // the same however the frames fall
  near(smoothPitch(69, 69.2, 50, 100), smoothPitch(smoothPitch(69, 69.2, 25, 100), 69.2, 25, 100), 1e-12);
  // a new note: straight there
  assert.equal(smoothPitch(69, 71, 16, 100), 71);
  assert.equal(smoothPitch(null, 64.1, 16, 100), 64.1, "the first reading is shown as it is");
  assert.equal(smoothPitch(69, null, 16, 100), null, "silence lets go");
  assert.equal(smoothPitch(69, 69.3, 16, 0), 69.3, "no smoothing");
});

test("cents and hertz as they are written", () => {
  assert.equal(centsText(2.4), "+2 ¢");
  assert.equal(centsText(-13.2), "−13 ¢");
  assert.equal(centsText(-0.4), "0 ¢");
  assert.equal(centsText(0.49), "0 ¢");
  assert.equal(hzText(440.46), "440.5 Hz");
  const p = pitchOf(69.02);
  assert.equal(centsText(p.cents), "+2 ¢");
  assert.equal(hzText(p.hz), "440.5 Hz");
});
