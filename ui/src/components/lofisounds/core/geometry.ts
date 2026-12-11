// lofisounds' drawing, as numbers: where a knob's ticks, ring, travel and
// needle go, where a fader's travel, cap and marks are, how a keyboard lays
// out its keys. Pure and framework-free: the React components and the showcase
// draws from these, so the look is one module, tested once.
//
// Behaviour (pointer, wheel, keys, typing, ARIA, change and commit) is not
// here: it is the headless primitives' (audio/ui's, on the UI SDK).

/**
 * The knob's sweep: the headless knob's own (its START_ANGLE, 225°, is −135°
 * from twelve o'clock; its SWEEP_ANGLE is 270°, as board 03 draws it, since
 * 2.0.1), so the thumb it turns and the travel drawn agree. A test reads the
 * primitive and checks it.
 */
export const SWEEP = 270;
export const START = -135;

export type Point = [number, number];

const polar = (c: number, deg: number, r: number): Point => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
};

export type KnobDrawing = {
  size: number;
  /** The cap (2.0): the round thing a hand turns, inside the ticks. */
  ring: { c: number; r: number };
  /** The radius the travel runs along: the knob's edge, outside the ticks. */
  arc: number;
  /** The cap's lower right, shaded as one flat segment: an SVG path. */
  shade: string;
  /** Eleven ticks, all as long (4 px), the ends and the middle marked `long`; a knob under 36 px keeps those three alone. */
  ticks: { from: Point; to: Point; long: boolean }[];
  /** A tick's weight: a wedge of a degree and a half, so a big knob's ticks print heavier. */
  tick: number;
  /** The needle's weight: 2.5, and 3 on a knob of 96 px or more. */
  needleW: number;
  /** How far down and right the cap's one hard shadow is printed: 2, and 3 on a knob of 96 px or more. */
  shadow: number;
  /** The travel so far, from the anchor to the value: an SVG path, empty at the anchor. */
  travel: string;
  /** The needle, pointing at the value: for a drawing that does not turn. */
  needle: { from: Point; to: Point };
  /** The needle pointing straight up: for a thumb the primitive turns. */
  needleUp: { from: Point; to: Point };
};

/**
 * A knob of `size` px at `fraction` (0..1) of its travel, drawn from
 * `anchor` (0 for most, 0.5 for a pan).
 */
