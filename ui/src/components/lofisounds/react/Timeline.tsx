// lofisounds' timeline: one lane per track, clips placed on a bar grid in
// their track's colour, a ruler with every fourth bar numbered and the
// sections named where they start, and the playhead through every lane.
//
// Gestures: a touch on a lane places (`onPlace`); drag a clip to move it, its
// right edge to change its length, with ctrl or alt to drag a copy; a double
// click opens it; a touch on the ruler seeks; Escape cancels a drag. The
// wheel scrolls, shift-wheel goes sideways, ctrl-wheel and a pinch zoom on
// the pointer.
//
// Controlled: bars in, bars out. What is drawn inside a clip is the app's
// (`children`), and so is each lane's head (`head`).
import { useEffect, useRef, useState } from "react";
import { rulerMarks, zoomBy } from "../core/geometry";

export type TimelineClip = { lane: number; start: number; bars: number };

export type TimelineProps<C extends TimelineClip = TimelineClip> = {
  lanes: { name: string; style?: React.CSSProperties; dim?: boolean; picked?: boolean }[];
  clips: C[];
  /** Bars shown (the song and room to grow). */
  bars: number;
  /** Sections named on the ruler where they start. */
  sections?: { bar: number; name: string }[];
  /** The playhead, in bars; negative hides it. */
  playhead?: number;
  /** Where playing starts, in bars. */
  start?: number;
  /** Fades in and out at the song's ends, in bars. */
  fades?: { in: number; out: number; end: number };
  isPicked?: (clip: C) => boolean;
  isGhost?: (clip: C) => boolean;
  clipLabel?: (clip: C) => string;
  label?: string;
  barWidth?: number;
  /** A lane head's content (a name to touch), beside its lane. */
  head?: (lane: number) => React.ReactNode;
  /** The corner over the heads. */
  corner?: React.ReactNode;
  children?: (clip: C, shown: { start: number; bars: number }) => React.ReactNode;
  onPlace?: (lane: number, bar: number) => void;
  onSeek?: (bar: number) => void;
  onPick?: (clip: C) => void;
  /** A drag let go: moved, stretched, or copied (ctrl or alt held). */
  onMove?: (clip: C, to: { start: number; bars: number; copy: boolean }) => void;
  onOpen?: (clip: C) => void;
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
type Drag<C> = { clip: C; mode: "move" | "stretch"; copy: boolean; x0: number; start: number; bars: number; moved: boolean };

export function Timeline<C extends TimelineClip>({
  lanes,
  clips,
  bars,
  sections = [],
  playhead = -1,
  start = 0,
  fades,
  isPicked = () => false,
  isGhost = () => false,
  clipLabel = (c) => `bar ${c.start + 1}, ${c.bars} bars`,
  label = "timeline",
  barWidth = 22,
  head,
  corner,
  children,
  onPlace,
  onSeek,
  onPick,
  onMove,
  onOpen,
  rootProps,
  className,
}: TimelineProps<C>) {
  // a finger needs a clip and the ruler at least 40 high
  const LANE = coarse ? 48 : 44;
  const RULER = coarse ? 40 : 24;
  const [zoom, setZoom] = useState(1);
  const barW = barWidth * zoom;
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroll.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left + el.scrollLeft;
      setZoom((z) => {
        const next = zoomBy(z, e.deltaY);
        el.scrollLeft += x * (next / z - 1);
        return next;
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const fingers = useRef(new Map<number, number>());
  const pinch = useRef(0);
  const touch = {
    onPointerDown: (e: React.PointerEvent) => e.pointerType === "touch" && fingers.current.set(e.pointerId, e.clientX),
    onPointerMove: (e: React.PointerEvent) => {
      if (!fingers.current.has(e.pointerId)) return;
      fingers.current.set(e.pointerId, e.clientX);
      if (fingers.current.size !== 2) return;
      const [a, b] = [...fingers.current.values()];
      const d = Math.abs(a - b);
      if (pinch.current > 0 && d > 0) setZoom((z) => zoomBy(z, -300 * Math.log(d / pinch.current)));
      pinch.current = d;
    },
    onPointerUp: (e: React.PointerEvent) => {
      fingers.current.delete(e.pointerId);
      pinch.current = 0;
    },
  };

  const dragRef = useRef<Drag<C> | null>(null);
  const [drag, setDragState] = useState<Drag<C> | null>(null);
  const setDrag = (d: Drag<C> | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  function clipDown(e: React.PointerEvent, c: C, mode: "move" | "stretch") {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ clip: c, mode, copy: e.ctrlKey || e.altKey, x0: e.clientX, start: c.start, bars: c.bars, moved: false });
    onPick?.(c);
  }
  function clipMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x0) / barW);
    const next = { ...d, moved: d.moved || delta !== 0 };
    if (d.mode === "move") next.start = Math.max(0, d.clip.start + delta);
    else next.bars = Math.max(1, d.clip.bars + delta);
    setDrag(next);
  }
  function clipUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (d.moved) onMove?.(d.clip, { start: d.start, bars: d.bars, copy: d.copy && d.mode === "move" });
  }
  // Escape lets a drag go where it started: nothing moves
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setDrag(null);
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);
  const view = (c: C) => (drag && drag.clip === c ? { start: drag.start, bars: drag.bars } : { start: c.start, bars: c.bars });
  const at = (e: React.MouseEvent) => Math.max(0, Math.floor((e.clientX - (e.currentTarget as Element).getBoundingClientRect().left) / barW));
  const height = RULER + lanes.length * LANE;

  return (
    <div {...rootProps} className={className ? `lofi-timeline ${className}` : "lofi-timeline"} role="group" aria-label={label}>
      <div className="lofi-timeline-heads">
        <div className="corner" style={{ height: RULER }}>
          {corner}
        </div>
        {lanes.map((l, i) => (
          <div key={i} className="head" data-picked={l.picked ? "" : undefined} data-dim={l.dim ? "" : undefined} style={{ height: LANE, ...l.style }}>
            {head ? head(i) : l.name}
          </div>
        ))}
      </div>
      <div className="lofi-timeline-scroll" ref={scroll} {...touch}>
        <div className="lofi-timeline-canvas" style={{ width: bars * barW, height }}>
          <div
            className="ruler"
            data-slot="timeline-ruler"
            style={{ height: RULER }}
            role="slider"
            tabIndex={-1}
            aria-label="start position"
            aria-valuenow={start + 1}
            onPointerDown={(e) => onSeek?.(at(e))}
          >
            {rulerMarks(bars, 4, sections).map((m) => (
              <span key={m.bar} className="mark" data-section={m.section ? "" : undefined} style={{ left: m.bar * barW }}>
                {m.text}
              </span>
            ))}
            <span className="start" style={{ left: start * barW }} />
          </div>
          {lanes.map((l, i) => (
            <div
              key={i}
              className="lane"
              data-slot="timeline-lane"
              data-picked={l.picked ? "" : undefined}
              style={{ top: RULER + i * LANE, height: LANE, backgroundSize: `${barW}px 100%, ${barW * 4}px 100%` }}
              role="button"
              tabIndex={-1}
              aria-label={`${l.name}: place`}
              onClick={(e) => onPlace?.(i, at(e))}
            />
          ))}
          {clips.map((c, i) => {
            const v = view(c);
            const l = lanes[c.lane];
            if (!l) return null;
            return (
              <div
                key={i}
                data-slot="timeline-clip"
                data-picked={isPicked(c) ? "" : undefined}
                data-ghost={drag?.clip === c && drag.copy ? "" : isGhost(c) ? "" : undefined}
                style={{ left: v.start * barW, width: v.bars * barW - 1, top: RULER + c.lane * LANE + 3, height: LANE - 6, ...l.style }}
                role="button"
                tabIndex={-1}
                aria-label={`${l.name}, ${clipLabel(c)}`}
                title="drag: move · right edge: length · ctrl drag: copy · double click: open"
                onPointerDown={(e) => clipDown(e, c, "move")}
                onPointerMove={clipMove}
                onPointerUp={clipUp}
                onPointerCancel={() => setDrag(null)}
                onDoubleClick={() => onOpen?.(c)}
              >
                {children?.(c, v)}
                <span className="handle" role="separator" aria-label="length" onPointerDown={(e) => clipDown(e, c, "stretch")} onPointerMove={clipMove} onPointerUp={clipUp} />
              </div>
            );
          })}
          {fades && fades.end > 0 && (fades.in > 0 || fades.out > 0) && (
            <svg className="fades" width={fades.end * barW} height={height} aria-hidden="true">
              {fades.in > 0 && <polygon points={`0,${RULER} 0,${height} ${fades.in * barW},${RULER}`} />}
              {fades.out > 0 && <polygon points={`${fades.end * barW},${RULER} ${fades.end * barW},${height} ${(fades.end - fades.out) * barW},${RULER}`} />}
            </svg>
          )}
          {drag && drag.moved && lanes[drag.clip.lane] && (
            // where the clip is going, beside it
            <span className="readout" aria-hidden="true" style={{ left: drag.start * barW, top: RULER + drag.clip.lane * LANE - 14 }}>
              {drag.mode === "move" ? `bar ${drag.start + 1}${drag.copy ? " · copy" : ""}` : `${drag.bars} bars`}
            </span>
          )}
          {playhead >= 0 && <span className="play" aria-hidden="true" style={{ transform: `translateX(${playhead * barW}px)` }} />}
        </div>
      </div>
    </div>
  );
}
