import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { clock, clockText, barBeat, positionMarks, positionShare, dbTaper, dbText, faderMarks, envelopePoints, envelopeStages, knob, knobSize, keyboard, keys, levelMarks, levelShare, stereoShares, percentText, plot, plotX, plotY, plotHz, plotDb, reductionHeld, reductionShare, reductionMarks, waveShape, waveX, waveAt, tuning, wavetable, xyPad, xyAt, SWEEP, START } from "./geometry.ts";
import { ICONS, TUNING_FORK } from "./icons.ts";

test("a knob has eleven ticks, three of them long, around its ring", () => {
  const k = knob(44, 0.5);
  assert.equal(k.ticks.length, 11);
  assert.deepEqual(k.ticks.filter((t) => t.long).length, 3);
  assert.equal(knob(32, 0.5).ticks.length, 3, "a small knob keeps its three long ticks");
});

test("a knob (2.0) is a cap inside its ticks, with the travel round the outside", () => {
  const k = knob(56, 0.5);
  assert.equal(k.ring.r, 15, "the cap, outline and all, is the knob less 24 px: room for the ticks and the travel");
  assert.equal(k.arc, 26.5, "the travel runs along the knob's edge");
  for (const t of k.ticks) {
    const far = Math.hypot(t.to[0] - 28, t.to[1] - 28), near = Math.hypot(t.from[0] - 28, t.from[1] - 28);
    assert.ok(near > k.ring.r + 2 && far < k.arc - 1.5, "each tick sits between the cap and the travel");
  }
  assert.match(k.shade, /^M.* A15 15 0 0 1 .*Z$/, "the cap's lower right is shaded, as one flat segment");
  assert.ok(knob(32, 0.5).ring.r >= 7, "a small knob keeps a cap a needle can be read in");
});

test("a knob's ticks are the board's: all eleven as long, 4 px, each a wedge of a degree and a half", () => {
  for (const size of [56, 84, 132]) {
    const k = knob(size, 0.5), c = size / 2;
    for (const t of k.ticks) {
      const far = Math.hypot(t.to[0] - c, t.to[1] - c), near = Math.hypot(t.from[0] - c, t.from[1] - c);
      assert.ok(Math.abs(near - (c - 8.5)) < 1e-9 && Math.abs(far - (c - 4.5)) < 1e-9, `a tick of a ${size} px knob`);
    }
    assert.ok(Math.abs(k.tick - ((c - 6.5) * 1.5 * Math.PI) / 180) < 1e-9, "as wide as its wedge");
  }
  assert.ok(knob(132, 0.5).tick > knob(56, 0.5).tick, "a big knob's ticks are heavier");
  assert.ok(knob(36, 0.5).tick >= 0.5, "never thinner than can be printed");
});

test("under 56 px a knob keeps a cap a hand can read: the cap and the ticks give way together", () => {
  for (const size of [36, 40, 44, 48]) {
    const k = knob(size, 0.5), c = size / 2, pure = c - 13;
    assert.ok(k.ring.r > pure, `a ${size} px knob's cap is bigger than the knob less 24 px`);
    assert.ok(k.ring.r >= 7);
    const near = Math.hypot(k.ticks[3].from[0] - c, k.ticks[3].from[1] - c), far = Math.hypot(k.ticks[3].to[0] - c, k.ticks[3].to[1] - c);
    assert.ok(near - (k.ring.r + 1) >= 2.9, "the ticks clear the cap's hard shadow");
    assert.ok(far - near > 2.49 && Math.abs(far - (c - 4.5)) < 1e-9, "and still end where the travel begins");
  }
  assert.ok(knob(44, 0.5).ring.r > knob(40, 0.5).ring.r - 2 && knob(55, 0.5).ring.r <= knob(56, 0.5).ring.r + 0.6, "with no jump at 56");
});

