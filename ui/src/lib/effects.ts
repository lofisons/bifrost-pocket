// Effects as the interface reads them: a value's place on its knob (0..1)
// and back, a value in words, an effect's name and its state in a few words.
// The engine describes each effect (`catalog.effects`); nothing here knows
// more than that description and the three kinds' names.
import type { Effect, EffectId, EffectParam, EffectSpec } from "./api.ts";

export const EFFECT_NAMES: Record<EffectId, { en: string; es: string }> = {
  pitch_shift: { en: "pitch shift", es: "transposición" },
  tape_echo: { en: "tape echo", es: "eco de cinta" },
  lo_fi: { en: "lo-fi", es: "lo-fi" },
  mix_chain: { en: "mix chain", es: "cadena de mezcla" },
};

/** The mix chain's values, by place (the engine's `mix_chain::PARAMS`). */
export const MIX = {
  trim: 0,
  lowCut: 1,
  highCut: 2,
  lowHz: 3,
  lowDb: 4,
  mid1Hz: 5,
  mid1Db: 6,
  mid1Q: 7,
  mid2Hz: 8,
  mid2Db: 9,
  mid2Q: 10,
  highHz: 11,
  highDb: 12,
  highQ: 13,
  highShape: 14,
  deess: 15,
  threshold: 16,
  ratio: 17,
  attack: 18,
  release: 19,
  makeup: 20,
  drive: 21,
  chorus: 22,
  width: 23,
} as const;

/** The mix chain's four bands: where each keeps its Hz, its dB and its Q (the low shelf has none). */
export const MIX_BANDS: { hz: number; db: number; q: number | null }[] = [
  { hz: MIX.lowHz, db: MIX.lowDb, q: null },
  { hz: MIX.mid1Hz, db: MIX.mid1Db, q: MIX.mid1Q },
  { hz: MIX.mid2Hz, db: MIX.mid2Db, q: MIX.mid2Q },
  { hz: MIX.highHz, db: MIX.highDb, q: MIX.highQ },
];

export type Band = { kind: "low" | "bell" | "high"; hz: number; db: number; q?: number };

/** A mix chain's bands and cuts, for its curve. */
export function mixBands(values: number[]): { bands: Band[]; cuts: { low: number; high: number } } {
  const v = (i: number) => values[i] ?? 0;
  const bell = v(MIX.highShape) >= 0.5;
  return {
    bands: [
      { kind: "low", hz: v(MIX.lowHz), db: v(MIX.lowDb) },
      { kind: "bell", hz: v(MIX.mid1Hz), db: v(MIX.mid1Db), q: v(MIX.mid1Q) },
      { kind: "bell", hz: v(MIX.mid2Hz), db: v(MIX.mid2Db), q: v(MIX.mid2Q) },
      { kind: bell ? "bell" : "high", hz: v(MIX.highHz), db: v(MIX.highDb), q: v(MIX.highQ) },
    ],
    cuts: { low: v(MIX.lowCut), high: v(MIX.highCut) },
  };
}

// ---- the response its filters make, for the curve: the mixing engine's own
// (the cookbook's biquads), summed over the bands and the cuts

