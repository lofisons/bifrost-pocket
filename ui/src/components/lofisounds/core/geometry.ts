// lofisounds' drawing, as numbers: where a knob's ticks, ring, travel and
// needle go, where a fader's travel and cap are, how a keyboard lays out its
// keys. Pure and framework-free: every adapter (Svelte today, React next)
// draws from these, so the look is one module, tested once.
//
// Behaviour (pointer, wheel, keys, typing, ARIA, change and commit) is not
// here: it is the headless primitives' (audio/ui's, on the UI SDK).

/**
 * The knob's sweep: the headless knob's own (its START_ANGLE, 216°, is −144°
 * from twelve o'clock; its SWEEP_ANGLE is 288°), so the thumb it turns and
 * the travel drawn agree. A test reads the primitive and checks it.
 */
export const SWEEP = 288;
export const START = -144;

export type Point = [number, number];

const polar = (c: number, deg: number, r: number): Point => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
};

export type KnobDrawing = {
  size: number;
  ring: { c: number; r: number };
  /** Eleven ticks (the ends and the middle long); a knob under 36 px keeps the three long ones. */
  ticks: { from: Point; to: Point; long: boolean }[];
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
  const r = size / 2 - 7;
  const at = (x: number) => START + SWEEP * x;
  // a small knob keeps only its three long ticks: eleven would be a sunburst
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const long = i === 0 || i === 5 || i === 10;
    return { from: polar(c, at(i / 10), r + (long ? 3 : 3.5)), to: polar(c, at(i / 10), r + (long ? 7 : 5)), long };
  }).filter((t) => t.long || size >= 36);
  const [lo, hi] = f < anchor ? [f, anchor] : [anchor, f];
  let travel = "";
  if (hi - lo > 1e-4) {
    const [x0, y0] = polar(c, at(lo), r);
    const [x1, y1] = polar(c, at(hi), r);
    const large = (hi - lo) * SWEEP > 180 ? 1 : 0;
    travel = `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return { size, ring: { c, r }, ticks, travel, needle: { from: polar(c, at(f), r * 0.2), to: polar(c, at(f), r - 1.5) }, needleUp: { from: [c, c - r * 0.2], to: [c, c - r + 1.5] } };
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

/** The marks of a level's scale, as their dB and where they sit. */
export const levelMarks = (dbs: number[] = [-40, -20, -12, -6, 0]) => dbs.map((db) => ({ db, share: levelShare(db) }));

/**
 * A fader that sets a level in dB, on a square-law travel (gain = k × p²,
 * the usual audio taper): `scale` for the headless fader, its `min` and
 * `max` in dB, and where 0 dB (unity) sits on the travel. `k` is the gain at
 * the top (1.5 is +3.5 dB above unity at the top, Mjolnir's).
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

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/**
 * A keyboard of `octaves` from `low` (a C): its white keys in order and its
 * black keys, each placed between two white ones (`at`, in white keys).
 */
export function keyboard(low: number, octaves: number) {
  const whites = Array.from({ length: octaves * 7 + 1 }, (_, i) => low + Math.floor(i / 7) * 12 + WHITE[i % 7]);
  const blacks: { pitch: number; at: number }[] = [];
  whites.forEach((p, i) => {
    if (i < whites.length - 1 && whites[i + 1] - p === 2) blacks.push({ pitch: p + 1, at: i + 1 });
  });
  return { whites, blacks };
}

/** Cents off as a needle's place on a ±50 ruler (0..1), and whether it is in tune (±5). */
export const tuning = (cents: number) => ({ share: 0.5 + Math.max(-50, Math.min(50, cents)) / 100, inTune: Math.abs(cents) <= 5 });
