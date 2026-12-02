// The play face: sixteen step keys for the selected pad, and sixteen pads.
// The whole beat shows at once: one lane of sixteen steps for every pad the
// loop uses, so a rhythm is read and written without paging through sounds.
import { useEffect, useReducer, useRef, useState } from "react";
import { learnable } from "../lib/controllers/index";
import { tx } from "../lib/i18n";
import { app, act, live, pattern, playhead, toggleStep, setBars, pasteLoop, capture as keep } from "../lib/app";
import NoteDetail from "./NoteDetail";
import { TICKS_PER_STEP, capture } from "../lib/api";
import { css, cx } from "../lib/dom";
import "./Play.css";

type Sheet = "bars" | "edit";
const KEPT = "mjolnir.pads";
// the computer keyboard plays the pads, laid out as they are on screen
const KEYS = "zxcvasdfqwer1234";

// use:learnable on each pad
const learn = (node: HTMLElement | null) => {
  if (!node) return;
  const h = learnable(node);
  return () => h.destroy();
};

export default function Play() {
  const head = playhead();
  const pat = pattern();
  const bars = pat?.bars ?? 1;
  const held = useRef<Record<number, boolean>>({});
  const [, redraw] = useReducer((x: number) => x + 1, 0);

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

  // a long press (or a right click) on a lit step picks it without switching it off
  const pressing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picked = useRef(false);
  const pickStep = (i: number, pitch: number) => (app.pick = { start: (app.page * 16 + i) * TICKS_PER_STEP, pitch });
  function stepDown(e: React.PointerEvent, i: number, pitch: number, lit: boolean) {
    // the right button asks about a step; it never writes one
    if (e.pointerType === "mouse" && e.button !== 0) return void (picked.current = true);
    picked.current = false;
    if (!lit) return;
    pressing.current = setTimeout(() => {
      picked.current = true;
      pickStep(i, pitch);
    }, 320);
  }
  function stepUp(i: number, pitch: number) {
    if (pressing.current) clearTimeout(pressing.current);
    pressing.current = null;
    if (!picked.current) void toggleStep(app.page * 16 + i, pitch);
  }
  const isPicked = (i: number, pitch: number) => app.pick?.pitch === pitch && app.pick?.start === (app.page * 16 + i) * TICKS_PER_STEP;

  /** A lane's name plays its pad and takes it in hand. */
  function laneDown(e: React.PointerEvent, i: number) {
    capture(e.nativeEvent);
    app.pad = i;
    held.current[i] = true;
    redraw();
    live({ type: "pad_on", track: app.track, pad: i, velocity: 0.85 });
  }

  function down(e: React.PointerEvent, i: number) {
    capture(e.nativeEvent);
    app.pad = i;
    held.current[i] = true;
    redraw();
    // the higher on the pad, the harder the hit
    const r = (e.currentTarget as Element).getBoundingClientRect();
    const height = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    live({ type: "pad_on", track: app.track, pad: i, velocity: 0.5 + 0.5 * height });
  }
  function up(i: number) {
    if (!held.current[i]) return;
    held.current[i] = false;
    redraw();
    live({ type: "pad_off", track: app.track, pad: i });
  }

  function keydown(e: KeyboardEvent) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const i = KEYS.indexOf(e.key.toLowerCase());
    if (i < 0 || i >= app.pads.length) return;
    app.pad = i;
    held.current[i] = true;
    redraw();
    live({ type: "pad_on", track: app.track, pad: i, velocity: 0.85 });
  }
  function keyup(e: KeyboardEvent) {
    const i = KEYS.indexOf(e.key.toLowerCase());
    if (i >= 0) up(i);
  }
  const handlers = useRef({ keydown, keyup });
  handlers.current = { keydown, keyup };
  useEffect(() => {
    const kd = (e: KeyboardEvent) => handlers.current.keydown(e);
    const ku = (e: KeyboardEvent) => handlers.current.keyup(e);
    addEventListener("keydown", kd);
    addEventListener("keyup", ku);
    return () => {
      removeEventListener("keydown", kd);
      removeEventListener("keyup", ku);
    };
  }, []);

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
            <button className="tool" aria-expanded={sheet === "bars"} aria-pressed={sheet === "bars"} aria-label={`bars: ${bars}`} onClick={() => toggle("bars")}>
              <span className="label">bars</span>
              {bars}
            </button>
            {bars > 1 && (
              <span className="pages" role="group" aria-label={tx("showing bar")}>
                {Array.from({ length: bars }, (_, i) => i).map((b) => (
                  <button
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
                  </button>
                ))}
              </span>
            )}
            <span className="grow"></span>
            <button className="tool" title="keep what you just played as this loop" onClick={keep}>
              {tx("capture")}
            </button>
            <button className="tool" aria-expanded={sheet === "edit"} aria-pressed={sheet === "edit"} onClick={() => toggle("edit")}>
              {tx("edit")}
            </button>
          </>
        )}
      </div>

      <div className={cx("stage", { tall: !padsShown })}>
        <div className="lanes" role="group" aria-label="steps">
          {lanes.map((lane) => {
            const on = lit.get(lane.pitch);
            return (
              <div className="lane" key={lane.i}>
                <button
                  className="who"
                  aria-pressed={app.pad === lane.i}
                  aria-label={`${lane.name}: play`}
                  onPointerDown={(e) => laneDown(e, lane.i)}
                  onPointerUp={() => up(lane.i)}
                  onPointerCancel={() => up(lane.i)}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {lane.name}
                </button>
                {Array.from({ length: 16 }, (_, i) => {
                  const isOn = !!on?.has(i);
                  return (
                    <button
                      key={i}
                      className={cx("step", { beat: i % 4 === 0, head: head === app.page * 16 + i, picked: isPicked(i, lane.pitch) })}
                      aria-pressed={isOn}
                      aria-label={`${lane.name}, step ${i + 1}`}
                      onPointerDown={(e) => stepDown(e, i, lane.pitch, isOn)}
                      onPointerUp={() => stepUp(i, lane.pitch)}
                      onPointerLeave={() => pressing.current && clearTimeout(pressing.current)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (isOn) pickStep(i, lane.pitch);
                      }}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggleStep(app.page * 16 + i, lane.pitch)}
                    ></button>
                  );
                })}
              </div>
            );
          })}
          <p className="hint label">{tx("a pad you play gets a lane of its own")}</p>
        </div>
      </div>

      {sheet && (
        <>
          <button className="veil" aria-label="close" onClick={() => setSheet(null)}></button>
          <div className="sheet" role="group" aria-label={sheet}>
            {sheet === "bars" ? (
              <div className="line">
                <span className="label">bars</span>
                {[1, 2, 4, 8].map((b, i) => (
                  <button
                    key={i}
                    className="opt"
                    aria-pressed={bars === b}
                    onClick={() => {
                      void setBars(b);
                      setSheet(null);
                    }}
                  >
                    {b}
                  </button>
                ))}
                {bars > 1 && (
                  <>
                    <span className="sep"></span>
                    <button className="opt" aria-pressed={follow} onClick={() => setFollow(!follow)}>
                      {tx("follow")}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="line" role="group" aria-label={tx("start from a loop")}>
                  <button
                    className="opt"
                    data-mjolnir="start-from-loop"
                    onClick={() => {
                      app.shelf = { track: app.track, slot: app.section };
                      setSheet(null);
                    }}
                  >
                    {tx("start from a loop")}
                  </button>
                </div>
                <div className="line" role="group" aria-label={tx("a beat to start from")}>
                  <span className="label">{tx("a beat to start from")}</span>
                  {grooves
                    .filter((g) => g.kind !== "hats")
                    .map((g, i) => (
                      <button key={i} className="opt" onClick={() => groove(g.id)}>
                        {g.label.toLowerCase()}
                      </button>
                    ))}
                </div>
                <div className="line" role="group" aria-label={tx("hats over it")}>
                  <span className="label">{tx("hats over it")}</span>
                  {grooves
                    .filter((g) => g.kind === "hats")
                    .map((g, i) => (
                      <button key={i} className="opt" onClick={() => groove(g.id)}>
                        {g.label.toLowerCase().replace(/^hats: /, "")}
                      </button>
                    ))}
                </div>
                <div className="line" role="group" aria-label="loop">
                  <span className="label">loop</span>
                  <button className="opt" disabled={!pat} aria-pressed={copied} onClick={() => (app.clip = { track: app.track, slot: app.section })}>
                    {copied ? tx("copied") : tx("copy")}
                  </button>
                  <button className="opt" disabled={!app.clip || copied} onClick={pasteLoop}>
                    {tx("paste")}
                  </button>
                  <button className="opt" disabled={!pat} onClick={() => act({ type: "quantize", track: app.track, slot: app.section })}>
                    {tx("snap")}
                  </button>
                  {!!pat?.automation.length && (
                    <button className="opt" onClick={() => act({ type: "clear_automation", track: app.track, slot: app.section, param: null })}>
                      {tx("forget knob moves")}
                    </button>
                  )}
                  <button className="opt" disabled={!pat} onClick={() => act({ type: "delete_pattern", track: app.track, slot: app.section })}>
                    {tx("clear")}
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div className="playbar">
        <button className="tool" aria-expanded={padsShown} aria-pressed={padsShown} onClick={() => showPads(!padsShown)}>
          pads
        </button>
        <span className="grow"></span>
        <span className="label what">{(app.pads[app.pad]?.label ?? "").toLowerCase()}</span>
      </div>

      {padsShown && (
        <div className="pads" role="group" aria-label="pads">
          {app.pads.map((pad, i) => (
            <button
              key={i}
              ref={learn}
              className={cx("pad", { hit: held.current[i] || sounding.has(pad.pitches[0]), sel: app.pad === i, root: pad.root })}
              data-mjolnir="pad"
              aria-label={`pad ${i + 1}`}
              style={css(`grid-row: ${4 - Math.floor(i / 4)}; grid-column: ${(i % 4) + 1}`)}
              onPointerDown={(e) => down(e, i)}
              onPointerUp={() => up(i)}
              onPointerCancel={() => up(i)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span className="n">
                {String(i + 1).padStart(2, "0")}
                {used.has(pad.pitches[0]) ? " ·" : ""}
              </span>
              <span className="name">{pad.label.toLowerCase()}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