type Coefs = [number, number, number, number, number];
const SR = 48000;
const angle = (hz: number) => {
  const w = (2 * Math.PI * Math.min(Math.max(hz, 5), SR * 0.49)) / SR;
  return [Math.cos(w), Math.sin(w)];
};
const norm = (b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Coefs => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
function coefs(b: Band): Coefs | null {
  if (Math.abs(b.db) < 0.01) return null;
  const [c, s] = angle(b.hz);
  const a = Math.pow(10, b.db / 40);
  if (b.kind === "bell") {
    const al = s / (2 * Math.max(0.1, b.q ?? 1));
    return norm(1 + al * a, -2 * c, 1 - al * a, 1 + al / a, -2 * c, 1 - al / a);
  }
  const t = 2 * Math.sqrt(a) * ((s / 2) * Math.SQRT2);
  return b.kind === "low"
    ? norm(a * (a + 1 - (a - 1) * c + t), 2 * a * (a - 1 - (a + 1) * c), a * (a + 1 - (a - 1) * c - t), a + 1 + (a - 1) * c + t, -2 * (a - 1 + (a + 1) * c), a + 1 + (a - 1) * c - t)
    : norm(a * (a + 1 + (a - 1) * c + t), -2 * a * (a - 1 + (a + 1) * c), a * (a + 1 + (a - 1) * c - t), a + 1 - (a - 1) * c + t, 2 * (a - 1 - (a + 1) * c), a + 1 - (a - 1) * c - t);
}
const pass = (hz: number, q: number, high: boolean): Coefs => {
  const [c, s] = angle(hz);
  const al = s / (2 * q);
  return high ? norm((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al) : norm((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
};
function gain([b0, b1, b2, a1, a2]: Coefs, hz: number): number {
  const w = (2 * Math.PI * hz) / SR;
  const [c1, s1, c2, s2] = [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)];
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2);
  const dr = 1 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10(Math.max(1e-12, (nr * nr + ni * ni) / Math.max(1e-12, dr * dr + di * di)));
}

/** What the bands and the cuts do to the sound at `hz`, in dB. */
export function mixResponse(bands: readonly Band[], cuts: { low?: number; high?: number }, hz: number): number {
  let db = 0;
  for (const b of bands) {
    const k = coefs(b);
    if (k) db += gain(k, hz);
  }
  // the cuts as the engine makes them: two high-passes (24 dB an octave), one low-pass
  if (cuts.low && cuts.low > 0) db += gain(pass(cuts.low, 0.541, true), hz) + gain(pass(cuts.low, 1.307, true), hz);
  if (cuts.high && cuts.high > 0) db += gain(pass(cuts.high, 0.707, false), hz);
  return db;
}

/** What a band's move changes on a mix chain: each value's place and its new value. */
export function bandValues(index: number, band: Band): [number, number][] {
  const at = MIX_BANDS[index];
  if (!at) return [];
  const out: [number, number][] = [
    [at.hz, Math.round(band.hz)],
    [at.db, Math.round(band.db * 10) / 10],
  ];
  if (at.q !== null && band.q !== undefined) out.push([at.q, Math.round(band.q * 100) / 100]);
  return out;
}

const logOf = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, Math.log(v / lo) / Math.log(hi / lo)));
const logAt = (n: number, lo: number, hi: number) => lo * Math.pow(hi / lo, Math.min(1, Math.max(0, n)));

/**
 * A mix chain value's place on its knob and back: the cuts and the times on
 * a log travel (a low cut's start is off, a high cut's end), the rest as any
 * effect's.
 */
export function mixKnob(p: EffectParam, index: number): { to: (v: number) => number; from: (n: number) => number } {
  switch (index) {
    case MIX.lowCut:
      return { to: (v) => (v <= 0 ? 0 : 0.02 + 0.98 * logOf(v, 20, 500)), from: (n) => (n < 0.02 ? 0 : Math.round(logAt((n - 0.02) / 0.98, 20, 500))) };
    case MIX.highCut:
      return { to: (v) => (v <= 0 ? 1 : 0.98 * logOf(v, 1000, 20000)), from: (n) => (n > 0.98 ? 0 : Math.round(logAt(n / 0.98, 1000, 20000) / 10) * 10) };
    case MIX.attack:
    case MIX.release:
      return { to: (v) => logOf(v, p.min, p.max), from: (n) => Math.round(logAt(n, p.min, p.max) * 10) / 10 };
    default:
      return { to: (v) => toKnob(p, v), from: (n) => fromKnob(p, n) };
  }
}

