import { test } from "node:test";
import assert from "node:assert/strict";
import { latch, LATCH_MS } from "./latch.ts";

test("held with the mouse, it is on while held and off when let go, however long", () => {
  const p = latch.down(false, "mouse", 0);
  assert.equal(p.on, true);
  assert.equal(latch.up(p, 10), false);
  assert.equal(latch.up(latch.down(false, "mouse", 0), 5000), false);
});

test("a finger's short press is heard while it lasts; a long press latches it", () => {
  assert.equal(latch.up(latch.down(false, "touch", 0), LATCH_MS - 1), false);
  const p = latch.down(false, "touch", 100);
  assert.equal(p.on, true);
  assert.equal(latch.up(p, 100 + LATCH_MS), true);
});

test("a touch on a latched key lets it go, at once and for good", () => {
  const p = latch.down(true, "touch", 0);
  assert.equal(p.on, false);
  assert.equal(latch.up(p, 2000), false);
  assert.equal(latch.up(latch.down(true, "mouse", 0), 10), false);
});
