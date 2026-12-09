import { test } from "node:test";
import assert from "node:assert/strict";
import { isNamed, markDots, noteName, noteSpoken, padCell, padKey, pianoKey, scaleMark, strike, PIANO_ROW } from "./keys.ts";
import { keyboard } from "./geometry.ts";

const C_MINOR = { root: 0, intervals: [0, 2, 3, 5, 7, 8, 10] };

test("a note is named as it is written on a key, and said in words", () => {
  assert.equal(noteName(60), "c4");
  assert.equal(noteName(61), "c#4");
  assert.equal(noteName(21), "a0");
  assert.equal(noteName(0), "c-1");
  assert.equal(noteSpoken(70), "A sharp 4");
});

test("a key's notes carry a dot, its root two, and the rest none", () => {
  assert.equal(scaleMark(60, C_MINOR), 2);
  assert.equal(scaleMark(72, C_MINOR), 2, "the root in every octave");
  assert.equal(scaleMark(63, C_MINOR), 1);
  assert.equal(scaleMark(64, C_MINOR), 0);
  assert.equal(scaleMark(64, null), 0, "no key, no dots");
  assert.equal(scaleMark(57, { root: 9, intervals: new Set([0, 2, 3]) }), 2, "a set, from another root");
  assert.equal(scaleMark(59, { root: 9, intervals: new Set([0, 2, 3]) }), 1);
  assert.deepEqual([0, 1, 2].map(markDots), ["", "·", "··"]);
});

test("every C is named, and the root", () => {
  const named = keyboard(60, 2).whites.filter((p) => isNamed(p, { root: 7, intervals: [0, 2, 4] }));
  assert.deepEqual(named.map(noteName), ["c4", "g4", "c5", "g5", "c6"]);
});

test("a strike is as hard as where it lands, and never silent", () => {
  assert.equal(strike(0), 0.5);
  assert.equal(strike(1), 1);
  assert.equal(strike(0.5), 0.75);
  assert.equal(strike(2), 1);
  assert.equal(strike(-1, 0.3), 0.3);
  assert.equal(strike(NaN), 1);
});

test("the computer's row plays the keyboard from its lowest C, black keys above", () => {
  assert.equal(pianoKey("a"), 0);
  assert.equal(pianoKey("W"), 1);
  assert.equal(pianoKey(";"), 16);
  assert.equal(pianoKey("z"), -1);
  assert.equal(PIANO_ROW.length, 17);
});

test("the computer's keys play the pads as they lie: zxcv the bottom row", () => {
  // Bifrost Pocket's sixteen: "zxcvasdfqwer1234" from pad 1
  assert.deepEqual([..."zxcvasdfqwer1234"].map((k) => padKey(k, 4, 16)), Array.from({ length: 16 }, (_, i) => i));
  assert.equal(padKey("z", 4, 16, "top"), 12, "laid out from the top, z is the bottom left still");
  assert.equal(padKey("b", 4, 16), -1, "no fifth column");
  assert.equal(padKey("1", 4, 8), -1, "no fourth row");
  assert.equal(padKey("x", 4, 1), -1, "no second pad");
  assert.equal(padKey("?", 4, 16), -1);
});

test("pad 1 sits at the bottom left, or the top left", () => {
  assert.deepEqual(padCell(0, 4, 16), { row: 4, column: 1 });
  assert.deepEqual(padCell(15, 4, 16), { row: 1, column: 4 });
  assert.deepEqual(padCell(5, 4, 8, "top"), { row: 2, column: 2 });
});
