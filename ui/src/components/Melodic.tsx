// Inside a melodic track: the piano roll above, and below it something to
// play: a keyboard, or pads of the key's notes (chords, when chords are on).
import { useEffect, useState } from "react";
import { tx } from "../lib/i18n";
import Roll from "./kit/Roll";
import Keys from "./kit/Keys";
import Pads from "./kit/Pads";
import NoteDetail from "./NoteDetail";
import { app, act, refreshPads, track, pattern, setBars, pasteLoop, capture as keep, rowNow } from "../lib/app";
import { INTERVALS, intervalFrom, shiftInKey, type ChordKind, type Note } from "../lib/api";
import "./Melodic.css";
import { Button } from "./kit/Button";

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

  if (!t) return null;
  return (
    <div className="melodic" data-s="Melodic" data-mjolnir="melodic">
      {/* one line of tools; a picked note takes it over with its own */}
      <div className="bar">
        {app.pick && pat ? (
          <NoteDetail inline />
        ) : (
          <>
            <Button data-mjolnir="note-length" className="tool" aria-expanded={sheet === "length"} aria-pressed={sheet === "length"} aria-label={`note length: ${lengthName}`} onClick={() => toggle("length")}>
              <span className="label">{tx("note")}</span>
              {lengthName}
            </Button>
            <Button data-mjolnir="loop-bars" className="tool" aria-expanded={sheet === "bars"} aria-pressed={sheet === "bars"} aria-label={`bars: ${bars}`} onClick={() => toggle("bars")}>
              <span className="label">bars</span>
              {bars}
            </Button>
            <Button data-mjolnir="chords" className="tool" aria-expanded={sheet === "chords"} aria-pressed={sheet === "chords"} aria-label={`chords: ${chordName}`} onClick={() => toggle("chords")}>
              <span className="label">{tx("chords")}</span>
              {chordName}
            </Button>
            <span className="grow"></span>
            <Button data-mjolnir="loop-edit" className="tool" aria-expanded={sheet === "edit"} aria-pressed={sheet === "edit"} onClick={() => toggle("edit")}>
              {tx("edit")}
            </Button>
          </>
        )}
      </div>

      <div className="stage">
        <Roll />
        {sheet && (
          <>
            {/* a touch on the roll behind an open sheet closes it, and writes nothing */}
            <Button data-mjolnir="sheet-close" className="veil" aria-label="close" onClick={() => setSheet(null)}></Button>
            <div className="sheet" data-mjolnir="loop-sheet" role="group" aria-label={sheet}>
              {sheet === "length" ? (
                <div className="line">
                  <span className="label">{tx("note")}</span>
                  {LENGTHS.map(([n, name], i) => (
                    <Button
                      data-mjolnir="note-length" data-at={i}
                      key={i}
                      className="opt"
                      aria-pressed={app.noteLen === n}
                      onClick={() => {
                        app.noteLen = n;
                        setSheet(null);
                      }}
                    >
                      {name}
                    </Button>
                  ))}
                </div>
              ) : sheet === "bars" ? (
                <div className="line">
                  <span className="label">bars</span>
                  {[1, 2, 4, 8].map((b, i) => (
                    <Button
                      data-mjolnir="loop-bars" data-at={b}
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
                </div>
              ) : sheet === "chords" ? (
                <div className="line">
                  <span className="label">{tx("chords")}</span>
                  {CHORDS.map(([mode, name], i) => (
                    <Button data-mjolnir="chords" data-at={i} key={i} className="opt" aria-pressed={(t.chord_mode ?? null) === mode} onClick={() => chords(mode)}>
                      {name}
                    </Button>
                  ))}
                </div>
              ) : (
                <>
                  <div className="line" role="group" aria-label={tx("move")}>
                    <span className="label">{tx("move")}</span>
                    <span className="pair">
                      <Button data-mjolnir="octave-lower" className="opt" disabled={!pat?.notes.length} aria-label="octave lower" onClick={() => carry({ octaves: -1 })}>
                        −
                      </Button>
                      <span className="unit">{tx("octave")}</span>
                      <Button data-mjolnir="octave-higher" className="opt" disabled={!pat?.notes.length} aria-label="octave higher" onClick={() => carry({ octaves: 1 })}>
                        +
                      </Button>
                    </span>
                    <span className="pair">
                      <Button data-mjolnir="note-lower" className="opt" disabled={!pat?.notes.length} aria-label="note lower" onClick={() => carry({ degrees: -1 })}>
                        −
                      </Button>
                      <span className="unit">{tx("note")}</span>
                      <Button data-mjolnir="note-higher" className="opt" disabled={!pat?.notes.length} aria-label="note higher" onClick={() => carry({ degrees: 1 })}>
                        +
                      </Button>
                    </span>
                  </div>
                  <div className="line" role="group" aria-label={tx("harmony")}>
                    <span className="label">{tx("harmony")}</span>
                    <Button data-mjolnir="harmony-above" className="opt" aria-pressed={!below} onClick={() => setBelow(false)}>
                      {tx("above")}
                    </Button>
                    <Button data-mjolnir="harmony-below" className="opt" aria-pressed={below} onClick={() => setBelow(true)}>
                      {tx("below")}
                    </Button>
                    <span className="sep"></span>
                    {INTERVALS.map((iv, i) => (
                      <Button data-mjolnir="harmony" data-at={i} key={i} className="opt" disabled={!pat?.notes.length} onClick={() => harmonise(iv)}>
                        {tx(iv.name)}
                      </Button>
                    ))}
                  </div>
                  <div className="line" role="group" aria-label={tx("start from a loop")}>
                    <Button
                      className="opt"
                      data-mjolnir="start-from-loop"
                      onClick={() => {
                        app.shelf = { track: app.track, slot: app.section, row: rowNow() };
                        setSheet(null);
                      }}
                    >
                      {tx("start from a loop")}
                    </Button>
                  </div>
                  <div className="line" role="group" aria-label="loop">
                    <span className="label">loop</span>
                    <Button data-mjolnir="loop-copy" className="opt" disabled={!pat} aria-pressed={copied} onClick={() => (app.clip = { track: app.track, slot: app.section })}>
                      {copied ? tx("copied") : tx("copy")}
                    </Button>
                    <Button data-mjolnir="loop-paste" className="opt" disabled={!app.clip || copied} onClick={pasteLoop}>
                      {tx("paste")}
                    </Button>
                    <Button data-mjolnir="loop-snap" className="opt" disabled={!pat} onClick={() => act({ type: "quantize", track: app.track, slot: app.section })}>
                      {tx("snap")}
                    </Button>
                    {!!pat?.automation.length && (
                      <Button data-mjolnir="loop-forget-moves" className="opt" onClick={() => act({ type: "clear_automation", track: app.track, slot: app.section, param: null })}>
                        {tx("forget knob moves")}
                      </Button>
                    )}
                    <Button data-mjolnir="loop-clear" className="opt" disabled={!pat} onClick={() => act({ type: "delete_pattern", track: app.track, slot: app.section })}>
                      {tx("clear")}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* what plays the track by hand; folded away, the roll has the whole screen */}
      <div className="playbar">
        <Button
          data-mjolnir="surface-keys"
          className="tool"
          aria-expanded={keysShown}
          aria-pressed={keysShown && app.surface === "keys"}
          onClick={() => (keysShown && app.surface === "keys" ? showKeys(false) : ((app.surface = "keys"), showKeys(true)))}
        >
          {tx("keys")}
        </Button>
        <Button
          data-mjolnir="surface-pads"
          className="tool"
          aria-expanded={keysShown}
          aria-pressed={keysShown && app.surface === "pads"}
          onClick={() => (keysShown && app.surface === "pads" ? showKeys(false) : ((app.surface = "pads"), showKeys(true)))}
        >
          pads
        </Button>
        <span className="grow"></span>
        <Button data-mjolnir="capture" className="tool" title="keep what you just played as this loop" onClick={keep}>
          {tx("capture")}
        </Button>
        <span className="pair">
          <Button data-mjolnir="octave-down" className="tool sq" aria-label="octave down" onClick={() => octave(-1)}>
            −
          </Button>
          <span className="unit" aria-label="octave">
            {t.octave}
          </span>
          <Button data-mjolnir="octave-up" className="tool sq" aria-label="octave up" onClick={() => octave(1)}>
            +
          </Button>
        </span>
      </div>

      {keysShown && (
        <div className="surface">
          {app.surface === "keys" ? (
            <Keys />
          ) : (
            <Pads numbered={false} />
          )}
        </div>
      )}
    </div>
  );
}
