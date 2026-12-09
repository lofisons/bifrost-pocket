// lofisounds' timeline (the arrangement), as board 03 prints it (2.0): one
// frame of ink, a ruler of bar numbers over a line of ink (every bar numbered
// where a bar is wide enough, every fourth otherwise), a hairline down each
// bar through every lane, the lanes parted by hairlines, clips as straight
// rectangles flat in their track's colour (`--tone`) with an edge of ink,
// their name in small capitals in the corner and their notes as short ticks
// of ink along the foot, and the playhead a vermilion line through it all.
// A head per track (its colour as a chip, its name) stands to the left;
// without them (`heads={false}`) a clip says its track's name after its own.
//
// Touch the ruler to move where playback starts; touch a lane to place a
// clip there (`onPlace`); drag a clip to move it, its right edge to change
// its length, hold ctrl or alt to drag a copy; double click it to open it.
// The keyboard: the ruler is a slider; on a clip the arrows move it a bar,
// shift with them changes its length, Enter opens it, Delete removes it,
// Escape lets it go.
//
// Controlled: the clips are drawn where `tracks` says, except the one being
// dragged; `onMoveClip` says where it is while it moves, `onMoveClipCommit`
// once when it is let go (one step of undo); without it a clip has no handle
// for its length.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { barAt, dragClip, previewRange, previewRects, rulerMarks, sectionSpans, songLength, type DrawnNote, type PlayheadSource } from "../core/grid";
import { usePlayhead } from "./PianoRoll";

export type TimelineClip = {
  id: string;
  /** In bars, from 0. */
  start: number;
  length: number;
  /** A short name drawn in its corner: the loop's letter. */
  label?: string;
  /** Its notes, in beats from the clip's start, drawn small. */
  notes?: readonly DrawnNote[];
  /** Bars after which the notes repeat (a loop shorter than the clip); without it they are drawn once. */
  loop?: number;
};
export type TimelineTrack = {
  id: string;
  name: string;
  /** The track's band (0..360): its colour, through `toneStyle`. */
  hue?: number;
  clips: readonly TimelineClip[];
  /** It does not play (muted, nothing to play in the section in hand): its head, lane and clips drawn faint. */
  dim?: boolean;
};
/** Where a clip is going: moved or stretched, or a copy (ctrl or alt held). */
export type ClipMove = { id: string; track: string; start: number; length: number; copy: boolean };
export type Section = { start: number; name: string };