test("a knob's needle stops a pixel short of the cap's outline; a big knob prints heavier", () => {
  const k = knob(56, 0.5);
  assert.deepEqual(k.needleUp, { from: [28, 28], to: [28, 15] });
  assert.deepEqual([k.needleW, k.shadow], [2.5, 2]);
  const big = knob(132, 0.64);
  assert.equal(big.ring.r, 53);
  assert.deepEqual([big.needleW, big.shadow], [3, 3]);
});

test("the travel grows from the anchor, and is empty at it", () => {
  assert.equal(knob(44, 0).travel, "");
  assert.match(knob(44, 1).travel, /^M.* A20.5 20.5 0 1 1 /, "the whole sweep is the large arc");
  assert.equal(knob(44, 0.5, 0.5).travel, "", "a pan in the middle draws nothing");
  assert.notEqual(knob(44, 0.2, 0.5).travel, "");
});

test("the knob sweeps 270 degrees, as board 03 draws it: from −135° to +135°, symmetric about twelve o'clock", () => {
  assert.equal(SWEEP, 270);
  assert.equal(START, -135);
  // the ends of the travel and the end ticks sit level with each other, a quarter turn of gap between them below
  const k = knob(56, 1);
  const [a, b] = [k.ticks[0].to, k.ticks[k.ticks.length - 1].to];
  assert.ok(Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[0] + b[0] - 56) < 1e-9);
  assert.ok(a[1] > 28, "the ends are below the middle");
  // the middle tick is straight up
  const mid = k.ticks[5].to;
  assert.ok(Math.abs(mid[0] - 28) < 1e-9 && mid[1] < 28);
});

test("the travel's sweep is the headless knob's own", () => {
  // read the primitive's constants as it defines them, not as we remember them
  const src = readFileSync(new URL("../primitives/knob/core.ts", import.meta.url), "utf8");
  const gap = Function(`return ${src.match(/ANGLE_GAP_RAD = ([^;]+);/)[1]}`)();
  const toDeg = (r) => (r * 180) / Math.PI;
  const startAngle = 90 + toDeg(Math.PI / 2 + gap);
  const sweepAngle = toDeg(2 * Math.PI - 2 * gap);
  assert.ok(Math.abs(sweepAngle - SWEEP) < 1e-9, `sweep ${sweepAngle}`);
  assert.ok(Math.abs(((startAngle - START) % 360 + 360) % 360) < 1e-9, `start ${startAngle}`);
  // the thumb turns the upright needle by START + SWEEP × percent: it lands on the travel's end
  const k = knob(40, 0.3);
  const turn = ((START + SWEEP * 0.3) * Math.PI) / 180;
  const [x, y] = k.needleUp.to;
  const rx = 20 + (x - 20) * Math.cos(turn) - (y - 20) * Math.sin(turn);
  const ry = 20 + (x - 20) * Math.sin(turn) + (y - 20) * Math.cos(turn);
  assert.ok(Math.abs(rx - k.needle.to[0]) < 1e-9 && Math.abs(ry - k.needle.to[1]) < 1e-9);
});

test("a value outside the travel, or not a number, draws at an end and never breaks the path", () => {
  assert.equal(knob(44, 2).travel, knob(44, 1).travel);
  assert.equal(knob(44, NaN).travel, "");
  assert.ok(!knob(44, NaN, NaN).travel.includes("NaN"));
});

test("a finger gets at least 44", () => {
  assert.equal(knobSize(28, true), 44);
  assert.equal(knobSize(28, false), 28);
});

test("levels and tuning map onto their rulers", () => {
  assert.equal(levelShare(-80), 0);
  // the last 20 dB get half of the length to 0 dB: where a mix is judged
  assert.ok(Math.abs(levelShare(-20) - 0.45) < 1e-9);
  assert.ok(levelShare(0) - levelShare(-6) > 0.12, "−6 to 0 is read easily");
  const marks = levelMarks();
  assert.deepEqual(marks.map((m) => m.db), [-40, -20, -12, -6, 0]);
  assert.ok(marks.every((m, i) => i === 0 || m.share > marks[i - 1].share));
  assert.ok(Math.abs(levelShare(0) - 0.9) < 1e-9);
  assert.equal(levelShare(12), 1);
  assert.deepEqual(tuning(0), { share: 0.5, inTune: true });
  assert.equal(tuning(80).share, 1);
  assert.equal(tuning(-6).inTune, false);
});

