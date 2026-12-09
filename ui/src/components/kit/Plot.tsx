// Bifrost Pocket's plot: lofisounds' EQ curve over the mix chain's bands,
// named for hints and tests. The part carries its `data-pocket` name, each
// band's square that name and `-band`. The curve is what the chain's filters
// make (`mixResponse`); a band's move comes back as the bands with that one
// moved. One gesture is one step of undo: `onstart` at its first change.
import type { KeyboardEvent } from "react";
import { Plot as LofiPlot, type PlotBand, type PlotChange } from "../lofisounds/react/Plot";
import { plotHz, plotX } from "../lofisounds/core/geometry";
import { mixResponse, type Band } from "../../lib/effects";
import { tx } from "../../lib/i18n";

export type PlotDetail = { index: number };

export type PlotProps = {
  /** Its `data-pocket` name. */
  name: string;
  bands: readonly Band[];
  cuts?: { low?: number; high?: number };
  label: string;
  /** What each band is called. */
  names?: readonly string[];
  disabled?: boolean;
  onstart?: () => void;
  onchange: (bands: Band[], detail: PlotDetail) => void;
};

// the ruler the chain's curve is drawn on: ±12 dB, a line every 6
const RANGE = 12;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const said = (b: Band) => `${Math.round(b.hz)} Hz, ${b.db.toFixed(1)} dB${b.kind === "bell" && b.q !== undefined ? `, Q ${b.q.toFixed(2)}` : ""}`;

// Pocket's keys on a band, as they have always been: the arrows move it a
// step (shift: ten), Page Up and Page Down its gain by a tenth of the
// ruler, Home and End to the ruler's ends, - and + widen and narrow a bell.
const roundTo = (v: number, step: number) => Math.round(v / step) * step;
const keyed = (b: Band) => (band: PlotBand, e: KeyboardEvent): PlotChange | null | undefined => {
  const n = e.shiftKey ? 10 : 1;
  const hzAt = (share: number) => {
    const hz = plotHz(share);
    return roundTo(hz, hz < 1000 ? 1 : 10);
  };
  switch (e.key) {
    case "ArrowUp":
    case "ArrowDown":
      return { db: roundTo(clamp(band.db! + (e.key === "ArrowUp" ? 0.1 : -0.1) * n, -RANGE, RANGE), 0.1) };
    case "PageUp":
    case "PageDown":
      return { db: roundTo(clamp(band.db! + ((e.key === "PageUp" ? 1 : -1) * 2 * RANGE) / 10, -RANGE, RANGE), 0.1) };
    case "ArrowRight":
    case "ArrowLeft":
      return { hz: hzAt(plotX(band.hz) + (e.key === "ArrowRight" ? 0.005 : -0.005) * n) };
    case "Home":
    case "End":
      return { hz: hzAt(e.key === "Home" ? 0 : 1) };
    case "-":
    case "+":
    case "=":
      if (b.kind !== "bell") return null;
      return { q: roundTo(clamp((b.q ?? 1) * Math.exp(e.key === "-" ? -0.25 : 0.25), 0.1, 10), 0.01) };
    default:
      return undefined;
  }
};

export default function Plot({ name, bands, cuts = {}, label, names = [], disabled, onstart, onchange }: PlotProps) {
  return (
    <LofiPlot
      data-pocket={name}
      label={label}
      response={(hz) => mixResponse(bands, cuts, hz)}
      min={-RANGE}
      max={RANGE}
      step={RANGE / 2}
      washTo="zero"
      aria-disabled={disabled || undefined}
      bands={bands.map((b, i) => ({
        id: String(i),
        hz: b.hz,
        db: b.db,
        q: b.kind === "bell" ? b.q : undefined,
        label: names[i] ?? `${tx("band")} ${i + 1}`,
        valueText: said(b),
      }))}
      bandProps={() => ({ "data-pocket": `${name}-band` })}
      bandKey={(band, e) => (bands[Number(band.id)] ? keyed(bands[Number(band.id)])(band, e) : undefined)}
      onGestureStart={() => onstart?.()}
      onBandChange={(id, change) => {
        if (disabled) return;
        const index = Number(id);
        const next = bands.map((b) => ({ ...b }));
        const b = next[index];
        if (!b) return;
        if (change.hz !== undefined) b.hz = clamp(change.hz, 20, 20000);
        if (change.db !== undefined) b.db = clamp(change.db, -RANGE, RANGE);
        if (change.q !== undefined && b.kind === "bell") b.q = clamp(change.q, 0.1, 10);
        onchange(next, { index });
      }}
    />
  );
}
