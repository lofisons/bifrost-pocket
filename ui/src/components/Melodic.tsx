// Inside a melodic track: the piano roll above, and below it something to
// play: a keyboard, or pads of the key's notes (chords, when chords are on).
import { useEffect, useReducer, useRef, useState } from "react";
import { tx } from "../lib/i18n";
import { capture } from "../lib/api";
import Roll from "./Roll";
import Keys from "./Keys";
import NoteDetail from "./NoteDetail";
import { app, act, live, refreshPads, track, pattern, setBars, pasteLoop, capture as keep } from "../lib/app";
import { INTERVALS, intervalFrom, shiftInKey, type ChordKind, type Note } from "../lib/api";
import { css, cx } from "../lib/dom";
import "./Melodic.css";

const LENGTHS: [number, string][] = [[1, "1/16"], [2, "1/8"], [4, "1/4"], [8, "1/2"], [16, "1"]];
const CHORDS: [ChordKind | null, string][] = [[null, "off"], ["triad", "triad"], ["seventh", "7th"], ["sus2", "sus2"], ["sus4", "sus4"], ["power", "5th"]];

type Sheet = "length" | "bars" | "chords" | "edit";

// ---- the keyboard folds away: on a small screen the roll needs the room
const KEPT = "mjolnir.keys";
function firstKeys(): boolean {
  try {
    const kept = localStorage.getItem(KEPT);
    if (kept) return kept === "shown";
  } catch {
    /* private window */
  }
  // out on a screen with room for both; folded on a phone
  return typeof innerHeight === "number" ? innerHeight >= 720 && innerWidth >= 700 : true;
}

