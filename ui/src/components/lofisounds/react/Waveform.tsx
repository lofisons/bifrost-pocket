// lofisounds' waveform: a recording to cut, drawn as the screen is. Its
// peaks over a dotted zero line, what plays (start to end) in the thing's
// colour over a wash of it, the rest outlined in the edge colour; a dot on
// the top edge for each hit; start and end as ink hairlines with the one
// square handle at their foot, the loop as a hairline bracket under the
// shape with its own handle. The readings sit in the corners. Under a finger
// a magnified piece of the sound shows above the handle being moved.
//
// The handles are the UI SDK's slider (a thumb each, its native range input
// for the keys and a screen reader): a press on the sound moves the nearest
// handle there, the arrows move the focused one (shift: ten times as far),
// Home and End send it to its neighbour. Values are places in the sound,
// 0..1, controlled; a change while moving, a commit when let go. Shift held
// while moving says `free` (the app may snap a handle otherwise); Escape
// puts a drag back where it started.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { WAVE_PAD, waveform, waveShape, waveTime } from "../core/geometry";

export type WaveHandle = "start" | "loop" | "end";
export type WaveValue = { start: number; end: number; loop: number | null };
export type WaveDetail = { handle: WaveHandle; free: boolean };

export type WaveformProps = {
  /** The loudest of each stretch of the whole sound, 0..1 (`wavePeaks`). More peaks than pixels is fine: the loupe uses them. */
  peaks: ArrayLike<number>;
  /** How long the sound is, for the readings. */
  seconds: number;
  /** Where it starts and ends, 0..1 of the sound. */
  start: number;
  end: number;
  /** Where it loops back to, 0..1; null when it does not loop (no handle). */
  loop?: number | null;
  /** Where each hit starts, 0..1. */
  hits?: readonly number[];
  /** The first change of a gesture (a press, a key): the app opens its step of undo here. */
  onGestureStart?: (handle: WaveHandle) => void;
  onValueChange?: (value: WaveValue, detail: WaveDetail) => void;
  onValueCommitted?: (value: WaveValue, detail: WaveDetail) => void;
  /** An arrow's step, 0..1 of the sound (shift: ten). */
  step?: number;
  /** What the drawing is called, for a screen reader. */
  label?: string;
  /** The top left corner: the sound's name. */
  name?: ReactNode;
  words?: { start: string; end: string; loop: string; seconds: string; hits: string };
  height?: number;
  disabled?: boolean;
  /** What the app hangs on the part and on each handle (its names for them). */
  rootProps?: Record<string, string | undefined>;
  handleProps?: (handle: WaveHandle) => Record<string, string | undefined>;
  className?: string;
};

const WORDS = { start: "start", end: "end", loop: "loop", seconds: "s", hits: "hits" };

