// A tuner's arithmetic, framework-free: a frequency as a note, its octave and
// how far off it is, against a reference pitch (A4); the needle's smoothing;
// and a live pitch's contract (an engine pushes, a tuner paints).

/** A live pitch, outside any framework's reactivity: `hz` is null while nothing is heard. */
export type PitchSource = {
  getSnapshot: () => { hz: number | null };
  subscribe: (listener: () => void) => () => void;
};

/** The twelve names, as Bifrost Pocket writes them: lower case, a real sharp. */
export const NOTE_NAMES = ["c", "c♯", "d", "d♯", "e", "f", "f♯", "g", "g♯", "a", "a♯", "b"] as const;

/** The reference pitch a tuner starts at, and the range it can be set in (baroque 415 to 466). */
export const A4 = 440;
export const A4_RANGE: readonly [number, number] = [415, 466];

/** A frequency as a fractional MIDI note (69 is A4 at the reference); null if it is not a pitch. */
export function hzToMidi(hz: number | null | undefined, reference = A4): number | null {
  if (hz == null || !Number.isFinite(hz) || hz <= 0 || !(reference > 0)) return null;
  return 69 + 12 * Math.log2(hz / reference);
}

/** A fractional MIDI note back to a frequency. */
export const midiToHz = (midi: number, reference = A4) => reference * 2 ** ((midi - 69) / 12);

export type Pitch = {
  /** the nearest note, as a MIDI number */
  midi: number;
  /** its name (`a`, `c♯`) */
  name: string;
  /** its octave, scientific (middle C is c4) */
  octave: number;
  /** how far off, −50 … +50 */
  cents: number;
  /** the frequency it was read from */
  hz: number;
};

/** A fractional MIDI note as the nearest note and the cents it is off by. */
export function pitchOf(midi: number, reference = A4): Pitch {
  const near = Math.round(midi);
  const cents = (midi - near) * 100;
  return {
    midi: near,
    name: NOTE_NAMES[((near % 12) + 12) % 12],
    octave: Math.floor(near / 12) - 1,
    cents: Object.is(cents, -0) ? 0 : cents,
    hz: midiToHz(midi, reference),
  };
}

/** A frequency as a note, against the reference; null while nothing is heard. */
export function pitch(hz: number | null | undefined, reference = A4): Pitch | null {
  const m = hzToMidi(hz, reference);
  return m == null ? null : pitchOf(m, reference);
}

/**
 * One step of the needle's smoothing, in (fractional) MIDI notes: it follows
 * the pitch heard with a time constant of `smoothing` ms, so a voice's wobble
 * reads still, but jumps to a new note (more than half a step away) rather
 * than sweeping across the ruler, and lets go at once when nothing is heard.
 */
export function smoothPitch(shown: number | null, heard: number | null, dt: number, smoothing = 100): number | null {
  if (heard == null) return null;
  if (shown == null || Math.abs(heard - shown) > 0.5 || !(smoothing > 0)) return heard;
  const k = 1 - Math.exp(-Math.max(0, dt) / smoothing);
  return shown + (heard - shown) * k;
}

/** Cents as a tuner says them: whole, signed, the minus a real one (`+2 ¢`, `−13 ¢`, `0 ¢`). */
export function centsText(cents: number): string {
  const c = Math.round(cents);
  return c > 0 ? `+${c} ¢` : c < 0 ? `−${-c} ¢` : "0 ¢";
}

/** A frequency to a tenth of a hertz (`440.5 Hz`). */
export const hzText = (hz: number) => `${hz.toFixed(1)} Hz`;