export default function Melodic() {
  const t = track();
  // which pads are down: changed in place, each change draws again
  const held = useRef<Record<number, boolean>>({}).current;
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // ---- the whole loop at once: carried to another note or octave, or doubled at an interval
  const pat = pattern();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const [below, setBelow] = useState(false);

  // ---- one sheet at a time, over the roll: the choice asked for, and nothing else on screen
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const toggle = (which: Sheet) => setSheet((s) => (s === which ? null : which));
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

  const bars = pat?.bars ?? 1;
  const lengthName = LENGTHS.find(([n]) => n === app.noteLen)?.[1] ?? "1/8";
  const chordName = CHORDS.find(([m]) => m === (t?.chord_mode ?? null))?.[1] ?? "off";
  const copied = app.clip?.track === app.track && app.clip?.slot === app.section;

  const [keysShown, setKeysShown] = useState(firstKeys);
  function showKeys(on: boolean) {
    setKeysShown(on);
    try {
      localStorage.setItem(KEPT, on ? "shown" : "hidden");
    } catch {
      /* private window */
    }
  }

  async function rewrite(notes: Note[]) {
    app.pick = null;
    await act({ type: "set_notes", track: app.track, slot: app.section, notes });
  }
  /** Carry every note: by octaves, or by notes of the key. Nothing moves if one would fall off the keyboard. */
  async function carry(by: { octaves?: number; degrees?: number }) {
    if (!pat?.notes.length) return;
    const moved = pat.notes.map((n) => ({
      ...n,
      pitch: by.octaves ? n.pitch + 12 * by.octaves : shiftInKey(scale, n.pitch, by.degrees ?? 0),
    }));
    if (moved.some((n) => n.pitch < 0 || n.pitch > 127)) return;
    await rewrite(moved);
  }
  /** Double every note at an interval of the key; a note already there is left alone. */
  async function harmonise(interval: (typeof INTERVALS)[number]) {
    if (!pat?.notes.length) return;
    const have = new Set(pat.notes.map((n) => `${n.start}:${n.pitch}`));
    const added: Note[] = [];
    for (const n of pat.notes) {
      const pitch = intervalFrom(scale, n.pitch, interval, below);
      const key = `${n.start}:${pitch}`;
      if (pitch < 0 || pitch > 127 || have.has(key)) continue;
      have.add(key);
      added.push({ ...n, pitch, velocity: Math.max(0.05, n.velocity * 0.85) });
    }
    if (added.length) await rewrite([...pat.notes, ...added]);
  }

  async function chords(mode: ChordKind | null) {
    await act({ type: "set_chord_mode", track: app.track, mode });
    setSheet(null);
    // chords are spelled by the pads
    if (mode) app.surface = "pads";
    await refreshPads();
  }
  async function octave(by: number) {
    if (!t) return;
    await act({ type: "set_octave", track: app.track, octave: t.octave + by });
    await refreshPads();
  }

  function down(e: React.PointerEvent<HTMLButtonElement>, i: number) {
    capture(e as unknown as PointerEvent);
    app.pad = i;
    held[i] = true;
    redraw();
    const r = (e.currentTarget as Element).getBoundingClientRect();
    const height = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    live({ type: "pad_on", track: app.track, pad: i, velocity: 0.5 + 0.5 * height });
  }
  function up(i: number) {
    if (!held[i]) return;
    held[i] = false;
    redraw();
    live({ type: "pad_off", track: app.track, pad: i });
  }

  if (!t) return null;
  return (
    <div className="melodic" data-s="Melodic">
      {/* one line of tools; a picked note takes it over with its own */}
      <div className="bar">
        {app.pick && pat ? (
          <NoteDetail inline />
        ) : (
          <>
            <button className="tool" aria-expanded={sheet === "length"} aria-pressed={sheet === "length"} aria-label={`note length: ${lengthName}`} onClick={() => toggle("length")}>
              <span className="label">{tx("note")}</span>
              {lengthName}
            </button>
            <button className="tool" aria-expanded={sheet === "bars"} aria-pressed={sheet === "bars"} aria-label={`bars: ${bars}`} onClick={() => toggle("bars")}>
              <span className="label">bars</span>
              {bars}
            </button>
            <button className="tool" aria-expanded={sheet === "chords"} aria-pressed={sheet === "chords"} aria-label={`chords: ${chordName}`} onClick={() => toggle("chords")}>
              <span className="label">{tx("chords")}</span>
              {chordName}
            </button>
            <span className="grow"></span>
            <button className="tool" aria-expanded={sheet === "edit"} aria-pressed={sheet === "edit"} onClick={() => toggle("edit")}>
              {tx("edit")}
            </button>
          </>
        )}
      </div>

      <div className="stage">
        <Roll />
        {sheet && (
          <>
            {/* a touch on the roll behind an open sheet closes it, and writes nothing */}
            <button className="veil" aria-label="close" onClick={() => setSheet(null)}></button>
            <div className="sheet" role="group" aria-label={sheet}>
              {sheet === "length" ? (
                <div className="line">
                  <span className="label">{tx("note")}</span>
                  {LENGTHS.map(([n, name], i) => (
                    <button
                      key={i}
                      className="opt"
                      aria-pressed={app.noteLen === n}
                      onClick={() => {
                        app.noteLen = n;
                        setSheet(null);
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              ) : sheet === "bars" ? (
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
                </div>
              ) : sheet === "chords" ? (
                <div className="line">
                  <span className="label">{tx("chords")}</span>
                  {CHORDS.map(([mode, name], i) => (
                    <button key={i} className="opt" aria-pressed={(t.chord_mode ?? null) === mode} onClick={() => chords(mode)}>
                      {name}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <div className="line" role="group" aria-label={tx("move")}>
                    <span className="label">{tx("move")}</span>
                    <span className="pair">
                      <button className="opt" disabled={!pat?.notes.length} aria-label="octave lower" onClick={() => carry({ octaves: -1 })}>
                        −
                      </button>
                      <span className="unit">{tx("octave")}</span>
                      <button className="opt" disabled={!pat?.notes.length} aria-label="octave higher" onClick={() => carry({ octaves: 1 })}>
                        +
                      </button>
                    </span>
                    <span className="pair">
                      <button className="opt" disabled={!pat?.notes.length} aria-label="note lower" onClick={() => carry({ degrees: -1 })}>
                        −
                      </button>
                      <span className="unit">{tx("note")}</span>
                      <button className="opt" disabled={!pat?.notes.length} aria-label="note higher" onClick={() => carry({ degrees: 1 })}>
                        +
                      </button>
                    </span>
                  </div>
                  <div className="line" role="group" aria-label={tx("harmony")}>
                    <span className="label">{tx("harmony")}</span>
                    <button className="opt" aria-pressed={!below} onClick={() => setBelow(false)}>
                      {tx("above")}
                    </button>
                    <button className="opt" aria-pressed={below} onClick={() => setBelow(true)}>
                      {tx("below")}
                    </button>
                    <span className="sep"></span>
                    {INTERVALS.map((iv, i) => (
                      <button key={i} className="opt" disabled={!pat?.notes.length} onClick={() => harmonise(iv)}>
                        {tx(iv.name)}
                      </button>
                    ))}
                  </div>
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
      </div>

      {/* what plays the track by hand; folded away, the roll has the whole screen */}
      <div className="playbar">
        <button
          className="tool"
          aria-expanded={keysShown}
          aria-pressed={keysShown && app.surface === "keys"}
          onClick={() => (keysShown && app.surface === "keys" ? showKeys(false) : ((app.surface = "keys"), showKeys(true)))}
        >
          {tx("keys")}
        </button>
        <button
          className="tool"
          aria-expanded={keysShown}
          aria-pressed={keysShown && app.surface === "pads"}
          onClick={() => (keysShown && app.surface === "pads" ? showKeys(false) : ((app.surface = "pads"), showKeys(true)))}
        >
          pads
        </button>
        <span className="grow"></span>
        <button className="tool" title="keep what you just played as this loop" onClick={keep}>
          {tx("capture")}
        </button>
        <span className="pair">
          <button className="tool sq" aria-label="octave down" onClick={() => octave(-1)}>
            −
          </button>
          <span className="unit" aria-label="octave">
            {t.octave}
          </span>
          <button className="tool sq" aria-label="octave up" onClick={() => octave(1)}>
            +
          </button>
        </span>
      </div>

      {keysShown && (
        <div className="surface">
          {app.surface === "keys" ? (
            <Keys />
          ) : (
            <div className="pads" role="group" aria-label="pads">
              {app.pads.map((pad, i) => (
                <button
                  key={i}
                  className={cx("pad", { hit: held[i], root: pad.root })}
                  style={css(`grid-row: ${4 - Math.floor(i / 4)}; grid-column: ${(i % 4) + 1}`)}
                  onPointerDown={(e) => down(e, i)}
                  onPointerUp={() => up(i)}
                  onPointerCancel={() => up(i)}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <span className="name">{pad.label.toLowerCase()}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
