// lofisounds' plot: a response in a frame outlined in ink, on a 20 Hz–20 kHz
// log ruler and a dB grid of hairlines, the curve as a 2 px line of ink (the
// thing's own colour, `--tone`, when it has one) over a flat shade of it.
// Drawn as it is set (a filter's type, cutoff and resonance): a display, its
// name said once.
//
// With `bands` it is an EQ, or a filter with its one handle at the peak
// (`ruler={false}` where the header says the numbers): each band one handle
// (a square outlined in ink on the ground, solid ink in the hand, a 44 px
// target), dragged across for its
// frequency and up and down for its gain, wheeled for its Q; from the
// keyboard, left and right a semitone, up and down half a dB, alt with up and
// down the Q (shift for a quarter of each), Delete to put it back. The band
// in hand says its values in the screen's corner; the decades are marked
// along its foot. Controlled: the app keeps the bands, takes the changes from
// `onBandChange` (in Hz, dB and Q, not yet rounded or clamped: the app knows
// its knobs) and draws the response its filters make.
import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { plot, plotDb, plotHz, plotX, plotY, PLOT_STEP } from "../core/geometry";

export type PlotBand = {
  id: string;
  /** Its frequency, in Hz. */
  hz: number;
  /** Its gain in dB; left out for a cut, which sits on the 0 line and moves only across. */
  db?: number;
  /** Its width; left out when it has none (a cut, a shelf without one). */
  q?: number;
  /** Set where it does nothing: drawn faint. */
  off?: boolean;
  /** Its name, for its handle and a screen reader: "bell 2". */
  label: string;
  /** Where it is, in words: "420 Hz, −3.5 dB, Q 1.2". */
  valueText: string;
};

export type PlotChange = { hz?: number; db?: number; q?: number };

export type PlotProps = {
  /** The response in dB at a frequency. */
  response: (hz: number) => number;
  /** What it is the response of, for a screen reader. */
  label: string;
  min?: number;
  max?: number;
  /** dB between the grid's lines. */
  step?: number;
  /** The wash under the curve: down to the foot (a filter), or to the 0 line (an EQ, what it adds and takes). */
  washTo?: "floor" | "zero";
  bands?: readonly PlotBand[];
  /** With bands: the decades said under the frame. Leave it out where a header says the numbers. */
  ruler?: boolean;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onBandChange?: (id: string, change: PlotChange) => void;
  /** Delete on a band: back where it does nothing. */
  onBandReset?: (id: string) => void;
  /** What the app hangs on each band's handle (its name for it, for hints and tests). */
  bandProps?: (band: PlotBand) => Record<string, string | undefined>;
  /** An app whose keys are its own: a key on a band's handle becomes this change (`null`: taken, nothing changes); `undefined` leaves the key to the part. */
  bandKey?: (band: PlotBand, event: KeyboardEvent) => PlotChange | null | undefined;
  className?: string;
} & Omit<ComponentProps<"div">, "children" | "onChange">;

const DECADES = [
  [100, "100"],
  [1000, "1k"],
  [10000, "10k"],
] as const;

