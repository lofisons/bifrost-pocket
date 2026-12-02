// lofisounds' piano roll: pitch up the side, time across, notes in the
// thing's own colour (`--tone`), their strength as how much of it shows and
// as a bar in the velocity lane under them. Rows outside the key are shaded;
// the other tracks' notes are faint ghosts; the playhead runs across.
//
// Gestures: a touch that stays put on empty space writes (a finger that
// travels is scrolling, and writes nothing); drag a note to move it, its
// right edge to stretch it; a touch picks it; a double click removes it;
// drag a bar in the velocity lane to set the note's strength; Escape
// cancels a drag. The wheel scrolls, shift-wheel goes sideways, ctrl-wheel
// and a pinch zoom time.
//
// Controlled: times are in steps (a sixteenth, 4 to a beat); the roll calls
// back with what was done and draws what it is given.
import { useEffect, useReducer, useRef, useState } from "react";
import { barBeat, isRoot, pitchName, rollAt, rollNote, rollSizes, rollStep, zoomBy } from "../core/geometry";

export type RollNote = { pitch: number; start: number; length: number; velocity: number };

export type PianoRollProps<N extends RollNote = RollNote> = {
  /** The pitches shown, top to bottom. */
  rows: number[];
  /** Whether a row is in the key (rows outside it are shaded); the key's root as a pitch class. */
  inKey?: (pitch: number) => boolean;
  root?: number;
  steps: number;
  /** Steps to a beat and beats to a bar, for the grid's lines. */
  stepsPerBeat?: number;
  beatsPerBar?: number;
  notes: N[];
  /** Other tracks' notes, faint, not touchable. */
  ghosts?: RollNote[];
  isPicked?: (note: N) => boolean;
  /** The playhead, in steps; negative hides it. */
  playhead?: number;
  /** A lane under the notes with each one's strength. */
  velocityLane?: boolean;
  /** Where the view opens, as a pitch to centre (the notes written, by default). */
  home?: number;
  label?: string;
  /** A touch on empty space that stayed put: write at this row's pitch and step. */
  onWrite?: (pitch: number, step: number) => void;
  /** A touch on a note that did not move it. */
  onPick?: (note: N) => void;
  /** While a note is dragged to another pitch: to hear it. */
  onAudition?: (pitch: number) => void;
  /** A drag let go: where the note went. */
  onMove?: (note: N, to: { start: number; length: number; pitch: number }) => void;
  onRemove?: (note: N) => void;
  /** A velocity bar let go. */
  onVelocity?: (note: N, velocity: number) => void;
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
  style?: React.CSSProperties;
};

const TAP_SLOP = 8;
const LANE = 36;
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
type Drag<N> = { note: N; x0: number; y0: number; mode: "move" | "stretch" | "velocity"; start: number; length: number; pitch: number; velocity: number; moved: boolean };

