// Live levels for the meters, outside the store and React: the engine's status
// pushes here about thirty times a second and each meter paints itself from
// its source, so a moving meter never re-renders the app.
import type { LevelSource as MeterSource } from "../components/lofisounds/core/level";

const listeners = new Set<() => void>();
let tracks: number[] = [];
let master = 0;
let loud = { lufs: -120, short: -120, peak: -120 };
/** The ceiling no mix may pass, in dBTP. */
export const CEILING = -1;

/** A level (0..1 of full scale) in dB, floored where a meter stops. */
export const toDb = (level: number) => (level > 0 ? Math.max(-60, 20 * Math.log10(level)) : -60);

/** Called with every status from the engine. */
export function pushLevels(trackLevels: number[], masterLevel: number, lufs = -120, short = -120, peak = -120): void {
  tracks = trackLevels;
  master = masterLevel;
  loud = { lufs, short, peak };
  for (const l of listeners) l();
}

const sources = new Map<string, MeterSource>();
function source(key: string, read: () => number): MeterSource {
  let s = sources.get(key);
  if (!s) {
    let last = { levels: [-60] as number[] };
    s = {
      getSnapshot: () => {
        const db = toDb(read());
        if (db !== last.levels[0]) last = { levels: [db] };
        return last;
      },
      subscribe: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    };
    sources.set(key, s);
  }
  return s;
}

/** The meter of track `i`. */
// the engine reports a track by its average, the master by its peak: the same
// lifts 0.4.0 drew them with put both on one scale
export const trackMeter = (i: number) => source(`t${i}`, () => (tracks[i] ?? 0) * 1.6);
/** The master's meter. */
export const masterMeter = () => source("master", () => master * 1.1);

const fmt = (v: number) => (v <= -70 ? "–" : v.toFixed(1).replace("-", "−"));

/**
 * The master's loudness on one line ("−14.2 LUFS · peak −1.0"), written into
 * the element straight from the engine's status: nothing re-renders. The
 * peak is marked `data-over` when it passes the ceiling.
 */
export function loudnessLine(node: HTMLElement) {
  const draw = () => {
    const text = `${fmt(loud.lufs)} LUFS · peak ${fmt(loud.peak)}`;
    if (node.textContent !== text) node.textContent = text;
    node.toggleAttribute("data-over", loud.peak > CEILING);
  };
  draw();
  listeners.add(draw);
  return { destroy: () => void listeners.delete(draw) };
}
