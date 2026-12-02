import { test } from "node:test";
import assert from "node:assert/strict";
import { barTicks, beatTicks, chordOn, intervalFrom, INTERVALS, noteName, scalePitches, shiftInKey } from "./api.ts";

const C_MAJOR = { root: 0, kind: "major" };
const A_MINOR = { root: 9, kind: "minor" };

test("a bar of 4/4 is four beats of 96 ticks; 6/8 is six eighths", () => {
  assert.equal(beatTicks(), 96);
  assert.equal(barTicks(), 384);
  assert.equal(barTicks({ beats: 6, unit: 8 }), 288);
});

test("notes are named with their octave, middle C is C4", () => {
  assert.equal(noteName(60), "C4");
  assert.equal(noteName(69), "A4");
});

test("the key keeps only its own notes", () => {
  assert.deepEqual(scalePitches(C_MAJOR, 60, 72), [60, 62, 64, 65, 67, 69, 71, 72]);
  assert.deepEqual(scalePitches(A_MINOR, 57, 69), [57, 59, 60, 62, 64, 65, 67, 69]);
});

test("a chord is every other note of the key", () => {
  assert.deepEqual(chordOn(C_MAJOR, 60, "triad"), [60, 64, 67]);
  assert.deepEqual(chordOn(C_MAJOR, 62, "triad"), [62, 65, 69]);
  assert.deepEqual(chordOn(C_MAJOR, 61, "triad"), [61], "a note outside the key is left alone");
});

test("a line moves and doubles inside the key", () => {
  assert.equal(shiftInKey(C_MAJOR, 60, 2), 64);
  assert.equal(intervalFrom(C_MAJOR, 64, INTERVALS[0], false), 67);
  assert.equal(intervalFrom(C_MAJOR, 60, INTERVALS[4], true), 48);
});