export type TimelineProps = {
  tracks: readonly TimelineTrack[];
  /** How many bars are shown. */
  bars: number;
  beatsPerBar?: number;
  sections?: readonly Section[];
  /** Where playback is, in bars: a number, or a source painted from outside React. */
  playhead?: number | PlayheadSource | null;
  /** Where playback starts, in bars: the mark on the ruler. */
  startBar?: number;
  /** The clip picked (its id). */
  selected?: string | null;
  /** The track in hand (its id): its head and lane washed. */
  activeTrack?: string | null;
  /** Pixels a bar (Bifrost Pocket zooms between 10 and 76). */
  barWidth?: number;
  /** The column of track heads to the left (true). Without it each clip says its track's name after its own. */
  heads?: boolean;
  /** The accessible name. */
  label?: string;
  /** The style that colours a track from its hue: the app's `bandStyle`; `--hue` alone without it. */
  toneStyle?: (hue: number) => React.CSSProperties | Record<string, string | number>;
  onSelectClip?: (id: string | null) => void;
  onSelectTrack?: (id: string) => void;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onMoveClip?: (move: ClipMove) => void;
  onMoveClipCommit?: (move: ClipMove) => void;
  /** A touch or a key on the ruler: playback from this bar. */
  onSeek?: (bar: number) => void;
  /** A touch on an empty lane: place a clip there. */
  onPlace?: (track: string, bar: number) => void;
  onOpenClip?: (id: string) => void;
  onDeleteClip?: (id: string) => void;
  /** A track's head in place of its name (the app's own key, with its names): the head keeps its band. */
  renderHead?: (track: TimelineTrack, index: number) => React.ReactNode;
  /** What the app draws inside a clip after its notes (a recording's shape, a mark of why it is silent). */
  renderClip?: (clip: TimelineClip, track: TimelineTrack) => React.ReactNode;
  /** A clip's accessible name, in the app's words; the part's own without it. */
  clipLabel?: (clip: TimelineClip, track: TimelineTrack, at: { start: number; length: number }) => string;
  /** The song's fades, in bars: in from its start, out to its `end`; drawn as hairline wedges over the lanes. */
  fades?: { in: number; out: number; end: number };
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

// a finger needs a clip and the ruler at least 40 high
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
// with a pointer the board's measures: a lane of 30 and its hairline, a clip of 26 in it, a ruler of 20
const LANE = coarse ? 48 : 31;
const RULER = coarse ? 40 : 20;
const SECTIONS = 14;
// a bar this wide has room for its own number
const NUMBERED = 28;

type Drag = { id: string; track: string; mode: "move" | "stretch"; copy: boolean; x0: number; from: { start: number; length: number }; at: { start: number; length: number }; moved: boolean };

const hueStyle = (hue: number) => ({ "--hue": hue }) as React.CSSProperties;

export function Timeline({
  tracks,
  bars,
  beatsPerBar = 4,
  sections,
  playhead,
  startBar,
  selected = null,
  activeTrack = null,
  barWidth = 22,
  heads = true,
  label = "arrangement",
  toneStyle = hueStyle,
  onSelectClip = () => {},
  onSelectTrack,
  onGestureStart = () => {},
  onMoveClip = () => {},
  onMoveClipCommit,
  onSeek,
  onPlace,
  onOpenClip,
  onDeleteClip,
  renderHead,
  renderClip,
  clipLabel,
  fades,
  rootProps,
  className,
}: TimelineProps) {
  const spans = useMemo(() => (sections?.length ? sectionSpans(sections, bars) : []), [sections, bars]);
  const ruler = RULER + (spans.length ? SECTIONS : 0);
  const every = barWidth >= NUMBERED ? 1 : 4;
  const marks = useMemo(() => rulerMarks(bars, every), [bars, every]);
  const length = songLength(tracks.flatMap((t) => t.clips));
  const tone = (t: TimelineTrack) => (t.hue != null ? (toneStyle(t.hue) as React.CSSProperties) : undefined);
  const width = bars * barWidth;
  const height = ruler + tracks.length * LANE;

  // ---- move, stretch, copy: drawn here while it goes on, said at each change and once at the end
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const said = (d: Drag): ClipMove => ({ id: d.id, track: d.track, start: d.at.start, length: d.at.length, copy: d.copy });

  function clipDown(e: React.PointerEvent<HTMLElement>, track: string, c: TimelineClip, mode: "move" | "stretch") {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is already gone */
    }
    const from = { start: c.start, length: c.length };
    setDrag({ id: c.id, track, mode, copy: e.ctrlKey || e.altKey, x0: e.clientX, from, at: from, moved: false });
    if (selected !== c.id) onSelectClip(c.id);
  }
  function clipMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const at = dragClip(d.from, d.mode, (e.clientX - d.x0) / barWidth);
    if (at.start === d.at.start && at.length === d.at.length) return;
    if (!d.moved) onGestureStart();
    const next = { ...d, at, moved: true };
    setDrag(next);
    onMoveClip(said(next));
  }
  function clipUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (d.moved && (d.at.start !== d.from.start || d.at.length !== d.from.length || d.copy)) onMoveClipCommit?.(said(d));
  }
  // Escape gives up a drag: the clip goes back where it was
  useEffect(() => {
    if (!drag) return;
    const esc = (e: KeyboardEvent) => {
      const d = dragRef.current;
      if (e.key !== "Escape" || !d) return;
      setDrag(null);
      if (d.moved) onMoveClip({ ...said(d), start: d.from.start, length: d.from.length });
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  function clipKey(e: React.KeyboardEvent, track: string, c: TimelineClip) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const at = dragClip(c, e.shiftKey ? "stretch" : "move", e.key === "ArrowLeft" ? -1 : 1);
      if (selected !== c.id) onSelectClip(c.id);
      if (at.start === c.start && at.length === c.length) return;
      const move = { id: c.id, track, ...at, copy: false };
      onGestureStart();
      onMoveClip(move);
      onMoveClipCommit?.(move);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (onOpenClip) onOpenClip(c.id);
      else onSelectClip(c.id);
    } else if (e.key === " ") {
      e.preventDefault();
      onSelectClip(selected === c.id ? null : c.id);
    } else if ((e.key === "Delete" || e.key === "Backspace") && onDeleteClip) {
      e.preventDefault();
      onDeleteClip(c.id);
    } else if (e.key === "Escape") {
      onSelectClip(null);
    }
  }

  // ---- the ruler: where playback starts
  function rulerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!onSeek || (e.pointerType === "mouse" && e.button !== 0)) return;
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(barAt(e.clientX - r.left, barWidth, bars));
  }
  function rulerKey(e: React.KeyboardEvent) {
    if (!onSeek) return;
    const at = startBar ?? 0;
    const to =
      e.key === "ArrowLeft" || e.key === "ArrowDown" ? at - 1 :
      e.key === "ArrowRight" || e.key === "ArrowUp" ? at + 1 :
      e.key === "PageDown" ? at - 4 :
      e.key === "PageUp" ? at + 4 :
      e.key === "Home" ? 0 :
      e.key === "End" ? Math.max(0, length - 1) :
      null;
    if (to === null) return;
    e.preventDefault();
    onSeek(Math.min(bars - 1, Math.max(0, to)));
  }

  const head = usePlayhead(playhead, barWidth);
  const allClips = tracks.flatMap((t) => t.clips);
  const tabTo = allClips.some((c) => c.id === selected) ? selected : allClips[0]?.id;

  return (
    <div {...rootProps} data-slot="timeline" role="group" aria-label={label} className={className} data-dragging={drag ? "" : undefined} data-heads={heads ? undefined : "off"}>
      {heads && (
        <div data-slot="timeline-heads">
          <div data-slot="timeline-corner" style={{ height: ruler }}>
            {length} {length === 1 ? "bar" : "bars"}
          </div>
          {tracks.map((t) => (
            <div key={t.id} data-slot="timeline-head" data-active={activeTrack === t.id ? "" : undefined} data-dim={t.dim ? "" : undefined} style={{ height: LANE, ...tone(t) }}>
              {renderHead ? (
                renderHead(t, tracks.indexOf(t))
              ) : onSelectTrack ? (
                <button type="button" data-slot="timeline-track-name" aria-pressed={activeTrack === t.id} onClick={() => onSelectTrack(t.id)}>
                  {t.name}
                </button>
              ) : (
                <span data-slot="timeline-track-name">{t.name}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div data-slot="timeline-scroll">
        <div data-slot="timeline-canvas" style={{ width, height, "--lofi-bar": `${barWidth}px`, "--lofi-ruler": `${ruler}px` } as React.CSSProperties}>
          <div
            data-slot="timeline-ruler"
            data-sections={spans.length ? "" : undefined}
            style={{ height: ruler }}
            onPointerDown={rulerDown}
            role={onSeek ? "slider" : undefined}
            tabIndex={onSeek ? 0 : undefined}
            aria-label={onSeek ? "start position" : undefined}
            aria-valuemin={onSeek ? 1 : undefined}
            aria-valuemax={onSeek ? bars : undefined}
            aria-valuenow={onSeek ? (startBar ?? 0) + 1 : undefined}
            aria-valuetext={onSeek ? `bar ${(startBar ?? 0) + 1}` : undefined}
            onKeyDown={rulerKey}
          >
            {spans.map((s) => (
              <span key={`${s.start}-${s.name}`} data-slot="timeline-section" style={{ left: s.start * barWidth, width: (s.end - s.start) * barWidth }}>
                {s.name}
              </span>
            ))}
            {marks.map((m) =>
              m.long ? (
                <span key={m.bar} data-slot="timeline-tick" data-long="" style={{ left: m.bar * barWidth }}>
                  {m.label}
                </span>
              ) : null,
            )}
            {startBar != null && <span data-slot="timeline-start" aria-hidden="true" style={{ left: startBar * barWidth }} />}
          </div>

          {tracks.map((t, ti) => (
            <div
              key={t.id}
              data-slot="timeline-lane"
              data-active={activeTrack === t.id ? "" : undefined}
              data-dim={t.dim ? "" : undefined}
              data-placing={onPlace ? "" : undefined}
              style={{ top: ruler + ti * LANE, height: LANE }}
              aria-hidden="true"
              onClick={(e) => {
                if (!onPlace) return;
                const r = e.currentTarget.getBoundingClientRect();
                onPlace(t.id, barAt(e.clientX - r.left, barWidth, bars));
              }}
            />
          ))}

          {tracks.map((t, ti) =>
            t.clips.map((c) => {
              const dragging = drag?.id === c.id;
              const v = dragging ? drag.at : c;
              const copy = dragging && drag.copy;
              // 2 px clear of the lane above and of the hairline under it
              const style = { top: ruler + ti * LANE + 2, height: LANE - 5, ...tone(t) };
              const name = heads ? c.label : [c.label, t.name].filter(Boolean).join(" · ");
              const body = (at: { start: number; length: number }, extra: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => (
                <div {...extra} style={{ ...style, left: at.start * barWidth, width: Math.max(3, at.length * barWidth + 1) }}>
                  {c.notes?.length ? <ClipNotes notes={c.notes} beats={at.length * beatsPerBar} loop={c.loop ? c.loop * beatsPerBar : undefined} /> : null}
                  {name && <span data-slot="timeline-clip-label">{name}</span>}
                  {renderClip?.(c, t)}
                  {/* a clip's length is changed only where the app takes the change */}
                  {extra.role && onMoveClipCommit ? (
                    <span
                      data-slot="timeline-clip-handle"
                      aria-hidden="true"
                      onPointerDown={(e) => clipDown(e, t.id, c, "stretch")}
                      onPointerMove={clipMove}
                      onPointerUp={clipUp}
                    />
                  ) : null}
                </div>
              );
              return (
                <Fragment key={c.id}>
                  {/* a copy being dragged leaves the clip where it is */}
                  {copy && drag.moved ? body(c, { "data-slot": "timeline-clip", "data-origin": "", "aria-hidden": true }) : null}
                  {body(v, {
                    "data-slot": "timeline-clip",
                    "data-id": c.id,
                    "data-selected": selected === c.id ? "" : undefined,
                    "data-dragging": dragging ? "" : undefined,
                    "data-copy": copy ? "" : undefined,
                    "data-dim": t.dim ? "" : undefined,
                    role: "button",
                    tabIndex: tabTo === c.id ? 0 : -1,
                    "aria-pressed": selected === c.id,
                    "aria-label": clipLabel ? clipLabel(c, t, v) : `${t.name}${c.label ? `, ${c.label}` : ""}, bar ${v.start + 1}, ${v.length} ${v.length === 1 ? "bar" : "bars"}`,
                    title: "drag: move · right edge: length · ctrl drag: copy · double click: open",
                    onPointerDown: (e: React.PointerEvent<HTMLElement>) => clipDown(e, t.id, c, "move"),
                    onPointerMove: clipMove,
                    onPointerUp: clipUp,
                    onPointerCancel: () => setDrag(null),
                    onDoubleClick: () => onOpenClip?.(c.id),
                    onKeyDown: (e: React.KeyboardEvent) => clipKey(e, t.id, c),
                  })}
                </Fragment>
              );
            }),
          )}

          {fades && fades.end > 0 && (fades.in > 0 || fades.out > 0) && (
            <svg data-slot="timeline-fades" width={fades.end * barWidth} height={height - ruler} style={{ top: ruler }} aria-hidden="true">
              {fades.in > 0 && <polygon points={`0,0 0,${height - ruler} ${fades.in * barWidth},0`} />}
              {fades.out > 0 && <polygon points={`${fades.end * barWidth},0 ${fades.end * barWidth},${height - ruler} ${(fades.end - fades.out) * barWidth},0`} />}
            </svg>
          )}
          {drag && drag.moved && tracks.some((t) => t.id === drag.track) && (
            // where the clip is going, beside it
            <span
              data-slot="timeline-readout"
              className="readout"
              aria-hidden="true"
              style={{ left: drag.at.start * barWidth, top: ruler + tracks.findIndex((t) => t.id === drag.track) * LANE - 14 }}
            >
              {drag.mode === "move" ? `bar ${+(drag.at.start + 1).toFixed(2)}${drag.copy ? " · copy" : ""}` : `${+drag.at.length.toFixed(2)} bars`}
            </span>
          )}
          {head.shown && <span data-slot="playhead" ref={head.ref} aria-hidden="true" style={head.style} />}
        </div>
      </div>
    </div>
  );
}

/** A clip's notes: the sheet stands each as a tick of ink along the clip's foot, as long as it lasts. */
function ClipNotes({ notes, beats, loop }: { notes: readonly DrawnNote[]; beats: number; loop?: number }) {
  const { lo, hi } = previewRange(notes);
  const rects = previewRects(notes, beats, loop);
  return (
    <svg data-slot="timeline-clip-notes" viewBox={`0 0 ${beats} ${hi - lo + 1}`} preserveAspectRatio="none" aria-hidden="true">
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} opacity={r.opacity} />
      ))}
    </svg>
  );
}
