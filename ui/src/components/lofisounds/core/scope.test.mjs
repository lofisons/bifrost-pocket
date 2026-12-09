import { test } from "node:test";
import assert from "node:assert/strict";
import { SCOPE, grain, grainsPer, sampleY, sand, trigger } from "./scope.ts";

const wave = (n, phase, hz = 3) => Float32Array.from({ length: n }, (_, i) => Math.sin(((i / n) * hz + phase) * 2 * Math.PI));

test("the picture starts on a rising zero crossing, so it holds still", () => {
  for (const phase of [0.1, 0.3, 0.6, 0.85]) {
    const s = wave(512, phase);
    const i = trigger(s);
    assert.ok(s[i - 1] <= 0 && s[i] > 0, `phase ${phase}: at ${i}`);
    assert.ok(i < 256, "in the first half: the half after it is drawn");
  }
  // a falling crossing is not a trigger
  assert.equal(trigger(Float32Array.from([1, 0.5, -0.5, -1, -0.5, 0.5, 1, 1, 1, 1, 1, 1])), 5);
});

test("no crossing, silence or too few samples: from the start", () => {
  assert.equal(trigger(new Float32Array(512)), 0);
  assert.equal(trigger(new Float32Array(512).fill(0.5)), 0);
  assert.equal(trigger([]), 0);
  // a crossing only in the second half is not taken: the picture would run out
  const late = new Float32Array(16).fill(-1);
  late.fill(1, 12);
  assert.equal(trigger(late), 0);
});

test("a sample lands louder by 1.6, held to the screen", () => {
  assert.equal(sampleY(0, 100), 50);
  assert.equal(sampleY(1, 100), 50 - 42, "full scale is held at 0.42 of the height from the middle");
  assert.equal(sampleY(-5, 100), 50 + 42);
  assert.ok(Math.abs(sampleY(0.25, 100) - (50 - 0.4 * 42)) < 1e-9);
  assert.equal(sampleY(NaN, 100), 50, "a broken sample sits on the zero line");
  assert.equal(SCOPE.exposure, 0.22);
  assert.equal(SCOPE.dots, 8);
});

test("grains: uneven, 0.35 to 1, about one in six falls out", () => {
  const r = sand(1);
  let out = 0;
  let lo = 1;
  let hi = 0;
  const N = 60000;
  for (let i = 0; i < N; i++) {
    const a = grain(r());
    if (a == null) out++;
    else {
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
    }
  }
  assert.ok(Math.abs(out / N - 1 / 6) < 0.01, `${out / N}`);
  assert.ok(lo >= 0.35 && hi <= 1);
  assert.deepEqual([sand(7)(), sand(7)()], [sand(7)(), sand(7)()], "the same seed, the same sand");
});

test("enough grains between samples that the line is unbroken", () => {
  assert.equal(grainsPer(1024, 256), 5);
  assert.equal(grainsPer(100, 256), 1);
  assert.equal(grainsPer(100, 0), 101, "never divides by nothing");
});

// ---------------------------------------------------------------- 2.0: one line of ink
import { trace } from "./scope.ts";

test("the signal as one line (2.0): from edge to edge, from the trigger, held to the screen", () => {
  const s = wave(512, 0.3);
  const p = trace(s, 600, 120);
  assert.equal(p[0][0], 0);
  assert.equal(p[p.length - 1][0], 600, "it reaches the far edge");
  assert.equal(p.length, 257, "half of the samples, and the one that closes it");
  for (let i = 1; i < p.length; i++) assert.ok(p[i][0] > p[i - 1][0], "left to right");
  assert.equal(p[0][1], sampleY(s[trigger(s)], 120), "it starts on the trigger");
  for (const [, y] of p) assert.ok(y >= 60 - 120 * SCOPE.reach - 1e-9 && y <= 60 + 120 * SCOPE.reach + 1e-9);
  assert.deepEqual(trace([], 600, 120), [], "nothing heard, nothing drawn");
  assert.deepEqual(trace([0.5], 600, 120), []);
  assert.equal(SCOPE.register, 2.5, "its register runs 2.5 px down and to the right");
});
