// Inside a track: its loop for the section on screen, as steps and pads,
// or its sound. The way back to the loops is always top left.
import { useState } from "react";
import { Icon } from "./lofisounds/react/Icon";
import { tx } from "../lib/i18n";
import Play from "./Play";
import Melodic from "./Melodic";
import Sound from "./Sound";
import Menu, { type MenuItem } from "./kit/Menu";
import { app, selectTrack, selectSection, trackStyle, track } from "../lib/app";
import { css, cx } from "../lib/dom";
import "./Track.css";

export default function Track({ wide = false }: { wide?: boolean }) {
  const tracks = app.project?.tracks ?? [];
  const scenes = app.project?.scenes ?? [];
  const letter = (i: number) => {
    const n = scenes[i]?.name ?? "";
    return n && n.length <= 3 ? n.toLowerCase() : String(i + 1);
  };

  // the section on screen is one word; the others are a touch away
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MenuItem[] } | null>(null);
  function sections(e: React.MouseEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = track();
    setMenu({
      x: b.right - 168,
      y: b.bottom + 4,
      title: tx("section"),
      items: scenes.map((_, i) => ({
        // a dot marks the sections where this track already has a loop
        label: letter(i),
        note: t?.slots[i] ? tx("loop") : undefined,
        on: i === app.section,
        pick: () => void selectSection(i),
      })),
    });
  }

  return (
    <>
      <div className="track from-right" data-s="Track" data-mjolnir="track">
        {/* one line: the way back, the tracks, the section, and the track's sound */}
        <div className="head">
          <button data-mjolnir="track-back" className="back" aria-label="back to the loops" onClick={() => (app.open = false)}>
            <Icon name="back" />
            <span className="word">loops</span>
          </button>
          <div className="tabs" role="tablist" aria-label="tracks">
            {tracks.map((t, i) => (
              <button data-mjolnir="track-tab" data-at={i} key={i} className="plain tab" role="tab" aria-selected={app.track === i} style={css(trackStyle(t))} onClick={() => selectTrack(i)}>
                <span className="chip"></span>
                <span className="tname">{t.name.toLowerCase()}</span>
              </button>
            ))}
          </div>
          <button data-mjolnir="track-section" className="sec" aria-haspopup="menu" aria-label={`section ${scenes[app.section]?.name ?? ""}`} onClick={sections}>
            <span className="label">{tx("section")}</span>
            {letter(app.section)}
          </button>
          {!wide && (
            <button
              data-mjolnir="pane-sound"
              className={cx("pane", { on: app.pane === "sound" })}
              role="tab"
              aria-selected={app.pane === "sound"}
              onClick={() => (app.pane = app.pane === "sound" ? "notes" : "sound")}
            >
              {tx("sound")}
            </button>
          )}
        </div>
        <div className="body">
          {app.pane === "sound" && !wide ? <Sound /> : track()?.kind === "melodic" ? <Melodic key={app.track} /> : <Play />}
        </div>
      </div>
      {menu && <Menu {...menu} onclose={() => setMenu(null)} />}
    </>
  );
}
