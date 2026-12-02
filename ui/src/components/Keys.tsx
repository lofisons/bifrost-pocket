// A keyboard: two octaves from the track's own. The notes of the key carry
// a dot; its root, two.
import { useEffect, useReducer, useRef } from "react";
import { app, live, track } from "../lib/app";
import { noteName, scalePitches, capture } from "../lib/api";
import { css, cx } from "../lib/dom";
import "./Keys.css";

const OCTAVES = 2;
const WHITE = [0, 2, 4, 5, 7, 9, 11];
// each black key sits between two white ones: its place, in white keys
const BLACK: [number, number][] = [
  [1, 1],
  [3, 2],
  [6, 4],
  [8, 5],
  [10, 6],
];
// the computer keyboard, laid out like a piano: a row of white keys, the black ones above
const ROW = "awsedftgyhujkolp;";

export default function Keys() {
  const t = track();
  const scale = t?.scale ?? app.project?.scale ?? { root: 0, kind: "minor" };
  const base = ((t?.octave ?? 4) + 1) * 12;
  const whites = Array.from({ length: OCTAVES * 7 + 1 }, (_, i) => base + Math.floor(i / 7) * 12 + WHITE[i % 7]);
  const blacks = Array.from({ length: OCTAVES }, (_, o) => BLACK.map(([semi, at]) => ({ pitch: base + o * 12 + semi, at: o * 7 + at }))).flat();
  const inKey = new Set(scalePitches(scale, 0, 127));
  const isRoot = (p: number) => (((p - scale.root) % 12) + 12) % 12 === 0;
  const held = useRef<Record<number, boolean>>({});
  const [, redraw] = useReducer((x: number) => x + 1, 0);

  function down(e: React.PointerEvent, p: number) {
    capture(e.nativeEvent);
    held.current[p] = true;
    redraw();
    live({ type: "note_on", track: app.track, pitch: p, velocity: 0.85 });
  }
  function up(p: number) {
    if (!held.current[p]) return;
    held.current[p] = false;
    redraw();
    live({ type: "note_off", track: app.track, pitch: p });
  }

  function keydown(e: KeyboardEvent) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const i = ROW.indexOf(e.key.toLowerCase());
    if (i < 0) return;
    held.current[base + i] = true;
    redraw();
    live({ type: "note_on", track: app.track, pitch: base + i, velocity: 0.85 });
  }
  function keyup(e: KeyboardEvent) {
    const i = ROW.indexOf(e.key.toLowerCase());
    if (i >= 0) up(base + i);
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

  return (
    <div className="keys" data-s="Keys" role="group" aria-label="keyboard">
      {whites.map((p, i) => (
        <button
          key={`w${i}`}
          className={cx("white", { hit: held.current[p] })}
          aria-label={noteName(p)}
          onPointerDown={(e) => down(e, p)}
          onPointerUp={() => up(p)}
          onPointerCancel={() => up(p)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="mark">{inKey.has(p) ? (isRoot(p) ? "··" : "·") : ""}</span>
          <span className="n">{p % 12 === 0 || isRoot(p) ? noteName(p).toLowerCase() : ""}</span>
        </button>
      ))}
      {blacks.map((b, i) => (
        <button
          key={`b${i}`}
          className={cx("black", { hit: held.current[b.pitch] })}
          aria-label={noteName(b.pitch)}
          style={css(`left: calc(${(b.at / whites.length) * 100}% - ${(0.32 / whites.length) * 100}%); width: ${(0.64 / whites.length) * 100}%`)}
          onPointerDown={(e) => down(e, b.pitch)}
          onPointerUp={() => up(b.pitch)}
          onPointerCancel={() => up(b.pitch)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="mark">{inKey.has(b.pitch) ? (isRoot(b.pitch) ? "··" : "·") : ""}</span>
        </button>
      ))}
    </div>
  );
}
