import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SCALES,
  barAt,
  dragClip,
  dragNote,
  fitWidth,
  gridLines,
  inScale,
  middleRow,
  noteName,
  pitchAt,
  pitchRows,
  placeNote,
  previewRange,
  previewRects,
  rowOf,
  rulerMarks,
  sectionSpans,
  snap,
  snapDown,
  songLength,
} from "./grid.ts";

const A_MINOR = { root: 9, intervals: SCALES.minor };

test("a pitch is named in lower case, middle C is c4", () => {
  assert.equal(noteName(60), "c4");
  assert.equal(noteName(61), "c#4");
  assert.equal(noteName(57), "a3");
  assert.equal(noteName(0), "c-1");
});

test("the rows run from the highest pitch down; the key's own are unshaded, its root and each C marked", () => {
  const rows = pitchRows(57, 69, A_MINOR);
  assert.equal(rows.length, 13);
  assert.equal(rows[0].pitch, 69);
  assert.equal(rows.at(-1).pitch, 57);
  assert.deepEqual(rows.filter((r) => r.root).map((r) => r.name), ["a4", "a3"]);
  assert.deepEqual(rows.filter((r) => r.c).map((r) => r.name), ["c4"]);
  assert.equal(rows.filter((r) => !r.inKey).length, 5, "a minor leaves the five sharps out");
  assert.ok(inScale(60, A_MINOR) && !inScale(61, A_MINOR));
  // without a key, the black keys' rows are the shaded ones
  assert.deepEqual(pitchRows(60, 64).filter((r) => !r.inKey).map((r) => r.name), ["d#4", "c#4"]);
});

test("a row and its pitch undo each other and stay inside the range", () => {
  assert.equal(rowOf(69, 72), 3);
  assert.equal(pitchAt(3, 48, 72), 69);
  assert.equal(pitchAt(3.9, 48, 72), 69, "anywhere in the row is its pitch");
  assert.equal(pitchAt(-2, 48, 72), 72);
  assert.equal(pitchAt(99, 48, 72), 48);
});

test("snapping to the grid, and to the step a touch is in", () => {
  assert.equal(snap(0.37, 0.25), 0.25);
  assert.equal(snap(0.38, 0.25), 0.5);
  assert.equal(snap(1 / 3 + 1 / 3 + 1 / 3, 1 / 3), 1, "a triplet grid adds up");
  assert.equal(snap(0.37, 0), 0.37, "no grid, no snapping");
  assert.equal(snapDown(0.49, 0.25), 0.25);
  assert.equal(snapDown(0.5, 0.25), 0.5);
  assert.equal(snapDown(2 / 3, 1 / 3), 0.666667, "the step a triplet is on, not the one before");
});

test("the roll fills its width, but a step never gets narrower than a finger can hit", () => {
  assert.equal(fitWidth(800, 16, 40), 50);
  assert.equal(fitWidth(320, 16, 40), 40);
});

test("the upright lines: each bar heavier, each beat, each step when it is finer than a beat", () => {
  const lines = gridLines(2, 4, 0.5);
  assert.equal(lines.length, 15, "the line at 0 is the names column's edge");
  assert.deepEqual(lines.filter((l) => l.kind === "bar").map((l) => l.beat), [4]);
  assert.equal(lines.filter((l) => l.kind === "beat").length, 6);
  assert.equal(lines.filter((l) => l.kind === "step").length, 8);
  assert.equal(gridLines(1, 4, 2).length, 3, "a grid coarser than a beat still draws the beats");
  assert.equal(gridLines(1, 3, 1 / 3).filter((l) => l.kind === "beat").length, 2, "three in a bar, thirds of a beat");
});

const lim = { total: 16, grid: 0.25, low: 48, high: 72 };
const note = { pitch: 60, start: 2, length: 1 };

