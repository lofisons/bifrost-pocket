// The song face: one lane per track, loops placed as clips on a bar grid.
// Each lane has a loop in hand (its picker); a click on the lane places it.
// Drag a clip to move it, its right edge to change its length, hold ctrl
// or alt to drag a copy; a double click opens the loop.
import { useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
import NotePreview from "./NotePreview";
import { app, act, openCell, trackStyle } from "../lib/app";
import { barTicks, type SongClip, capture } from "../lib/api";
import { css, cx } from "../lib/dom";
import "./Song.css";

type Drag = { index: number; mode: "move" | "stretch"; copy: boolean; x0: number; start: number; bars: number; moved: boolean };

export default function Song() {
  const tracks = app.project?.tracks ?? [];
  const scenes = app.project?.scenes ?? [];
  const song = app.project?.song;
  const clips = song?.clips ?? [];
  // a finger needs a clip and the ruler at least 40 high
  const [coarse] = useState(() => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
  const LANE = coarse ? 48 : 44;
  const RULER = coarse ? 40 : 24;
  const [barW, setBarW] = useState(22);

  const songBars = clips.reduce((m, c) => Math.max(m, c.start + c.bars), 0);
  const shownBars = Math.max(32, Math.ceil((songBars + 8) / 4) * 4);
  const seconds = songBars * (app.project?.meter?.beats ?? 4) * (60 / (app.project?.bpm ?? 120));
  const startBar = app.project?.view.start_bar ?? 0;
  const letter = (slot: number) => {
    const n = scenes[slot]?.name ?? "";
    return n && n.length <= 3 ? n.toLowerCase() : String(slot + 1);
  };
  const used = scenes.map((sc, i) => ({ i, name: sc.name })).filter((s) => tracks.some((t) => t.slots[s.i]));

  // ---- one section in hand: a touch on a lane places that track's loop of it,
  // and "add" lays the whole section at the end
  const [chosen, setChosen] = useState<number | null>(null);
  const hand = (() => {
    if (chosen != null && used.some((u) => u.i === chosen)) return chosen;
    if (used.some((u) => u.i === app.section)) return app.section;
    return used[0]?.i ?? null;
  })();
  const [more, setMore] = useState(false);

  const [picked, setPicked] = useState<{ track: number; start: number } | null>(null);
  const pickedIndex = picked ? clips.findIndex((c) => c.track === picked.track && c.start === picked.start) : -1;
  const laneOf = (trackId: number) => tracks.findIndex((t) => t.id === trackId);
  const patternOf = (c: SongClip) => tracks[laneOf(c.track)]?.slots[c.slot] ?? null;

  async function place(ti: number, bar: number) {
    const slot = hand;
    if (slot == null || !tracks[ti].slots[slot]) {
      app.note =
        slot == null
          ? "there are no loops yet → make one in loops"
          : `${tracks[ti].name.toLowerCase()} has no loop in section ${letter(slot)} → choose another section, or write one`;
      return;
    }
    app.track = ti;
    if (await act({ type: "add_clip", track: ti, slot, start: bar, bars: null })) setPicked({ track: tracks[ti].id, start: bar });
  }
  function laneClick(e: React.MouseEvent, ti: number) {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    void place(ti, Math.max(0, Math.floor((e.clientX - r.left) / barW)));
  }
  function seek(e: React.PointerEvent) {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    void act({ type: "seek", bar: Math.max(0, Math.floor((e.clientX - r.left) / barW)) });
  }

  // ---- move, stretch, copy
  // the drag is read by the next pointer event before React draws: kept in a ref, drawn from state
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  function clipDown(e: React.PointerEvent, index: number, mode: "move" | "stretch") {
    e.stopPropagation();
    capture(e.nativeEvent);
    const c = clips[index];
    setDrag({ index, mode, copy: e.ctrlKey || e.altKey, x0: e.clientX, start: c.start, bars: c.bars, moved: false });
    setPicked({ track: c.track, start: c.start });
  }
  function clipMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const c = clips[d.index];
    const delta = Math.round((e.clientX - d.x0) / barW);
    const next = { ...d };
    if (delta !== 0) next.moved = true;
    if (next.mode === "move") next.start = Math.max(0, c.start + delta);
    else next.bars = Math.max(1, c.bars + delta);
    setDrag(next);
  }
  async function clipUp() {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (!d.moved) return;
    const c = clips[d.index];
    const ti = laneOf(c.track);
    if (d.copy && d.mode === "move") await act({ type: "add_clip", track: ti, slot: c.slot, start: d.start, bars: c.bars });
    else await act({ type: "edit_clip", index: d.index, track: ti, start: d.start, bars: d.bars });
    setPicked({ track: c.track, start: d.mode === "move" ? d.start : c.start });
  }
  const view = (c: SongClip, i: number) =>
    drag && drag.index === i
      ? { start: drag.mode === "move" ? drag.start : c.start, bars: drag.mode === "stretch" ? drag.bars : c.bars }
      : c;

  async function remove() {
    if (pickedIndex < 0) return;
    await act({ type: "delete_clip", index: pickedIndex });
    setPicked(null);
  }
  function key(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (el.tagName === "INPUT" || el.tagName === "SELECT") return;
    if (e.key === "Escape") setPicked(null);
    if ((e.key === "Delete" || e.key === "Backspace") && pickedIndex >= 0) {
      e.preventDefault();
      void remove();
    }
  }
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const playX = (() => {
    const st = app.status;
    if (!st?.playing || !st.song_mode) return -1;
    return (st.tick / barTicks(app.project?.meter)) * barW;
  })();

  return (
    <div className="song" data-s="Song">
      <div className="tools">
        {used.length ? (
          <>
            <span className="hand" role="group" aria-label="section in hand">
              {used.map((s, k) => (
                <button key={k} className="sq" aria-pressed={hand === s.i} aria-label={`section ${s.name}`} onClick={() => setChosen(s.i)}>
                  {letter(s.i)}
                </button>
              ))}
            </span>
            <button className="add" disabled={hand == null} onClick={() => hand != null && act({ type: "append_scene", scene: hand })}>
              {tx("add to the end")}
            </button>
          </>
        ) : (
          <span className="quiet">{tx("no loops yet")}</span>
        )}
        <span className="grow"></span>
        {pickedIndex >= 0 && <button onClick={remove}>{tx("remove clip")}</button>}
      </div>

      <div className="body">
        <div className="heads">
          <div className="corner label" style={{ height: `${RULER}px` }}>
            {songBars} bars
          </div>
          {tracks.map((t, ti) => (
            <div key={ti} className={cx("head", { sel: app.track === ti, none: hand == null || !t.slots[hand] })} style={css(`height: ${LANE}px; ${trackStyle(t)}`)}>
              <button className="plain tname" onClick={() => (app.track = ti)}>
                {t.name.toLowerCase()}
              </button>
            </div>
          ))}
        </div>

        <div className="scroll">
          <div className="canvas" style={{ width: `${shownBars * barW}px`, height: `${RULER + tracks.length * LANE}px` }}>
            <div className="ruler" style={{ height: `${RULER}px` }} onPointerDown={seek} role="slider" tabIndex={-1} aria-label="start position" aria-valuenow={startBar + 1}>
              {Array.from({ length: shownBars }, (_, b) =>
                b % 4 === 0 ? (
                  <span key={b} className="tick label" style={{ left: `${b * barW}px` }}>
                    {b + 1}
                  </span>
                ) : null,
              )}
              <span className="marker" style={{ left: `${startBar * barW}px` }}></span>
            </div>
            {tracks.map((t, ti) => (
              <div
                key={ti}
                className={cx("lane", { sel: app.track === ti })}
                style={{ top: `${RULER + ti * LANE}px`, height: `${LANE}px`, backgroundSize: `${barW}px 100%, ${barW * 4}px 100%` }}
                role="button"
                tabIndex={-1}
                aria-label={`${t.name}: place its loop of the section in hand`}
                onClick={(e) => laneClick(e, ti)}
                onKeyDown={() => {}}
              ></div>
            ))}
            {clips.map((c, i) => {
              const ti = laneOf(c.track);
              const v = view(c, i);
              const p = patternOf(c);
              if (ti < 0) return null;
              return (
                <div
                  key={i}
                  className={cx("clip", { picked: pickedIndex === i, ghost: drag?.index === i && drag.copy })}
                  style={css(`left: ${v.start * barW}px; width: ${v.bars * barW - 1}px; top: ${RULER + ti * LANE + 3}px; height: ${LANE - 6}px; ${trackStyle(tracks[ti])}`)}
                  role="button"
                  tabIndex={-1}
                  aria-label={`${tracks[ti].name}, loop ${letter(c.slot)}, bar ${c.start + 1}, ${c.bars} bars`}
                  title="drag: move · right edge: length · ctrl drag: copy · double click: open"
                  onPointerDown={(e) => clipDown(e, i, "move")}
                  onPointerMove={clipMove}
                  onPointerUp={clipUp}
                  onPointerCancel={() => setDrag(null)}
                  onDoubleClick={() => openCell(ti, c.slot)}
                >
                  {p && <NotePreview pattern={p} drums={tracks[ti].kind === "drums"} repeat={v.bars / p.bars} />}
                  <span className="tag">{letter(c.slot)}</span>
                  <span
                    className="handle"
                    role="separator"
                    aria-label="length"
                    onPointerDown={(e) => clipDown(e, i, "stretch")}
                    onPointerMove={clipMove}
                    onPointerUp={clipUp}
                  ></span>
                </div>
              );
            })}
            {songBars > 0 && (song?.fade_in || song?.fade_out) ? (
              <svg className="fades" width={songBars * barW} height={RULER + tracks.length * LANE} aria-hidden="true">
                {song?.fade_in ? <polygon points={`0,${RULER} 0,${RULER + tracks.length * LANE} ${song.fade_in * barW},${RULER}`} /> : null}
                {song?.fade_out ? (
                  <polygon
                    points={`${songBars * barW},${RULER} ${songBars * barW},${RULER + tracks.length * LANE} ${(songBars - song.fade_out) * barW},${RULER}`}
                  />
                ) : null}
              </svg>
            ) : null}
            {playX >= 0 && <span className="play" style={{ transform: `translateX(${playX}px)` }}></span>}
          </div>
        </div>
      </div>

      <div className="tools foot">
        <span className="time">
          {Math.floor(seconds / 60)}:{String(Math.round(seconds % 60)).padStart(2, "0")}
        </span>
        <button aria-pressed={song?.looping ?? false} onClick={() => act({ type: "set_song_looping", looping: !song?.looping })}>
          loop
        </button>
        <button aria-expanded={more} aria-pressed={more} onClick={() => setMore(!more)}>
          {tx("edit")}
        </button>
        <span className="grow"></span>
        <button onClick={() => (app.exporting = true)}>{tx("export")}</button>
      </div>
      {more && (
        <div className="tools foot from-right">
          <label className="label">
            fade in
            <select
              value={song?.fade_in ?? 0}
              onChange={(e) => act({ type: "set_song_fades", fade_in: +e.currentTarget.value, fade_out: song?.fade_out ?? 0 })}
            >
              {[0, 1, 2, 4, 8].map((b) => (
                <option key={b} value={b}>
                  {b || "none"}
                </option>
              ))}
            </select>
          </label>
          <label className="label">
            fade out
            <select
              value={song?.fade_out ?? 0}
              onChange={(e) => act({ type: "set_song_fades", fade_in: song?.fade_in ?? 0, fade_out: +e.currentTarget.value })}
            >
              {[0, 1, 2, 4, 8].map((b) => (
                <option key={b} value={b}>
                  {b || "none"}
                </option>
              ))}
            </select>
          </label>
          <span className="grow"></span>
          <button aria-label="zoom out" onClick={() => setBarW(Math.max(10, barW - 6))}>
            −
          </button>
          <span className="label">zoom</span>
          <button aria-label="zoom in" onClick={() => setBarW(Math.min(76, barW + 6))}>
            +
          </button>
          <button disabled={!songBars} onClick={() => act({ type: "clear_song" })}>
            {tx("clear")}
          </button>
        </div>
      )}
    </div>
  );
}