export function Waveform({
  peaks,
  seconds,
  start,
  end,
  loop = null,
  hits = [],
  onGestureStart,
  onValueChange,
  onValueCommitted,
  step = 0.001,
  label = "the recording",
  name,
  words = WORDS,
  height = 150,
  disabled = false,
  rootProps,
  handleProps,
  className,
}: WaveformProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const watch = useRef<ResizeObserver | null>(null);
  const measure = (el: HTMLDivElement | null) => {
    box.current = el;
    watch.current?.disconnect();
    if (!el) return;
    setWidth(el.clientWidth);
    watch.current = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.current.observe(el);
  };

  const handles: WaveHandle[] = loop === null ? ["start", "end"] : ["start", "loop", "end"];
  const values = loop === null ? [start, end] : [start, loop, end];
  const d = useMemo(() => waveform(peaks, width, height, { start, end, loop, hits }), [peaks, width, height, start, end, loop, hits]);

  // the gesture: which handle, whether shift is held, where it started (for Escape)
  const gesture = useRef<{ from: WaveValue; handle: WaveHandle | null; cancelled: boolean } | null>(null);
  const shift = useRef(false);
  const [touching, setTouching] = useState<{ handle: WaveHandle; at: number } | null>(null);
  const coarse = useRef(false);

  const toValue = (v: number[]): WaveValue => (v.length === 3 ? { start: v[0], loop: v[1], end: v[2] } : { start: v[0], end: v[1], loop: null });
  const moved = (v: WaveValue): WaveHandle => {
    if (v.start !== start) return "start";
    if (v.end !== end) return "end";
    return loop !== null && v.loop !== loop ? "loop" : "start";
  };
  const begin = () => {
    if (!gesture.current) gesture.current = { from: { start, end, loop }, handle: null, cancelled: false };
  };

  const change = (raw: number | number[]) => {
    const v = toValue(Array.isArray(raw) ? raw : [raw]);
    begin();
    const g = gesture.current!;
    if (g.cancelled) return;
    const handle = moved(v);
    if (g.handle === null) {
      g.handle = handle;
      onGestureStart?.(handle);
    }
    if (coarse.current) setTouching({ handle, at: handle === "start" ? v.start : handle === "end" ? v.end : (v.loop ?? 0) });
    onValueChange?.(v, { handle, free: shift.current });
  };
  const commit = (raw: number | number[]) => {
    const g = gesture.current;
    gesture.current = null;
    setTouching(null);
    if (!g || g.handle === null) return;
    const v = g.cancelled ? g.from : toValue(Array.isArray(raw) ? raw : [raw]);
    onValueCommitted?.(v, { handle: g.handle, free: shift.current });
  };
  const cancel = () => {
    const g = gesture.current;
    if (!g || g.handle === null || g.cancelled) return false;
    g.cancelled = true;
    setTouching(null);
    onValueChange?.(g.from, { handle: g.handle, free: true });
    return true;
  };

  const at = (f: number) => waveTime(f, seconds);
  const loupe = touching && width ? loupeAt(peaks, touching.at, width) : null;

  return (
    <div
      {...rootProps}
      ref={measure}
      className={className ? `lofi-waveform ${className}` : "lofi-waveform"}
      data-slot="waveform"
      data-disabled={disabled ? "" : undefined}
      style={{ height, ["--wave-top" as string]: `${d.top}px`, ["--wave-bottom" as string]: `${d.height - d.bottom}px` }}
      onPointerDownCapture={(e) => {
        shift.current = e.shiftKey;
        coarse.current = e.pointerType === "touch" || e.pointerType === "pen";
        gesture.current = null;
      }}
      onPointerMoveCapture={(e) => (shift.current = e.shiftKey)}
      onKeyDownCapture={(e) => {
        shift.current = e.shiftKey;
        if (e.key === "Escape" && cancel()) e.stopPropagation();
      }}
    >
      <svg data-slot="waveform-shape" width={d.width} height={d.height} viewBox={`0 0 ${d.width} ${d.height}`} aria-hidden="true">
        {d.zero.map((x) => (
          <rect key={x} className="zero" x={x} y={d.mid} width={1} height={1} />
        ))}
        {d.before && <path className="rest" d={d.before} />}
        {d.after && <path className="rest" d={d.after} />}
        {d.played && <path className="played" d={d.played} />}
        {d.hits.map((x, i) => (
          <rect key={i} data-slot="waveform-hit" x={x - 1} y={d.top} width={2} height={2} />
        ))}
        {d.bracket && <path data-slot="waveform-loop" d={d.bracket} />}
      </svg>

      <Slider
        className="handles"
        value={values}
        min={0}
        max={1}
        step={step}
        largeStep={step * 10}
        disabled={disabled}
        aria-label={label}
        onValueChange={(v: number | number[]) => change(v)}
        onValueCommit={(v: number | number[]) => commit(v)}
      >
        <SliderControl className="control">
          <SliderTrack className="track">
            {handles.map((h, i) => (
              <SliderThumb key={h} index={i} className="handle" aria-label={`${words[h]} · ${label}`} data-handle={h}>
                <span {...handleProps?.(h)} data-slot="waveform-handle" data-handle={h} aria-hidden="true" />
              </SliderThumb>
            ))}
          </SliderTrack>
        </SliderControl>
      </Slider>

      {loupe && (
        <svg data-slot="waveform-loupe" width={LOUPE.w} height={LOUPE.h} viewBox={`0 0 ${LOUPE.w} ${LOUPE.h}`} style={{ left: Math.min(width - LOUPE.w - 4, Math.max(4, loupe.x - LOUPE.w / 2)) }} aria-hidden="true">
          <path className="played" d={loupe.shape} />
          <line x1={LOUPE.w / 2 + 0.5} y1={0} x2={LOUPE.w / 2 + 0.5} y2={LOUPE.h} />
        </svg>
      )}

      <div data-slot="waveform-read" data-corner="tl">
        {name}
        {hits.length > 0 && (
          <span>
            <span className="lbl">{words.hits}</span> {hits.length}
          </span>
        )}
      </div>
      {loop !== null && (
        <div data-slot="waveform-read" data-corner="tr">
          <span className="lbl">{words.loop}</span>
          <span>
            {at(loop)}–{at(end)}
          </span>
        </div>
      )}
      <div data-slot="waveform-read" data-corner="bl">
        <span className="lbl">{words.start}</span>
        <span>{at(start)}</span>
      </div>
      <div data-slot="waveform-read" data-corner="br">
        <span className="lbl">{words.end}</span>
        <span>{at(end)}</span>
        <span className="lbl">{words.seconds}</span>
      </div>
    </div>
  );
}

const LOUPE = { w: 120, h: 44, span: 0.02 };

/** A magnified piece of the sound around `f`: what a finger hides. */
function loupeAt(peaks: ArrayLike<number>, f: number, width: number) {
  const a = Math.max(0, f - LOUPE.span);
  const b = Math.min(1, f + LOUPE.span);
  const x0 = ((a - (f - LOUPE.span)) / (2 * LOUPE.span)) * LOUPE.w;
  const x1 = ((b - (f - LOUPE.span)) / (2 * LOUPE.span)) * LOUPE.w;
  return { x: WAVE_PAD + f * Math.max(0, width - 2 * WAVE_PAD), shape: waveShape(peaks, a, b, x0, x1, LOUPE.h / 2, LOUPE.h / 2 - 4, 1) };
}
