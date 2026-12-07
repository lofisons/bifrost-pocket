// The sampler's page in numbers: its settings (frames of the recording) as
// the waveform's places (0..1 of the sound) and back, and what each mode
// shows. Pure, so it is tested on its own.
import type { SamplerMode, SamplerSettings } from "./api";

export type Places = { start: number; end: number; loop: number | null };

/** Whether a mode has a loop to set (a held key loops). */
export const loops = (mode: SamplerMode) => mode === "keys";
/** Whether a mode cuts the recording (the granular player reads all of it). */
export const cuts = (mode: SamplerMode) => mode !== "grains";

/** Where the settings put the handles: `end` 0 is the end, `loop_start` 0 the start. */
export function places(s: SamplerSettings, frames: number): Places {
  const n = Math.max(1, frames);
  const start = Math.min(1, s.start / n);
  const end = s.end > 0 ? Math.min(1, s.end / n) : 1;
  const loop = loops(s.mode) && s.loop ? Math.min(end, Math.max(start, (s.loop_start > 0 ? s.loop_start : s.start) / n)) : null;
  return { start, end, loop };
}

/** The settings for handles moved to `p`, in whole frames, in order. */
export function settle(s: SamplerSettings, p: Places, frames: number): SamplerSettings {
  const n = Math.max(1, frames);
  const at = (f: number) => Math.round(Math.min(1, Math.max(0, f)) * n);
  const start = Math.min(at(p.start), n - 1);
  const end = Math.max(start + 1, at(p.end));
  const out: SamplerSettings = { ...s, start, end: end >= n ? 0 : end };
  if (p.loop !== null) out.loop_start = Math.min(end, Math.max(start, at(p.loop)));
  return out;
}

/** Where each hit starts, 0..1, for the dots on the drawing. */
export const hitPlaces = (hits: readonly number[], frames: number) => hits.map((h) => h / Math.max(1, frames));

/** The modes a track offers: a drum track plays hits or one shot. */
export const modesFor = (drums: boolean): SamplerMode[] => (drums ? ["hits", "one_shot"] : ["keys", "one_shot", "hits", "grains"]);

/** A time in ms as the knob says it. */
export const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
