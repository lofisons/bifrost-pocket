// The loops face, where everything starts: tracks across, sections down.
// A cell is a loop in its track's colour. One click plays it, another
// stops it; a double click steps inside. An empty cell has nothing to
// play, so one click steps in. A row shows the loops it launches: in a grid
// built from a file's markers, a loop that runs through two sections is in
// both rows (one loop: what is done to it in one row is done in both).
import { useRef, useState } from "react";
import type { InstrumentSpec } from "../lib/api";
import { tx } from "../lib/i18n";
import { app, act, selectSection, selectTrack, openCell, toggleCell, startCell, sounding, playRow, playing, pattern, pasteLoop, trackStyle, slotAt, rowNow } from "../lib/app";
import NotePreview from "./NotePreview";
import Menu, { type MenuItem } from "./kit/Menu";
import { hold } from "../lib/hold";
import { useAction } from "../lib/action";
import { css, cx } from "../lib/dom";
import "./Loops.css";
import { Input, Led } from "./lofisounds/react/ui";
import { Button, type ButtonProps } from "./kit/Button";

type At = { x: number; y: number };

/** A button that also answers a long press or the right button (`use:hold`), one per item of a list. */
function HoldButton({ onhold, ...props }: ButtonProps & { onhold: (at: At) => void }) {
  return <Button ref={useAction(hold, onhold)} {...props} />;
}

