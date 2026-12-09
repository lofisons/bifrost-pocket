// lofisounds' piano roll: pitch up the side and time across. The side is
// drawn as a piano (black keys solid ink, each natural named, each C with its
// octave); rows outside the key shaded, a hairline under each row (stronger
// under each C), a hairline on each beat and a line of ink on each bar; the
// notes as straight rectangles in the track's own colour (`--tone`) as strong
// as their velocity, outlined in 1 px of ink, the picked one and the one
// that sounds solid ink; the playhead vermilion with its mark at the top.
// Optional around it: a ruler of bar numbers (`ruler`), a lane of velocities
// as stems with square heads (`velocities`) and a dashed marquee (`marquee`).
//
// Touch empty grid to write a note (a touch that travels is scrolling, and
// writes nothing); drag a note to move it, its right edge to stretch it;
// touch a note to pick it; double click it, or Delete, to remove it. The
// keyboard: Tab to the grid, Enter writes a note; on a note the arrows move
// it (up and down a semitone, shift an octave), shift with left and right
// stretches it, Delete removes it, Escape lets it go.
//
// Controlled: `notes` in, `onNotesChange` while a gesture goes on (to hear
// it), `onNotesCommit` once when it ends (one step of undo).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  C_MAJOR,
  dragNote,
  fitWidth,
  gridLines,
  middleRow,
  noteName,
  pitchAt,
  pitchRows,
  placeNote,
  rowOf,
  type DrawnNote,
  type PlayheadSource,
  type RollNote,
  type Scale,
} from "../core/grid";

export type PianoRollProps = {
  notes: readonly RollNote[];
  /** The lowest and highest pitch with a row (MIDI). */
  low?: number;
  high?: number;
  bars?: number;
  beatsPerBar?: number;
  /** The snap, in beats: 0.25 is a sixteenth in 4/4; 0 is none. */
  grid?: number;
  /** The key: rows outside it are shaded, its root named in ink. C major (the black keys shaded) without one. */
  scale?: Scale;
  /** Where playback is, in beats: a number (drawn by React), or a source the part paints from without React. */
  playhead?: number | PlayheadSource | null;
  /** Other tracks' notes, drawn faint behind these. */
  ghosts?: readonly DrawnNote[];
  /** The note picked (its id). Kept inside when not given. */
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** How long a new note is, in beats; without it, the length last stretched to (a grid step at first). */
  noteLength?: number;
  /** A new note's velocity (0..1). */
  velocity?: number;
  /** The accessible name of the grid. */
  label?: string;
  /** Pixels a beat; without it the bars fill the width, a step never under a finger's width. */
  beatWidth?: number;
  disabled?: boolean;
  /** A ruler of bar numbers along the top. */
  ruler?: boolean;
  /** A lane under the notes with each note's velocity as a stem with a square head; drag a head, or the arrows on it, to set it. */
  velocities?: boolean;
  /** A marquee drawn over the notes (dashed, a faint fill): the span of beats and the pitches it covers. Drawing only: the tool that makes it is the app's. */
  marquee?: RollMarquee | null;
  /** An id for a note written here. */
  newId?: () => string;
  /** A pitch to sound briefly: a note written, picked, or dragged to another row. */
  onAudition?: (pitch: number) => void;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onNotesChange?: (notes: RollNote[]) => void;
  onNotesCommit: (notes: RollNote[]) => void;
  className?: string;
};

export type RollMarquee = { start: number; length: number; low: number; high: number };

// a finger needs taller rows, wider steps and a bigger edge to grab than a mouse does
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const ROW = coarse ? 26 : 18;
const MIN_STEP = coarse ? 15 : 10; // px a sixteenth, at least
const GRAB = coarse ? 16 : 7;
const NAMES = 52;
const RULER = 20;
// the velocity lane, and the room over the tallest stem
const VEL = coarse ? 72 : 56;
const VEL_TOP = 6;
const BLACK = [1, 3, 6, 8, 10];
const isBlack = (pitch: number) => BLACK.includes(((pitch % 12) + 12) % 12);
// a key's name without its octave
const letter = (name: string) => name.replace(/-?\d+$/, "");
// a touch that travels further than this is scrolling, not writing
const TAP_SLOP = 8;

