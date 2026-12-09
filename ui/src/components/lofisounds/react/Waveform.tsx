// lofisounds' waveform: a recording drawn as a screen of the print (2.0). The
// shape of its peaks a hairline of ink, the part that plays filled flat in
// its own colour (`--tone`, peach without one); the zero line a hairline;
// each hit a short tick of ink at the top. Start and end are ink hairlines with the one handle at
// their foot (an 8 × 8 square of ink on the ground, filled while dragged, a
// 44 px target); the loop a hairline bracket under the shape, its handles hung
// on it. The readings sit in the corners.
//
// A handle is dragged (followed from the window, said with `onHandleMove`
// while it moves and kept once with `onHandleChange` when let go: one step of
// undo), or moved from the keyboard, ten milliseconds an arrow (one with
// shift). A press on the sound itself takes the nearest handle there. Under a
// finger a loupe shows the piece of the sound round the handle being moved,
// magnified, above it. Controlled: the app keeps the times and decides where
// they may fall (inside the recording, on a zero crossing).
import { useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { waveAt, waveShape, waveX } from "../core/geometry";

export type WaveHandle = {
  id: string;
  /** Where it is, in seconds. */
  at: number;
  /** Its name, for a screen reader and its title: "start of the sampler". */
  label: string;
  /** A start or end (a hairline down the screen, its handle at the foot), or a loop's (hung on the bracket). */
  kind?: "edge" | "loop";
};

export type WaveHit = { at: number; label: string };

export type WaveformProps = {
  /** The recording's peaks, each 0..1, one a column. */
  peaks: readonly number[];
  /** Its length in seconds. */
  seconds: number;
  /** What it is, for a screen reader: "the recording break, 1.85 s". */
  label: string;
  /** The part that plays, in seconds: drawn in tone, the rest in the edge colour. The whole of it without. */
  from?: number;
  to?: number;
  /** The loop, in seconds: a bracket under the shape. */
  loop?: readonly [number, number] | null;
  hits?: readonly WaveHit[];
  handles?: readonly WaveHandle[];
  /** While a handle is dragged: where it is now (`null` once let go). */
  onHandleMove?: (id: string, at: number | null) => void;
  /** A handle let go, or moved from the keyboard: where it goes. */
  onHandleChange?: (id: string, at: number) => void;
  /** The readings in the corners. */
  readings?: { tl?: ReactNode; tr?: ReactNode; bl?: ReactNode; br?: ReactNode };
  /** What the app hangs on each handle (its name for it, for hints and tests). */
  handleProps?: (handle: WaveHandle) => Record<string, string | undefined>;
  className?: string;
} & Omit<ComponentProps<"div">, "children" | "onChange">;

const STEP = { coarse: 0.01, fine: 0.001 };
const pct = (share: number) => `${share * 100}%`;

export function Waveform({ peaks, seconds, label, from = 0, to = seconds, loop, hits, handles, onHandleMove = () => {}, onHandleChange = () => {}, readings, handleProps, className, ...rest }: WaveformProps) {
  const field = useRef<HTMLDivElement>(null);
  const clip = useId().replace(/:/g, "");
  const [held, setHeld] = useState<string | null>(null);
  // under a finger: the handle in hand and where it is now, for the loupe
  const [loupe, setLoupe] = useState<number | null>(null);
  const n = Math.max(1, peaks.length);
  const shape = waveShape(peaks, 100);
  const a = waveX(from, seconds) * n;
  const b = waveX(to, seconds) * n;
  const at = (clientX: number) => {
    const r = field.current!.getBoundingClientRect();
    return waveAt((clientX - r.left) / r.width, seconds);
  };
  // one drag of a handle, from its own square or from a press on the sound
  const drag = (h: WaveHandle, event: React.PointerEvent, from: number) => {
    const finger = event.pointerType !== "mouse";
    setHeld(h.id);
    let last = from;
    if (finger) setLoupe(last);
    if (Math.abs(last - h.at) > 1e-6) onHandleMove(h.id, last);
    const move = (e: PointerEvent) => {
      last = at(e.clientX);
      if (finger) setLoupe(last);
      onHandleMove(h.id, last);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setHeld(null);
      setLoupe(null);
      onHandleMove(h.id, null);
      if (Math.abs(last - h.at) > 1e-6) onHandleChange(h.id, last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  return (
    <div className={className ? `lofi-waveform ${className}` : "lofi-waveform"} data-slot="waveform" role="group" aria-label={label} {...rest}>
      <div
        className="field"
        ref={field}
        onPointerDown={(event) => {
          // a press on the sound takes the nearest handle there
          if (event.button !== 0 || !handles?.length || (event.target as Element).closest('[data-slot="wave-handle"]')) return;
          const there = at(event.clientX);
          const near = handles.reduce((best, h) => (Math.abs(h.at - there) < Math.abs(best.at - there) ? h : best));
          event.preventDefault();
          drag(near, event, there);
        }}
      >
        <i className="zero" aria-hidden="true" />
        <svg viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id={`${clip}-in`}>
              <rect x={a} y={0} width={Math.max(0, b - a)} height={100} />
            </clipPath>
            <clipPath id={`${clip}-out`}>
              <path d={`M0 0H${a}V100H0ZM${b} 0H${n}V100H${b}Z`} />
            </clipPath>
          </defs>
          <path className="rest" d={shape} clipPath={`url(#${clip}-out)`} />
          <path className="played" d={shape} clipPath={`url(#${clip}-in)`} />
        </svg>
        {loop ? <i className="loop" data-slot="wave-loop" aria-hidden="true" style={{ left: pct(waveX(loop[0], seconds)), width: pct(waveX(loop[1], seconds) - waveX(loop[0], seconds)) }} /> : null}
        {hits?.map((hit, i) => (
          <b key={i} className="hit" data-slot="wave-hit" title={hit.label} style={{ left: pct(waveX(hit.at, seconds)) }} />
        ))}
        {handles?.map((h) => (
          <span
            {...handleProps?.(h)}
            key={h.id}
            className="handle"
            data-slot="wave-handle"
            data-handle={h.id}
            data-kind={h.kind ?? "edge"}
            data-held={held === h.id || undefined}
            role="slider"
            tabIndex={0}
            aria-label={h.label}
            aria-valuemin={0}
            aria-valuemax={Number(seconds.toFixed(3))}
            aria-valuenow={Number(h.at.toFixed(3))}
            aria-valuetext={`${h.at.toFixed(3)} s`}
            title={`${h.label}: drag it, or move it with the arrow keys (with shift, a millisecond)`}
            style={{ left: pct(waveX(h.at, seconds)) }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              drag(h, event, h.at);
            }}
            onKeyDown={(event) => {
              const by = event.shiftKey ? STEP.fine : STEP.coarse;
              const step = event.key === "ArrowLeft" || event.key === "ArrowDown" ? -by : event.key === "ArrowRight" || event.key === "ArrowUp" ? by : 0;
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              onHandleChange(h.id, Math.max(0, Math.min(seconds, h.at + step)));
            }}
          />
        ))}
      </div>
      {loupe !== null && seconds > 0 ? <Loupe peaks={peaks} share={waveX(loupe, seconds)} /> : null}
      {readings
        ? (["tl", "tr", "bl", "br"] as const).map((corner) =>
            readings[corner] ? (
              <span key={corner} className="reading" data-corner={corner}>
                {readings[corner]}
              </span>
            ) : null,
          )
        : null}
    </div>
  );
}

/** A sixteenth of the sound round `share`, four times as wide, above the handle in hand. */
function Loupe({ peaks, share }: { peaks: readonly number[]; share: number }) {
  const n = peaks.length;
  const span = Math.max(8, Math.round(n / 16));
  const from = Math.max(0, Math.min(n - span, Math.round(share * n - span / 2)));
  const piece = peaks.slice(from, from + span);
  const mid = ((share * n - from) / span) * 100;
  return (
    <div data-slot="waveform-loupe" aria-hidden="true" style={{ left: pct(Math.min(0.85, Math.max(0.15, share))) }}>
      <svg viewBox={`0 0 ${Math.max(1, piece.length)} 100`} preserveAspectRatio="none">
        <path d={waveShape(piece, 100)} />
      </svg>
      <i style={{ left: `${Math.min(100, Math.max(0, mid))}%` }} />
    </div>
  );
}
