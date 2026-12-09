// The loops grid's numbers. Run with `node --test lofisounds/core/*.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellName, gridMove, loopLength } from "./loopgrid.ts";

test("the arrows move a cell and stop at the edges", () => {
  assert.deepEqual(gridMove({ row: 1, col: 1 }, "ArrowUp", 3, 4), { row: 0, col: 1 });
  assert.deepEqual(gridMove({ row: 0, col: 1 }, "ArrowUp", 3, 4), { row: 0, col: 1 });
  assert.deepEqual(gridMove({ row: 2, col: 3 }, "ArrowDown", 3, 4), { row: 2, col: 3 });
  assert.deepEqual(gridMove({ row: 2, col: 3 }, "ArrowRight", 3, 4), { row: 2, col: 3 });
  assert.deepEqual(gridMove({ row: 2, col: 0 }, "ArrowLeft", 3, 4), { row: 2, col: 0 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "ArrowLeft", 3, 4), { row: 1, col: 1 });
});

test("Home and End go to the row's ends, with ctrl to the grid's corners; the pages to the column's", () => {
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "Home", 3, 4), { row: 1, col: 0 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "End", 3, 4), { row: 1, col: 3 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "Home", 3, 4, true), { row: 0, col: 0 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "End", 3, 4, true), { row: 2, col: 3 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "PageUp", 3, 4), { row: 0, col: 2 });
  assert.deepEqual(gridMove({ row: 1, col: 2 }, "PageDown", 3, 4), { row: 2, col: 2 });
});

test("another key does nothing, an empty grid has nowhere to go, a place outside is brought in", () => {
  assert.equal(gridMove({ row: 0, col: 0 }, "a", 3, 4), null);
  assert.equal(gridMove({ row: 0, col: 0 }, "ArrowDown", 0, 4), null);
  assert.deepEqual(gridMove({ row: 9, col: -2 }, "ArrowUp", 3, 4), { row: 1, col: 0 });
});

test("a cell says its loop's length in bars when whole, else in beats, and names itself", () => {
  assert.equal(loopLength(8), "2 bars");
  assert.equal(loopLength(4), "1 bar");
  assert.equal(loopLength(6), "6 beats");
  assert.equal(loopLength(6, 3), "2 bars");
  assert.equal(loopLength(1, 4), "1 beat");
  assert.equal(loopLength(0), "");
  assert.equal(cellName("drums", "intro", { label: "kick loop", length: "2 bars" }), "drums, intro: kick loop, 2 bars");
  assert.equal(cellName("keys", "drop", null), "keys, drop: empty");
});
