// lofisounds' plot: an EQ curve drawn as the screen is. A ±12 dB grid with
// its 0 line in the edge colour, the decades of a 20 Hz to 20 kHz log ruler,
// the bands' and cuts' sum as one line in the thing's colour over a faint
// wash, and a square for each band (filled while it is moved). The chosen
// band's values are read below.
//
// Each band is the UI SDK's 2-D slider (`createArea`, through the plot
// primitive): a press takes the nearest band there and follows the pointer,
// the arrows move the focused band (shift: ten times), Page Up and Page Down
// its gain by a tenth of the range, Home and End to the ruler's ends; `-`
// and `+` widen and narrow a bell, as the wheel or a pinch do. Escape puts a
// drag back. Values are the bands, controlled; a change while moving, a
// commit when let go.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPlotPoints } from "../primitives/plot/core";
import { hzText, plot, plotHz, plotShare, qStep, PLOT_RANGE, type PlotBand, type PlotCuts } from "../core/geometry";

export type PlotDetail = { index: number; what: "place" | "q" };

export type PlotProps = {
  /** The bands, in order: where each is (Hz), how far up or down (dB), how wide (a bell's Q). */
  bands: readonly PlotBand[];
  /** The cuts around them (Hz; 0 is off), drawn in the curve. */
  cuts?: PlotCuts;
  /** The first change of a gesture (a press, a key, a turn of the wheel): the app opens its step of undo here. */
  onGestureStart?: (index: number) => void;
  onValueChange?: (bands: PlotBand[], detail: PlotDetail) => void;
  onValueCommitted?: (bands: PlotBand[], detail: PlotDetail) => void;
  /** ± dB of the grid (a band past it sits on the edge). */
  range?: number;
  height?: number;
  /** What each band is called ("low", "low mid" …), and the drawing, for a screen reader and the reading below. */
  names?: readonly string[];
  label?: string;
  words?: { band: string; q: string };
  disabled?: boolean;
  /** What the app hangs on the part and on each band's square (its names for them). */
  rootProps?: Record<string, string | undefined>;
  handleProps?: (index: number) => Record<string, string | undefined>;
  className?: string;
};

const WORDS = { band: "band", q: "Q" };
const round = (n: number, by: number) => Math.round(n / by) * by;
const dbWords = (db: number) => `${db > 0.05 ? "+" : db < -0.05 ? "−" : ""}${Math.abs(db).toFixed(1)} dB`;