test("a keyboard's black keys sit between their white ones", () => {
  const k = keyboard(48, 1);
  assert.deepEqual(k.whites, [48, 50, 52, 53, 55, 57, 59, 60]);
  assert.deepEqual(k.blacks.map((b) => b.pitch), [49, 51, 54, 56, 58]);
  assert.deepEqual(k.blacks.map((b) => b.at), [1, 2, 4, 5, 6]);
});

test("every icon is a path on the 24 grid", () => {
  for (const [name, d] of Object.entries(ICONS)) assert.match(d, /^M/, name);
  assert.match(TUNING_FORK, /^M/);
});

test("a fader in dB: square-law travel, unity where it belongs, readable values", () => {
  const t = dbTaper(1.5);
  assert.ok(Math.abs(t.max - 3.52) < 0.01);
  assert.ok(Math.abs(t.scale.from(t.scale.to(-6)) + 6) < 1e-9, "to and from undo each other");
  assert.ok(t.unity > 0.8 && t.unity < 0.83, `unity at ${t.unity}`);
  assert.equal(t.scale.from(0), -60);
  assert.equal(dbText(-3.46), "−3.5");
  assert.equal(dbText(0), "0.0");
  assert.equal(dbText(1.2), "+1.2");
  assert.equal(dbText(-60), "−∞");
});

test("a fader's marks sit where the travel puts their dB, written short", () => {
  const t = dbTaper(1.4);
  const m = faderMarks(t, [0, -6, -60]);
  assert.ok(Math.abs(m[0].share - t.unity) < 1e-9, "0 dB is the unity tick");
  assert.ok(m[1].share < m[0].share && m[1].share > 0);
  assert.equal(m[2].share, 0, "the floor is the bottom");
  assert.deepEqual(m.map((x) => x.text), ["0", "−6", "−∞"]);
  assert.equal(faderMarks(t, [3]).at(0).text, "+3");
});

test("an 88-key piano runs from A0 to C8, with 52 white keys and 36 black", () => {
  const k = keys(21, 108);
  assert.equal(k.whites.length, 52);
  assert.equal(k.blacks.length, 36);
  assert.equal(k.whites[0], 21);
  assert.equal(k.whites.at(-1), 108);
  assert.deepEqual(k.blacks[0], { pitch: 22, at: 1 }, "A#0 between A0 and B0");
  assert.deepEqual(keyboard(60, 2), keys(60, 84), "a keyboard from C is the keys from C to C");
  assert.equal(keys(61, 63).whites[0], 62, "a black key at an end is left out");
});

test("an envelope's points follow its stages, and read back to them", () => {
  const s = { attack: 0.5, hold: 0.25, decay: 1, sustain: 0.6, release: 0.5 };
  const p = envelopePoints(s);
  assert.equal(p.length, 6);
  assert.deepEqual(p[0], { x: 0, y: 0 });
  assert.equal(p[1].y, 1);
  assert.equal(p[3].y, 0.6);
  for (let i = 1; i < p.length; i++) assert.ok(p[i].x >= p[i - 1].x, "in order across");
  const back = envelopeStages(p, s);
  for (const k of Object.keys(s)) assert.ok(Math.abs(back[k] - s[k]) < 1e-9, k);
  assert.equal(envelopePoints({ attack: 0, decay: 0, sustain: 1, release: 0 }).length, 5, "no hold, no point for it");
});

