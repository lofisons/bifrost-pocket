// lofisounds' drawing, as numbers: where a knob's ticks, ring, travel and
// needle go, where a fader's travel and cap are, how a keyboard lays out its
// keys. Pure and framework-free: the React components and the showcase
// draws from these, so the look is one module, tested once.
//
// Behaviour (pointer, wheel, keys, typing, ARIA, change and commit) is not
// here: it is the headless primitives' (audio/ui's, on the UI SDK).

/**
 * The knob's sweep: the headless knob's own (its START_ANGLE, 216°, is −144°
 * from twelve o'clock; its SWEEP_ANGLE is 288°), so the thumb it turns and
 * the travel drawn agree. A test reads the primitive and checks it.
 */
export const SWEEP = 288;
export const START = -144;

export type Point = [number, number];

const polar = (c: number, deg: number, r: number): Point => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
};

export type KnobDrawing = {
  size: number;
  ring: { c: number; r: number };
  /** Eleven ticks (the ends and the middle long); a knob under 36 px keeps the three long ones. */
  ticks: { from: Point; to: Point; long: boolean }[];
  /** The travel so far, from the anchor to the value: an SVG path, empty at the anchor. */
  travel: string;
  /** The needle, pointing at the value: for a drawing that does not turn. */
  needle: { from: Point; to: Point };
  /** The needle pointing straight up: for a thumb the primitive turns. */
  needleUp: { from: Point; to: Point };
};

/**
 * A knob of `size` px at `fraction` (0..1) of its travel, drawn from
 * `anchor` (0 for most, 0.5 for a pan).
 */
