import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { dbTaper, dbText, knob, knobSize, keyboard, levelMarks, levelShare, tuning, SWEEP, START } from "./geometry.ts";
import { ICONS, TUNING_FORK } from "./icons.ts";
import { chainDrop, deviceState } from "./geometry.ts";
import { waveAt, waveform, waveOrder, wavePeaks, waveShape, waveTime, waveX, WAVE_PAD } from "./geometry.ts";

test("a knob has eleven ticks, three of them long, around its ring", () => {
  const k = knob(44, 0.5);
  assert.equal(k.ticks.length, 11);
  assert.deepEqual(k.ticks.filter((t) => t.long).length, 3);
  assert.equal(k.ring.r, 15);
  assert.equal(knob(32, 0.5).ticks.length, 3, "a small knob keeps its three long ticks");
});

test("the travel grows from the anchor, and is empty at it", () => {
  assert.equal(knob(44, 0).travel, "");
  assert.match(knob(44, 1).travel, /^M.* A15 15 0 1 1 /, "the whole sweep is the large arc");
  assert.equal(knob(44, 0.5, 0.5).travel, "", "a pan in the middle draws nothing");
  assert.notEqual(knob(44, 0.2, 0.5).travel, "");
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

// ------------------------------------------------------------ the surfaces
import { barBeat, blackKey, strike, computerKey, COMPUTER_KEYS, COMPUTER_PADS, pitchName, isRoot, rollSizes, zoomBy, rollStep, rollAt, rollNote, rulerMarks, padPlace, hertz, ease, trigger, transportLeds, clock, position } from "./geometry.ts";

test("black keys sit between their white keys, narrower than them", () => {
  const { whites, blacks } = keyboard(48, 2);
  assert.equal(whites.length, 15);
  const k = blackKey(blacks[0].at, whites.length);
  assert.ok(k.left > 0 && k.left < 1 / 15, "c♯ sits over the line between c and d");
  assert.ok(k.width < 1 / 15);
});

test("a key struck harder at its far end, never silent", () => {
  assert.equal(strike(1), 1);
  assert.equal(strike(0), 0.35);
  assert.equal(strike(0, 0.5), 0.5);
  assert.equal(strike(NaN), 1);
  assert.equal(strike(7), 1);
});

test("the computer keyboard plays from the keyboard's lowest key", () => {
  assert.equal(computerKey("a", 48), 48);
  assert.equal(computerKey("W", 48), 49);
  assert.equal(computerKey("k", 48), 60, "k is the octave above a");
  assert.equal(computerKey("x", 48), -1);
  assert.equal(COMPUTER_KEYS.length, 17);
  assert.equal(COMPUTER_PADS.length, 16);
});

test("pitches are named with their octave, middle c being c4", () => {
  assert.equal(pitchName(60), "c4");
  assert.equal(pitchName(54), "f♯3");
  assert.ok(isRoot(57, 9) && isRoot(45, 9) && !isRoot(58, 9));
});

test("the roll is bigger under a finger, zooms within bounds and finds a touch inside", () => {
  assert.ok(rollSizes(true).row > rollSizes(false).row);
  assert.equal(zoomBy(1, 0), 1);
  assert.ok(zoomBy(1, -100) > 1 && zoomBy(1, 100) < 1);
  assert.equal(zoomBy(4, -1000), 4);
  assert.equal(zoomBy(0.25, 1000), 0.25);
  assert.equal(rollStep(358, 38, 16, 10), 20);
  assert.equal(rollStep(100, 38, 64, 10), 10, "never under the smallest step");
  assert.equal(rollStep(358, 38, 16, 10, 2), 40);
  assert.deepEqual(rollAt(-5, 999, 20, 20, 16, 10), { step: 0, row: 9 });
  const n = rollNote(4, 2, 3, 1, 20, 20);
  assert.deepEqual([n.left, n.width, n.top, n.height, n.strength], [80, 39, 61, 18, 1]);
  assert.equal(rollNote(0, 0.01, 0, 0, 20, 20).width, 4, "a note is never thinner than a grip");
});

test("the ruler numbers every fourth bar and names the sections where they start", () => {
  const m = rulerMarks(9, 4, [{ bar: 4, name: "b" }]);
  assert.deepEqual(m.map((x) => x.text), ["1", "b", "9"]);
  assert.ok(m[1].section);
});

test("pads go up from the bottom left, as on a controller", () => {
  assert.deepEqual(padPlace(0), { row: 4, column: 1 });
  assert.deepEqual(padPlace(15), { row: 1, column: 4 });
});

test("the tuner says Hz from the note and the cents, and eases its needle", () => {
  assert.equal(hertz(69, 0), 440);
  assert.ok(Math.abs(hertz(69, 0, 432) - 432) < 1e-9);
  assert.ok(Math.abs(hertz(69, 100) - hertz(70, 0)) < 1e-9);
  assert.equal(ease(0, 10, 0), 0);
  assert.ok(Math.abs(ease(0, 10, 100) - 10 * (1 - Math.exp(-1))) < 1e-9);
  assert.ok(ease(0, 10, 1000) > 9.99);
});

test("the scope starts on a rising zero crossing", () => {
  const s = Array.from({ length: 200 }, (_, i) => Math.sin((i + 13) * 0.2));
  const at = trigger(s);
  assert.ok(s[at - 1] <= 0 && s[at] > 0);
  assert.equal(trigger(new Float32Array(64)), 0, "silence starts at the start");
});

test("a dragged time reads as bar.beat, with the sixteenth off the beat", () => {
  assert.equal(barBeat(0), "1.1");
  assert.equal(barBeat(4), "1.2");
  assert.equal(barBeat(17), "2.1.2");
  assert.equal(barBeat(6, 2, 3), "2.1", "six eighths in 3/4 is the second bar");
});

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

test("a dragged row of a chain lands on the nearest place, inside the chain", () => {
  assert.equal(chainDrop(0, 0, 44, 3), 0);
  assert.equal(chainDrop(0, 21, 44, 3), 0, "under half a row stays");
  assert.equal(chainDrop(0, 23, 44, 3), 1);
  assert.equal(chainDrop(0, 500, 44, 3), 2, "never past the end");
  assert.equal(chainDrop(2, -500, 44, 3), 0, "never before the start");
  assert.equal(chainDrop(1, -44, 44, 3), 0);
  assert.equal(chainDrop(0, 10, 44, 0), 0);
});

test("a device says its state in a few words, or that it is bypassed", () => {
  assert.equal(deviceState(["1/8.", false, "ping pong"]), "1/8. · ping pong");
  assert.equal(deviceState(["+7 st"], false), "bypassed");
  assert.equal(deviceState([], true), "");
});

test("a waveform's places and x agree, inside its pads", () => {
  assert.equal(waveX(0, 300), WAVE_PAD);
  assert.equal(waveX(1, 300), 300 - WAVE_PAD);
  assert.equal(waveX(0.5, 232, 16), 116);
  assert.equal(waveX(-3, 300), WAVE_PAD, "never before the start");
  for (const f of [0, 0.25, 0.731, 1]) assert.ok(Math.abs(waveAt(waveX(f, 300), 300) - f) < 1e-9);
  assert.equal(waveAt(-50, 300), 0);
  assert.equal(waveAt(999, 300), 1);
  assert.equal(waveAt(10, 20), 0, "too narrow to draw: the start");
});

test("a sound's peaks are the loudest of each stretch, as 0..1", () => {
  const s = [0, 0.5, -0.9, 0.1, 0, 0, -0.2, 0.3];
  assert.deepEqual(wavePeaks(s, 4), [0.5, 0.9, 0, 0.3]);
  assert.deepEqual(wavePeaks([2, -3], 8), [1, 1], "a short sound keeps its length; a peak over full is full");
  assert.deepEqual(wavePeaks([], 8), []);
});

test("the shape is the peaks above the zero line and mirrored under it", () => {
  const d = waveShape([1, 1, 1, 1], 0, 1, 0, 100, 50, 20, 50);
  // three columns along the top at 30, then back along the bottom at 70
  assert.equal(d, "M0.0 30.0 L50.0 30.0 L100.0 30.0 L100.0 70.0 L50.0 70.0 L0.0 70.0 Z");
  assert.equal(waveShape([1, 0], 0.4, 0.4, 0, 10, 5, 5), "", "an empty stretch draws nothing");
  assert.equal(waveShape([], 0, 1, 0, 10, 5, 5), "");
  // more peaks than columns: the loudest under each column is kept
  const spike = new Array(1000).fill(0);
  spike[503] = 1;
  assert.match(waveShape(spike, 0, 1, 0, 10, 5, 5, 5), /L5\.0 0\.0/);
});

test("a waveform marks what plays, its hits, its handles and the loop", () => {
  const peaks = Array.from({ length: 64 }, (_, i) => (i % 8 === 0 ? 0.9 : 0.2));
  const d = waveform(peaks, 300, 150, { start: 0.1, end: 0.9, loop: 0.5, hits: [0, 0.25, 0.5, 1.2] });
  assert.ok(d.top > 0 && d.bottom < 150 && d.top < d.mid && d.mid < d.bottom, "a band kept clear for the corners");
  assert.equal(d.mid, Math.round((d.top + d.bottom) / 2));
  assert.notEqual(d.before, "");
  assert.notEqual(d.played, "");
  assert.notEqual(d.after, "");
  assert.deepEqual(d.hits, [16, 83, 150], "a hit outside the sound is not drawn");
  assert.equal(d.start, Math.round(waveX(0.1, 300)) + 0.5, "a hairline on a whole pixel");
  assert.equal(d.end, Math.round(waveX(0.9, 300)) + 0.5);
  assert.equal(d.loop, 150.5);
  assert.match(d.bracket, /^M150\.5 /);
  assert.equal(d.zero.length, Math.ceil(300 / 8));
  const whole = waveform(peaks, 300, 150, { start: 0, end: 1 });
  assert.equal(whole.before, "", "nothing before the start");
  assert.equal(whole.after, "");
  assert.equal(whole.loop, null);
  assert.equal(whole.bracket, "", "no loop, no bracket");
  const crossed = waveform(peaks, 300, 150, { start: 0.8, end: 0.2, loop: 0.95 });
  assert.ok(crossed.start < crossed.end, "start and end are put in order");
  assert.equal(crossed.loop, crossed.end, "a loop past the end sits on it");
});

test("a moved handle keeps the order: start, loop, end", () => {
  const m = { start: 0.2, end: 0.8, loop: 0.5 };
  assert.deepEqual(waveOrder(m, "start", 0.1), { start: 0.1, end: 0.8, loop: 0.5 });
  assert.deepEqual(waveOrder(m, "start", 0.7), { start: 0.5, end: 0.8, loop: 0.5 }, "the start stops at the loop");
  assert.deepEqual(waveOrder(m, "end", 0.3), { start: 0.2, end: 0.5, loop: 0.5 }, "the end stops at the loop");
  assert.deepEqual(waveOrder(m, "loop", 0.95), { start: 0.2, end: 0.8, loop: 0.8 });
  assert.deepEqual(waveOrder(m, "loop", 0), { start: 0.2, end: 0.8, loop: 0.2 });
  const plain = waveOrder({ start: 0.2, end: 0.3 }, "start", 0.9, 0.01);
  assert.equal(plain.loop, null);
  assert.ok(Math.abs(plain.start - 0.29) < 1e-9, "at least the gap before the end");
  assert.equal(waveOrder({ start: 0, end: 0.5 }, "end", 2).end, 1);
});

test("a place reads as seconds in the corners", () => {
  assert.equal(waveTime(0.5, 2.5), "1.250");
  assert.equal(waveTime(0.06054, 1.85), "0.112");
  assert.equal(waveTime(2, 1), "1.000");
});

import { hzText, plot, plotGain, plotHz, plotShare, plotY, qStep, reductionEase, reductionShare, reductionText, PLOT_RANGE } from "./geometry.ts";

test("a plot's ruler is log across 20 Hz to 20 kHz, ±12 dB up and down", () => {
  assert.equal(plotShare(20), 0);
  assert.equal(plotShare(20000), 1);
  assert.ok(Math.abs(plotShare(632.46) - 0.5) < 1e-4, "the middle is 632 Hz");
  assert.ok(Math.abs(plotHz(plotShare(420)) - 420) < 1e-6);
  assert.equal(plotShare(5), 0, "below the ruler stays at its start");
  assert.equal(plotY(0, 120), 60);
  assert.equal(plotY(12, 120), 0);
  assert.equal(plotY(-30, 120), 120, "past the range stays at the edge");
  assert.equal(PLOT_RANGE, 12);
});

test("the curve is the bands' and the cuts' sum, the engine's own filters", () => {
  const flat = [{ kind: "low", hz: 100, db: 0 }, { kind: "bell", hz: 1000, db: 0, q: 1 }];
  assert.equal(plotGain(flat, {}, 1000), 0, "bands at 0 dB do nothing");
  const bell = [{ kind: "bell", hz: 1000, db: 6, q: 1 }];
  assert.ok(Math.abs(plotGain(bell, {}, 1000) - 6) < 0.05, "a bell is its gain at its frequency");
  assert.ok(Math.abs(plotGain(bell, {}, 50)) < 0.1, "and nothing far from it");
  const shelf = [{ kind: "low", hz: 200, db: -6 }];
  assert.ok(Math.abs(plotGain(shelf, {}, 25) + 6) < 0.2, "a low shelf holds its gain under it");
  assert.ok(Math.abs(plotGain(shelf, {}, 200) + 3) < 0.3, "and is half way at its frequency");
  const high = [{ kind: "high", hz: 8000, db: 4 }];
  assert.ok(Math.abs(plotGain(high, {}, 19000) - 4) < 0.3);
  assert.ok(plotGain([], { low: 100 }, 25) < -20, "a low cut takes the bottom away, 24 dB an octave");
  assert.ok(Math.abs(plotGain([], { low: 100 }, 1000)) < 0.1);
  assert.ok(Math.abs(plotGain([], { high: 5000 }, 5000) + 3) < 0.2, "a high cut is 3 dB down at its frequency");
  const sum = plotGain([...bell, ...high], {}, 1000) - plotGain(bell, {}, 1000) - plotGain(high, {}, 1000);
  assert.ok(Math.abs(sum) < 1e-9, "the bands add");
});

test("a plot draws its grid, its curve and a square for each band", () => {
  const bands = [{ kind: "low", hz: 80, db: 3 }, { kind: "bell", hz: 420, db: -3.5, q: 1.2 }, { kind: "bell", hz: 3000, db: 0, q: 1 }, { kind: "high", hz: 10000, db: 30 }];
  const d = plot(bands, { low: 30 }, 260, 120);
  assert.deepEqual(d.rows.map((r) => r.db), [-12, -6, 0, 6, 12]);
  assert.equal(d.rows.find((r) => r.db === 0).y, 60.5, "lines sit on the pixel");
  assert.deepEqual(d.columns.map((c) => c.hz), [20, 100, 1000, 10000, 20000]);
  assert.equal(d.columns[0].x, 0.5);
  assert.equal(d.columns[4].x, 259.5, "the last line stays inside");
  assert.match(d.curve, /^M0\.0 /);
  assert.equal(d.curve.split("L").length - 1, 130, "a point every two pixels");
  assert.match(d.wash, / Z$/);
  assert.equal(d.handles.length, 4);
  assert.ok(Math.abs(d.handles[1].x - plotShare(420) * 260) < 1e-9);
  assert.equal(d.handles[3].y, 0, "a gain past the ruler sits on its edge");
  const empty = plot(bands, {}, 0, 120);
  assert.equal(empty.curve, "");
  assert.equal(empty.wash, "");
});

test("frequencies read as the plot says them; the wheel widens and narrows a bell", () => {
  assert.equal(hzText(85.4), "85 Hz");
  assert.equal(hzText(4200), "4.2 kHz");
  assert.equal(hzText(1000), "1 kHz");
  assert.equal(hzText(12345), "12 kHz");
  assert.equal(hzText(0), "off");
  assert.ok(qStep(1, -100) > 1, "up narrows");
  assert.ok(qStep(1, 100) < 1);
  assert.equal(qStep(9.9, -4000), 10);
  assert.equal(qStep(0.11, 4000), 0.1);
});

test("a compressor's reduction is a line from the right, falling at once and coming back slowly", () => {
  assert.equal(reductionShare(0), 0);
  assert.equal(reductionShare(-6), 0.5);
  assert.equal(reductionShare(-30), 1);
  assert.equal(reductionShare(2), 0, "a gain is not a reduction");
  assert.equal(reductionShare(NaN), 0);
  assert.equal(reductionText(-3.14), "−3.1 dB");
  assert.equal(reductionText(0), "0.0 dB");
  assert.equal(reductionText(1), "0.0 dB");
  assert.equal(reductionEase(-1, -6, 16), -6, "it bites at once");
  const back = reductionEase(-6, 0, 16);
  assert.ok(back < -5 && back > -6, "and lets go slowly");
});
