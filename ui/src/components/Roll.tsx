// The piano roll: the loop's notes, pitch up the side and time across.
// Touch empty space to write a note (a chord, when chords are on); drag a
// note to move it, its right edge to stretch it; touch a note to pick it,
// double click it to remove it.
import { useEffect, useReducer, useRef, useState } from "react";
import { app, act, live, pattern, track, writeNote, trackStyle } from "../lib/app";
import { TICKS_PER_STEP, noteName, scalePitches, chordOn, type Note, capture } from "../lib/api";
import { css, cx } from "../lib/dom";
import "./Roll.css";

// a finger needs taller rows, wider steps and a bigger edge to grab than a mouse does
const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const ROW = coarse ? 26 : 20;
const MIN_STEP = coarse ? 15 : 10;
const GRAB = coarse ? 16 : 7;
const NAMES = 38;

// ---- writing a note: only a touch that stays put. A finger that travels is
// scrolling the sheet, and the browser says so by cancelling the pointer.
const TAP_SLOP = 8;

type Drag = { note: Note; x0: number; y0: number; mode: "move" | "stretch"; start: number; length: number; pitch: number; moved: boolean };

export default function Roll() {
  const pat = pattern();
  const bars = pat?.bars ?? 1;
  const steps = bars * 16;
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const base = ((t?.octave ?? 4) + 1) * 12;

  /** Rows: the key's own notes around the track's octave, plus any note already written outside them. */
  const set = new Set(scalePitches(scale, Math.max(0, base - 12), Math.min(127, base + 31)));
  for (const n of pat?.notes ?? []) set.add(n.pitch);
  const rows = [...set].sort((a, b) => b - a);
  const rowOf = (pitch: number) => rows.indexOf(pitch);

  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const stepW = Math.max(MIN_STEP, (width - NAMES) / steps);

  useEffect(() => {
    const box = boxRef.current!;
    const ro = new ResizeObserver(() => setWidth(box.clientWidth));
    ro.observe(box);
    setWidth(box.clientWidth);
    // open on what is written, in the middle of the view; on the track's own octave when nothing is
    const written = (pat?.notes ?? []).map((n) => rowOf(n.pitch)).filter((r) => r >= 0);
    if (written.length) {
      const mid = (Math.min(...written) + Math.max(...written) + 1) / 2;
      box.scrollTop = Math.max(0, mid * ROW - box.clientHeight / 2);
    } else {
      const home = rows.findIndex((p) => p <= base + 12);
      box.scrollTop = Math.max(0, home * ROW - 8);
    }
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const head = (() => {
    const st = app.status?.tracks[app.track];
    if (!st || !pat || !app.status?.playing || app.status.song_mode || st.active !== app.section) return -1;
    return st.progress * steps * stepW;
  })();

  /** With chords on, the notes a root stands for. */
  const spell = (pitch: number): number[] => (t?.chord_mode ? chordOn(scale, pitch, t.chord_mode) : [pitch]);

  function at(e: React.PointerEvent, el: Element) {
    const r = el.getBoundingClientRect();
    return {
      step: Math.max(0, Math.min(steps - 1, Math.floor((e.clientX - r.left) / stepW))),
      row: Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientY - r.top) / ROW))),
    };
  }

  function blip(pitches: number[]) {
    for (const p of pitches) live({ type: "note_on", track: app.track, pitch: p, velocity: 0.7 });
    setTimeout(() => {
      for (const p of pitches) live({ type: "note_off", track: app.track, pitch: p });
    }, 220);
  }

  const tap = useRef<{ id: number; x: number; y: number; left: number; top: number; step: number; row: number } | null>(null);

  function gridDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || (e.pointerType === "mouse" && e.button !== 0)) return;
    const box = boxRef.current!;
    const { step, row } = at(e, e.currentTarget as Element);
    tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop, step, row };
  }
  function gridMove(e: React.PointerEvent<HTMLDivElement>) {
    const tp = tap.current;
    if (tp && e.pointerId === tp.id && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > TAP_SLOP) tap.current = null;
  }
  async function gridUp(e: React.PointerEvent<HTMLDivElement>) {
    const held = tap.current;
    tap.current = null;
    if (!held || e.pointerId !== held.id) return;
    if (Math.hypot(e.clientX - held.x, e.clientY - held.y) > TAP_SLOP) return;
    const box = boxRef.current!;
    if (Math.abs(box.scrollLeft - held.left) > 2 || Math.abs(box.scrollTop - held.top) > 2) return;
    const pitches = spell(rows[held.row]);
    blip(pitches);
    await writeNote(pitches, held.step, Math.min(app.noteLen, steps - held.step));
  }

  // ---- moving and stretching a note: changed in place, as it was; each change draws again
  const dragRef = useRef<Drag | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const drag = dragRef.current;
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    redraw();
  };

  function noteDown(e: React.PointerEvent<HTMLDivElement>, n: Note) {
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    capture(e as unknown as PointerEvent);
    const r = el.getBoundingClientRect();
    const mode = e.clientX > r.right - GRAB && r.width > GRAB * 1.5 ? "stretch" : "move";
    setDrag({ note: n, x0: e.clientX, y0: e.clientY, mode, start: n.start, length: n.length, pitch: n.pitch, moved: false });
  }
  function noteMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = Math.round((e.clientX - drag.x0) / stepW) * TICKS_PER_STEP;
    const total = steps * TICKS_PER_STEP;
    let changed = false;
    if (drag.mode === "stretch") {
      const length = Math.max(TICKS_PER_STEP, Math.min(total - drag.note.start, drag.note.length + dx));
      if (length !== drag.length) {
        drag.moved = true;
        changed = true;
      }
      drag.length = length;
    } else {
      const dy = Math.round((e.clientY - drag.y0) / ROW);
      const start = Math.max(0, Math.min(total - drag.note.length, drag.note.start + dx));
      const row = Math.max(0, Math.min(rows.length - 1, rowOf(drag.note.pitch) + dy));
      const pitch = rows[row];
      if (start !== drag.start || pitch !== drag.pitch) {
        if (pitch !== drag.pitch) blip([pitch]);
        drag.moved = true;
        changed = true;
      }
      drag.start = start;
      drag.pitch = pitch;
    }
    if (changed) redraw();
  }
  async function noteUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    const where = { track: app.track, slot: app.section, start: d.note.start, pitch: d.note.pitch };
    if (!d.moved) {
      // a touch picks the note (its detail shows below); a second touch lets it go
      const same = app.pick?.start === d.note.start && app.pick?.pitch === d.note.pitch;
      app.pick = same ? null : { start: d.note.start, pitch: d.note.pitch };
      if (!same) blip([d.note.pitch]);
      return;
    }
    app.noteLen = Math.max(1, Math.round(d.length / TICKS_PER_STEP));
    await act({ type: "move_note", ...where, note: { ...d.note, start: d.start, length: d.length, pitch: d.pitch } });
    app.pick = { start: d.start, pitch: d.pitch };
  }
  const shown = (n: Note) => (drag && drag.note === n ? { ...n, start: drag.start, length: drag.length, pitch: drag.pitch } : n);

  return (
    <div className="roll" data-s="Roll" ref={boxRef} onScroll={() => (tap.current = null)} style={css(trackStyle(t))}>
      <div className="sheet" style={css(`height: ${rows.length * ROW}px; width: ${NAMES + steps * stepW}px; --names: ${NAMES}px`)}>
        <div className="names">
          {rows.map((p, i) => (
            <span key={i} className={cx("name", { root: (((p - scale.root) % 12) + 12) % 12 === 0 })} style={css(`height: ${ROW}px`)}>
              {noteName(p).toLowerCase()}
            </span>
          ))}
        </div>
        <div
          className="grid"
          role="application"
          aria-label="notes of the loop"
          style={css(`background-size: ${stepW}px ${ROW}px, ${stepW * 4}px 100%, ${stepW * 16}px 100%`)}
          onPointerDown={gridDown}
          onPointerMove={gridMove}
          onPointerUp={gridUp}
          onPointerCancel={() => (tap.current = null)}
          onPointerLeave={() => (tap.current = null)}
        >
          {(pat?.notes ?? []).map((n, i) => {
            const v = shown(n);
            const row = rowOf(v.pitch);
            if (row < 0) return null;
            return (
              <div
                key={i}
                className={cx("note", { held: drag?.note === n || (app.pick?.start === n.start && app.pick?.pitch === n.pitch) })}
                onDoubleClick={() => act({ type: "remove_note", track: app.track, slot: app.section, start: n.start, pitch: n.pitch })}
                role="button"
                tabIndex={-1}
                aria-label={`${noteName(v.pitch)} at step ${Math.round(v.start / TICKS_PER_STEP) + 1}`}
                style={css(
                  `left: ${(v.start / TICKS_PER_STEP) * stepW}px; width: ${Math.max(4, (v.length / TICKS_PER_STEP) * stepW - 1)}px; top: ${row * ROW + 1}px; height: ${ROW - 2}px; opacity: ${0.55 + v.velocity * 0.45}`,
                )}
                onPointerDown={(e) => noteDown(e, n)}
                onPointerMove={noteMove}
                onPointerUp={noteUp}
                onPointerCancel={() => setDrag(null)}
              ></div>
            );
          })}
          {head >= 0 && <span className="head" style={css(`transform: translateX(${head}px)`)}></span>}
        </div>
      </div>
    </div>
  );
}
