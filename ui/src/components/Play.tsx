// The play face: sixteen step keys for the selected pad, and sixteen pads.
// The whole beat shows at once: one lane of sixteen steps for every pad the
// loop uses, so a rhythm is read and written without paging through sounds.
import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
import { app, act, live, pattern, playhead, toggleStep, setBars, pasteLoop, capture as keep, rowNow } from "../lib/app";
import NoteDetail from "./NoteDetail";
import { TICKS_PER_STEP } from "../lib/api";
import { cx } from "../lib/dom";
import Pads from "./kit/Pads";
import { StepLane } from "./lofisounds/react/Pads";
import "./Play.css";
import Toggle from "./kit/Toggle";
import { Button } from "./kit/Button";

type Sheet = "bars" | "edit";
const KEPT = "mjolnir.pads";

export default function Play() {
  const head = playhead();
  const pat = pattern();
  const bars = pat?.bars ?? 1;

  /** Pads whose sound already has steps in this loop. */
  const used = new Set<number>();
  for (const n of pat?.notes ?? []) used.add(n.pitch);
  /** What sounds at the playhead, to light the pads the loop is hitting. */
  const sounding = new Set<number>();
  if (head >= 0 && pat) for (const n of pat.notes) if (Math.round(n.start / TICKS_PER_STEP) === head) sounding.add(n.pitch);

  /** The lanes: the kit's first four pads, every pad with steps in this loop, and the pad in hand. */
  const lanes = (() => {
    const show = new Set<number>();
    app.pads.forEach((pad, i) => {
      if (used.has(pad.pitches[0])) show.add(i);
    });
    // the kit's first four stay, so a lane never leaves while a beat is being written
    for (let i = 0; i < Math.min(4, app.pads.length); i++) show.add(i);
    if (app.pads[app.pad]) show.add(app.pad);
    return [...show].sort((a, b) => a - b).map((i) => ({ i, name: app.pads[i].label.toLowerCase(), pitch: app.pads[i].pitches[0] }));
  })();
  /** The steps lit on this page, by pitch. */
  const lit = (() => {
    const map = new Map<number, Set<number>>();
    const base = app.page * 16;
    for (const n of pat?.notes ?? []) {
      const i = Math.round(n.start / TICKS_PER_STEP) - base;
      if (i < 0 || i > 15) continue;
      if (!map.has(n.pitch)) map.set(n.pitch, new Set());
      map.get(n.pitch)!.add(i);
    }
    return map;
  })();

  // ---- one sheet at a time over the lanes, as in the roll
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const toggle = (which: Sheet) => setSheet(sheet === which ? null : which);
  // Escape closes an open sheet, and only that: it is answered before the app hears it
  useEffect(() => {
    if (!sheet) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setSheet(null);
    };
    addEventListener("keydown", esc, true);
    return () => removeEventListener("keydown", esc, true);
  }, [sheet]);

  const copied = app.clip?.track === app.track && app.clip?.slot === app.section;
  const grooves = app.info?.catalog.grooves ?? [];
  async function groove(id: string) {
    setSheet(null);
    await act({ type: "load_groove", track: app.track, slot: app.section, groove: id });
  }

  // ---- the pads fold away, like the keyboard
  const [padsShown, setPadsShown] = useState(() => {
    try {
      return localStorage.getItem(KEPT) !== "hidden";
    } catch {
      return true;
    }
  });
  function showPads(on: boolean) {
    setPadsShown(on);
    try {
      localStorage.setItem(KEPT, on ? "shown" : "hidden");
    } catch {
      /* private window */
    }
  }

  const pickStep = (i: number, pitch: number) => (app.pick = { start: (app.page * 16 + i) * TICKS_PER_STEP, pitch });
  const isPicked = (i: number, pitch: number) => app.pick?.pitch === pitch && app.pick?.start === (app.page * 16 + i) * TICKS_PER_STEP;

  // while playing, the step keys follow the bar being played
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    if (head >= 0 && bars > 1 && follow) app.page = Math.floor(head / 16);
  }, [head, bars, follow]);

  return (
    <div className="play" data-s="Play">
      {/* one line of tools; a held step takes it over with its own */}
      <div className="bar">
        {app.pick && pat ? (
          <NoteDetail named={false} inline />
        ) : (
          <>
            <Button data-pocket="loop-bars" className="tool" aria-expanded={sheet === "bars"} aria-pressed={sheet === "bars"} aria-label={`bars: ${bars}`} onClick={() => toggle("bars")}>
              <span className="label">bars</span>
              {bars}
            </Button>
            {bars > 1 && (
              <span className="pages" role="group" aria-label={tx("showing bar")}>
                {Array.from({ length: bars }, (_, i) => i).map((b) => (
                  <Button
                    data-pocket="loop-page" data-at={b}
                    key={b}
                    className={cx("tool sq", { now: head >= 0 && Math.floor(head / 16) === b })}
                    aria-pressed={app.page === b}
                    aria-label={`${tx("showing bar")} ${b + 1}`}
                    onClick={() => {
                      app.page = b;
                      setFollow(false);
                    }}
                  >
                    {b + 1}
                  </Button>
                ))}
              </span>
            )}
            <span className="grow"></span>
            <Button data-pocket="capture" className="tool" title="keep what you just played as this loop" onClick={keep}>
              {tx("capture")}
            </Button>
            <Button data-pocket="loop-edit" className="tool" aria-expanded={sheet === "edit"} aria-pressed={sheet === "edit"} onClick={() => toggle("edit")}>
              {tx("edit")}
            </Button>
          </>
        )}
      </div>

      <div className={cx("stage", { tall: !padsShown })}>
        <div className="lanes" data-pocket="step-lanes" role="group" aria-label="steps">
          {lanes.map((lane) => {
            const on = lit.get(lane.pitch) ?? new Set<number>();
            const picked = Array.from({ length: 16 }, (_, i) => i).find((i) => isPicked(i, lane.pitch));
            return (
              <StepLane
                key={lane.i}
                className="lane"
                label={lane.name}
                steps={Array.from({ length: 16 }, (_, i) => ({ on: on.has(i) }))}
                playing={head >= 0 && Math.floor(head / 16) === app.page ? head % 16 : null}
                picked={picked ?? null}
                active={app.pad === lane.i}
                onToggle={(i) => void toggleStep(app.page * 16 + i, lane.pitch)}
                onPick={(i) => pickStep(i, lane.pitch)}
                onPlay={(velocity) => {
                  app.pad = lane.i;
                  live({ type: "pad_on", track: app.track, pad: lane.i, velocity });
                }}
                onRelease={() => live({ type: "pad_off", track: app.track, pad: lane.i })}
              />
            );
          })}
          <p className="hint label">{tx("a pad you play gets a lane of its own")}</p>
        </div>
      </div>

      {sheet && (
        <>
          <Button data-pocket="sheet-close" className="veil" aria-label="close" onClick={() => setSheet(null)}></Button>
          <div className="sheet" data-pocket="loop-sheet" role="group" aria-label={sheet}>
            {sheet === "bars" ? (
              <div className="line">
                <span className="label">bars</span>
                {[1, 2, 4, 8].map((b, i) => (
                  <Button
                    data-pocket="loop-bars" data-at={b}
                    key={i}
                    className="opt"
                    aria-pressed={bars === b}
                    onClick={() => {
                      void setBars(b);
                      setSheet(null);
                    }}
                  >
                    {b}
                  </Button>
                ))}
                {bars > 1 && (
                  <>
                    <span className="sep"></span>
                    <Toggle name="follow" className="opt" pressed={follow} onPressed={setFollow}>
                      {tx("follow")}
                    </Toggle>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="line" role="group" aria-label={tx("start from a loop")}>
                  <Button
                    className="opt"
                    data-pocket="start-from-loop"
                    onClick={() => {
                      app.shelf = { track: app.track, slot: app.section, row: rowNow() };
                      setSheet(null);
                    }}
                  >
                    {tx("start from a loop")}
                  </Button>
                </div>
                <div className="line" role="group" aria-label={tx("a beat to start from")}>
                  <span className="label">{tx("a beat to start from")}</span>
                  {grooves
                    .filter((g) => g.kind !== "hats")
                    .map((g, i) => (
                      <Button data-pocket="groove" data-at={g.id} key={i} className="opt" onClick={() => groove(g.id)}>
                        {g.label.toLowerCase()}
                      </Button>
                    ))}
                </div>
                <div className="line" role="group" aria-label={tx("hats over it")}>
                  <span className="label">{tx("hats over it")}</span>
                  {grooves
                    .filter((g) => g.kind === "hats")
                    .map((g, i) => (
                      <Button data-pocket="groove" data-at={g.id} key={i} className="opt" onClick={() => groove(g.id)}>
                        {g.label.toLowerCase().replace(/^hats: /, "")}
                      </Button>
                    ))}
                </div>
                <div className="line" role="group" aria-label="loop">
                  <span className="label">loop</span>
                  <Button data-pocket="loop-copy" className="opt" disabled={!pat} aria-pressed={copied} onClick={() => (app.clip = { track: app.track, slot: app.section })}>
                    {copied ? tx("copied") : tx("copy")}
                  </Button>
                  <Button data-pocket="loop-paste" className="opt" disabled={!app.clip || copied} onClick={pasteLoop}>
                    {tx("paste")}
                  </Button>
                  <Button data-pocket="loop-snap" className="opt" disabled={!pat} onClick={() => act({ type: "quantize", track: app.track, slot: app.section })}>
                    {tx("snap")}
                  </Button>
                  {!!pat?.automation.length && (
                    <Button data-pocket="loop-forget-moves" className="opt" onClick={() => act({ type: "clear_automation", track: app.track, slot: app.section, param: null })}>
                      {tx("forget knob moves")}
                    </Button>
                  )}
                  <Button data-pocket="loop-clear" className="opt" disabled={!pat} onClick={() => act({ type: "delete_pattern", track: app.track, slot: app.section })}>
                    {tx("clear")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div className="playbar">
        <Button data-pocket="surface-pads" className="tool" aria-expanded={padsShown} aria-pressed={padsShown} onClick={() => showPads(!padsShown)}>
          pads
        </Button>
        <span className="grow"></span>
        <span className="label what">{(app.pads[app.pad]?.label ?? "").toLowerCase()}</span>
      </div>

      {padsShown && <Pads used={used} lit={new Set(app.pads.flatMap((pad, i) => (sounding.has(pad.pitches[0]) ? [i] : [])))} />}
    </div>
  );
}