test("a note moved: snapped, kept in the loop and in the range", () => {
  assert.deepEqual(dragNote(note, "move", 0.6, 2, lim), { start: 2.5, length: 1, pitch: 62 });
  assert.deepEqual(dragNote(note, "move", -9, -40, lim), { start: 0, length: 1, pitch: 48 });
  assert.deepEqual(dragNote(note, "move", 99, 40, lim), { start: 15, length: 1, pitch: 72 });
  assert.deepEqual(dragNote({ ...note, start: 2.1 }, "move", 0.25, 0, lim), { start: 2.35, length: 1, pitch: 60 }, "an off-grid note keeps its offset");
});

test("a note stretched: a step at least, never past the end, its pitch and start kept", () => {
  assert.deepEqual(dragNote(note, "stretch", 0.5, 3, lim), { start: 2, length: 1.5, pitch: 60 });
  assert.deepEqual(dragNote(note, "stretch", -5, 0, lim), { start: 2, length: 0.25, pitch: 60 });
  assert.deepEqual(dragNote(note, "stretch", 99, 0, lim), { start: 2, length: 14, pitch: 60 });
});

test("a touch writes a note on the step it is in, as long as asked, cut at the end", () => {
  assert.deepEqual(placeNote(3.3, 1, lim), { start: 3.25, length: 1 });
  assert.deepEqual(placeNote(15.9, 1, lim), { start: 15.75, length: 0.25 });
});

test("the roll opens on what is written, or the middle of its range", () => {
  assert.equal(middleRow([{ pitch: 64, start: 0, length: 1 }, { pitch: 60, start: 1, length: 1 }], 48, 72), 10.5);
  assert.equal(middleRow([], 48, 72), 12.5);
});

test("the ruler: a mark each bar, every fourth long and numbered from one", () => {
  const marks = rulerMarks(9);
  assert.equal(marks.length, 9);
  assert.deepEqual(marks.filter((m) => m.long).map((m) => m.label), ["1", "5", "9"]);
});

test("sections last until the next one, in order, inside the song", () => {
  assert.deepEqual(sectionSpans([{ start: 8, name: "chorus" }, { start: 0, name: "verse" }, { start: 40, name: "gone" }], 16), [
    { name: "verse", start: 0, end: 8 },
    { name: "chorus", start: 8, end: 16 },
  ]);
});

test("a clip moves by whole bars, never before the first, and is a bar long at least", () => {
  assert.deepEqual(dragClip({ start: 4, length: 4 }, "move", 2.4), { start: 6, length: 4 });
  assert.deepEqual(dragClip({ start: 4, length: 4 }, "move", -9), { start: 0, length: 4 });
  assert.deepEqual(dragClip({ start: 4, length: 4 }, "stretch", -9), { start: 4, length: 1 });
  assert.equal(barAt(45, 22, 32), 2);
  assert.equal(barAt(-5, 22, 32), 0);
  assert.equal(barAt(9999, 22, 32), 31);
  assert.equal(songLength([{ start: 0, length: 4 }, { start: 8, length: 2 }]), 10);
  assert.equal(songLength([]), 0);
});

test("a clip's notes drawn small: padded, repeated over its length, cut at its end", () => {
  assert.deepEqual(previewRange([{ pitch: 60, start: 0, length: 1 }]), { lo: 55, hi: 65 });
  assert.deepEqual(previewRange([]), { lo: 60, hi: 72 });
  const notes = [{ pitch: 60, start: 0, length: 1, velocity: 1 }, { pitch: 64, start: 3, length: 2 }];
  const r = previewRects(notes, 8, 4);
  assert.equal(r.length, 4, "a four-beat loop twice in eight beats");
  assert.deepEqual(r.map((x) => x.x), [0, 3, 4, 7]);
  assert.equal(r.at(-1).w, 1, "the last note is cut at the clip's end");
  assert.equal(r[0].opacity, 1);
  assert.equal(r[0].y, previewRange(notes).hi - 60);
  assert.equal(previewRects(notes, 2).length, 1, "a clip shorter than its notes draws what fits");
});