export default function Loops() {
  const tracks = app.project?.tracks ?? [];
  const scenes = app.project?.scenes ?? [];

  // the loop of track `t` in row `s`
  const at = (t: number, s: number) => pattern(t, slotAt(t, s));
  const row = rowNow();

  const last = useRef({ t: -1, s: -1, at: 0 });
  async function cell(t: number, s: number) {
    const j = slotAt(t, s);
    if (!pattern(t, j)) return openCell(t, j, s);
    const now = performance.now();
    const double = last.current.t === t && last.current.s === s && now - last.current.at < 350;
    if (double) {
      // the first click of the pair already answered: if it stopped the
      // loop, bring it back, then step in with it playing
      last.current = { t: -1, s: -1, at: 0 };
      if (sounding(t) !== j) await startCell(t, j);
      return openCell(t, j, s);
    }
    last.current = { t, s, at: now };
    await toggleCell(t, j, s);
  }

  // ---- only the rows in use show, and one more to grow into: an empty set is one quiet row
  let lastUsed = -1;
  scenes.forEach((_, s) => {
    if (tracks.some((_, t) => at(t, s))) lastUsed = s;
  });
  const empty = lastUsed < 0;
  const shown = Math.min(scenes.length, Math.max(lastUsed + 2, row + 1, 1));
  const [renaming, setRenaming] = useState(-1);
  function rename(s: number, name: string) {
    setRenaming(-1);
    void act({ type: "rename_scene", scene: s, name: name.trim() || String.fromCharCode(65 + s) });
  }

  // ---- a long press, or the right button: what can be done with this loop or this track
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MenuItem[] } | null>(null);

  /** Track `t` in row `s`: its loop there is the open one. */
  async function choose(t: number, s: number) {
    app.row = s;
    app.section = slotAt(t, s);
    if (app.track !== t) await selectTrack(t, app.section);
  }
  function cellMenu(t: number, s: number, where: At) {
    const j = slotAt(t, s);
    const filled = !!pattern(t, j);
    const c = app.clip;
    const here = c?.track === t && c?.slot === j;
    void choose(t, s);
    const below = freeBelow(t, s);
    setMenu({
      ...where,
      title: `${tracks[t]?.name.toLowerCase() ?? ""} · ${(scenes[s]?.name ?? "").toLowerCase()}`,
      items: [
        { label: tx("open"), pick: () => void openCell(t, j, s) },
        { label: tx("start from a loop"), pick: () => (app.shelf = { track: t, slot: j, row: s }) },
        { label: tx("copy"), disabled: !filled, pick: () => (app.clip = { track: t, slot: j }) },
        { label: tx("paste"), disabled: !c || here || !pattern(c.track, c.slot), pick: () => void choose(t, s).then(pasteLoop) },
        {
          label: tx("copy to the next free row"),
          disabled: !filled || below < 0,
          pick: () => void act({ type: "duplicate_pattern", track: t, from: j, to: slotAt(t, below) }),
        },
        { label: tx("delete loop"), disabled: !filled, danger: true, pick: () => void act({ type: "delete_pattern", track: t, slot: j }) },
      ],
    });
  }
  function trackMenu(t: number, where: At) {
    const tr = tracks[t];
    if (!tr) return;
    void choose(t, row);
    setMenu({
      ...where,
      title: tr.name.toLowerCase(),
      items: [
        { label: tx("open"), pick: () => void openCell(t, slotAt(t, row), row) },
        { label: tr.mute ? tx("unmute") : "mute", pick: () => void act({ type: "set_mute", track: t, mute: !tr.mute }) },
        { label: tx("remove track"), disabled: tracks.length < 2, danger: true, pick: () => void act({ type: "remove_track", track: t }) },
      ],
    });
  }

  async function addTrack(kind: "drums" | "melodic", sound?: InstrumentSpec, name?: string) {
    await act({ type: "add_track", kind });
    const t = (app.project?.tracks.length ?? 1) - 1;
    if (sound) await act({ type: "swap", track: t, instrument: sound });
    if (name) await act({ type: "rename_track", track: t, name });
    const n = (app.project?.tracks.length ?? 1) - 1;
    await openCell(n, slotAt(n, row), row);
    // the first thing a new track wants is its sound
    app.pane = "sound";
  }
  function addMenu(e: React.MouseEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: b.right - 168,
      y: b.bottom + 4,
      title: tx("new track"),
      items: [
        // a set started in a style offers its bass and keys first
        ...(app.style
          ? [
              { label: tx("bass"), note: tx(app.style.en), pick: () => void addTrack("melodic", app.style!.bass, "bass") },
              { label: tx("keys"), note: tx(app.style.en), pick: () => void addTrack("melodic", app.style!.keys, "keys") },
            ]
          : []),
        { label: tx("drums"), pick: () => void addTrack("drums") },
        { label: tx(app.style ? "another instrument" : "keys"), pick: () => void addTrack("melodic") },
      ],
    });
  }

  /** The next section down where this track has no loop yet. */
  function freeBelow(t: number, s: number): number {
    for (let k = s + 1; k < scenes.length; k++) if (!at(t, k)) return k;
    return -1;
  }
  async function clearRow(s: number) {
    for (let t = 0; t < tracks.length; t++) if (at(t, s)) await act({ type: "delete_pattern", track: t, slot: slotAt(t, s) });
  }
  /** Copy a whole row into the next empty one (or a new one), to vary it there. */
  async function copyRow(from: number) {
    let to = -1;
    for (let k = from + 1; k < scenes.length; k++)
      if (!tracks.some((_, t) => at(t, k))) {
        to = k;
        break;
      }
    if (to < 0) {
      if (scenes.length >= 8) {
        app.note = "there is no empty section left to copy into";
        return;
      }
      await act({ type: "add_section" });
      to = (app.project?.scenes.length ?? 1) - 1;
    }
    for (let t = 0; t < tracks.length; t++) if (at(t, from)) await act({ type: "duplicate_pattern", track: t, from: slotAt(t, from), to: slotAt(t, to) });
    await selectSection(to);
  }
  function rowMenu(s: number, where: At) {
    const any = tracks.some((_, t) => at(t, s));
    app.row = s;
    app.section = slotAt(app.track, s);
    setMenu({
      ...where,
      title: `${tx("section")} ${(scenes[s]?.name ?? "").toLowerCase()}`,
      items: [
        { label: tx("play the row"), disabled: !any, pick: () => void playRow(s) },
        { label: tx("copy to the next empty row"), disabled: !any, pick: () => void copyRow(s) },
        { label: tx("rename"), pick: () => setRenaming(s) },
        { label: tx("clear the row"), disabled: !any, danger: true, pick: () => void clearRow(s) },
      ],
    });
  }

  return (
    <div className="loops" data-s="Loops" data-mjolnir="loops">
      <div className="grid" style={css(`grid-template-columns: 40px repeat(${tracks.length}, minmax(0, 1fr))${tracks.length < 8 ? " 40px" : ""}`)}>
        <span></span>
        {tracks.map((t, i) => (
          <HoldButton
            key={i}
            data-mjolnir={t.silent ? `song-silent-${t.silent}` : t.kind === "audio" ? "song-audio-track" : "loops-track"}
            data-at={i}
            data-picked={app.track === i ? "" : undefined}
            data-muted={t.mute ? "" : undefined}
            className={cx("plain th", { sel: app.track === i, muted: t.mute || !!t.silent })}
            style={css(trackStyle(t))}
            aria-label={`${t.name}: open`}
            // an audio track's recordings are on the timeline
            onClick={() => (t.kind === "audio" ? ((app.track = i), (app.face = "song")) : openCell(i, slotAt(i, row), row))}
            onhold={(at) => trackMenu(i, at)}
          >
            <span className="tname" data-mjolnir="loops-track-name">{t.name.toLowerCase()}</span>
            <span className="meter" data-mjolnir="loops-track-meter" style={{ transform: `scaleX(${Math.min(1, (app.status?.tracks[i]?.level ?? 0) * 2.5)})` }}></span>
          </HoldButton>
        ))}
        {tracks.length < 8 && (
          <Button variant="ghost" data-mjolnir="loops-add-track" className="plain th add" aria-label="add a track" aria-haspopup="menu" onClick={addMenu}>
            +
          </Button>
        )}

        {scenes.slice(0, shown).flatMap((scene, s) => [
          renaming === s ? (
            <Input
              data-mjolnir="section-name" data-at={s}
              key={`h${s}`}
              className="rename"
              type="text"
              aria-label="name of the section"
              maxLength={12}
              defaultValue={scene.name}
              autoFocus
              onBlur={(e) => rename(s, e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setRenaming(-1);
              }}
            />
          ) : (
            <HoldButton
              key={`h${s}`}
              data-mjolnir="loops-row" data-at={s}
              className="row"
              aria-pressed={row === s}
              aria-label={`section ${scene.name}: play the row`}
              onClick={() => playRow(s)}
              onhold={(at) => rowMenu(s, at)}
            >
              {scene.name.length <= 3 ? scene.name.toLowerCase() : s + 1}
            </HoldButton>
          ),
          ...tracks.map((t, i) => {
            if (t.kind === "audio")
              return <span key={`c${s}-${i}`} className="cell kept" data-mjolnir="loops-audio-cell" style={css(trackStyle(t))} />;
            const j = slotAt(i, s);
            const p = t.slots[j];
            const st = app.status?.tracks[i];
            const live = playing() && !app.status?.song_mode && st?.active === j;
            const queued = playing() && st?.queued === j;
            const leaving = live && !!st?.queued_stop;
            return (
              <HoldButton
                key={`c${s}-${i}`}
                data-mjolnir="loops-cell"
                data-section={s}
                data-loop={j}
                data-track={i}
                data-filled={p ? "" : undefined}
                data-live={live ? "" : undefined}
                data-queued={queued ? "" : undefined}
                data-picked={app.track === i && row === s ? "" : undefined}
                className={cx("cell", { filled: !!p, silent: !!t.silent, invite: empty, sel: app.track === i && row === s, live, queued, leaving })}
                style={css(trackStyle(t))}
                aria-label={`${t.name}, section ${scene.name}${p ? (leaving ? ", stopping" : live ? ", playing" : "") : ", empty"}`}
                title={p ? (leaving ? "stops at the bar · click: stop now" : "click: play or stop · double click: open · right click: more") : "open"}
                aria-haspopup="menu"
                onClick={() => cell(i, s)}
                onhold={(at) => cellMenu(i, s, at)}
              >
                {p ? (
                  <>
                    <span className="notes">
                      <NotePreview pattern={p} drums={t.kind === "drums"} />
                    </span>
                    {live && <span className="sweep" style={{ transform: `scaleX(${st?.progress ?? 0})` }}></span>}
                    {queued && <span className="corner"><Led signal="warn" blink /></span>}
                    {leaving && <span className="corner"><Led signal="stop" blink /></span>}
                  </>
                ) : (
                  <span className="plus">+</span>
                )}
              </HoldButton>
            );
          }),
          tracks.length < 8 ? <span key={`e${s}`}></span> : null,
        ])}
      </div>

      {menu && <Menu {...menu} onclose={() => setMenu(null)} />}
    </div>
  );
}