export function knob(size: number, fraction: number, anchor = 0): KnobDrawing {
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  anchor = Number.isFinite(anchor) ? Math.min(1, Math.max(0, anchor)) : 0;
  const c = size / 2;
  // from the edge inward (2.0): the travel, the ticks, then the cap with its hard shadow
  const arc = c - 1.5;
  const fine = size >= 36;
  // from 56 px up the cap with its outline is the knob less 24 px (its outline's middle runs 13 px in) and a
  // tick is 4 px; from there down to 36 px both give way together, so a small knob keeps a cap that can be read
  const t = Math.min(1, Math.max(0, (size - 36) / 20));
  const len = 2.5 + 1.5 * t;
  const r = arc - (fine ? 9.5 + 2 * t : 7);
  const at = (x: number) => START + SWEEP * x;
  // a small knob keeps only its three long ticks: eleven would be a sunburst
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const long = i === 0 || i === 5 || i === 10;
    return { from: polar(c, at(i / 10), arc - (fine ? 3 + len : 4.5)), to: polar(c, at(i / 10), arc - (fine ? 3 : 2.5)), long };
  }).filter((t) => t.long || fine);
  const tick = fine ? Math.max(0.5, ((arc - 3 - len / 2) * 1.5 * Math.PI) / 180) : 1.5;
  const big = size >= 96;
  const [lo, hi] = f < anchor ? [f, anchor] : [anchor, f];
  let travel = "";
  if (hi - lo > 1e-4) {
    const [x0, y0] = polar(c, at(lo), arc);
    const [x1, y1] = polar(c, at(hi), arc);
    const large = (hi - lo) * SWEEP > 180 ? 1 : 0;
    travel = `M${x0.toFixed(2)} ${y0.toFixed(2)} A${arc} ${arc} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  // the shade: what lies past a chord across the cap, a little below and right of its middle
  const half = Math.acos(0.28) * (180 / Math.PI);
  const [sx0, sy0] = polar(c, 135 - half, r);
  const [sx1, sy1] = polar(c, 135 + half, r);
  const shade = `M${sx0.toFixed(2)} ${sy0.toFixed(2)} A${r} ${r} 0 0 1 ${sx1.toFixed(2)} ${sy1.toFixed(2)}Z`;
  return { size, ring: { c, r }, arc, shade, ticks, tick, needleW: big ? 3 : 2.5, shadow: big ? 3 : 2, travel, needle: { from: [c, c], to: polar(c, at(f), r - 2) }, needleUp: { from: [c, c], to: [c, c - r + 2] } };
}

/** The knob size a use asks for, made fit for a finger on a touch screen. */
export const knobSize = (asked: number, coarse: boolean) => (coarse ? Math.max(44, asked) : asked);

/**
 * A level in dB as a share of a meter's length, on the curve of IEC
 * 60268-18 (the digital peak meter's): little room below −40, most of it in
 * the last 20 dB where a mix is judged. 0 dB sits at 0.9; +6 at the top.
 */
export function levelShare(db: number): number {
  if (!Number.isFinite(db) || db <= -70) return 0;
  if (db > 0) return Math.min(1, 0.9 + (0.1 * db) / 6);
  const pct =
    db < -60 ? (db + 70) * 0.25 :
    db < -50 ? (db + 60) * 0.5 + 2.5 :
    db < -40 ? (db + 50) * 0.75 + 7.5 :
    db < -30 ? (db + 40) * 1.5 + 15 :
    db < -20 ? (db + 30) * 2 + 30 :
    (db + 20) * 2.5 + 50;
  return (0.9 * pct) / 100;
}

/**
 * A stereo meter's two lines (2.0.1, board 06's output): the left and the
 * right channel as shares of the meter's length, on the level's curve
 * (`levelShare`), rounded to a five-hundredth so a meter writes only what
 * changed. A source with one channel shows it on both; with none, nothing.
 */
export function stereoShares(levels: readonly number[]): [number, number] {
  const share = (db: number | undefined) => Math.round(levelShare(db ?? -120) * 500) / 500;
  const left = levels.length ? levels[0] : undefined;
  const right = levels.length > 1 ? levels[1] : left;
  return [share(left), share(right)];
}

/**
 * Work under way's figure (2.0.1, board 02's burn): its share as a whole
 * percent with a thin space before the sign, "64 %", printed in the pixel
 * face over the bar; nothing while how far is unknown.
 */
export function percentText(percent: number | null | undefined): string {
  if (percent == null || !Number.isFinite(percent)) return "";
  return `${Math.round(Math.min(100, Math.max(0, percent)))} %`;
}

/** The marks of a level's scale, as their dB and where they sit. */
export const levelMarks = (dbs: number[] = [-40, -20, -12, -6, 0]) => dbs.map((db) => ({ db, share: levelShare(db) }));

/**
 * A fader that sets a level in dB, on a square-law travel (gain = k × p²,
 * the usual audio taper): `scale` for the headless fader, its `min` and
 * `max` in dB, and where 0 dB (unity) sits on the travel. `k` is the gain at
 * the top (1.5 is +3.5 dB above unity at the top, Bifrost Pocket's).
 */
export function dbTaper(k = 1, floor = -60) {
  const to = (db: number) => Math.sqrt(Math.pow(10, Math.max(floor, db) / 20) / k);
  const from = (p: number) => (p <= 0 ? floor : Math.max(floor, 20 * Math.log10(k * p * p)));
  const max = 20 * Math.log10(k);
  const lo = to(floor);
  return { scale: { to, from }, min: floor, max, unity: (to(0) - lo) / (to(max) - lo) };
}

/** A level in dB as it is read: "−3.5", "0.0", "+1.2", and "−∞" at the floor. */
export const dbText = (db: number, floor = -60) => (db <= floor ? "−∞" : `${db > 0.05 ? "+" : db < -0.05 ? "−" : ""}${Math.abs(db).toFixed(1)}`);

/**
 * The marks of a fader's dB scale, beside its groove: each dB as where it
 * sits on the travel (0 at the floor, 1 at the top) on `taper`, and as it is
 * written ("0", "−6", "−∞" at the floor).
 */
export const faderMarks = (taper: ReturnType<typeof dbTaper>, dbs: number[] = [0, -6, -12, -24, -48]) => {
  const lo = taper.scale.to(taper.min);
  const span = taper.scale.to(taper.max) - lo;
  return dbs.map((db) => ({ db, share: (taper.scale.to(db) - lo) / span, text: db <= taper.min ? "−∞" : db === 0 ? "0" : `${db > 0 ? "+" : "−"}${Math.abs(db)}` }));
};

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const isWhite = (p: number) => WHITE.includes(((p % 12) + 12) % 12);

/**
 * The keys from `lo` to `hi` (MIDI pitches, both kept; a black key at either
 * end is left out, as a keyboard ends on white keys): its white keys in
 * order, and its black keys, each placed between two white ones (`at`, in
 * white keys from the left). An 88-key piano is `keys(21, 108)`.
 */
export function keys(lo: number, hi: number) {
  const whites: number[] = [];
  for (let p = Math.round(lo); p <= Math.round(hi); p++) if (isWhite(p)) whites.push(p);
  const blacks: { pitch: number; at: number }[] = [];
  whites.forEach((p, i) => {
    if (i < whites.length - 1 && whites[i + 1] - p === 2) blacks.push({ pitch: p + 1, at: i + 1 });
  });
  return { whites, blacks };
}

/** A keyboard of `octaves` from `low` (a C): `keys` from it to the C `octaves` above. */
export const keyboard = (low: number, octaves: number) => keys(low, low + octaves * 12);



/** Cents off as a needle's place on a ±50 ruler (0..1), and whether it is in tune (±5). */
export const tuning = (cents: number) => ({ share: 0.5 + Math.max(-50, Math.min(50, cents)) / 100, inTune: Math.abs(cents) <= 5 });

// ------------------------------------------------------------- envelope

/** The stages of an envelope, each as a share (0..1) of its travel; the sustain is a level. */
export type Stages = { attack: number; hold?: number; decay: number; sustain: number; release: number };

/** How much of the width each stage may take at its longest: the shape keeps its proportions whatever the times, and every handle stays reachable. With no hold, the plateau takes the hold's share, so the longest envelope reaches the frame's right edge either way. */
export const STAGE_SHARE = { attack: 0.22, hold: 0.14, decay: 0.22, plateau: 0.16, release: 0.26 };

/**
 * The envelope's points (x across 0..1, y up 0..1): the start, the attack's
 * peak, the hold's end (when it has one), the decay down to the sustain, the
 * sustain's plateau, the release's end.
 */
export function envelopePoints(s: Stages, share = STAGE_SHARE) {
  const c = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const x1 = c(s.attack) * share.attack;
  const x2 = x1 + (s.hold === undefined ? 0 : c(s.hold) * share.hold);
  const x3 = x2 + c(s.decay) * share.decay;
  const x4 = x3 + share.plateau + (s.hold === undefined ? share.hold : 0);
  const x5 = x4 + c(s.release) * share.release;
  const pts = [
    { x: 0, y: 0 },
    { x: x1, y: 1 },
    ...(s.hold === undefined ? [] : [{ x: x2, y: 1 }]),
    { x: x3, y: c(s.sustain) },
    { x: x4, y: c(s.sustain) },
    { x: x5, y: 0 },
  ];
  return pts;
}

/**
 * The stages read back from points that a hand moved: each handle says only
 * its own stage (the attack's how far across, the sustain how high, the
 * release how far from the plateau, the plateau's end the sustain and
 * nothing across), so whatever else the point did is undone on the next
 * drawing. `was` gives the sustain a moved plateau does not change, and
 * where the plateau's end was.
 */
export function envelopeStages(pts: { x: number; y: number }[], was: Stages, share = STAGE_SHARE): Stages {
  const c = (n: number) => Math.min(1, Math.max(0, n));
  const held = was.hold !== undefined;
  const [, a, h, d, p, r] = held ? pts : [pts[0], pts[1], pts[1], pts[2], pts[3], pts[4]];
  const sustain = Math.abs(d.y - was.sustain) > 1e-9 ? d.y : p.y;
  // the plateau's end is the sustain's handle: carried across, it says nothing of the release
  const before = envelopePoints(was, share);
  const plateau = Math.abs(p.x - before[before.length - 2].x) > 1e-9;
  return {
    attack: c(a.x / share.attack),
    ...(held ? { hold: c((h.x - a.x) / share.hold) } : {}),
    decay: c((d.x - h.x) / share.decay),
    sustain: c(sustain),
    release: plateau ? c(was.release) : c((r.x - p.x) / share.release),
  };
}

// ------------------------------------------------------------- plot

/** Where a frequency sits across a plot on a log ruler from `lo` to `hi` Hz (0..1). */
export const plotX = (hz: number, lo = 20, hi = 20000) => Math.log(Math.max(lo, Math.min(hi, hz)) / lo) / Math.log(hi / lo);

/** Where a level in dB sits up a plot from `min` to `max` dB (0 at the foot, 1 at the top). */
export const plotY = (db: number, min = -24, max = 24) => (Math.max(min, Math.min(max, db)) - min) / (max - min);

/** The frequency at a share across a plot's log ruler: `plotX` turned round (a band dragged there). */
export const plotHz = (share: number, lo = 20, hi = 20000) => lo * (hi / lo) ** Math.max(0, Math.min(1, share));

/** The level at a share up a plot: `plotY` turned round. */
export const plotDb = (share: number, min = -24, max = 24) => min + Math.max(0, Math.min(1, share)) * (max - min);

/** A band's step from the keyboard: a semitone across, half a dB up, a Q 12 % narrower; fine (shift) a quarter of each. */
export const PLOT_STEP = { octaves: 1 / 12, db: 0.5, q: 1.12, fine: { octaves: 1 / 48, db: 0.1, q: 1.03 } };

/**
 * A response drawn on a plot `w` × `h`: `db(hz)` sampled at `n` frequencies
 * on the log ruler, as an SVG path; and its grid (the decades across, the dB
 * lines up, the 0 dB line marked).
 */
export function plot(db: (hz: number) => number, w: number, h: number, { lo = 20, hi = 20000, min = -24, max = 24, n = 120, step = 12 } = {}) {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const hz = lo * (hi / lo) ** (i / n);
    const y = h - plotY(db(hz), min, max) * h;
    d += `${i ? "L" : "M"}${((i / n) * w).toFixed(1)} ${y.toFixed(1)}`;
  }
  const decades: { hz: number; x: number }[] = [];
  for (let hz = 100; hz < hi; hz *= 10) decades.push({ hz, x: plotX(hz, lo, hi) * w });
  const levels: { db: number; y: number; zero: boolean }[] = [];
  for (let l = Math.ceil(min / step) * step; l <= max; l += step) levels.push({ db: l, y: h - plotY(l, min, max) * h, zero: l === 0 });
  return { path: d, decades, levels };
}

// ------------------------------------------------------------- wavetable

/**
 * A wavetable drawn as a screen draws it, `w` × `h`: every frame one behind
 * the other in perspective, the first at the front and the foot, the last at
 * the back and the top, fading with distance; the frame at `at` in front of
 * them, as its line and its area down to its middle. At most `most` frames
 * are drawn behind (a dozen read as the table's shape; more is a smear). The
 * table's own loudest point fills the height, so a quiet table reads too.
 */
export function wavetable(frames: readonly (readonly number[])[], at: number, w: number, h: number, most = 12) {
  const n = frames.length;
  const pad = 10;
  const deepX = w * 0.08;
  const deepY = h * 0.2;
  const width = w - pad * 2 - deepX;
  const peak = frames.reduce((m, f) => f.reduce((mm, v) => Math.max(mm, Math.abs(v)), m), 0) || 1;
  const amp = (h - pad * 2 - deepY) / 2.1 / peak;
  const now = n ? Math.max(0, Math.min(n - 1, Math.round(at))) : 0;
  const place = (i: number) => {
    const d = n > 1 ? i / (n - 1) : 0;
    return { x: pad + d * deepX, y: pad + deepY * (1 - d) + amp * peak * 1.05, k: 1 - d * 0.12 };
  };
  const line = (i: number) => {
    const f = frames[i];
    const p = place(i);
    return f.map((v, k) => `${k ? "L" : "M"}${(p.x + (k / Math.max(1, f.length - 1)) * width * p.k).toFixed(1)} ${(p.y - v * amp * p.k).toFixed(1)}`).join("");
  };
  const every = Math.max(1, Math.ceil(n / most));
  const back = frames
    .map((_, i) => i)
    .filter((i) => i !== now && (i % every === 0 || i === n - 1))
    .reverse()
    .map((i) => {
      const far = n > 1 ? Math.abs(i - now) / (n - 1) : 0;
      // behind the one that plays, the table's shape; in front of it, a whisper that never hides it
      return { path: line(i), opacity: +(i > now ? 0.4 - far * 0.25 : 0.12).toFixed(3) };
    });
  if (!n) return { back, front: "", area: "", zero: { x1: 0, x2: 0, y: h / 2 }, at: 0, count: 0 };
  const p = place(now);
  const end = p.x + width * p.k;
  const front = line(now);
  return { back, front, area: `${front}L${end.toFixed(1)} ${p.y.toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}Z`, zero: { x1: p.x, x2: end, y: p.y }, at: now, count: n };
}


/**
 * A moment as a clock reads it: "0:49", "5:01", "1:02:05". It reads the
 * second it is in (it does not round up to the next), and nothing below 0.
 */
export function clock(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Where a moment sits along a recording of `length` seconds, 0..1. */
export const positionShare = (seconds: number, length: number) =>
  length > 0 && Number.isFinite(seconds) ? Math.min(1, Math.max(0, seconds / length)) : 0;

/**
 * A time as the transport reads it: "1:43.2" (tenths while it matters),
 * "1:43" without them, "1:02:03.4" past an hour. Never negative.
 */
export function clockText(seconds: number, tenths = true): string {
  const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  // rounded once, so 59.96 reads 1:00.0 and never 0:60.0
  const units = tenths ? Math.floor(t * 10 + 1e-6) : Math.floor(t + 1e-6);
  const whole = tenths ? Math.floor(units / 10) : units;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = `${String(s).padStart(2, "0")}${tenths ? `.${units % 10}` : ""}`;
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Where a time falls in the music, as the transport reads it: "2.4" (bar 2, beat 4), from 1.1 at `downbeat`. */
export function barBeat(seconds: number, bpm: number, beatsPerBar = 4, downbeat = 0): string {
  if (!(bpm > 0) || !Number.isFinite(seconds)) return "1.1";
  const beat = Math.max(0, Math.floor(((seconds - downbeat) * bpm) / 60 + 1e-6));
  return `${Math.floor(beat / beatsPerBar) + 1}.${(beat % beatsPerBar) + 1}`;
}

/** Times on a song's position bar (its sections, the songs of a set) as shares of its length, inside it only. */
export const positionMarks = (times: readonly number[], duration: number) =>
  duration > 0 ? times.map((t) => t / duration).filter((s) => s > 0 && s < 1) : [];

// ---------------------------------------------------------------- transport

/** What the LED beside a transport key says. */
export type Led = "off" | "go" | "armed" | "rec";

/**
 * The transport's two LEDs. Play: go while playing, off when stopped. Rec:
 * off when not armed; blinking stop when armed and not yet recording
 * (stopped, or counting in); steady stop while it records.
 */
export function transportLeds(s: { playing: boolean; armed: boolean; countingIn?: boolean }): { play: Led; rec: Led } {
  const recording = s.playing && s.armed && !s.countingIn;
  return {
    play: s.playing && !s.countingIn ? "go" : s.countingIn ? "armed" : "off",
    rec: !s.armed ? "off" : recording ? "rec" : "armed",
  };
}


/** Where the song is: bar.beat (from 1) and the time it took to get there. */
export function position(bar: number, beat: number, seconds: number): { at: string; time: string } {
  return { at: `${Math.max(0, bar) + 1}.${Math.max(0, beat) + 1}`, time: clock(seconds) };
}

// ------------------------------------------------------------- gain reduction

/**
 * A compressor's reduction, as its meter shows it: what it takes off now, or
 * what it took a moment ago falling slowly (6 % and a little more each
 * sixtieth of a second, by the time that passed, whatever the frame rate), so
 * a pump is read, not a flicker; under 0.05 dB it is nothing.
 */
export const reductionHeld = (taken: number, held: number, seconds = 1 / 60) => {
  const frames = Math.max(0, seconds) * 60;
  const next = Math.max(Math.max(0, taken), held * 0.94 ** frames - 0.02 * frames);
  return next < 0.05 ? 0 : next;
};

/** Where a reduction of `db` reaches along its line from the right, on a scale of `range` dB. */
export const reductionShare = (db: number, range = 12) => Math.max(0, Math.min(1, db / range));

/** Its scale: every 6 dB from 0 to the range, each at its share from the right. */
export const reductionMarks = (range = 12) => {
  const marks: { db: number; share: number }[] = [];
  for (let db = 0; db <= range; db += 6) marks.push({ db, share: db / range });
  return marks;
};

// ------------------------------------------------------------- waveform

/**
 * A recording as the shape of its peaks (each 0..1, one a column), on a box
 * `peaks.length` across and `h` high: one closed outline, the tops left to
 * right and the bottoms back, mirrored about the middle, reaching `reach` of
 * the half height at full scale.
 */
export function waveShape(peaks: readonly number[], h = 100, reach = 0.92) {
  const mid = h / 2;
  const amp = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0)) * mid * reach;
  if (!peaks.length) return `M0 ${mid}Z`;
  let d = `M0 ${mid}`;
  peaks.forEach((v, i) => (d += `L${i + 0.5} ${(mid - amp(v)).toFixed(2)}`));
  d += `L${peaks.length} ${mid}`;
  for (let i = peaks.length - 1; i >= 0; i--) d += `L${i + 0.5} ${(mid + amp(peaks[i])).toFixed(2)}`;
  return `${d}Z`;
}

/** Where a time sits across a recording of `seconds` (0..1), and the time at a share across. */
export const waveX = (at: number, seconds: number) => (seconds > 0 ? Math.max(0, Math.min(1, at / seconds)) : 0);
export const waveAt = (share: number, seconds: number) => Math.max(0, Math.min(1, share)) * seconds;


// ------------------------------------------------------------------ xy pad

/**
 * An xy pad on a 100 × 100 box: two settings as one point, each a share
 * (0..1) of its travel, the first across from the left, the second up from
 * the bottom. Where the two lines through the point go (`cross`: across and
 * down from the top, in the box's units), the quarter below and left of the
 * point that is printed with dots (`fill`: its width and height from the
 * bottom left corner), and the share a press at a place
 * in a box `w` × `h` sets (`xyAt`).
 */
export function xyPad(x: number, y: number) {
  const share = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  return { x: share(x), y: share(y), cross: { across: share(x) * 100, down: (1 - share(y)) * 100 }, fill: { width: share(x) * 100, height: share(y) * 100 }, centre: 50 };
}
export const xyAt = (px: number, py: number, w: number, h: number) => ({
  x: w > 0 ? Math.max(0, Math.min(1, px / w)) : 0,
  y: h > 0 ? Math.max(0, Math.min(1, 1 - py / h)) : 0,
});

// ---------------------------------------------------------------- device, chain

/** Where a chain's row dragged `dy` px lands, rows `row` px tall: never before the first or past the last. */
export function chainDrop(from: number, dy: number, row: number, count: number): number {
  if (count < 1 || row <= 0) return 0;
  return Math.min(count - 1, Math.max(0, from + Math.round(dy / row)));
}

/**
 * An effect's state in a few words, from its values: the ones that say the
 * most, in order, joined by " · " (e.g. "+7 st · smooth", "1/8. · ping pong").
 * `off` when bypassed.
 */
export function deviceState(parts: (string | false | null | undefined)[], on = true, off = "bypassed"): string {
  if (!on) return off;
  return parts.filter((p): p is string => !!p).join(" · ");
}
