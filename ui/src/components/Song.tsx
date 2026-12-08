// The song face: one lane per track, loops placed as clips on a bar grid.
// Each lane has a loop in hand (its picker); a click on the lane places it.
// Drag a clip to move it, its right edge to change its length, hold ctrl
// or alt to drag a copy; a double click opens the loop.
//
// A song from Bifrost brings more: its markers on the ruler, audio lanes
// with each recording's waveform, loops off the bar grid, and what Mjolnir
// keeps and does not play, greyed or hatched, its reason as its hint.
import { useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
import NotePreview from "./NotePreview";
import { app, act, openCell, trackStyle, slotAt, rowOf, rowNow } from "../lib/app";
import { barTicks, type AudioClip, type SongClip } from "../lib/api";
import { css } from "../lib/dom";
import { Timeline } from "./lofisounds/react/Timeline";
import "./Song.css";
import Toggle from "./kit/Toggle";
import { Button } from "./kit/Button";
import Choose from "./kit/Choose";

/** A clip as the timeline draws it: a loop where it really is, in bars, or a recording. */
type Item = SongClip & { lane: number; at: number; audio?: AudioClip };

/** Why a clip is kept and not heard: the part named for that reason, so its hint says it. */
function why(c: Item, silent: string | null | undefined): string | null {
  if (silent) return `song-silent-${silent}`;
  if (c.audio?.silent) return `song-audio-${c.audio.silent}`;
  if (c.audio?.muted || c.muted) return "song-clip-muted";
  return null;
}

/** A recording drawn small: its peaks, mirrored about the middle. */
function Wave({ peaks }: { peaks: number[] }) {
  const n = peaks.length;
  const top = peaks.map((p, i) => `${i},${1 - p}`).join(" ");
  const bottom = peaks.map((p, i) => `${n - 1 - i},${1 + peaks[n - 1 - i]}`).join(" ");
  return (
    <svg className="wave" viewBox={`0 0 ${Math.max(1, n - 1)} 2`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`${top} ${bottom}`} />
    </svg>
  );
}

export default function Song() {
  const tracks = app.project?.tracks ?? [];
  const scenes = app.project?.scenes ?? [];
  const song = app.project?.song;
  const clips = song?.clips ?? [];
  const [barW, setBarW] = useState(22);

  const bar = barTicks(app.project?.meter);
  const beats = app.project?.meter?.beats ?? 4;
  const laneOf = (trackId: number) => tracks.findIndex((t) => t.id === trackId);
  // loops where they really are, then recordings; a track past the sixteen has no lane of its own
  const items: Item[] = [
    ...clips.map((c) => ({ ...c, lane: laneOf(c.track), at: c.start, ...(c.fine ? { start: c.fine.start / bar, bars: c.fine.length / bar } : {}) })),
    ...(song?.audio ?? []).map((a) => ({ track: a.track, slot: -1, lane: laneOf(a.track), at: a.start / beats, start: a.start / beats, bars: a.length / beats, audio: a })),
  ].filter((c) => c.lane >= 0);
  const unplayed = app.project?.unplayed ?? [];
  const exact = items.reduce((m, c) => Math.max(m, c.start + c.bars), 0);
  const songBars = Math.ceil(exact - 1e-6);
  const shownBars = Math.max(32, Math.ceil((songBars + 8) / 4) * 4);
  const seconds = exact * beats * (60 / (app.project?.bpm ?? 120));
  const region = song?.region;
  const startBar = app.project?.view.start_bar ?? 0;
  const letter = (slot: number) => {
    const n = scenes[slot]?.name ?? "";
    return n && n.length <= 3 ? n.toLowerCase() : String(slot + 1);
  };
  // the song's own markers on the ruler, then the sections where the song first plays them
  const markers: { bar: number; name: string }[] = [];
  for (const m of song?.markers ?? []) {
    const at = Math.floor(m.beat / beats + 1e-6);
    if (!markers.some((x) => x.bar === at)) markers.push({ bar: at, name: m.name.toLowerCase() });
  }
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    const name = scenes[rowOf(laneOf(c.track), c.slot)]?.name;
    if (name && !markers.some((m) => m.name === name.toLowerCase()) && !markers.some((m) => m.bar === c.start)) markers.push({ bar: c.start, name: name.toLowerCase() });
  }
  const used = scenes.map((sc, i) => ({ i, name: sc.name })).filter((s) => tracks.some((t, ti) => t.slots[slotAt(ti, s.i)]));

  // ---- one section in hand: a touch on a lane places that track's loop of it,
  // and "add" lays the whole section at the end
  const [chosen, setChosen] = useState<number | null>(null);
  const hand = (() => {
    if (chosen != null && used.some((u) => u.i === chosen)) return chosen;
    if (used.some((u) => u.i === rowNow())) return rowNow();
    return used[0]?.i ?? null;
  })();
  const [more, setMore] = useState(false);

  const [picked, setPicked] = useState<{ track: number; start: number } | null>(null);
  const pickedIndex = picked ? clips.findIndex((c) => c.track === picked.track && c.start === picked.start) : -1;
  const patternOf = (c: SongClip) => tracks[laneOf(c.track)]?.slots[c.slot] ?? null;

  async function place(ti: number, bar: number) {
    if (ti >= tracks.length) return;
    if (tracks[ti].kind === "audio") {
      app.note = "an audio lane plays its recordings from Bifrost → place loops on another lane";
      return;
    }
    // the loop the track plays in the section in hand
    const slot = hand == null ? null : slotAt(ti, hand);
    if (hand == null || slot == null || !tracks[ti].slots[slot]) {
      app.note =
        hand == null
          ? "there are no loops yet → make one in loops"
          : `${tracks[ti].name.toLowerCase()} has no loop in section ${letter(hand)} → choose another section, or write one`;
      return;
    }
    app.track = ti;
    if (await act({ type: "add_clip", track: ti, slot, start: bar, bars: null })) setPicked({ track: tracks[ti].id, start: bar });
  }
  // a loop off the bar grid moves by whole bars from the bar it is filed at
  async function moved(c: Item, to: { start: number; bars: number; copy: boolean }) {
    if (c.audio) return;
    const index = clips.findIndex((x) => x.track === c.track && x.start === c.at && x.slot === c.slot);
    if (index < 0) return;
    const ti = laneOf(c.track);
    const start = Math.max(0, c.at + Math.round(to.start - c.start));
    const bars = Math.max(1, Math.round(to.bars));
    if (to.copy) await act({ type: "add_clip", track: ti, slot: c.slot, start, bars: clips[index].bars });
    else await act({ type: "edit_clip", index, track: ti, start, bars });
    setPicked({ track: c.track, start });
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

      <Timeline<Item>
        className="body"
        rootProps={{ "data-mjolnir": "song-timeline" }}
        lanes={[
          ...tracks.map((t, ti) => ({
            name: t.name.toLowerCase(),
            style: css(trackStyle(t)),
            picked: app.track === ti,
            dim: !!t.silent || (t.kind !== "audio" && (hand == null || !t.slots[slotAt(ti, hand)])),
          })),
          ...unplayed.map((u) => ({ name: u.name.toLowerCase(), dim: true })),
        ]}
        clips={items}
        bars={shownBars}
        barWidth={barW}
        sections={markers}
        playhead={playX}
        start={startBar}
        fades={{ in: song?.fade_in ?? 0, out: song?.fade_out ?? 0, end: songBars }}
        isPicked={(c) => !c.audio && !!picked && c.track === picked.track && c.at === picked.start}
        isGhost={(c) => !!why(c, tracks[c.lane]?.silent)}
        clipLabel={(c) =>
          c.audio ? `recording ${c.audio.name || c.audio.audio}, bar ${+(c.start + 1).toFixed(2)}` : `loop ${letter(rowOf(c.lane, c.slot))}, bar ${+(c.start + 1).toFixed(2)}, ${+c.bars.toFixed(2)} bars`
        }
        corner={<span className="label">{songBars} bars</span>}
        head={(ti) =>
          ti >= tracks.length ? (
            // a track past the sixteen: listed, kept in the file, not played
            <span className="tname past" data-mjolnir="song-track-past" data-at={ti}>
              {unplayed[ti - tracks.length].name.toLowerCase()}
            </span>
          ) : (
            <Button
              variant="ghost"
              data-mjolnir={tracks[ti].silent ? `song-silent-${tracks[ti].silent}` : tracks[ti].kind === "audio" ? "song-audio-track" : "song-track"}
              data-at={ti}
              className="plain tname"
              onClick={() => (app.track = ti)}
            >
              {tracks[ti].name.toLowerCase()}
            </Button>
          )
        }
        onPlace={(ti, bar) => void place(ti, bar)}
        onSeek={(bar) => void act({ type: "seek", bar })}
        onPick={(c) => !c.audio && setPicked({ track: c.track, start: c.at })}
        onMove={(c, to) => void moved(c, to)}
        onOpen={(c) => !c.audio && openCell(c.lane, c.slot, rowOf(c.lane, c.slot))}
      >
        {(c, v) => {
          const reason = why(c, tracks[c.lane]?.silent);
          if (c.audio)
            return (
              <span className="rec" data-mjolnir={reason ?? "song-audio-clip"}>
                {c.audio.peaks?.length ? <Wave peaks={c.audio.peaks} /> : null}
                <span className="tag">{(c.audio.name || c.audio.audio).toLowerCase()}</span>
              </span>
            );
          const p = patternOf(c);
          return (
            <>
              {p && <NotePreview pattern={p} drums={tracks[c.lane].kind === "drums"} repeat={v.bars / p.bars} />}
              <span className="tag">{letter(rowOf(c.lane, c.slot))}</span>
              {reason && <span className="hatch" data-mjolnir={reason} />}
            </>
          );
        }}
      </Timeline>

      <div className="tools foot">
        <span className="time">
          {Math.floor(seconds / 60)}:{String(Math.round(seconds % 60)).padStart(2, "0")}
        </span>
        <Toggle name="song-loop" pressed={song?.looping ?? false} onPressed={(looping) => act({ type: "set_song_looping", looping })}>
          {region ? `loop ${+(region[0] + 1).toFixed(2)}–${+region[1].toFixed(2)}` : "loop"}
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