export function Plot({ response, label, min = -24, max = 24, step = 12, washTo = "floor", bands, ruler = true, onGestureStart = () => {}, onBandChange = () => {}, onBandReset = () => {}, bandProps, bandKey, className, ...rest }: PlotProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 240, h: 64 });
  const [held, setHeld] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(40, e.contentRect.width), h: Math.max(24, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // the latest bands and callbacks, for the wheel and a drag followed from the window
  const now = useRef({ bands, onBandChange, onGestureStart });
  useEffect(() => {
    now.current = { bands, onBandChange, onGestureStart };
  });
  // the wheel turns the Q of the band it is over, and is not the page's to scroll
  useEffect(() => {
    const el = box.current;
    if (!el || !bands) return;
    const wheel = (event: WheelEvent) => {
      const id = (event.target as HTMLElement).closest<HTMLElement>("[data-slot='plot-band']")?.dataset.band;
      const band = now.current.bands?.find((b) => b.id === id);
      if (!band || band.q === undefined) return;
      event.preventDefault();
      now.current.onGestureStart();
      now.current.onBandChange(band.id, { q: band.q * (event.deltaY < 0 ? PLOT_STEP.q : 1 / PLOT_STEP.q) });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [bands]);

  const { w, h } = size;
  const g = plot(response, w, h, { min, max, step });
  const floor = washTo === "zero" ? h - plotY(0, min, max) * h : h;
  const graph = (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {g.decades.map((d) => (
        <line key={d.hz} className="grid" x1={d.x} x2={d.x} y1={0} y2={h} />
      ))}
      {g.levels.map((l) => (
        <line key={l.db} className={l.zero ? "zero" : "grid"} x1={0} x2={w} y1={l.y} y2={l.y} />
      ))}
      <path className="wash" d={`${g.path}L${w} ${floor}L0 ${floor}Z`} />
      <path className="curve" d={g.path} />
    </svg>
  );
  if (!bands) {
    return (
      <div className={className ? `lofi-plot ${className}` : "lofi-plot"} data-slot="plot" ref={box} {...rest}>
        {graph}
      </div>
    );
  }

  const said = bands.find((b) => b.id === (held ?? shown));
  return (
    <div className={className ? `lofi-plot ${className}` : "lofi-plot"} data-slot="plot" data-bands="" data-ruler={ruler ? "" : undefined} role="group" aria-label={label} {...rest}>
      <div className="field" ref={box}>
        {graph}
        {bands.map((band) => (
          <span
            {...bandProps?.(band)}
            key={band.id}
            className="band"
            data-slot="plot-band"
            data-band={band.id}
            data-off={band.off || undefined}
            data-held={held === band.id || undefined}
            role="slider"
            tabIndex={0}
            aria-label={band.label}
            aria-valuemin={20}
            aria-valuemax={20000}
            aria-valuenow={Math.round(band.hz)}
            aria-valuetext={band.valueText}
            title={`${band.label}: ${band.valueText}`}
            style={{ left: `${plotX(band.hz) * 100}%`, top: `${(1 - plotY(band.db ?? 0, min, max)) * 100}%` }}
            onFocus={() => setShown(band.id)}
            onPointerEnter={() => setShown(band.id)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.focus();
              setHeld(band.id);
              now.current.onGestureStart();
              // followed from the window, so the drag goes on past the screen's edge
              const move = (at: PointerEvent) => {
                const r = box.current!.getBoundingClientRect();
                const change: PlotChange = { hz: plotHz((at.clientX - r.left) / r.width) };
                if (band.db !== undefined) change.db = plotDb(1 - (at.clientY - r.top) / r.height, min, max);
                now.current.onBandChange(band.id, change);
              };
              const end = () => {
                setHeld(null);
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", end);
                window.removeEventListener("pointercancel", end);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", end);
              window.addEventListener("pointercancel", end);
            }}
            onKeyDown={(event) => {
              const own = bandKey?.(band, event);
              if (own !== undefined) {
                event.preventDefault();
                event.stopPropagation();
                if (own) {
                  onGestureStart();
                  onBandChange(band.id, own);
                }
                return;
              }
              const s = event.shiftKey ? PLOT_STEP.fine : PLOT_STEP;
              const up = event.key === "ArrowUp";
              let change: PlotChange | null = null;
              if (event.altKey && (up || event.key === "ArrowDown")) {
                if (band.q !== undefined) change = { q: band.q * (up ? s.q : 1 / s.q) };
              } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                change = { hz: band.hz * 2 ** ((event.key === "ArrowRight" ? 1 : -1) * s.octaves) };
              } else if (up || event.key === "ArrowDown") {
                if (band.db !== undefined) change = { db: band.db + (up ? 1 : -1) * s.db };
              } else if (event.key === "Delete" || event.key === "Backspace") {
                onGestureStart();
                onBandReset(band.id);
                event.preventDefault();
                event.stopPropagation();
                return;
              } else return;
              event.preventDefault();
              event.stopPropagation();
              if (change) {
                onGestureStart();
                onBandChange(band.id, change);
              }
            }}
          />
        ))}
      </div>
      {ruler ? (
        <ol className="ruler" aria-hidden="true">
          {DECADES.map(([hz, word]) => (
            <li key={hz} style={{ left: `${plotX(hz) * 100}%` }}>
              {word}
            </li>
          ))}
        </ol>
      ) : null}
      <p className="read" data-slot="plot-read" aria-live="polite">
        {said ? (
          <>
            <span className="legend">{said.label}</span> {said.valueText}
          </>
        ) : null}
      </p>
    </div>
  );
}
