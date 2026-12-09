// The numbers behind the keyboard and the pads, as Bifrost Pocket plays them: a
// note's name, whether a pitch is in the key (one dot) or its root (two),
// how hard a key or a pad is struck from where the finger lands, and which
// key of the computer's keyboard plays what. Pure and framework-free.

const NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const SPOKEN = ["C", "C sharp", "D", "D sharp", "E", "F", "F sharp", "G", "G sharp", "A", "A sharp", "B"];

const pc = (p: number) => ((Math.round(p) % 12) + 12) % 12;
const octaveOf = (p: number) => Math.floor(Math.round(p) / 12) - 1;

/** A MIDI pitch as it is written on a key: "c4", "f#3" (middle C is c4). */
export const noteName = (pitch: number) => `${NAMES[pc(pitch)]}${octaveOf(pitch)}`;

/** A MIDI pitch as a screen reader should say it: "C sharp 4". */
export const noteSpoken = (pitch: number) => `${SPOKEN[pc(pitch)]} ${octaveOf(pitch)}`;

/** A key: its root as a pitch class (0 = C) and its notes as semitones above the root (minor: 0 2 3 5 7 8 10). */
export type Scale = { root: number; intervals: Iterable<number> };

/** How a pitch sits in a key: 0 outside it, 1 one of its notes (a dot), 2 its root (two dots). */
export function scaleMark(pitch: number, scale: Scale | null | undefined): 0 | 1 | 2 {
  if (!scale) return 0;
  const rel = pc(pitch - scale.root);
  if (rel === 0) return 2;
  for (const i of scale.intervals) if (pc(i) === rel) return 1;
  return 0;
}

/** The dots a key carries for its mark. */
export const markDots = (mark: 0 | 1 | 2) => (mark === 2 ? "··" : mark === 1 ? "·" : "");

/** Whether a key is named: every C, and the key's root. */
export const isNamed = (pitch: number, scale?: Scale | null) => pc(pitch) === 0 || scaleMark(pitch, scale) === 2;

/**
 * How hard a strike is from where it lands: `share` is 0 at the soft end of
 * the key or pad and 1 at the hard end; the softest strike is `soft` (a
 * touch still sounds). Bifrost Pocket's pads: 0.5 + 0.5 × height.
 */
export function strike(share: number, soft = 0.5): number {
  const s = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 1;
  return Math.round((soft + (1 - soft) * s) * 1000) / 1000;
}

/** The velocity a key, a pad or a computer key plays with when where it was struck is not known. */
export const VELOCITY = 0.85;

/** The computer's keyboard laid out like a piano: a row of white keys, the black ones above (Bifrost Pocket's). */
export const PIANO_ROW = "awsedftgyhujkolp;";

/** The semitone above the keyboard's lowest C that a computer key plays, or -1. */
export const pianoKey = (key: string) => PIANO_ROW.indexOf(key.toLowerCase());

/** The computer's keyboard laid out as the pads are: its bottom row plays the bottom row of pads. */
export const PAD_ROWS = ["zxcvbnm,", "asdfghjk", "qwertyui", "12345678"];

/**
 * The pad a computer key plays, or -1: the key's row (from the bottom) and
 * column, on a grid of `columns` with `count` pads, laid out from the bottom
 * (pad 1 at the bottom left, Bifrost Pocket's) or from the top.
 */
export function padKey(key: string, columns: number, count: number, from: "bottom" | "top" = "bottom"): number {
  const k = key.toLowerCase();
  const r = PAD_ROWS.findIndex((row) => row.includes(k));
  if (r < 0) return -1;
  const c = PAD_ROWS[r].indexOf(k);
  const rows = Math.ceil(count / columns);
  if (c >= columns || r >= rows) return -1;
  const i = (from === "bottom" ? r : rows - 1 - r) * columns + c;
  return i < count ? i : -1;
}

/** Where pad `i` sits on a grid of `columns` with `count` pads (1-based CSS grid lines). */
export function padCell(i: number, columns: number, count: number, from: "bottom" | "top" = "bottom") {
  const rows = Math.ceil(count / columns);
  const r = Math.floor(i / columns);
  return { row: from === "bottom" ? rows - r : r + 1, column: (i % columns) + 1 };
}
