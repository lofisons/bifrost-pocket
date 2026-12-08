// Inside a track: its loop for the section on screen, as steps and pads,
// or its sound. The way back to the loops is always top left.
import { useState } from "react";
import { Icon } from "./lofisounds/react/Icon";
import { tx } from "../lib/i18n";
import Play from "./Play";
import Melodic from "./Melodic";
import Sound from "./Sound";
import Menu, { type MenuItem } from "./kit/Menu";
import { app, selectTrack, selectSection, trackStyle, track, slotAt, rowNow } from "../lib/app";
import { css, cx } from "../lib/dom";
import "./Track.css";
import { Button } from "./kit/Button";
import Tabs from "./kit/Tabs";
import Toggle from "./kit/Toggle";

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
        note: t?.slots[slotAt(app.track, i)] ? tx("loop") : undefined,
        on: i === rowNow(),
        pick: () => void selectSection(i),
      })),
    });
  }

  return (
    <>
      <div className="track from-right" data-s="Track" data-mjolnir="track">
        {/* one line: the way back, the tracks, the section, and the track's sound */}
        <div className="head">
          <Button data-mjolnir="track-back" className="back" aria-label="back to the loops" onClick={() => (app.open = false)}>
            <Icon name="back" />
            <span className="word">loops</span>
          </Button>
          <Tabs
            name="track-tab"
            className="tabs"
            label="tracks"
            value={String(app.track)}
            items={tracks.map((t, i) => ({
              value: String(i),
              at: i,
              style: css(trackStyle(t)),
              label: (
                <>
                  <span className="chip"></span>
                  <span className="tname">{t.name.toLowerCase()}</span>
                </>
              ),
            }))}
            onChange={(v) => selectTrack(Number(v))}
          />
          <Button data-mjolnir="track-section" className="sec" aria-haspopup="menu" aria-label={`section ${scenes[rowNow()]?.name ?? ""}`} onClick={sections}>
            <span className="label">{tx("section")}</span>
            {letter(rowNow())}
          </Button>
          {!wide && (
            <Toggle name="pane-sound" className="pane" pressed={app.pane === "sound"} onPressed={(on) => (app.pane = on ? "sound" : "notes")}>
              {tx("sound")}
            </Toggle>
          )}
        </div>
        <div className="body">
          {track()?.kind === "audio" ? (
            // recordings from Bifrost: they are placed and heard on the timeline
            <p className="kept" data-mjolnir="track-audio">
              {tx("an audio track: its recordings play on the timeline")}
            </p>
          ) : app.pane === "sound" && !wide ? (
            <Sound />
          ) : track()?.kind === "melodic" ? (
            <Melodic key={app.track} />
          ) : (
            <Play />
          )}
        </div>
      </div>
      {menu && <Menu {...menu} onclose={() => setMenu(null)} />}
    </>
  );
}