/** A mix chain value in words: a cut at 0 is off, a frequency in Hz or kHz. */
export function mixWords(p: EffectParam, v: number): string {
  if (p.unit === "Hz") return v <= 0 ? "off" : v >= 1000 ? `${Math.round(v / 100) / 10} kHz` : `${Math.round(v)} Hz`;
  if (p.unit === ":1") return `${Math.round(v * 10) / 10}:1`;
  if (p.name === "width") return `${Math.round(v * 100)} %`;
  return valueWords(p, v);
}

/** A value's place on its knob, 0..1. */
export function toKnob(p: EffectParam, v: number): number {
  return p.max > p.min ? Math.min(1, Math.max(0, (v - p.min) / (p.max - p.min))) : 0;
}

/** The value at a place on its knob: whole numbers for a choice, a switch or a whole. */
export function fromKnob(p: EffectParam, n: number): number {
  const v = p.min + Math.min(1, Math.max(0, n)) * (p.max - p.min);
  return p.kind === "amount" || p.kind === "plain" ? v : Math.round(v);
}

/** A value in words: "45 %", "+7 st", "380 ms", "1/8.", "on". */
export function valueWords(p: EffectParam, v: number): string {
  switch (p.kind) {
    case "amount":
      return `${Math.round(v * 100)} %`;
    case "choice":
      return p.choices[Math.round(v)] ?? "";
    case "switch":
      return v >= 0.5 ? "on" : "off";
    default: {
      const signed = p.min < 0;
      const n = Math.abs(v) >= 10 || p.kind === "whole" ? Math.round(v) : Math.round(v * 10) / 10;
      return `${signed && n > 0 ? "+" : ""}${n}${p.unit ? ` ${p.unit}` : ""}`;
    }
  }
}

const at = (spec: EffectSpec, e: Effect, name: string) => {
  const i = spec.params.findIndex((p) => p.name === name);
  return i < 0 ? null : { p: spec.params[i], v: e.values[i] ?? spec.params[i].default };
};

/** What an effect is doing, in a few words: "+7 st · smooth", "1/8. · ping pong", "tape · vinyl". */
export function effectState(spec: EffectSpec, e: Effect): string {
  const parts: string[] = [];
  if (e.kind === "pitch_shift") {
    const pitch = at(spec, e, "pitch");
    const fine = at(spec, e, "fine");
    const mode = at(spec, e, "mode");
    if (pitch) parts.push(valueWords(pitch.p, pitch.v));
    if (fine && Math.round(fine.v) !== 0) parts.push(valueWords(fine.p, fine.v));
    if (mode) parts.push(valueWords(mode.p, mode.v));
  } else if (e.kind === "tape_echo") {
    const sync = at(spec, e, "sync");
    const time = at(spec, e, "time");
    const ping = at(spec, e, "ping pong");
    if (sync && Math.round(sync.v) > 0) parts.push(valueWords(sync.p, sync.v));
    else if (time) parts.push(valueWords(time.p, time.v));
    if (ping && ping.v >= 0.5) parts.push("ping pong");
  } else if (e.kind === "mix_chain") {
    // whether the curve moves, the compressor's ratio, the drive (a row is narrow beside the sound)
    const v = (i: number) => e.values[i] ?? spec.params[i]?.default ?? 0;
    parts.push(MIX_BANDS.some((b) => Math.abs(v(b.db)) >= 0.5) ? "eq" : "flat");
    if (v(MIX.ratio) > 1.05) parts.push(`${Math.round(v(MIX.ratio) * 10) / 10}:1`);
    if (v(MIX.drive) >= 0.05) parts.push("drive");
  } else {
    // the lo-fi unit: what is turned up, most first, two at most
    const shown = spec.params
      .map((p, i) => ({ p, v: e.values[i] ?? p.default }))
      .filter(({ p, v }) => p.kind === "amount" && ["tape", "warmth", "vinyl", "crush", "age"].includes(p.name) && v >= 0.05)
      .sort((a, b) => b.v - a.v)
      .slice(0, 2)
      .map(({ p }) => p.name);
    parts.push(...(shown.length ? shown : ["clean"]));
  }
  return parts.filter(Boolean).join(" · ");
}
