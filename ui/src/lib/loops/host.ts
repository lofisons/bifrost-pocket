// What the loop library needs from Bifrost's model, its meter and its music
// theory, given in Bifrost Pocket: the few constants, types and pattern makers its
// files import. The library's own files (midi.ts, drums.ts, harmony.ts,
// index.ts, theory.ts) are Bifrost's, copied as they are but for their import
// lines: a later copy from Bifrost replaces them and leaves this shim.
//
// Bifrost counts 48 ticks to a quarter note and keeps a pattern as lanes; a
// placed loop is turned into Bifrost Pocket's notes by `toPocket` in place.ts.

export const STEP = 12; // a sixteenth, in ticks
export const BEAT = 48; // a quarter note, in ticks
export const FINEST = 3; // a sixty-fourth
export const GRIDS: Record<string, number> = { "1/16": 12, "1/32": 6, "1/64": 3, "1/8T": 16, "1/16T": 8, "1/32T": 4 };
export const LOW = 24;
export const HIGH = 96;

export type DrumKey = "kick" | "snare" | "hat" | "open" | "clap" | "tom" | "rim" | "perc";
export type Note = { id: string; start: number; length: number; level: number; chance: number; repeat: number; muted?: boolean };
export type Lane = { key: string; label: string; drum?: DrumKey; pitch?: number; grid: number; notes: Note[]; mute?: boolean; solo?: boolean; level?: number; pan?: number };
export type Pattern = { id: string; name: string; beats: number; lanes: Lane[] };
export type Key = { root: number; scale: string };
export type Project = { beats: number; unit?: number; key: Key; bpm: number };

export const SCALES: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  "minor pentatonic": [0, 3, 5, 7, 10],
  "major pentatonic": [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

// Ids: in order, and from a seed in tests, so two runs make the same ones.
let seq = 0;
export const seedIds = (n = 0) => void (seq = n);
export const uid = (prefix: string) => `${prefix}${(seq++).toString(36)}`;

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (pitch: number) => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
export const note = (start: number, length: number, level = 80, chance = 100, repeat = 1): Note => ({ id: uid("n"), start, length, level, chance, repeat });

const DRUMS: [DrumKey, string, number][] = [
  ["kick", "kick", STEP],
  ["snare", "snare", STEP],
  ["hat", "hat", STEP],
  ["open", "open", STEP],
  ["clap", "clap", STEP],
  ["tom", "tom", STEP],
  ["rim", "rim", STEP],
  ["perc", "perc", STEP],
];
const row = (text: string, length = STEP) => [...text].flatMap((char, i) => (char === "x" ? [note(i * STEP, length)] : []));

export const drumPattern = (name = "A", kick = "", snare = "", hat = "", clap = ""): Pattern => {
  const rows: Partial<Record<DrumKey, string>> = { kick, snare, hat, clap };
  return { id: uid("p"), name, beats: 4, lanes: DRUMS.map(([drum, label, grid]) => ({ key: drum, label, drum, grid, notes: row(rows[drum] ?? "", drum === "hat" ? STEP / 2 : STEP) })) };
};

export const melodicPattern = (name = "A", notes: [pitch: number, start: number, length: number, level?: number][] = [], beats = 4): Pattern => ({
  id: uid("p"),
  name,
  beats,
  lanes: Array.from({ length: HIGH - LOW + 1 }, (_, i) => {
    const pitch = HIGH - i;
    return { key: `n${pitch}`, label: noteName(pitch), pitch, grid: STEP, notes: notes.filter((n) => n[0] === pitch).map((n) => note(n[1], n[2], n[3] ?? 80)) };
  }),
});

// The time signature as it is written.
export const meterName = (song: { beats: number; unit?: number }) => {
  const unit = song.unit === 8 ? 8 : 4;
  return `${Math.max(1, Math.round((song.beats * unit) / 4))}/${unit}`;
};

/** A song as the library's tests make one: 4/4, A minor, 120. */
export const emptyProject = (name = "Song") => ({ name, beats: 4, unit: 4, key: { root: 9, scale: "minor" }, bpm: 120 });
