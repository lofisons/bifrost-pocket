import { test } from "node:test";
import assert from "node:assert/strict";
import { hitPlaces, modesFor, ms, places, settle } from "./sampler.ts";

const S = { mode: "keys", start: 0, end: 0, snap: true, root: 60, loop: false, loop_start: 0, pitch: 0, fine: 0, attack: 2, release: 60, reverse: false, normalise: false, volume: 0.8 };

test("end 0 is the end, and no loop handle unless keys loop", () => {
  assert.deepEqual(places(S, 1000), { start: 0, end: 1, loop: null });
  assert.deepEqual(places({ ...S, start: 250, end: 750 }, 1000), { start: 0.25, end: 0.75, loop: null });
  assert.deepEqual(places({ ...S, start: 250, loop: true }, 1000), { start: 0.25, end: 1, loop: 0.25 }, "loop_start 0 is the start");
  assert.equal(places({ ...S, mode: "one_shot", loop: true, loop_start: 500 }, 1000).loop, null);
});

test("handles back to frames, in order, the end kept as 0 at the end", () => {
  assert.deepEqual(settle(S, { start: 0.1, end: 1, loop: null }, 1000), { ...S, start: 100, end: 0 });
  const s = settle({ ...S, loop: true }, { start: 0.2, end: 0.6, loop: 0.9 }, 1000);
  assert.equal(s.start, 200);
  assert.equal(s.end, 600);
  assert.equal(s.loop_start, 600, "the loop stays inside the part");
  assert.equal(settle(S, { start: 0.5, end: 0.5, loop: null }, 1000).end, 501, "a part is never empty");
});

test("hits, modes and times", () => {
  assert.deepEqual(hitPlaces([0, 500], 1000), [0, 0.5]);
  assert.deepEqual(modesFor(true), ["hits", "one_shot"]);
  assert.equal(modesFor(false).length, 4);
  assert.equal(ms(60), "60 ms");
  assert.equal(ms(1500), "1.50 s");
});
