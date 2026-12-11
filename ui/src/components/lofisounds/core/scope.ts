// A scope's arithmetic, framework-free: where the picture starts (a rising
// zero crossing, so it holds still), where a sample lands, and the sand's
// grains. And a live signal's contract: an engine pushes, a scope paints.

/** A live signal, outside any framework's reactivity: the last samples heard, −1 … 1. */
export type WaveSource = {
  getSnapshot: () => ArrayLike<number>;
  subscribe: (listener: () => void) => () => void;
};

/** Bifrost Pocket's screen, in numbers. */
export const SCOPE = {
  /** how much of each frame stays: the long exposure */
  exposure: 0.22,
  /** the zero line's dots, every so many px */
  dots: 8,
  /** the signal is drawn this much louder, then held to the screen */
  gain: 1.6,
  /** the share of half the height a full-scale sample reaches */
  reach: 0.42,
  /** a grain falls out below this draw (about one in six) */
  gap: 0.17,
  /** the lightest grain */
  light: 0.35,
  /** 2.0, the print: the line's weight, px */
  line: 2,
  /** 2.0: the line's register, printed again this far down and to the right, px */
  register: 2.5,
  /** drawn (`smooth`): how many points the line is drawn through, few, so it reads as one stroke */
  points: 40,
  /** drawn: how fast the line leans towards the sound, and back to flat when it stops, a second */
  follow: 6,
  settle: 3.2,
} as const;

/**
 * The shape a drawn line leans towards (`smooth`): the half after the
 * trigger, gathered into `points` heights (each the mean of its stretch, so
 * the hiss falls away), then softened twice; −1 … 1.
 */
export function shape(s: ArrayLike<number>, points: number = SCOPE.points, gain: number = SCOPE.gain): Float32Array {
  const out = new Float32Array(points);
  const n = s.length;
  if (n < 2) return out;
  const from = trigger(s);
  const span = Math.floor(n / 2);
  for (let p = 0; p < points; p++) {
    const a = from + Math.floor((p * span) / points);
    const b = Math.max(a + 1, from + Math.floor(((p + 1) * span) / points));
    let sum = 0;
    for (let i = a; i < b; i++) sum += s[Math.min(n - 1, i)];
    const v = (sum / (b - a)) * gain;
    out[p] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  }
  for (let k = 0; k < 2; k++) {
    const c = out.slice();
    for (let p = 0; p < points; p++) out[p] = (c[Math.max(0, p - 1)] + 2 * c[p] + c[Math.min(points - 1, p + 1)]) / 4;
  }
  return out;
}

/** One step of a drawn line towards `target` over `seconds`, at `rate` a second; true while it still moves. */
export function lean(line: Float32Array, target: ArrayLike<number>, seconds: number, rate: number): boolean {
  const k = 1 - Math.exp(-rate * Math.max(0, Math.min(0.1, seconds)));
  let moving = false;
  for (let i = 0; i < line.length; i++) {
    line[i] += (target[i] - line[i]) * k;
    if (Math.abs(line[i]) > 0.002 || Math.abs(target[i] - line[i]) > 0.002) moving = true;
  }
  return moving;
}

/**
 * The signal as one line (2.0): its points across a screen `w` × `h`, from
 * the trigger over the half of the samples that follows it, edge to edge.
 * Nothing heard, nothing drawn.
 */
export function trace(s: ArrayLike<number>, w: number, h: number, gain: number = SCOPE.gain): [number, number][] {
  const n = s.length;
  if (n < 2) return [];
  const from = trigger(s);
  const span = Math.floor(n / 2);
  const out: [number, number][] = [];
  for (let i = 0; i <= span; i++) out.push([(i / span) * w, sampleY(s[Math.min(n - 1, from + i)], h, gain)]);
  return out;
}

/**
 * Where to start drawing: the first rising zero crossing in the first half
 * of the samples (the trigger), so each frame shows the same phase; 0 if
 * there is none. The picture is the half that follows it.
 */
export function trigger(s: ArrayLike<number>): number {
  const half = s.length / 2;
  for (let i = 1; i < half; i++) if (s[i - 1] <= 0 && s[i] > 0) return i;
  return 0;
}

/** Where a sample lands, from the top of a screen `h` high: louder by the gain, held to the screen. */
export function sampleY(v: number, h: number, gain: number = SCOPE.gain): number {
  const x = Number.isFinite(v) ? v * gain : 0;
  return h / 2 - Math.max(-1, Math.min(1, x)) * h * SCOPE.reach;
}

/** How many grains between two samples, so the sand is unbroken across `w` px. */
export const grainsPer = (w: number, span: number) => Math.max(1, Math.round(w / Math.max(1, span)) + 1);

/** A grain's weight from a draw in 0..1: null if it falls out, else its alpha (0.35 … 1). */
export const grain = (r: number): number | null => (r < SCOPE.gap ? null : SCOPE.light + (1 - SCOPE.light) * r);

/** The sand's draws: a small seeded generator (Bifrost Pocket's), the same grains every time from a seed. */
export function sand(seed = 1): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}
