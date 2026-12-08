// A loop from the library, placed in Bifrost Pocket's song: the library's own
// placeLoop puts it in the song's key and meter, then its pattern becomes
// Bifrost Pocket's notes (96 ticks to a quarter, Bifrost's 48; a kit's lanes on the
// pads Bifrost plays Bifrost Pocket's kits with; levels 1–100 as 0–1).
//
// Over a section's chords: a loop of harmony (chords, a bass line, an
// arpeggio) is re-voiced onto them, played in its own style, so the bass
// follows their roots and the chords and the arpeggio take them; a lead is a
// melody written over chords of its own and stays as written, in the key; a
// beat has no chords.

import { chordsOf, placeLoop, type MidiLoop } from "./index.ts";
import type { DrumKey } from "./host.ts";
import type { Chords, Note } from "../api.ts";

/** The pad of a Bifrost Pocket kit each of the library's drums is (Bifrost's table, engine/src/sounds.rs). */
export const DRUM_PAD: Record<DrumKey, number> = { kick: 0, snare: 1, clap: 2, hat: 3, open: 4, tom: 5, rim: 8, perc: 9 };
const DRUM_BASE = 36;
const SCALE = 2; // Bifrost Pocket's ticks to Bifrost's

/** What a song is, as placing needs it: Bifrost Pocket's meter (6/8 is 6 over 8), key and tempo. */
export type Song = { beats: number; unit: number; root: number; scale: string; bpm: number };

/** Quarter notes in a bar of a Bifrost Pocket meter: the library counts bars so (6/8 is 3, 7/8 is 3.5). */
export const quarters = (s: { beats: number; unit: number }) => (s.beats * 4) / s.unit;

/** Bifrost Pocket's key names as the library's. Keys it has no loops for fall back to the nearest of its own. */
export function libraryScale(kind: string): string {
  if (["minor", "aeolian", "harmonic_minor", "melodic_minor", "phrygian", "locrian", "blues"].includes(kind)) return "minor";
  if (kind === "minor_pentatonic") return "minor pentatonic";
  if (kind === "major_pentatonic") return "major pentatonic";
  if (kind === "dorian") return "dorian";
  if (kind === "chromatic") return "chromatic";
  return "major";
}

/** `fits`: the loop fills whole bars of the song; one that does not is shown greyed, with `said` as the reason. `over`: it was re-voiced onto a section's chords. */
export type Placed = { notes: Note[]; bars: number; chords: string[]; said: string; fits: boolean; why: string; over: boolean };

/** The chords a loop sets in the section it is kept in: a loop of harmony's (a lead's and a beat's: none). */
export const harmonyOf = (loop: MidiLoop): Chords | null => (loop.body.kind === "harmony" ? { mode: loop.body.mode, bars: [...loop.body.chords] } : null);

/** A loop of harmony re-voiced onto `chords`, in its own style; any other loop as it is. */
export function onto(loop: MidiLoop, chords: Chords | null | undefined): MidiLoop {
  if (!chords?.bars.length || loop.body.kind !== "harmony") return loop;
  return { ...loop, tags: { ...loop.tags, bars: chords.bars.length }, body: { ...loop.body, mode: chords.mode, chords: [...chords.bars] } };
}

/** A section's chords by name in the song's key ("Am F C G"). */
export const chordNames = (chords: Chords, song: Song): string[] =>
  chordsOf({ id: "", name: "", meter: 4, tags: { genre: "", role: "chords", feel: "", part: "", bars: chords.bars.length, bpm: [0, 999], mood: [] }, body: { kind: "harmony", mode: chords.mode, chords: chords.bars, style: "whole" } }, { root: song.root, scale: libraryScale(song.scale) });

/** Place `loop` in `song`; given a section's chords (`over`), a loop of harmony is re-voiced onto them. */
export function place(original: MidiLoop, song: Song, over?: Chords | null): Placed {
  const loop = onto(original, over);
  const q = quarters(song);
  const p = placeLoop(loop, { beats: q, unit: song.unit === 8 ? 8 : 4, bpm: song.bpm, key: { root: song.root, scale: libraryScale(song.scale) } });
  const notes: Note[] = [];
  for (const lane of p.pattern.lanes) {
    if (lane.mute) continue;
    const pitch = lane.drum ? DRUM_BASE + DRUM_PAD[lane.drum] : lane.pitch;
    if (pitch === undefined) continue;
    for (const n of lane.notes) {
      if (n.muted) continue;
      notes.push({ start: n.start * SCALE, length: Math.max(1, n.length * SCALE), pitch, velocity: Math.max(1, Math.min(100, n.level)) / 100, chance: n.chance, repeat: n.repeat } as Note);
    }
  }
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  const whole = p.pattern.beats / q;
  // a Bifrost Pocket loop is 1, 2, 4 or 8 bars long
  const fits = Math.abs(whole - Math.round(whole)) < 1e-6 && [1, 2, 4, 8].includes(Math.round(whole));
  const bars = Math.max(1, Math.ceil(whole - 1e-6));
  const why = fits
    ? ""
    : Math.abs(whole - Math.round(whole)) < 1e-6
      ? `it lasts ${Math.round(whole)} bars of this song; a loop here is 1, 2, 4 or 8`
      : `written in another time signature, it does not fill whole bars of this one`;
  return { notes, bars, chords: p.chords ?? [], said: p.said, fits, why, over: loop !== original };
}
