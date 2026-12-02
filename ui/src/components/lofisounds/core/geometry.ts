// lofisounds' drawing, as numbers: where a knob's ticks, ring, travel and
// needle go, where a fader's travel and cap are, how a keyboard lays out its
// keys. Pure and framework-free: every adapter (Svelte today, React next)
// draws from these, so the look is one module, tested once.
//
// Behaviour (pointer, wheel, keys, typing, ARIA, change and commit) is not
// here: it is the headless primitives' (audio/ui's, on the UI SDK).

/** The knob's sweep: the headless knob's own, so the needle it turns and the travel drawn agree. */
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
  /** Eleven ticks: the ends and the middle long. */
  ticks: { from: Point; to: Point; long: boolean }[];
  /** The travel so far, from the anchor to the value: an SVG path, empty at the anchor. */
  travel: string;
  /** The needle, pointing at the value. */
  needle: { from: Point; to: Point };
};

/**
 * A knob of `size` px at `fraction` (0..1) of its travel, drawn from
 * `anchor` (0 for most, 0.5 for a pan).
 */
export function knob(size: number, fraction: number, anchor = 0): KnobDrawing {
  const f = Math.min(1, Math.max(0, fraction));
  const c = size / 2;
  const r = size / 2 - 7;
  const at = (x: number) => START + SWEEP * x;
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const long = i === 0 || i === 5 || i === 10;
    return { from: polar(c, at(i / 10), r + 3), to: polar(c, at(i / 10), r + (long ? 7 : 5.5)), long };
  });
  const [lo, hi] = f < anchor ? [f, anchor] : [anchor, f];
  let travel = "";
  if (hi - lo > 1e-4) {
    const [x0, y0] = polar(c, at(lo), r);
    const [x1, y1] = polar(c, at(hi), r);
    const large = (hi - lo) * SWEEP > 180 ? 1 : 0;
    travel = `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return { size, ring: { c, r }, ticks, travel, needle: { from: polar(c, at(f), r * 0.2), to: polar(c, at(f), r - 3) } };
}

/** Where a value sits on its travel (0..1): evenly, or by ratio for a log scale (frequencies). */
export function fractionOf(value: number, min: number, max: number, scale: "linear" | "log" = "linear"): number {
  if (max === min) return 0;
  const f = scale === "log" && min > 0 ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min);
  return Math.min(1, Math.max(0, f));
}

/** The knob size a use asks for, made fit for a finger on a touch screen. */
export const knobSize = (asked: number, coarse: boolean) => (coarse ? Math.max(44, asked) : asked);

/** A horizontal fader's travel and cap, as shares of its length (0..1), and its meter's. */
export const fader = (fraction: number, level?: number) => ({
  travel: Math.min(1, Math.max(0, fraction)),
  cap: Math.min(1, Math.max(0, fraction)),
  level: level === undefined ? undefined : Math.min(1, Math.max(0, level)),
});

/** A level in dB as a share of a meter's length: −60 dB at 0, 0 dB at 0.9, +6 at the top. */
export function levelShare(db: number): number {
  if (!Number.isFinite(db) || db <= -60) return 0;
  return db <= 0 ? (0.9 * (db + 60)) / 60 : Math.min(1, 0.9 + (0.1 * db) / 6);
}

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