export function Plot({
  bands,
  cuts = {},
  onGestureStart,
  onValueChange,
  onValueCommitted,
  range = PLOT_RANGE,
  height = 120,
  names,
  label = "the curve",
  words = WORDS,
  disabled = false,
  rootProps,
  handleProps,
  className,
}: PlotProps) {
  const [width, setWidth] = useState(0);
  const surface = useRef<HTMLDivElement | null>(null);
  const watch = useRef<ResizeObserver | null>(null);
  const measure = (el: HTMLDivElement | null) => {
    surface.current = el;
    watch.current?.disconnect();
    if (!el) return;
    setWidth(el.clientWidth);
    watch.current = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.current.observe(el);
  };

  // the latest bands and callbacks, for the primitive (made once)
  const now = useRef({ bands, range, disabled, onGestureStart, onValueChange, onValueCommitted });
  now.current = { bands, range, disabled, onGestureStart, onValueChange, onValueCommitted };
  const gesture = useRef<{ from: PlotBand[]; index: number; what: PlotDetail["what"]; cancelled: boolean } | null>(null);
  // what was last reported: the bands while a gesture is open (the app may not have answered yet), the app's otherwise
  const last = useRef<PlotBand[]>([...bands]);
  if (!gesture.current) last.current = [...bands];
  const [chosen, setChosen] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  const pinch = useRef<{ pointers: Map<number, number>; from: number; q: number } | null>(null);
  const fingers = useRef<Map<number, number> | null>(null);

  const report = (next: PlotBand[], index: number, what: PlotDetail["what"]) => {
    if (!gesture.current) {
      gesture.current = { from: [...now.current.bands], index, what, cancelled: false };
      now.current.onGestureStart?.(index);
    }
    if (gesture.current.cancelled) return false;
    last.current = next;
    now.current.onValueChange?.(next, { index, what });
    return true;
  };
  const end = (index: number) => {
    const g = gesture.current;
    gesture.current = null;
    setHeld(null);
    if (!g) return;
    const v = g.cancelled ? g.from : last.current;
    now.current.onValueCommitted?.([...v], { index, what: g.what });
  };

  const points = useMemo(
    () =>
      createPlotPoints({
        count: () => now.current.bands.length,
        get: (i) => {
          const b = last.current[i] ?? now.current.bands[i];
          const r = now.current.range;
          return { x: plotShare(b.hz), y: Math.max(-r, Math.min(r, b.db)) };
        },
        set: (i, v) => {
          if (pinch.current) return false;
          const next = [...last.current];
          const b = next[i];
          // the area snaps both axes to their steps: an axis that did not move keeps its value as it was
          const hz = Math.abs(v.x - plotShare(b.hz)) < 0.0026 ? b.hz : round(plotHz(v.x), plotHz(v.x) < 1000 ? 1 : 10);
          const r = now.current.range;
          const db = Math.abs(v.y - Math.max(-r, Math.min(r, b.db))) < 0.051 ? b.db : round(v.y, 0.1);
          if (hz === b.hz && db === b.db) return false;
          next[i] = { ...b, hz, db };
          return report(next, i, "place");
        },
        commit: (i) => end(i),
        range: () => now.current.range,
        valueText: (i, v) => `${hzText(plotHz(v.x))}, ${dbWords(v.y)}`,
        disabled: () => now.current.disabled,
      }),
    []
  );
  useEffect(() => () => points.destroy(), [points]);

  // the wheel: a bell's Q, one step of undo for a turn (let go after a pause)
  const wheelDone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const turnQ = (index: number, deltaY: number) => {
    const b = last.current[index];
    if (!b || b.kind !== "bell") return;
    const next = [...last.current];
    next[index] = { ...b, q: round(qStep(b.q ?? 1, deltaY), 0.01) };
    report(next, index, "q");
    if (gesture.current) gesture.current.what = "q";
  };
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (now.current.disabled) return;
      const i = chosenRef.current;
      if (last.current[i]?.kind !== "bell") return;
      e.preventDefault();
      turnQ(i, e.deltaY);
      if (wheelDone.current) clearTimeout(wheelDone.current);
      wheelDone.current = setTimeout(() => end(i), 300);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const d = useMemo(() => plot(bands, cuts, width, height, range), [bands, cuts, width, height, range]);
  const name = (i: number) => names?.[i] ?? `${words.band} ${i + 1}`;
  const b = bands[Math.min(chosen, bands.length - 1)];

  return (
    <div {...rootProps} className={className ? `lofi-plot ${className}` : "lofi-plot"} data-slot="plot" data-disabled={disabled ? "" : undefined} role="group" aria-label={label}>
      <div
        ref={measure}
        data-slot="plot-surface"
        style={{ height }}
        onPointerDown={(e) => {
          if (e.pointerType === "touch") {
            const p = pinch.current?.pointers ?? fingers.current ?? new Map<number, number>();
            p.set(e.pointerId, e.clientX);
            if (p.size === 2 && last.current[chosenRef.current]?.kind === "bell") {
              const [a, c] = [...p.values()];
              pinch.current = { pointers: p, from: Math.max(8, Math.abs(a - c)), q: last.current[chosenRef.current].q ?? 1 };
              return;
            }
            // the first finger moves a band; a second one makes a pinch
            pinch.current = p.size === 1 ? null : pinch.current;
            if (p.size === 1) fingers.current = p;
          }
          const i = points.pointerdown(e.nativeEvent, e.currentTarget, (x, y) => {
            let best = 0;
            let far = Infinity;
            d.handles.forEach((h, k) => {
              const dist = Math.hypot(h.x - x, h.y - y);
              if (dist < far) [best, far] = [k, dist];
            });
            return best;
          });
          if (i !== null) {
            setChosen(i);
            setHeld(i);
          }
        }}
        onPointerMove={(e) => {
          const p = pinch.current;
          if (!p || !p.pointers.has(e.pointerId)) return;
          p.pointers.set(e.pointerId, e.clientX);
          const [a, c] = [...p.pointers.values()];
          const i = chosenRef.current;
          const q = Math.min(10, Math.max(0.1, p.q * (p.from / Math.max(8, Math.abs(a - c)))));
          const next = [...last.current];
          next[i] = { ...next[i], q: round(q, 0.01) };
          const g = gesture.current;
          if (g) g.what = "q";
          report(next, i, "q");
        }}
        onPointerUp={(e) => {
          fingers.current?.delete(e.pointerId);
          const p = pinch.current;
          if (!p) return;
          p.pointers.delete(e.pointerId);
          if (p.pointers.size < 2) {
            pinch.current = null;
            end(chosenRef.current);
          }
        }}
        onKeyDownCapture={(e) => {
          if (e.key !== "Escape") return;
          const g = gesture.current;
          if (!g || g.cancelled) return;
          g.cancelled = true;
          now.current.onValueChange?.(g.from, { index: g.index, what: g.what });
          e.stopPropagation();
        }}
      >
        <svg data-slot="plot-drawing" width={d.width} height={d.height} viewBox={`0 0 ${d.width} ${d.height}`} aria-hidden="true">
          {d.rows.map((r) => (
            <line key={r.db} className={r.db === 0 ? "zero" : "grid"} x1={0} y1={r.y} x2={d.width} y2={r.y} />
          ))}
          {d.columns.map((c) => (
            <line key={c.hz} className="grid" x1={c.x} y1={0} x2={c.x} y2={d.height} />
          ))}
          {d.wash && <path className="wash" d={d.wash} />}
          {d.curve && <path data-slot="plot-curve" d={d.curve} />}
        </svg>
        {d.rows
          .filter((r) => Math.abs(r.db) !== range)
          .map((r) => (
            <span key={r.db} data-slot="plot-db" style={{ top: r.y }} aria-hidden="true">
              {r.db > 0 ? `+${r.db}` : r.db < 0 ? `−${-r.db}` : "0"}
            </span>
          ))}
        {width > 0 &&
          d.handles.map((h, i) => {
            const a = points.thumbAttrs(i);
            return (
              <div
                key={i}
                role="slider"
                tabIndex={Number(a.tabindex)}
                aria-roledescription={a["aria-roledescription"]}
                aria-valuemin={Number(a["aria-valuemin"])}
                aria-valuemax={Number(a["aria-valuemax"])}
                aria-valuenow={Number(a["aria-valuenow"])}
                aria-valuetext={a["aria-valuetext"]}
                aria-disabled={a["aria-disabled"] === "true" ? true : undefined}
                data-area-thumb=""
                aria-label={`${name(i)} · ${label}`}
                data-slot="plot-band"
                data-index={i}
                data-dragging={held === i ? "" : undefined}
                data-chosen={chosen === i ? "" : undefined}
                style={{ left: h.x, top: h.y }}
                onFocus={() => setChosen(i)}
                onKeyDown={(e) => {
                  if (points.keydown(i, e.nativeEvent)) return;
                  const k = e.key;
                  if (k === "-" || k === "+" || k === "=") {
                    e.preventDefault();
                    turnQ(i, k === "-" ? 100 : -100);
                    end(i);
                  }
                }}
              >
                <span {...handleProps?.(i)} data-slot="plot-handle" aria-hidden="true" />
              </div>
            );
          })}
      </div>
      <div data-slot="plot-ruler" aria-hidden="true">
        {d.columns
          .filter((c) => c.hz < 20000)
          .map((c) => (
            <span key={c.hz} style={{ left: c.x }}>
              {c.hz >= 1000 ? `${c.hz / 1000}k` : c.hz}
            </span>
          ))}
      </div>
      {b && (
        <div data-slot="plot-read" aria-live="polite">
          <span className="lbl">{name(Math.min(chosen, bands.length - 1))}</span>
          <b>{hzText(b.hz)}</b>
          <b>{dbWords(b.db)}</b>
          {b.kind === "bell" && (
            <>
              <span className="lbl">{words.q}</span>
              <b>{(b.q ?? 1).toFixed(2)}</b>
            </>
          )}
        </div>
      )}
    </div>
  );
}
