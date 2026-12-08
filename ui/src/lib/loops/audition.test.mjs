import { test } from "node:test";
import assert from "node:assert/strict";
import { untilBar } from "./audition.ts";

// 4/4 at 120: a bar is 384 ticks and two seconds
const BAR = 384;

test("a loop heard while the song plays comes in on the song's next bar", () => {
  assert.equal(untilBar(0, BAR, 120), 0, "on a bar line: at once");
  assert.equal(untilBar(BAR * 3, BAR, 120), 0);
  assert.equal(untilBar(BAR / 2, BAR, 120), 1000, "half way through a bar: a second");
  assert.equal(untilBar(BAR * 5 + BAR / 4, BAR, 120), 1500);
});

test("the time since the song's tick was read counts, and a bar gone by waits for the next", () => {
  assert.equal(untilBar(BAR / 2, BAR, 120, 400), 600);
  assert.equal(untilBar(BAR / 2, BAR, 120, 1200), 1800, "the next bar went by while the tick was old");
  // 6/8 at 90: a bar is 288 ticks
  assert.ok(Math.abs(untilBar(96, 288, 90) - (192 * 60000) / 90 / 96) < 1e-9);
});