test("a handle says only its own stage", () => {
  const s = { attack: 0.5, decay: 0.5, sustain: 0.5, release: 0.5 };
  const p = envelopePoints(s);
  // the attack's peak dragged across and down: only the attack moves
  const moved = p.map((q, i) => (i === 1 ? { x: q.x + 0.05, y: 0.4 } : q));
  const r = envelopeStages(moved, s);
  assert.ok(r.attack > s.attack);
  assert.equal(r.sustain, 0.5);
  // the plateau's end raised: the sustain follows it
  const up = p.map((q, i) => (i === 3 ? { ...q, y: 0.8 } : q));
  assert.equal(envelopeStages(up, s).sustain, 0.8);
});

test("an envelope with no hold fills its frame, and its plateau's end is the sustain's handle (2.0)", () => {
  const full = envelopePoints({ attack: 1, decay: 1, sustain: 0.6, release: 1 });
  assert.ok(Math.abs(full[4].x - 1) < 1e-9, "every stage at its longest reaches the right edge");
  assert.ok(Math.abs(full[3].x - full[2].x - 0.3) < 1e-9, "the plateau takes the share a hold would");
  const held = envelopePoints({ attack: 1, hold: 1, decay: 1, sustain: 0.6, release: 1 });
  assert.ok(Math.abs(held[5].x - 1) < 1e-9);
  assert.ok(Math.abs(held[4].x - held[3].x - 0.16) < 1e-9, "with a hold the plateau keeps its own");
  // the plateau's end dragged up and across: the sustain follows, the release stays
  const s = { attack: 0.5, decay: 0.5, sustain: 0.5, release: 0.5 };
  const p = envelopePoints(s);
  const r = envelopeStages(p.map((q, i) => (i === 3 ? { x: q.x - 0.04, y: 0.7 } : q)), s);
  assert.equal(r.sustain, 0.7);
  assert.ok(Math.abs(r.release - 0.5) < 1e-9, "only its own stage");
  assert.ok(Math.abs(r.decay - 0.5) < 1e-9);
  // the release's end still says the release
  const out = envelopeStages(p.map((q, i) => (i === 4 ? { ...q, x: q.x + 0.05 } : q)), s);
  assert.ok(out.release > 0.5);
});

test("a plot spreads frequencies on a log ruler and levels on a dB grid", () => {
  assert.equal(plotX(20), 0);
  assert.equal(plotX(20000), 1);
  assert.ok(Math.abs(plotX(632.456) - 0.5) < 1e-3, "the middle is the geometric mean");
  assert.equal(plotY(0), 0.5);
  assert.equal(plotY(99), 1);
  const g = plot(() => 0, 240, 64);
  assert.match(g.path, /^M0\.0 32\.0/);
  assert.deepEqual(g.decades.map((d) => d.hz), [100, 1000, 10000]);
  assert.deepEqual(g.levels.map((l) => l.db), [-24, -12, 0, 12, 24]);
  assert.equal(g.levels.filter((l) => l.zero).length, 1);
});

test("a band dragged on a plot reads its frequency and level back where it is", () => {
  for (const hz of [20, 120, 1000, 8700, 20000]) assert.ok(Math.abs(plotHz(plotX(hz)) - hz) < 1e-6 * hz, `${hz} Hz`);
  for (const db of [-18, -3.5, 0, 6, 18]) assert.ok(Math.abs(plotDb(plotY(db, -18, 18), -18, 18) - db) < 1e-9, `${db} dB`);
  assert.equal(plotHz(-1), 20, "past the ruler it stays on it");
  assert.equal(plotDb(2, -18, 18), 18);
});

test("a wavetable draws the frame that plays in front and at most a dozen behind", () => {
  const frames = Array.from({ length: 64 }, (_, f) => Array.from({ length: 32 }, (_, i) => Math.sin((i / 32) * 2 * Math.PI) * (1 + f / 64)));
  const t = wavetable(frames, 10, 300, 120);
  assert.equal(t.at, 10);
  assert.ok(t.back.length <= 14);
  assert.ok(t.back.every((b) => b.opacity > 0 && b.opacity <= 0.4));
  assert.match(t.area, /Z$/);
  assert.equal(wavetable([], 0, 300, 120).front, "");
  assert.equal(wavetable(frames, 999, 300, 120).at, 63, "a place past the end is the last frame");
});

