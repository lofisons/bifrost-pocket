// The song face: one lane per track, loops placed as clips on a bar grid.
// Each lane has a loop in hand (its picker); a click on the lane places it.
// Drag a clip to move it, its right edge to change its length, hold ctrl
// or alt to drag a copy; a double click opens the loop.
import { useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
import NotePreview from "./NotePreview";
import { app, act, openCell, trackStyle } from "../lib/app";
import { barTicks, type SongClip } from "../lib/api";
import { css } from "../lib/dom";
import { Timeline } from "./lofisounds/react/Timeline";
import "./Song.css";
import Toggle from "./kit/Toggle";
import { Button } from "./kit/Button";
import Choose from "./kit/Choose";

export default function Song() {
  const tracks = app.project?.tracks ?? [];
  const scenes = app.project?.scenes ?? [];
  const song = app.project?.song;
  const clips = song?.clips ?? [];
  const [barW, setBarW] = useState(22);

  const songBars = clips.reduce((m, c) => Math.max(m, c.start + c.bars), 0);
  const shownBars = Math.max(32, Math.ceil((songBars + 8) / 4) * 4);
  const seconds = songBars * (app.project?.meter?.beats ?? 4) * (60 / (app.project?.bpm ?? 120));
  const startBar = app.project?.view.start_bar ?? 0;
  const letter = (slot: number) => {
    const n = scenes[slot]?.name ?? "";
    return n && n.length <= 3 ? n.toLowerCase() : String(slot + 1);
  };
  // the sections named on the ruler where the song first plays them
  const markers: { bar: number; name: string }[] = [];
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    const name = scenes[c.slot]?.name;
    if (name && !markers.some((m) => m.name === name.toLowerCase()) && !markers.some((m) => m.bar === c.start)) markers.push({ bar: c.start, name: name.toLowerCase() });
  }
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
  async function moved(c: SongClip, to: { start: number; bars: number; copy: boolean }) {
    const index = clips.indexOf(c);
    const ti = laneOf(c.track);
    if (to.copy) await act({ type: "add_clip", track: ti, slot: c.slot, start: to.start, bars: c.bars });
    else await act({ type: "edit_clip", index, track: ti, start: to.start, bars: to.bars });
    setPicked({ track: c.track, start: to.start });
  }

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
                <Button data-mjolnir="song-section" data-at={s.i} key={k} className="sq" aria-pressed={hand === s.i} aria-label={`section ${s.name}`} onClick={() => setChosen(s.i)}>
                  {letter(s.i)}
                </Button>
              ))}
            </span>
            <Button data-mjolnir="song-append" className="add" disabled={hand == null} onClick={() => hand != null && act({ type: "append_scene", scene: hand })}>
              {tx("add to the end")}
            </Button>
          </>
        ) : (
          <span className="quiet">{tx("no loops yet")}</span>
        )}
        <span className="grow"></span>
        {pickedIndex >= 0 && <Button data-mjolnir="song-remove-clip" onClick={remove}>{tx("remove clip")}</Button>}
      </div>

      <Timeline<SongClip & { lane: number }>
        className="body"
        rootProps={{ "data-mjolnir": "song-timeline" }}
        lanes={tracks.map((t, ti) => ({ name: t.name.toLowerCase(), style: css(trackStyle(t)), picked: app.track === ti, dim: hand == null || !t.slots[hand] }))}
        clips={clips.map((c) => ({ ...c, lane: laneOf(c.track) })).filter((c) => c.lane >= 0)}
        bars={shownBars}
        barWidth={barW}
        sections={markers}
        playhead={playX}
        start={startBar}
        fades={{ in: song?.fade_in ?? 0, out: song?.fade_out ?? 0, end: songBars }}
        isPicked={(c) => !!picked && c.track === picked.track && c.start === picked.start}
        clipLabel={(c) => `loop ${letter(c.slot)}, bar ${c.start + 1}, ${c.bars} bars`}
        corner={<span className="label">{songBars} bars</span>}
        head={(ti) => (
          <Button variant="ghost" data-mjolnir="song-track" data-at={ti} className="plain tname" onClick={() => (app.track = ti)}>
            {tracks[ti].name.toLowerCase()}
          </Button>
        )}
        onPlace={(ti, bar) => void place(ti, bar)}
        onSeek={(bar) => void act({ type: "seek", bar })}
        onPick={(c) => setPicked({ track: c.track, start: c.start })}
        onMove={(c, to) => void moved(clips[clips.findIndex((x) => x.track === c.track && x.start === c.start && x.slot === c.slot)], to)}
        onOpen={(c) => openCell(c.lane, c.slot)}
      >
        {(c, v) => {
          const p = patternOf(c);
          return (
            <>
              {p && <NotePreview pattern={p} drums={tracks[c.lane].kind === "drums"} repeat={v.bars / p.bars} />}
              <span className="tag">{letter(c.slot)}</span>
            </>
          );
        }}
      </Timeline>

      <div className="tools foot">
        <span className="time">
          {Math.floor(seconds / 60)}:{String(Math.round(seconds % 60)).padStart(2, "0")}
        </span>
        <Toggle name="song-loop" pressed={song?.looping ?? false} onPressed={(looping) => act({ type: "set_song_looping", looping })}>
          loop
        </Toggle>
        <Button data-mjolnir="song-more" aria-expanded={more} aria-pressed={more} onClick={() => setMore(!more)}>
          {tx("edit")}
        </Button>
        <span className="grow"></span>
        <Button data-mjolnir="song-export" onClick={() => (app.exporting = true)}>{tx("export")}</Button>
      </div>
      {more && (
        <div className="tools foot from-right">
          <span className="label">fade in</span>
          <Choose
            name="song-fade-in"
            label="fade in"
            size="sm"
            value={String(song?.fade_in ?? 0)}
            options={[0, 1, 2, 4, 8].map((b) => ({ value: String(b), label: b ? String(b) : "none" }))}
            onChange={(v) => act({ type: "set_song_fades", fade_in: +v, fade_out: song?.fade_out ?? 0 })}
          />
          <span className="label">fade out</span>
          <Choose
            name="song-fade-out"
            label="fade out"
            size="sm"
            value={String(song?.fade_out ?? 0)}
            options={[0, 1, 2, 4, 8].map((b) => ({ value: String(b), label: b ? String(b) : "none" }))}
            onChange={(v) => act({ type: "set_song_fades", fade_in: song?.fade_in ?? 0, fade_out: +v })}
          />
          <span className="grow"></span>
          <Button data-mjolnir="song-zoom-out" aria-label="zoom out" onClick={() => setBarW(Math.max(10, barW - 6))}>
            −
          </Button>
          <span className="label">zoom</span>
          <Button data-mjolnir="song-zoom-in" aria-label="zoom in" onClick={() => setBarW(Math.min(76, barW + 6))}>
            +
          </Button>
          <Button data-mjolnir="song-clear" disabled={!songBars} onClick={() => act({ type: "clear_song" })}>
            {tx("clear")}
          </Button>
        </div>
      )}
    </div>
  );
}