let made = 0;
const makeId = () => `n${Date.now().toString(36)}${(made++).toString(36)}`;

type Drag = { id: string; from: RollNote; x0: number; y0: number; mode: "move" | "stretch"; at: { start: number; length: number; pitch: number }; moved: boolean };
type VelDrag = { id: string; from: number; v: number; bottom: number; moved: boolean };
type Tap = { id: number; x: number; y: number; left: number; top: number; beat: number; row: number };

export function PianoRoll({
  notes,
  low = 48,
  high = 84,
  bars = 1,
  beatsPerBar = 4,
  grid = 0.25,
  scale = C_MAJOR,
  playhead,
  ghosts,
  selected: selectedProp,
  onSelect,
  noteLength,
  velocity = 0.8,
  label = "notes",
  beatWidth,
  disabled = false,
  ruler = false,
  velocities = false,
  marquee,
  newId = makeId,
  onAudition = () => {},
  onGestureStart = () => {},
  onNotesChange = () => {},
  onNotesCommit,
  className,
}: PianoRollProps) {
  const total = bars * beatsPerBar;
  const rows = useMemo(() => pitchRows(low, high, scale), [low, high, scale]);
  const lines = useMemo(() => gridLines(bars, beatsPerBar, grid), [bars, beatsPerBar, grid]);
  const lim = { total, grid, low, high };

  const box = useRef<HTMLDivElement>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const beatW = beatWidth ?? fitWidth(width - NAMES, total, MIN_STEP * 4);
  const sheetW = Math.round(total * beatW);
  // every edge on a whole pixel: the grid is exact
  const px = (beats: number) => Math.round(beats * beatW);
  const sheetH = rows.length * ROW;

  // the latest notes, for handlers that outlive a render
  const latest = useRef(notes);
  latest.current = notes;

  const [ownPick, setOwnPick] = useState<string | null>(null);
  const picked = selectedProp !== undefined ? selectedProp : ownPick;
  const pick = (id: string | null) => {
    setOwnPick(id);
    onSelect?.(id);
  };

  const lastLength = useRef<number>(grid || 1);
  const newLength = noteLength ?? lastLength.current;

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    // open on what is written, in the middle of the view
    el.scrollTop = Math.max(0, middleRow(notes, low, high) * ROW - el.clientHeight / 2);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- one gesture: a start, changes, one commit
  const started = useRef(false);
  const change = (next: RollNote[]) => {
    if (!started.current) {
      started.current = true;
      onGestureStart();
    }
    onNotesChange(next);
  };
  const commit = (next: RollNote[]) => {
    if (!started.current) onGestureStart();
    started.current = false;
    onNotesCommit(next);
  };
  const replace = (id: string, at: Partial<RollNote>) => latest.current.map((n) => (n.id === id ? { ...n, ...at } : n));

  // ---- writing a note: only a touch that stays put
  const tap = useRef<Tap | null>(null);
  const where = (e: { clientX: number; clientY: number }) => {
    const r = gridEl.current!.getBoundingClientRect();
    return { beat: Math.max(0, (e.clientX - r.left) / beatW), row: Math.max(0, (e.clientY - r.top) / ROW) };
  };
  function gridDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    if ((e.target as Element).closest('[data-slot="piano-roll-note"]')) return;
    const { beat, row } = where(e);
    tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: box.current!.scrollLeft, top: box.current!.scrollTop, beat, row };
  }
  function gridMove(e: React.PointerEvent<HTMLDivElement>) {
    const t = tap.current;
    if (t && e.pointerId === t.id && Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP_SLOP) tap.current = null;
  }
  function gridUp(e: React.PointerEvent<HTMLDivElement>) {
    const t = tap.current;
    tap.current = null;
    if (!t || e.pointerId !== t.id || Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP_SLOP) return;
    const el = box.current!;
    if (Math.abs(el.scrollLeft - t.left) > 2 || Math.abs(el.scrollTop - t.top) > 2) return;
    write(pitchAt(t.row, low, high), t.beat);
  }
  function write(pitch: number, beat: number) {
    if (beat >= total) return null;
    const at = placeNote(beat, newLength, lim);
    const n: RollNote = { id: newId(), pitch, start: at.start, length: at.length, velocity };
    onAudition(pitch);
    commit([...latest.current, n]);
    pick(n.id);
    return n;
  }

  // ---- moving and stretching a note
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  function noteDown(e: React.PointerEvent<HTMLDivElement>, n: RollNote) {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.stopPropagation();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is already gone */
    }
    const r = el.getBoundingClientRect();
    const mode = e.clientX > r.right - GRAB && r.width > GRAB * 1.5 ? "stretch" : "move";
    setDrag({ id: n.id, from: n, x0: e.clientX, y0: e.clientY, mode, at: { start: n.start, length: n.length, pitch: n.pitch }, moved: false });
  }
  function noteMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    const at = dragNote(d.from, d.mode, (e.clientX - d.x0) / beatW, -Math.round((e.clientY - d.y0) / ROW), lim);
    if (at.start === d.at.start && at.length === d.at.length && at.pitch === d.at.pitch) return;
    if (at.pitch !== d.at.pitch) onAudition(at.pitch);
    setDrag({ ...d, at, moved: true });
    change(replace(d.id, at));
  }
  function noteUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (!d.moved) {
      // a touch picks the note; a second touch lets it go
      const same = picked === d.id;
      pick(same ? null : d.id);
      if (!same) onAudition(d.from.pitch);
      return;
    }
    if (d.mode === "stretch") lastLength.current = d.at.length;
    commit(replace(d.id, d.at));
  }
  // Escape gives up a drag: the note goes back where it was
  useEffect(() => {
    if (!drag) return;
    const esc = (e: KeyboardEvent) => {
      const d = dragRef.current;
      if (e.key !== "Escape" || !d) return;
      setDrag(null);
      if (d.moved) {
        onNotesChange(replace(d.id, d.from));
        started.current = false;
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  function remove(id: string) {
    commit(latest.current.filter((n) => n.id !== id));
    if (picked === id) pick(null);
  }

  // ---- the keyboard: one key, one step of undo
  const focusOn = useRef<string | null>(null);
  useEffect(() => {
    if (!focusOn.current) return;
    const el = gridEl.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(focusOn.current)}"]`);
    focusOn.current = null;
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  function noteKey(e: React.KeyboardEvent<HTMLDivElement>, n: RollNote) {
    if (disabled) return;
    const step = grid || 1;
    let at: { start: number; length: number; pitch: number } | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const d = e.key === "ArrowLeft" ? -step : step;
      at = e.shiftKey ? dragNote(n, "stretch", d, 0, lim) : dragNote(n, "move", d, 0, lim);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      at = dragNote(n, "move", 0, (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 12 : 1), lim);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(n.id);
      gridEl.current?.focus();
      return;
    } else if (e.key === "Escape") {
      pick(null);
      gridEl.current?.focus();
      return;
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(n.id);
      onAudition(n.pitch);
      return;
    } else return;
    e.preventDefault();
    if (picked !== n.id) pick(n.id);
    if (at.start === n.start && at.length === n.length && at.pitch === n.pitch) return;
    if (at.pitch !== n.pitch) onAudition(at.pitch);
    if (e.shiftKey && at.length !== n.length) lastLength.current = at.length;
    commit(replace(n.id, at));
    focusOn.current = n.id;
  }
  function gridKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || e.target !== e.currentTarget) return;
    const sorted = [...latest.current].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
    if (e.key === "Enter" || e.key === " ") {
      // a note after the one picked, on its row; else at the start, on the root nearest the middle
      e.preventDefault();
      const from = latest.current.find((n) => n.id === picked);
      const mid = pitchAt(rows.length / 2, low, high);
      const home = rows.filter((r) => r.root).sort((a, b) => Math.abs(a.pitch - mid) - Math.abs(b.pitch - mid))[0]?.pitch ?? mid;
      const n = write(from ? from.pitch : home, from ? from.start + from.length : 0);
      if (n) focusOn.current = n.id;
    } else if ((e.key === "ArrowRight" || e.key === "ArrowDown") && sorted.length) {
      e.preventDefault();
      const n = latest.current.find((x) => x.id === picked) ?? sorted[0];
      pick(n.id);
      focusOn.current = n.id;
    }
  }

  // ---- the velocity lane: a head dragged up and down, one step of undo
  const [vel, setVelState] = useState<VelDrag | null>(null);
  const velRef = useRef<VelDrag | null>(null);
  const setVel = (d: VelDrag | null) => {
    velRef.current = d;
    setVelState(d);
  };
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  function stemDown(e: React.PointerEvent<HTMLSpanElement>, n: RollNote) {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is already gone */
    }
    setVel({ id: n.id, from: n.velocity, v: n.velocity, bottom: el.getBoundingClientRect().bottom, moved: false });
  }
  function stemMove(e: React.PointerEvent<HTMLSpanElement>) {
    const d = velRef.current;
    if (!d) return;
    const v = Math.round(clamp01((d.bottom - e.clientY) / (VEL - VEL_TOP)) * 100) / 100;
    if (v === d.v) return;
    setVel({ ...d, v, moved: true });
    change(replace(d.id, { velocity: v }));
  }
  function stemUp() {
    const d = velRef.current;
    if (!d) return;
    setVel(null);
    if (d.moved) commit(replace(d.id, { velocity: d.v }));
    else if (picked !== d.id) pick(d.id);
  }
  // Escape gives up a drag: the velocity goes back where it was
  useEffect(() => {
    if (!vel) return;
    const esc = (e: KeyboardEvent) => {
      const d = velRef.current;
      if (e.key !== "Escape" || !d) return;
      setVel(null);
      if (d.moved) {
        onNotesChange(replace(d.id, { velocity: d.from }));
        started.current = false;
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vel !== null]);
  function stemKey(e: React.KeyboardEvent<HTMLSpanElement>, n: RollNote) {
    if (disabled) return;
    const step = e.shiftKey ? 0.1 : 0.01;
    let v: number;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") v = n.velocity + step;
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") v = n.velocity - step;
    else if (e.key === "Home") v = 0;
    else if (e.key === "End") v = 1;
    else return;
    e.preventDefault();
    v = Math.round(clamp01(v) * 100) / 100;
    if (v !== n.velocity) commit(replace(n.id, { velocity: v }));
  }

  const head = usePlayhead(playhead, beatW);

  // ---- the note that sounds (the one the playhead is on) is printed in ink
  const at = typeof playhead === "number" && Number.isFinite(playhead) ? playhead : null;
  const sounds = (n: { start: number; length: number }) => at !== null && at >= n.start && at < n.start + n.length;
  const source = playhead != null && typeof playhead === "object" ? playhead : null;
  useEffect(() => {
    if (!source) return;
    const grid = gridEl.current;
    const paint = () => {
      const now = source.getSnapshot();
      const on = new Set<string>();
      if (now != null && Number.isFinite(now)) for (const n of latest.current) if (now >= n.start && now < n.start + n.length) on.add(n.id);
      grid?.querySelectorAll<HTMLElement>('[data-slot="piano-roll-note"]').forEach((el) => el.toggleAttribute("data-sounding", on.has(el.dataset.id ?? "")));
    };
    paint();
    const off = source.subscribe(paint);
    return () => {
      off();
      grid?.querySelectorAll<HTMLElement>('[data-slot="piano-roll-note"][data-sounding]').forEach((el) => el.removeAttribute("data-sounding"));
    };
  }, [source, notes]);

  const shown = (n: RollNote) => (drag && drag.id === n.id ? { ...n, ...drag.at } : vel && vel.id === n.id ? { ...n, velocity: vel.v } : n);
  const fullW = NAMES + sheetW;
  const tabTo = notes.some((n) => n.id === picked) ? picked : null;

  return (
    <div
      ref={box}
      data-slot="piano-roll"
      data-disabled={disabled ? "" : undefined}
      data-dragging={drag ? "" : undefined}
      className={className}
      onScroll={() => (tap.current = null)}
    >
      {ruler && (
        <div data-slot="piano-roll-ruler" aria-hidden="true" style={{ width: fullW, height: RULER, "--lofi-names": `${NAMES}px` } as React.CSSProperties}>
          <span data-slot="piano-roll-corner" />
          <div data-slot="piano-roll-bars" style={{ width: sheetW }}>
            {Array.from({ length: bars }, (_, b) => (
              <span key={b} data-slot="piano-roll-bar" style={{ left: px(b * beatsPerBar) }}>
                {b + 1}
              </span>
            ))}
          </div>
        </div>
      )}
      <div data-slot="piano-roll-sheet" style={{ width: fullW, height: sheetH, "--lofi-names": `${NAMES}px`, "--lofi-row": `${ROW}px` } as React.CSSProperties}>
        <div data-slot="piano-roll-names" aria-hidden="true">
          {rows.map((r) => (
            <span
              key={r.pitch}
              data-slot="piano-roll-name"
              data-c={r.c ? "" : undefined}
              data-root={r.root ? "" : undefined}
              data-in-key={r.inKey ? "" : undefined}
              data-black={isBlack(r.pitch) ? "" : undefined}
              data-step={r.pitch % 12 === 0 || r.pitch % 12 === 5 ? "" : undefined}
            >
              {r.c ? r.name : r.inKey || !isBlack(r.pitch) ? letter(r.name) : ""}
            </span>
          ))}
        </div>
        <div
          ref={gridEl}
          data-slot="piano-roll-grid"
          role="group"
          aria-roledescription="piano roll"
          aria-label={label}
          aria-description="enter writes a note; arrows move the note in focus, shift with left and right stretches it, delete removes it"
          tabIndex={disabled ? -1 : 0}
          style={{ width: sheetW }}
          onPointerDown={gridDown}
          onPointerMove={gridMove}
          onPointerUp={gridUp}
          onPointerCancel={() => (tap.current = null)}
          onPointerLeave={() => (tap.current = null)}
          onKeyDown={gridKey}
        >
          <svg data-slot="piano-roll-lines" width={sheetW} height={sheetH} aria-hidden="true">
            {rows.map((r, i) => (!r.inKey ? <rect key={`s${r.pitch}`} className="shade" x={0} y={i * ROW} width={sheetW} height={ROW} /> : null))}
            {rows.map((r, i) => (
              <line key={`r${r.pitch}`} className="row" data-c={r.c ? "" : undefined} x1={0} x2={sheetW} y1={(i + 1) * ROW - 0.5} y2={(i + 1) * ROW - 0.5} />
            ))}
            {lines.map((l) => (
              <line key={l.beat} className={l.kind} x1={px(l.beat) + 0.5} x2={px(l.beat) + 0.5} y1={0} y2={sheetH} />
            ))}
            {ghosts?.map((g, i) =>
              g.pitch >= low && g.pitch <= high ? (
                <rect
                  key={`g${i}`}
                  data-slot="piano-roll-ghost"
                  x={px(g.start)}
                  y={rowOf(g.pitch, high) * ROW}
                  width={Math.max(2, px(g.start + g.length) - px(g.start) - 1)}
                  height={ROW - 1}
                />
              ) : null,
            )}
          </svg>
          {notes.map((n) => {
            const v = shown(n);
            if (v.pitch < low || v.pitch > high) return null;
            const dragging = drag?.id === n.id;
            return (
              <div
                key={n.id}
                data-slot="piano-roll-note"
                data-id={n.id}
                data-selected={picked === n.id ? "" : undefined}
                data-sounding={sounds(v) ? "" : undefined}
                data-dragging={dragging ? "" : undefined}
                data-mode={dragging ? drag.mode : undefined}
                role="button"
                tabIndex={!disabled && tabTo === n.id ? 0 : -1}
                aria-pressed={picked === n.id}
                aria-label={`${noteName(v.pitch)} at beat ${+(v.start + 1).toFixed(3)}, ${+v.length.toFixed(3)} beats, velocity ${Math.round(v.velocity * 100)}`}
                style={
                  {
                    left: px(v.start),
                    width: Math.max(4, px(v.start + v.length) - px(v.start) - 1),
                    top: rowOf(v.pitch, high) * ROW,
                    height: ROW - 1,
                    "--lofi-velocity": `${Math.round(45 + 55 * Math.min(1, Math.max(0, v.velocity)))}%`,
                  } as React.CSSProperties
                }
                onPointerDown={(e) => noteDown(e, n)}
                onPointerMove={noteMove}
                onPointerUp={noteUp}
                onPointerCancel={() => {
                  const d = dragRef.current;
                  setDrag(null);
                  if (d?.moved) commit(replace(d.id, d.at));
                }}
                onDoubleClick={() => !disabled && remove(n.id)}
                onKeyDown={(e) => noteKey(e, n)}
              />
            );
          })}
          {marquee && (
            <span
              data-slot="piano-roll-marquee"
              aria-hidden="true"
              style={{
                left: px(marquee.start),
                width: Math.max(0, px(marquee.start + marquee.length) - px(marquee.start)),
                top: rowOf(Math.min(high, Math.max(marquee.low, marquee.high)), high) * ROW,
                height: (Math.abs(marquee.high - marquee.low) + 1) * ROW,
              }}
            />
          )}
          {head.shown && <span data-slot="playhead" ref={head.ref} aria-hidden="true" style={head.style} />}
        </div>
      </div>
      {velocities && (
        <div data-slot="piano-roll-velocity" style={{ width: fullW, height: VEL, "--lofi-names": `${NAMES}px` } as React.CSSProperties}>
          <span data-slot="piano-roll-velocity-label" aria-hidden="true">
            vel
          </span>
          <div data-slot="piano-roll-velocity-lane" role="group" aria-label={`${label}: velocity`} style={{ width: sheetW }}>
            {notes.map((n) => {
              const v = shown(n);
              if (v.pitch < low || v.pitch > high) return null;
              const value = Math.min(1, Math.max(0, v.velocity));
              return (
                <span
                  key={n.id}
                  data-slot="piano-roll-stem"
                  data-selected={picked === n.id ? "" : undefined}
                  data-dragging={vel?.id === n.id ? "" : undefined}
                  role="slider"
                  tabIndex={!disabled && tabTo === n.id ? 0 : -1}
                  aria-label={`${noteName(v.pitch)} at beat ${+(v.start + 1).toFixed(3)}: velocity`}
                  aria-orientation="vertical"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(value * 100)}
                  aria-disabled={disabled || undefined}
                  style={{ left: px(v.start), height: Math.round(value * (VEL - VEL_TOP)) }}
                  onPointerDown={(e) => stemDown(e, n)}
                  onPointerMove={stemMove}
                  onPointerUp={stemUp}
                  onPointerCancel={() => {
                    const d = velRef.current;
                    setVel(null);
                    if (d?.moved) commit(replace(d.id, { velocity: d.v }));
                  }}
                  onKeyDown={(e) => stemKey(e, n)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The playhead: a number is drawn by React; a source is painted from
 * outside it, writing one transform when it moves (the `Level` pattern).
 * Shared with the timeline.
 */
export function usePlayhead(playhead: number | PlayheadSource | null | undefined, unit: number) {
  const ref = useRef<HTMLSpanElement>(null);
  const source = playhead != null && typeof playhead === "object" ? playhead : null;
  const unitRef = useRef(unit);
  unitRef.current = unit;
  const paint = useRef(() => {});
  useLayoutEffect(() => {
    if (!source) return;
    let last: string | null = null;
    paint.current = () => {
      const el = ref.current;
      if (!el) return;
      const at = source.getSnapshot();
      const t = at == null || !Number.isFinite(at) ? "" : `translateX(${Math.round(at * unitRef.current * 2) / 2}px)`;
      if (t === last) return;
      last = t;
      el.style.transform = t;
      el.style.visibility = t ? "" : "hidden";
    };
    paint.current();
    const off = source.subscribe(() => paint.current());
    return () => {
      off();
      paint.current = () => {};
    };
  }, [source]);
  // a new width draws it again where it is
  useLayoutEffect(() => paint.current(), [unit]);
  if (source) return { ref, shown: true, style: undefined };
  const n = typeof playhead === "number" && Number.isFinite(playhead) ? playhead : null;
  return { ref, shown: n !== null, style: { transform: `translateX(${(n ?? 0) * unit}px)` } as React.CSSProperties };
}