test("a clock reads the second it is in, with hours only when there are", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(49.9), "0:49", "it does not round up");
  assert.equal(clock(301), "5:01");
  assert.equal(clock(3725), "1:02:05");
  assert.equal(clock(-3), "0:00");
  assert.equal(clock(NaN), "0:00");
});

test("a position sits along its recording, and never past either end", () => {
  assert.equal(positionShare(30, 120), 0.25);
  assert.equal(positionShare(-1, 120), 0);
  assert.equal(positionShare(200, 120), 1);
  assert.equal(positionShare(10, 0), 0, "a recording of no length has nowhere to be");
});

test("the transport's clock and bar.beat", () => {
  assert.equal(clockText(0), "0:00.0");
  assert.equal(clockText(103.27), "1:43.2");
  assert.equal(clockText(59.96), "0:59.9", "tenths are cut, never rounded up past the second");
  assert.equal(clockText(103.9, false), "1:43");
  assert.equal(clockText(3723.4), "1:02:03.4");
  assert.equal(clockText(-3), "0:00.0");
  assert.equal(barBeat(0, 120), "1.1");
  assert.equal(barBeat(0.5, 120), "1.2");
  assert.equal(barBeat(2, 120), "2.1");
  assert.equal(barBeat(3.5, 120, 4), "2.4");
  assert.equal(barBeat(1, 120, 3, 1), "1.1", "counted from the downbeat");
  assert.equal(barBeat(5, 0), "1.1", "no tempo, no bars");
});

test("marks on the position bar are shares inside it", () => {
  assert.deepEqual(positionMarks([0, 30, 60, 120], 120), [0.25, 0.5]);
  assert.deepEqual(positionMarks([10], 0), []);
});

// ------------------------------------------------------------ the transport keys (Bifrost Pocket's foot)
import { transportLeds, position } from "./geometry.ts";

test("the transport's LEDs say stopped, playing, armed, counting in and recording", () => {
  assert.deepEqual(transportLeds({ playing: false, armed: false }), { play: "off", rec: "off" });
  assert.deepEqual(transportLeds({ playing: true, armed: false }), { play: "go", rec: "off" });
  assert.deepEqual(transportLeds({ playing: false, armed: true }), { play: "off", rec: "armed" });
  assert.deepEqual(transportLeds({ playing: true, armed: true, countingIn: true }), { play: "armed", rec: "armed" });
  assert.deepEqual(transportLeds({ playing: true, armed: true }), { play: "go", rec: "rec" });
});

test("a clock and a position", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(103.9), "1:43");
  assert.equal(clock(3725), "1:02:05");
  assert.equal(clock(-3), "0:00");
  assert.deepEqual(position(1, 3, 103), { at: "2.4", time: "1:43" });
});

test("a gain reduction holds what it took and falls slowly, from the right on its scale", () => {
  assert.equal(reductionHeld(6, 0), 6);
  assert.equal(reductionHeld(0, 6), 6 * 0.94 - 0.02, "it falls, it does not drop");
  assert.equal(reductionHeld(0, 0.04), 0, "a whisper is nothing");
  assert.equal(reductionHeld(-3, 0), 0, "nothing is taken below 0");
  // by the time that passed, not by the frame: ten frames at 6 fps fall as far as a hundred at 60
  let slow = 20, fast = 20;
  for (let i = 0; i < 10; i++) slow = reductionHeld(0, slow, 1 / 6);
  for (let i = 0; i < 100; i++) fast = reductionHeld(0, fast, 1 / 60);
  assert.ok(Math.abs(slow - fast) < 1e-9, `${slow} vs ${fast}`);
  let held = 10;
  for (let i = 0; i < 120; i++) held = reductionHeld(0, held);
  assert.equal(held, 0, "two seconds of quiet and it is at rest");
  assert.equal(reductionShare(3), 0.25);
  assert.equal(reductionShare(40, 24), 1);
  assert.deepEqual(reductionMarks(24).map((m) => m.db), [0, 6, 12, 18, 24]);
});

