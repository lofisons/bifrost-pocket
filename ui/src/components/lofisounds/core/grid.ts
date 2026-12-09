// Time on a grid and pitch on rows: where the piano roll's rows, lines and
// notes go, and the timeline's ruler and clips, as numbers. Pure and
// framework-free, like geometry.ts: the React parts and the showcase draw
// from these, so the dragging, the snapping and the clamping are tested once.
//
// Units: a piano roll counts in beats (a note's start and length) and in
// MIDI pitches; a timeline counts in bars. A width per beat or per bar
// turns them into pixels.

/** A note of the roll: start and length in beats, pitch in MIDI, velocity 0..1. */
export type RollNote = { id: string; pitch: number; start: number; length: number; velocity: number };
/** A note drawn and not edited: another track's ghost, a clip's preview. */
export type DrawnNote = { pitch: number; start: number; length: number; velocity?: number };
/** A key: its root (0 = C) and its notes as semitones above the root. */
export type Scale = { root: number; intervals: readonly number[] };
/** A clip of the timeline, in bars. */
export type Span = { start: number; length: number };

/** A playhead outside React: an engine pushes, the part paints (the `LevelSource` pattern). */
export type PlayheadSource = {
  /** Where it is now, in the part's unit (beats for a roll, bars for a timeline); null when stopped. */
  getSnapshot: () => number | null;
  subscribe: (listener: () => void) => () => void;
};

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
} as const satisfies Record<string, readonly number[]>;

/** No key given: C major, so the rows of the black keys are the shaded ones. */
export const C_MAJOR: Scale = { root: 0, intervals: SCALES.major };

const NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const mod12 = (n: number) => ((n % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Rounds away the float dust of a third or a sixth of a beat. */
const tidy = (x: number) => Math.round(x * 1e6) / 1e6;

/** A pitch as it is read, lower case: "c4", "f#3" (MIDI 60 is c4). */
export const noteName = (pitch: number) => `${NAMES[mod12(pitch)]}${Math.floor(pitch / 12) - 1}`;
export const inScale = (pitch: number, scale: Scale = C_MAJOR) => scale.intervals.includes(mod12(pitch - scale.root));

export type PitchRow = {
  pitch: number;
  name: string;
  /** In the key: unshaded, and named. */
  inKey: boolean;
  /** The key's root: named in ink. */
  root: boolean;
  /** A C: named in bold. */
  c: boolean;
};

/** The roll's rows, highest first, from `high` down to `low`. */
export function pitchRows(low: number, high: number, scale: Scale = C_MAJOR): PitchRow[] {
  const rows: PitchRow[] = [];
  for (let p = high; p >= low; p--) rows.push({ pitch: p, name: noteName(p), inKey: inScale(p, scale), root: mod12(p - scale.root) === 0, c: mod12(p) === 0 });
  return rows;
}

/** The row a pitch is on (0 at the top), and the pitch of a row, kept inside the range. */
export const rowOf = (pitch: number, high: number) => high - pitch;
export const pitchAt = (row: number, low: number, high: number) => clamp(high - Math.floor(row), low, high);

/** To the nearest step of the grid (in beats; 0 is no grid). */
export const snap = (beats: number, grid: number) => (grid > 0 ? tidy(Math.round(beats / grid) * grid) : tidy(beats));
/** To the step the beat is in: where a touch at `beats` writes a note. */
export const snapDown = (beats: number, grid: number) => (grid > 0 ? tidy(Math.floor(tidy(beats / grid)) * grid) : tidy(beats));

/** Width per unit that fills `available` px with `units`, but never under `min`. */
export const fitWidth = (available: number, units: number, min: number) => Math.max(min, units > 0 ? available / units : min);

export type GridLine = { beat: number; kind: "bar" | "beat" | "step" };
/**
 * The roll's upright lines: a heavier one on each bar, one on each beat,
 * and one on each step of the grid when a step is shorter than a beat. The
 * line at 0 is the names column's edge, so it is left out.
 */
export function gridLines(bars: number, beatsPerBar: number, grid = 0): GridLine[] {
  const total = bars * beatsPerBar;
  const step = grid > 0 && grid < 1 ? grid : 1;
  const out: GridLine[] = [];
  for (let i = 1; tidy(i * step) < total; i++) {
    const beat = tidy(i * step);
    const kind = Math.abs(beat / beatsPerBar - Math.round(beat / beatsPerBar)) < 1e-6 ? "bar" : Math.abs(beat - Math.round(beat)) < 1e-6 ? "beat" : "step";
    out.push({ beat, kind });
  }
  return out;
}

export type NoteLimits = { total: number; grid: number; low: number; high: number };

/**
 * A note dragged by `dBeats` and `dPitch` from where it was: moved whole
 * (kept inside the loop and the range, its offset from the grid kept), or
 * stretched from its right edge (at least a step of the grid, never past
 * the end). Deltas in beats are snapped to the grid here.
 */
export function dragNote(note: DrawnNote, mode: "move" | "stretch", dBeats: number, dPitch: number, lim: NoteLimits) {
  const d = snap(dBeats, lim.grid);
  const min = lim.grid > 0 ? lim.grid : 1 / 16;
  if (mode === "stretch") {
    const length = tidy(clamp(note.length + d, Math.min(min, lim.total - note.start), lim.total - note.start));
    return { start: note.start, length, pitch: note.pitch };
  }
  const start = tidy(clamp(note.start + d, 0, Math.max(0, lim.total - note.length)));
  const pitch = clamp(note.pitch + Math.round(dPitch), lim.low, lim.high);
  return { start, length: note.length, pitch };
}

/** A note written by a touch at `beat`: on the step it is in, as long as asked, never past the end. */
export function placeNote(beat: number, length: number, lim: Pick<NoteLimits, "total" | "grid">) {
  const start = clamp(snapDown(beat, lim.grid), 0, Math.max(0, lim.total - (lim.grid || 0)));
  return { start, length: tidy(Math.min(length, lim.total - start)) };
}

/** Where to open the roll: the middle row of what is written, or of the range when nothing is. */
export function middleRow(notes: readonly DrawnNote[], low: number, high: number): number {
  const rows = notes.filter((n) => n.pitch >= low && n.pitch <= high).map((n) => rowOf(n.pitch, high));
  if (!rows.length) return (high - low + 1) / 2;
  return (Math.min(...rows) + Math.max(...rows) + 1) / 2;
}

// ---------------------------------------------------------------- timeline

export type RulerMark = { bar: number; long: boolean; label?: string };
/** The ruler: a mark on each bar, every `every`th long and numbered from 1. */
export function rulerMarks(bars: number, every = 4): RulerMark[] {
  return Array.from({ length: Math.max(0, bars) }, (_, bar) => (bar % every === 0 ? { bar, long: true, label: String(bar + 1) } : { bar, long: false }));
}

/** Sections as spans on the ruler: each lasts until the next, the last until the end. */
export function sectionSpans(sections: readonly { start: number; name: string }[], bars: number) {
  const sorted = [...sections].filter((s) => s.start < bars).sort((a, b) => a.start - b.start);
  return sorted.map((s, i) => ({ name: s.name, start: Math.max(0, s.start), end: i + 1 < sorted.length ? sorted[i + 1].start : bars }));
}

/** A clip dragged by `dBars` whole bars: moved (never before the first bar) or stretched (a bar at least). */
export function dragClip(clip: Span, mode: "move" | "stretch", dBars: number): Span {
  const d = Math.round(dBars);
  return mode === "move" ? { start: Math.max(0, clip.start + d), length: clip.length } : { start: clip.start, length: Math.max(1, clip.length + d) };
}

/** The bar under `x` px, inside the song. */
export const barAt = (x: number, barWidth: number, bars: number) => clamp(Math.floor(x / barWidth), 0, Math.max(0, bars - 1));

/** How long the song is: the end of its last clip, in bars. */
export const songLength = (clips: readonly Span[]) => clips.reduce((m, c) => Math.max(m, c.start + c.length), 0);

/**
 * The pitches a clip's preview spans, lowest and highest, padded so a
 * one-note line does not fill the clip (at least 8 semitones and a row
 * either side). With nothing written, an octave around middle C.
 */
export function previewRange(notes: readonly DrawnNote[]): { lo: number; hi: number } {
  if (!notes.length) return { lo: 60, hi: 72 };
  let lo = 127;
  let hi = 0;
  for (const n of notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  const pad = Math.max(0, 8 - (hi - lo)) / 2;
  return { lo: lo - pad - 1, hi: hi + pad + 1 };
}

/**
 * A clip's notes drawn small: a rectangle a note (x and width in beats, y
 * in rows from the top of `previewRange`), repeated every `loop` beats for
 * as long as the clip lasts, cut at its end.
 */
export function previewRects(notes: readonly DrawnNote[], lengthBeats: number, loopBeats = lengthBeats) {
  const { hi } = previewRange(notes);
  const loop = loopBeats > 0 ? loopBeats : lengthBeats;
  const copies = Math.max(1, Math.ceil(tidy(lengthBeats / loop)));
  const min = lengthBeats / 128;
  const out: { x: number; y: number; w: number; opacity: number }[] = [];
  for (let k = 0; k < copies; k++)
    for (const n of notes) {
      const x = tidy(k * loop + n.start);
      if (x >= lengthBeats) continue;
      out.push({ x, y: hi - n.pitch, w: Math.min(Math.max(n.length, min), lengthBeats - x), opacity: 0.4 + (n.velocity ?? 0.8) * 0.6 });
    }
  return out;
}
