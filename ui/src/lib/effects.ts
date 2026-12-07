// Effects as the interface reads them: a value's place on its knob (0..1)
// and back, a value in words, an effect's name and its state in a few words.
// The engine describes each effect (`catalog.effects`); nothing here knows
// more than that description and the three kinds' names.
import type { Effect, EffectId, EffectParam, EffectSpec } from "./api.ts";

export const EFFECT_NAMES: Record<EffectId, { en: string; es: string }> = {
  pitch_shift: { en: "pitch shift", es: "transposición" },
  tape_echo: { en: "tape echo", es: "eco de cinta" },
  lo_fi: { en: "lo-fi", es: "lo-fi" },
};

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