test("a recording's shape is one outline mirrored about its middle, a column a peak", () => {
  const d = waveShape([0, 1, 0.5], 100);
  assert.match(d, /^M0 50/);
  assert.match(d, /Z$/);
  assert.ok(d.includes("L1.5 4.00") && d.includes("L1.5 96.00"), "full scale reaches 92 % of the half height up and down");
  assert.ok(d.includes("L2.5 27.00") && d.includes("L2.5 73.00"));
  assert.equal(waveShape([], 100), "M0 50Z");
  assert.ok(!waveShape([NaN, 2], 100).includes("NaN"), "a bad peak is nothing, a loud one full scale");
  assert.equal(waveX(0.5, 2), 0.25);
  assert.equal(waveX(3, 2), 1);
  assert.equal(waveAt(0.25, 2), 0.5);
});

test("an xy pad's point: across from the left, up from the bottom, its lines through it, a press read back", () => {
  const p = xyPad(0.62, 0.7);
  assert.equal(p.cross.across, 62);
  assert.ok(Math.abs(p.cross.down - 30) < 1e-9);
  assert.equal(p.centre, 50);
  assert.deepEqual(p.fill, { width: 62, height: 70 }, "the quarter below and left of the point, printed with dots (2.0)");
  assert.deepEqual(xyPad(-1, 2), { x: 0, y: 1, cross: { across: 0, down: 0 }, fill: { width: 0, height: 100 }, centre: 50 }, "kept on the pad");
  assert.deepEqual(xyPad(NaN, 0).x, 0);
  assert.deepEqual(xyAt(50, 25, 200, 100), { x: 0.25, y: 0.75 });
  assert.deepEqual(xyAt(-5, 500, 200, 100), { x: 0, y: 0 }, "a press outside is kept on the edge");
  assert.deepEqual(xyAt(10, 10, 0, 0), { x: 0, y: 0 });
});

test("a chain's row dragged lands a row further for every row's height, inside the chain", async () => {
  const { chainDrop, deviceState } = await import("./geometry.ts");
  assert.equal(chainDrop(0, 0, 44, 3), 0);
  assert.equal(chainDrop(0, 21, 44, 3), 0, "under half a row stays");
  assert.equal(chainDrop(0, 23, 44, 3), 1);
  assert.equal(chainDrop(0, 500, 44, 3), 2, "never past the end");
  assert.equal(chainDrop(2, -500, 44, 3), 0, "never before the start");
  assert.equal(chainDrop(1, -44, 44, 3), 0);
  assert.equal(chainDrop(0, 10, 44, 0), 0);
  assert.equal(deviceState(["+7 st", false, "smooth"]), "+7 st · smooth");
  assert.equal(deviceState(["+7 st"], false), "bypassed");
});

test("a stereo meter shows each channel on the level's curve; one channel on both; none, nothing", () => {
  assert.deepEqual(stereoShares([0, -6]), [0.9, Math.round(levelShare(-6) * 500) / 500]);
  assert.deepEqual(stereoShares([-12]), stereoShares([-12, -12]));
  assert.deepEqual(stereoShares([]), [0, 0]);
  assert.deepEqual(stereoShares([NaN, -Infinity]), [0, 0]);
  // louder than full scale fills it, never past it
  assert.deepEqual(stereoShares([12, 6]), [1, 1]);
});

test("work under way prints its share as a whole percent; unknown, nothing", () => {
  assert.equal(percentText(64), "64 %");
  assert.equal(percentText(63.6), "64 %");
  assert.equal(percentText(0), "0 %");
  assert.equal(percentText(120), "100 %");
  assert.equal(percentText(null), "");
  assert.equal(percentText(NaN), "");
});