export function knob(size: number, fraction: number, anchor = 0): KnobDrawing {
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  anchor = Number.isFinite(anchor) ? Math.min(1, Math.max(0, anchor)) : 0;
  const c = size / 2;
  const r = size / 2 - 7;
  const at = (x: number) => START + SWEEP * x;
  // a small knob keeps only its three long ticks: eleven would be a sunburst
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const long = i === 0 || i === 5 || i === 10;
    return { from: polar(c, at(i / 10), r + (long ? 3 : 3.5)), to: polar(c, at(i / 10), r + (long ? 7 : 5)), long };
  }).filter((t) => t.long || size >= 36);
  const [lo, hi] = f < anchor ? [f, anchor] : [anchor, f];
  let travel = "";
  if (hi - lo > 1e-4) {
    const [x0, y0] = polar(c, at(lo), r);
    const [x1, y1] = polar(c, at(hi), r);
    const large = (hi - lo) * SWEEP > 180 ? 1 : 0;
    travel = `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return { size, ring: { c, r }, ticks, travel, needle: { from: polar(c, at(f), r * 0.2), to: polar(c, at(f), r - 1.5) }, needleUp: { from: [c, c - r * 0.2], to: [c, c - r + 1.5] } };
}

/** The knob size a use asks for, made fit for a finger on a touch screen. */
export const knobSize = (asked: number, coarse: boolean) => (coarse ? Math.max(44, asked) : asked);

/**
 * A level in dB as a share of a meter's length, on the curve of IEC
 * 60268-18 (the digital peak meter's): little room below −40, most of it in
 * the last 20 dB where a mix is judged. 0 dB sits at 0.9; +6 at the top.
 */
export function levelShare(db: number): number {
  if (!Number.isFinite(db) || db <= -70) return 0;
  if (db > 0) return Math.min(1, 0.9 + (0.1 * db) / 6);
  const pct =
    db < -60 ? (db + 70) * 0.25 :
    db < -50 ? (db + 60) * 0.5 + 2.5 :
    db < -40 ? (db + 50) * 0.75 + 7.5 :
    db < -30 ? (db + 40) * 1.5 + 15 :
    db < -20 ? (db + 30) * 2 + 30 :
    (db + 20) * 2.5 + 50;
  return (0.9 * pct) / 100;
}

/** The marks of a level's scale, as their dB and where they sit. */
export const levelMarks = (dbs: number[] = [-40, -20, -12, -6, 0]) => dbs.map((db) => ({ db, share: levelShare(db) }));

/**
 * A fader that sets a level in dB, on a square-law travel (gain = k × p²,
 * the usual audio taper): `scale` for the headless fader, its `min` and
 * `max` in dB, and where 0 dB (unity) sits on the travel. `k` is the gain at
 * the top (1.5 is +3.5 dB above unity at the top, Mjolnir's).
 */
export function dbTaper(k = 1, floor = -60) {
  const to = (db: number) => Math.sqrt(Math.pow(10, Math.max(floor, db) / 20) / k);
  const from = (p: number) => (p <= 0 ? floor : Math.max(floor, 20 * Math.log10(k * p * p)));
  const max = 20 * Math.log10(k);
  const lo = to(floor);
  return { scale: { to, from }, min: floor, max, unity: (to(0) - lo) / (to(max) - lo) };
}

/** A level in dB as it is read: "−3.5", "0.0", "+1.2", and "−∞" at the floor. */
export const dbText = (db: number, floor = -60) => (db <= floor ? "−∞" : `${db > 0.05 ? "+" : db < -0.05 ? "−" : ""}${Math.abs(db).toFixed(1)}`);

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/**
 * A keyboard of `octaves` from `low` (a C): its white keys in order and its
 * black keys, each placed between two white ones (`at`, in white keys).
 */
export function keyboard(low: number, octaves: number) {
  const whites = Array.from({ length: octaves * 7 + 1 }, (_, i) => low + Math.floor(i / 7) * 12 + WHITE[i % 7]);
  const blacks: { pitch: number; at: number }[] = [];
  whites.forEach((p, i) => {
    if (i < whites.length - 1 && whites[i + 1] - p === 2) blacks.push({ pitch: p + 1, at: i + 1 });
  });
  return { whites, blacks };
}

/** Cents off as a needle's place on a ±50 ruler (0..1), and whether it is in tune (±5). */
export const tuning = (cents: number) => ({ share: 0.5 + Math.max(-50, Math.min(50, cents)) / 100, inTune: Math.abs(cents) <= 5 });

// ------------------------------------------------------------ the surfaces
// Extracted from Mjolnir (its 0.8.0, ticket 07): the keys, the piano roll,
// the timeline, the pads and step lanes, the tuner and the scope, as numbers.

/** A black key between white keys `at - 1` and `at`, as a share of the keyboard's width (0..1). */
export function blackKey(at: number, whites: number) {
  return { left: (at - 0.32) / whites, width: 0.64 / whites };
}

/**
 * How hard a key or a pad was struck from where it was touched: `share` is
 * how far along the strike's direction (0 the soft end, 1 the hard end);
 * the softest a touch plays is `floor`.
 */
export const strike = (share: number, floor = 0.35) => {
  const s = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 1;
  return floor + (1 - floor) * s;
};

/** The computer keyboard as a piano: a row of white keys, the black ones above (from a C). */
export const COMPUTER_KEYS = "awsedftgyhujkolp;";
/** The pitch a computer key plays on a keyboard from `low`, or −1. */
export const computerKey = (key: string, low: number) => {
  const i = COMPUTER_KEYS.indexOf(key.toLowerCase());
  return i < 0 ? -1 : low + i;
};
/** The computer keyboard as pads, laid out as they are on screen (bottom row first). */
export const COMPUTER_PADS = "zxcvasdfqwer1234";

/** A note's name with its octave, C4 being middle C: "c4", "f♯3". */
const NAMES = ["c", "c♯", "d", "d♯", "e", "f", "f♯", "g", "g♯", "a", "a♯", "b"];
export const pitchName = (pitch: number) => `${NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
/** Whether `pitch` is the root of a key rooted on pitch class `root`. */
export const isRoot = (pitch: number, root: number) => (((pitch - root) % 12) + 12) % 12 === 0;

/** The roll's sizes: a finger needs taller rows, wider steps and a bigger edge to grab. */
export const rollSizes = (coarse: boolean) => ({ row: coarse ? 26 : 20, minStep: coarse ? 15 : 10, grab: coarse ? 16 : 7, names: 38 });

/** The zoom after a ctrl-wheel or a pinch of `by` (a wheel's deltaY, or a pinch's ratio as −log), between ¼ and 4. */
export const zoomBy = (zoom: number, deltaY: number) => Math.min(4, Math.max(0.25, zoom * Math.exp(-deltaY / 300)));

/** One step's width in the roll: the view's width shared by the steps, never under `minStep`, times the zoom. */
export const rollStep = (width: number, names: number, steps: number, minStep: number, zoom = 1) =>
  Math.max(minStep, (width - names) / Math.max(1, steps)) * zoom;

/** Where a touch is in the roll's grid: its step and row, kept inside. */
export const rollAt = (x: number, y: number, stepW: number, row: number, steps: number, rows: number) => ({
  step: Math.max(0, Math.min(steps - 1, Math.floor(x / stepW))),
  row: Math.max(0, Math.min(rows - 1, Math.floor(y / row))),
});

/** A note's box in the roll (start and length in steps), its strength as how much of its colour shows. */
export const rollNote = (start: number, length: number, rowIndex: number, velocity: number, stepW: number, row: number) => ({
  left: start * stepW,
  width: Math.max(4, length * stepW - 1),
  top: rowIndex * row + 1,
  height: row - 2,
  strength: 0.55 + Math.min(1, Math.max(0, velocity)) * 0.45,
});

/** The bars of a timeline worth a number on the ruler (every `every`), and the sections' names where they start. */
export function rulerMarks(bars: number, every = 4, sections: { bar: number; name: string }[] = []) {
  const marks: { bar: number; text: string; section: boolean }[] = [];
  const at = new Map(sections.map((s) => [s.bar, s.name]));
  for (let b = 0; b < bars; b++) {
    if (at.has(b)) marks.push({ bar: b, text: at.get(b)!, section: true });
    else if (b % every === 0) marks.push({ bar: b, text: String(b + 1), section: false });
  }
  return marks;
}

/** Sixteen pads as on a pad controller: the first at the bottom left, rows going up. */
export const padPlace = (i: number, columns = 4, rows = 4) => ({ row: rows - Math.floor(i / columns), column: (i % columns) + 1 });

/** A reading's frequency: `note` (MIDI) and `cents` off, with A4 at `a4` Hz. */
export const hertz = (note: number, cents: number, a4 = 440) => a4 * Math.pow(2, (note - 69 + cents / 100) / 12);

/**
 * The needle eased toward a new reading over about `tau` ms, so it reads
 * still: the share of the way it moves after `dt` ms.
 */
export const ease = (from: number, to: number, dt: number, tau = 100) => from + (to - from) * (1 - Math.exp(-Math.max(0, dt) / tau));

/**
 * Where a scope starts drawing so the picture holds still: the first rising
 * zero crossing in the first half of the samples (0 when there is none).
 */
export function trigger(samples: ArrayLike<number>) {
  const n = samples.length;
  for (let i = 1; i < n / 2; i++) if (samples[i - 1] <= 0 && samples[i] > 0) return i;
  return 0;
}

/** Where a time is, read as bar.beat (and .sixteenth when it is not on a beat), counting from 1. */
export function barBeat(steps: number, stepsPerBeat = 4, beatsPerBar = 4) {
  const s = Math.max(0, Math.round(steps));
  const bar = Math.floor(s / (stepsPerBeat * beatsPerBar)) + 1;
  const beat = Math.floor(s / stepsPerBeat) % beatsPerBar + 1;
  const sixteenth = (s % stepsPerBeat) + 1;
  return sixteenth === 1 ? `${bar}.${beat}` : `${bar}.${beat}.${sixteenth}`;
}

// ---------------------------------------------------------------- transport

/** What the LED beside a transport key says. */
export type Led = "off" | "go" | "armed" | "rec";

/**
 * The transport's two LEDs. Play: go while playing, off when stopped. Rec:
 * off when not armed; blinking stop when armed and not yet recording
 * (stopped, or counting in); steady stop while it records.
 */
export function transportLeds(s: { playing: boolean; armed: boolean; countingIn?: boolean }): { play: Led; rec: Led } {
  const recording = s.playing && s.armed && !s.countingIn;
  return {
    play: s.playing && !s.countingIn ? "go" : s.countingIn ? "armed" : "off",
    rec: !s.armed ? "off" : recording ? "rec" : "armed",
  };
}

/** Seconds as a clock: "1:43", "0:07", "1:02:05" past an hour. */
export function clock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Where the song is: bar.beat (from 1) and the time it took to get there. */
export function position(bar: number, beat: number, seconds: number): { at: string; time: string } {
  return { at: `${Math.max(0, bar) + 1}.${Math.max(0, beat) + 1}`, time: clock(seconds) };
}

/**
 * Where a row of a chain lands when dragged by `dy` pixels from `from`, rows
 * `row` high, `count` of them: the nearest place, never past either end.
 */
export function chainDrop(from: number, dy: number, row: number, count: number): number {
  if (count < 1 || row <= 0) return 0;
  return Math.min(count - 1, Math.max(0, from + Math.round(dy / row)));
}

/**
 * An effect's state in a few words, from its values: the ones that say the
 * most, in order, joined by " · " (e.g. "+7 st · smooth", "1/8. · ping pong").
 * `off` when bypassed.
 */
export function deviceState(parts: (string | false | null | undefined)[], on = true, off = "bypassed"): string {
  if (!on) return off;
  return parts.filter((p): p is string => !!p).join(" · ");
}