export function PianoRoll<N extends RollNote>({
  rows,
  inKey = () => true,
  root = 0,
  steps,
  stepsPerBeat = 4,
  beatsPerBar = 4,
  notes,
  ghosts = [],
  isPicked = () => false,
  playhead = -1,
  velocityLane = false,
  home,
  label = "notes",
  onWrite,
  onPick,
  onAudition,
  onMove,
  onRemove,
  onVelocity,
  rootProps,
  className,
  style,
}: PianoRollProps<N>) {
  const size = rollSizes(coarse);
  const ROW = size.row;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [zoom, setZoom] = useState(1);
  const stepW = rollStep(width, size.names, steps, size.minStep, zoom);
  const rowOf = (pitch: number) => rows.indexOf(pitch);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    // open on what is written, in the middle of the view; else on `home`
    const written = notes.map((n) => rowOf(n.pitch)).filter((r) => r >= 0);
    let mid = -1;
    if (written.length) mid = (Math.min(...written) + Math.max(...written) + 1) / 2;
    else if (home != null) mid = rows.findIndex((p) => p <= home) + 0.5;
    if (mid >= 0) el.scrollTop = Math.max(0, mid * ROW - el.clientHeight / 2);
    // ctrl-wheel (and a trackpad's pinch, which arrives as one) zooms time on the pointer
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left + el.scrollLeft - size.names;
      setZoom((z) => {
        const next = zoomBy(z, e.deltaY);
        el.scrollLeft += x * (next / z - 1);
        return next;
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- a pinch with two fingers zooms
  const fingers = useRef(new Map<number, number>());
  const pinch = useRef(0);
  const pinchMove = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return false;
    fingers.current.set(e.pointerId, e.clientX);
    if (fingers.current.size !== 2) return false;
    const [a, b] = [...fingers.current.values()];
    const d = Math.abs(a - b);
    if (pinch.current > 0 && d > 0) setZoom((z) => zoomBy(z, -300 * Math.log(d / pinch.current)));
    pinch.current = d;
    tap.current = null;
    return true;
  };

  // ---- writing: only a touch that stays put
  const tap = useRef<{ id: number; x: number; y: number; left: number; top: number; step: number; row: number } | null>(null);
  function gridDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") fingers.current.set(e.pointerId, e.clientX);
    if (e.target !== e.currentTarget || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = box.current!;
    const r = e.currentTarget.getBoundingClientRect();
    const { step, row } = rollAt(e.clientX - r.left, e.clientY - r.top, stepW, ROW, steps, rows.length);
    tap.current = fingers.current.size > 1 ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, step, row };
  }
  function gridMove(e: React.PointerEvent<HTMLDivElement>) {
    if (pinchMove(e)) return;
    const tp = tap.current;
    if (tp && e.pointerId === tp.id && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > TAP_SLOP) tap.current = null;
  }
  function gridUp(e: React.PointerEvent<HTMLDivElement>) {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size < 2) pinch.current = 0;
    const held = tap.current;
    tap.current = null;
    if (!held || e.pointerId !== held.id) return;
    if (Math.hypot(e.clientX - held.x, e.clientY - held.y) > TAP_SLOP) return;
    const el = box.current!;
    if (Math.abs(el.scrollLeft - held.left) > 2 || Math.abs(el.scrollTop - held.top) > 2) return;
    onWrite?.(rows[held.row], held.step);
  }
  const lose = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    pinch.current = 0;
    tap.current = null;
  };

  // ---- moving, stretching, and a note's strength
  const dragRef = useRef<Drag<N> | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const drag = dragRef.current;
  const setDrag = (d: Drag<N> | null) => {
    dragRef.current = d;
    redraw();
  };
  function noteDown(e: React.PointerEvent<HTMLElement>, n: N, lane = false) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const mode = lane ? "velocity" : e.clientX > r.right - size.grab && r.width > size.grab * 1.5 ? "stretch" : "move";
    setDrag({ note: n, x0: e.clientX, y0: e.clientY, mode, start: n.start, length: n.length, pitch: n.pitch, velocity: n.velocity, moved: false });
  }
  function noteMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    if (d.mode === "velocity") {
      const v = Math.min(1, Math.max(0.01, d.note.velocity - (e.clientY - d.y0) / LANE));
      if (v !== d.velocity) {
        d.velocity = v;
        d.moved = true;
        redraw();
      }
      return;
    }
    const dx = Math.round((e.clientX - d.x0) / stepW);
    let changed = false;
    if (d.mode === "stretch") {
      const length = Math.max(1, Math.min(steps - d.note.start, d.note.length + dx));
      changed = length !== d.length;
      d.length = length;
    } else {
      const dy = Math.round((e.clientY - d.y0) / ROW);
      const start = Math.max(0, Math.min(steps - d.note.length, d.note.start + dx));
      const pitch = rows[Math.max(0, Math.min(rows.length - 1, rowOf(d.note.pitch) + dy))];
      if (pitch !== d.pitch) onAudition?.(pitch);
      changed = start !== d.start || pitch !== d.pitch;
      d.start = start;
      d.pitch = pitch;
    }
    if (changed) {
      d.moved = true;
      redraw();
    }
  }
  function noteUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (!d.moved) return void onPick?.(d.note);
    if (d.mode === "velocity") onVelocity?.(d.note, d.velocity);
    else onMove?.(d.note, { start: d.start, length: d.length, pitch: d.pitch });
  }
  // Escape lets a drag go where it started: nothing moves
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      dragRef.current = null;
      redraw();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [dragging]);
  const shown = (n: N) => (drag && drag.note === n ? { ...n, start: drag.start, length: drag.length, pitch: drag.pitch, velocity: drag.velocity } : n);

  const beat = stepW * stepsPerBeat;
  const bar = beat * beatsPerBar;
  const height = rows.length * ROW;
  return (
    <div {...rootProps} className={className ? `lofi-roll ${className}` : "lofi-roll"} style={style}>
      <div
        className="lofi-roll-scroll"
        ref={box}
        onScroll={() => {
          tap.current = null;
          // the velocity lane follows the notes sideways
          if (velocityLane) redraw();
        }}
        onWheel={(e) => {
          // shift-wheel goes sideways where the system does not already
          if (e.shiftKey && !e.deltaX && !e.ctrlKey) box.current!.scrollLeft += e.deltaY;
        }}
      >
        <div className="lofi-roll-sheet" style={{ height, width: size.names + steps * stepW, "--names": `${size.names}px` } as React.CSSProperties}>
          <div className="lofi-roll-names" aria-hidden="true">
            {rows.map((p) => (
              <span key={p} data-root={inKey(p) && isRoot(p, root) ? "" : undefined} data-out={inKey(p) ? undefined : ""} style={{ height: ROW }}>
                {pitchName(p)}
              </span>
            ))}
          </div>
          <div
            className="lofi-roll-grid"
            data-slot="roll-grid"
            role="application"
            aria-label={label}
            style={{ backgroundSize: `${stepW}px ${ROW}px, ${beat}px 100%, ${bar}px 100%` }}
            onPointerDown={gridDown}
            onPointerMove={gridMove}
            onPointerUp={gridUp}
            onPointerCancel={lose}
            onPointerLeave={lose}
          >
            {rows.map((p, i) => (inKey(p) ? null : <span key={p} className="out" aria-hidden="true" style={{ top: i * ROW, height: ROW }} />))}
            {ghosts.map((g, i) => {
              const r = rowOf(g.pitch);
              if (r < 0) return null;
              const b = rollNote(g.start, g.length, r, g.velocity, stepW, ROW);
              return <span key={`g${i}`} className="ghost" aria-hidden="true" style={{ left: b.left, width: b.width, top: b.top, height: b.height }} />;
            })}
            {notes.map((n, i) => {
              const v = shown(n);
              const r = rowOf(v.pitch);
              if (r < 0) return null;
              const b = rollNote(v.start, v.length, r, v.velocity, stepW, ROW);
              return (
                <div
                  key={i}
                  data-slot="roll-note"
                  data-picked={drag?.note === n || isPicked(n) ? "" : undefined}
                  role="button"
                  tabIndex={-1}
                  aria-label={`${pitchName(v.pitch)} at step ${Math.round(v.start) + 1}`}
                  style={{ left: b.left, width: b.width, top: b.top, height: b.height, "--strength": b.strength } as React.CSSProperties}
                  onPointerDown={(e) => noteDown(e, n)}
                  onPointerMove={noteMove}
                  onPointerUp={noteUp}
                  onPointerCancel={() => setDrag(null)}
                  onDoubleClick={() => onRemove?.(n)}
                />
              );
            })}
            {drag && drag.moved && drag.mode !== "velocity" && rowOf(drag.pitch) >= 0 && (
              // where the note is going, beside it
              <span className="readout" aria-hidden="true" style={{ left: (drag.mode === "stretch" ? drag.start + drag.length : drag.start) * stepW, top: rowOf(drag.pitch) * ROW - 16 }}>
                {drag.mode === "stretch" ? `${+(drag.length / stepsPerBeat).toFixed(2)} ${drag.length === stepsPerBeat ? "beat" : "beats"}` : `${pitchName(drag.pitch)} · ${barBeat(drag.start, stepsPerBeat, beatsPerBar)}`}
              </span>
            )}
            {playhead >= 0 && <span className="head" aria-hidden="true" style={{ transform: `translateX(${playhead * stepW}px)` }} />}
          </div>
        </div>
      </div>
      {velocityLane && (
        <div className="lofi-roll-lane" role="group" aria-label="velocity" style={{ height: LANE, "--names": `${size.names}px` } as React.CSSProperties}>
          <div className="lofi-roll-lane-bars" style={{ width: steps * stepW, transform: `translateX(${-(box.current?.scrollLeft ?? 0)}px)` }}>
            {notes.map((n, i) => {
              const v = shown(n);
              return (
                <span
                  key={i}
                  data-slot="roll-velocity"
                  data-picked={isPicked(n) ? "" : undefined}
                  role="slider"
                  aria-label={`${pitchName(n.pitch)} at step ${Math.round(n.start) + 1}: strength`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(v.velocity * 100)}
                  style={{ left: v.start * stepW, height: `${v.velocity * 100}%` }}
                  onPointerDown={(e) => noteDown(e, n, true)}
                  onPointerMove={noteMove}
                  onPointerUp={noteUp}
                  onPointerCancel={() => setDrag(null)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
