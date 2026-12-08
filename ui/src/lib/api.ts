// The engine's actions and what it answers, typed. Mirrors `crates/app`.

/** An audio track comes from Bifrost: it plays recordings on the timeline. */
export type TrackKind = "drums" | "melodic" | "audio";
export type ScaleKind = string;
export type MacroParam = "cutoff" | "resonance" | "drive" | "saturation" | "reverb" | "delay" | "volume";
export type ChordKind = "triad" | "seventh" | "sus2" | "sus4" | "power";

export const MACROS: MacroParam[] = ["cutoff", "resonance", "drive", "saturation", "reverb", "delay", "volume"];
export const PPQ = 96;
export const TICKS_PER_STEP = PPQ / 4;
/** Time signature: `beats` per bar of `unit` notes (4 = quarter, 8 = eighth). */
export interface Meter {
  beats: number;
  unit: number;
}
export const DEFAULT_METER: Meter = { beats: 4, unit: 4 };
/** Ticks in one beat of the meter (a quarter in x/4, an eighth in x/8). */
export const beatTicks = (m: Meter = DEFAULT_METER) => (PPQ * 4) / m.unit;
export const barTicks = (m: Meter = DEFAULT_METER) => m.beats * beatTicks(m);
/** 1/16 steps in a bar, and in a beat. */
export const barSteps = (m: Meter = DEFAULT_METER) => barTicks(m) / TICKS_PER_STEP;
export const beatSteps = (m: Meter = DEFAULT_METER) => beatTicks(m) / TICKS_PER_STEP;
export const DRUM_BASE_NOTE = 36;

export interface Note {
  start: number;
  length: number;
  pitch: number;
  velocity: number;
  /** How often it sounds, in percent (missing = always). */
  chance?: number;
  /** Strikes inside its first sixteenth (missing = once). */
  repeat?: number;
}
export interface AutoPoint {
  tick: number;
  value: number;
}
export interface AutomationLane {
  param: MacroParam;
  points: AutoPoint[];
}
export interface Pattern {
  /** Its id in the project file; absent for a loop made since the last save. */
  id?: string;
  name: string;
  bars: number;
  notes: Note[];
  automation: AutomationLane[];
}
export type InstrumentSpec =
  | { type: "drums"; kit: string }
  | { type: "synth"; preset: string }
  | { type: "sample_melodic"; sample: number; root: number }
  | { type: "sample_kit"; sample: number; slices: [number, number][] }
  | { type: "granular"; texture: string; sample: number | null }
  | { type: "sampler"; sample: number; cuts: number[]; settings: SamplerSettings }
  | { type: "custom_synth"; name: string; patch: Record<string, number> }
  | { type: "macro"; name: string; patch: Record<string, number> }
  | { type: "custom_kit"; name: string; pads: Record<string, number>[]; names: string[] };

/** How a new recording plays (the older names still read). */
export type SampleMode = SamplerMode | "melodic" | "kit" | "granular";
/** How a sampler sound plays its recording. */
export type SamplerMode = "keys" | "one_shot" | "hits" | "grains";
/**
 * Everything a sampler sound is, but its recording and its hits. Places are
 * frames of the recording (`end` 0: its end; `loop_start` 0: the start);
 * times in ms; pitch in semitones, fine in cents; volume 0..1.
 */
export interface SamplerSettings {
  mode: SamplerMode;
  start: number;
  end: number;
  snap: boolean;
  root: number;
  loop: boolean;
  loop_start: number;
  pitch: number;
  fine: number;
  attack: number;
  release: number;
  reverse: boolean;
  normalise: boolean;
  volume: number;
}
/** What the sampler's page draws: the loudest of each stretch, how long, where each hit starts (frames). */
export interface SamplerView {
  peaks: number[];
  frames: number;
  rate: number;
  hits: number[];
}

/** One knob of a designable sound (from the engine's parameter table). */
export interface ParamSpec {
  key: string;
  label: string;
  group: string;
  min: number;
  max: number;
  log: boolean;
  /** 0 = continuous, 1 = whole numbers (a switch when 0..1). */
  step: number;
  unit: string;
  choices: string[];
  help: string;
}

export interface Scale {
  root: number;
  kind: ScaleKind;
}
export interface Track {
  id: number;
  /** Its id in the project file (`t<id>`, or Bifrost's own). */
  uid?: string;
  name: string;
  kind: TrackKind;
  instrument: InstrumentSpec;
  macros: number[];
  mute: boolean;
  scale: Scale | null;
  octave: number;
  chord_mode: ChordKind | null;
  slots: (Pattern | null)[];
  pan: number;
  solo: boolean;
  humanize: number;
  /** Level of each part (drum pad or synth layer); missing = 0.8 (as designed). */
  parts?: number[];
  /** The track's colour as a hue (a band of bands.ts); missing on a track from before the bands. */
  hue?: number | null;
  /** Its effects, in the order the sound goes through them (missing: none). */
  effects?: Effect[];
  /** *mix it* leaves this track as it is. */
  mix_lock?: boolean;
  /** What *mix it* last wrote here ("volume", "pan", "room", "echo", "chain.N"): a value moved since is the person's, and stays. */
  mix_marks?: Record<string, number>;
  /** Kept and not heard (from Bifrost): it plays a plugin, or takes. */
  silent?: "plugin" | "takes" | null;
}
export type EffectId = "pitch_shift" | "tape_echo" | "lo_fi" | "mix_chain";
/** An effect on a track or the master: its kind, on or bypassed, its values in the unit's own units. */
export interface Effect {
  kind: EffectId;
  on: boolean;
  values: number[];
}
/** One of an effect's values, as the engine describes it. */
export interface EffectParam {
  name: string;
  min: number;
  max: number;
  default: number;
  kind: "amount" | "choice" | "whole" | "plain" | "switch";
  unit: string;
  choices: string[];
}
export interface EffectSpec {
  id: EffectId;
  params: EffectParam[];
  /** It delays the sound (the other tracks wait for it). */
  latency: boolean;
}
export interface Scene {
  name: string;
  /** The slot of each track the row launches (a row is its own slot in Bifrost Pocket's grid; one built from a file's markers may share a loop with another row). */
  slots: (number | null)[];
  /** The chords the section plays, once a loop of harmony was kept in it. */
  chords?: Chords | null;
}
/** A section's chords as the loop library writes them: degrees on the major scale from the tonic, one entry a bar, in a mode. */
export interface Chords {
  mode: "major" | "minor";
  bars: string[];
}
export interface SongClip {
  track: number; // track id
  slot: number;
  start: number; // bar
  bars: number;
  /** Where it really is, in ticks, when it is off the bar grid or starts partway into its loop (from Bifrost). */
  fine?: { start: number; length: number; offset: number } | null;
  /** Kept on the timeline and not heard. */
  muted?: boolean;
}
/** A recording placed on an audio track (from Bifrost), in beats. */
export interface AudioClip {
  id: string;
  track: number;
  audio: string;
  name: string;
  start: number;
  length: number;
  offset: number;
  gain: number;
  fade_in: number;
  fade_out: number;
  muted: boolean;
  /** Kept and not heard: sped, stretched, shifted or reversed; past what this device plays; not in the file. */
  silent?: "stretched" | "long" | "missing" | null;
  /** The loudest of each of 64 stretches of what it plays, 0–1. */
  peaks?: number[];
}
/** A track of the file kept and not played: past the sixteen that play. */
export interface Unplayed {
  name: string;
  hue?: number | null;
  why: "tracks";
}
/** One thing a song has that is kept and not played, and what it is on. */
export interface Thing {
  what: "plugin" | "effect" | "takes" | "stretched" | "bus" | "sidechain" | "automation" | "tracks" | "long" | "missing";
  on: string;
}
/** Said once when a project file is opened. */
export interface Notice {
  /** The file is from a newer version (said in English, as the engine says it). */
  newer?: string;
  things: Thing[];
}
export interface Master {
  volume: number;
  vinyl: number;
  tape: number;
  warmth: number;
  /** Size of the room every track sends to. */
  space: number;
  /** How much the rest makes room for the kick. */
  pump: number;
  /** The rest of the lo-fi unit the master ends in: fewer bits, fewer samples, the stereo width (half: as it came). */
  crush?: number;
  age?: number;
  width?: number;
  /** The tape echo every track sends to. */
  echo?: Echo;
}
/** The shared tape echo: a time in ms, or a note value (sync, 0 is free), feedback, tone, wobble, drive, ping pong. */
export interface Echo {
  time: number;
  sync: number;
  feedback: number;
  tone: number;
  wobble: number;
  drive: number;
  ping: boolean;
}
export interface Project {
  session?: { path: string | null; dirty: boolean };
  /** Its id in the project file, made the first time it is saved. */
  id?: string;
  /** Said once when a project file is opened: what it has that Bifrost Pocket keeps and does not play. */
  notice?: Notice | null;
  name: string;
  bpm: number;
  swing: number;
  scale: Scale;
  tracks: Track[];
  scenes: Scene[];
  song: {
    clips: SongClip[];
    looping: boolean;
    fade_in: number;
    fade_out: number;
    /** The bars it loops between (from the file); none: the whole song. */
    region?: [number, number] | null;
    /** Recordings on audio tracks (from Bifrost). */
    audio?: AudioClip[];
    /** Named places on the song, in beats (from the file). */
    markers?: { beat: number; name: string }[];
  };
  /** Tracks of the file kept and not played. */
  unplayed?: Unplayed[];
  master: Master;
  /** The master's effects, before its lo-fi and limiter. */
  master_effects?: Effect[];
  /** The genre the song is mixed for (*mix it* asks the first time). */
  mix_genre?: string | null;
  /** What *mix it* last wrote on the master, the room and the echo. */
  mix_marks?: Record<string, number>;
  /** *compare*'s gain (dB): the song without its mix chains as loud as the mix. */
  mix_compare_db?: number | null;
  record: { notes: boolean; automation: boolean; quantize: boolean; song: boolean };
  view: { song_mode: boolean; start_bar: number };
  /** Always sent by the engine; older test fixtures may leave it out (4/4). */
  meter?: Meter;
  history: { undo: boolean; redo: boolean; undo_name?: string | null; redo_name?: string | null };
}
export interface TrackStatus {
  active: number | null;
  queued: number | null;
  queued_stop: boolean;
  level: number;
  macros: number[];
  progress: number;
  /** How much its mix chain's compressor holds back now, dB (0 or less). */
  reduction?: number;
}
export interface Status {
  count_in: number;
  note_onset?: number;
  playing: boolean;
  tick: number;
  bar: number;
  beat: number;
  master_level: number;
  /** How much the master's mix chain holds back now, dB. */
  master_reduction?: number;
  /** The song's loudness since it started playing: integrated and short-term LUFS, true peak dBTP. */
  lufs: number;
  lufs_short: number;
  true_peak: number;
  /** What the tuner hears, while it is open. */
  tuner?: { hz: number; note: number; cents: number; string: number };
  tracks: TrackStatus[];
  song_mode: boolean;
  metronome: boolean;
  revision: number;
}
export interface PadInfo {
  label: string;
  pitches: number[];
  root: boolean;
}
/** A part of an instrument mixed on its own: a drum pad or a synth layer. */
export interface PartInfo {
  index: number;
  label: string;
  level: number;
}
export const PART_UNITY = 0.8;
export interface Option_ {
  id: string;
  label: string;
  /** Where the sound browser files it. */
  category?: string;
  /** A synth inside, whose every part can be edited. */
  open?: boolean;
  /** The octave where the sound sits best. */
  octave?: number;
}
export interface Groove {
  id: string;
  label: string;
  /** Hats layer over the loop; drums replace it. */
  kind: "hats" | "drums";
}
export interface Info {
  catalog: {
    scales: Option_[];
    kits: Option_[];
    presets: Option_[];
    textures: Option_[];
    grooves: Groove[];
    macros: { id: MacroParam; label: string }[];
    meters?: Meter[];
    synth_params?: ParamSpec[];
    effects?: EffectSpec[];
    max_effects?: number;
    /** The genres *mix it* knows: id, name, the loudness it aims for. */
    genres?: Genre[];
    macro_params?: ParamSpec[];
    macro_sounds?: (Option_ & { patch: Record<string, number> })[];
    punch?: string[];
    drum_params?: ParamSpec[];
  };
  sample_rate: number;
}
export type Action =
  | { type: "get_project" }
  | { type: "select_track"; track: number; slot?: number }
  | { type: "set_metronome"; on: boolean }
  | { type: "move_note"; track: number; slot: number; start: number; pitch: number; note: Note }
  | { type: "set_velocity"; track: number; slot: number; from: number; to: number; velocity: number }
  | { type: "info" }
  | { type: "new_project" }
  | { type: "open_demo" }
  | { type: "add_chord"; track: number; slot: number; degree: number; octave: number; kind: ChordKind; start: number; length: number }
  | { type: "play" }
  | { type: "stop" }
  | { type: "set_bpm"; bpm: number }
  | { type: "set_meter"; beats: number; unit: number }
  | { type: "design_sound"; track: number }
  | { type: "set_sound_param"; track: number; pad: number | null; key: string; value: number }
  | { type: "rename_sound"; track: number; pad: number | null; name: string }
  | { type: "set_swing"; swing: number }
  | { type: "set_name"; name: string }
  | { type: "set_scale"; root: number; kind: ScaleKind; track: number | null }
  | { type: "clear_track_scale"; track: number }
  | { type: "set_count_in"; bars: number }
  | { type: "set_record"; notes: boolean; automation: boolean; quantize: boolean; song: boolean }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "checkpoint"; name?: string }
  | { type: "set_solo"; track: number; solo: boolean }
  | { type: "set_pan"; track: number; pan: number }
  | { type: "set_humanize"; track: number; amount: number }
  | { type: "parts"; track: number }
  | { type: "set_part"; track: number; part: number; level: number }
  | { type: "set_master"; master: Master }
  | { type: "add_effect"; track: number | null; kind: EffectId }
  | { type: "set_effect"; track: number | null; index: number; param?: number; value?: number; on?: boolean }
  | { type: "move_effect"; track: number | null; from: number; to: number }
  | { type: "remove_effect"; track: number | null; index: number }
  | { type: "set_song_mode"; on: boolean }
  | { type: "set_groove_mode"; on: boolean }
  | { type: "seek"; bar: number }
  | { type: "add_clip"; track: number; slot: number; start: number; bars: number | null }
  | { type: "edit_clip"; index: number; track: number; start: number; bars: number }
  | { type: "delete_clip"; index: number }
  | { type: "append_scene"; scene: number }
  | { type: "clear_song" }
  | { type: "set_song_looping"; looping: boolean }
  | { type: "set_song_fades"; fade_in: number; fade_out: number }
  | { type: "add_track"; kind: TrackKind }
  | { type: "remove_track"; track: number }
  | { type: "rename_track"; track: number; name: string }
  | { type: "set_mute"; track: number; mute: boolean }
  | { type: "swap"; track: number; instrument: InstrumentSpec }
  | { type: "set_octave"; track: number; octave: number }
  | { type: "set_chord_mode"; track: number; mode: ChordKind | null }
  | { type: "pads"; track: number }
  | { type: "pad_on"; track: number; pad: number; velocity: number }
  | { type: "pad_off"; track: number; pad: number }
  | { type: "note_on"; track: number; pitch: number; velocity: number }
  | { type: "note_off"; track: number; pitch: number }
  | { type: "create_pattern"; track: number; slot: number; bars: number }
  | { type: "delete_pattern"; track: number; slot: number }
  | { type: "duplicate_pattern"; track: number; from: number; to: number }
  | { type: "toggle_step"; track: number; slot: number; step: number; pitch: number; velocity: number }
  | { type: "add_note"; track: number; slot: number; note: Note }
  | { type: "remove_note"; track: number; slot: number; start: number; pitch: number }
  | { type: "set_bars"; track: number; slot: number; bars: number }
  | { type: "quantize"; track: number; slot: number }
  | { type: "set_notes"; track: number; slot: number; notes: Note[] }
  | { type: "clear_pattern"; track: number; slot: number }
  | { type: "rename_pattern"; track: number; slot: number; name: string }
  | { type: "load_groove"; track: number; slot: number; groove: string }
  | { type: "launch"; track: number; slot: number | null; now?: boolean }
  | { type: "launch_scene"; scene: number }
  | { type: "stop_all" }
  | { type: "rename_scene"; scene: number; name: string }
  | { type: "add_section"; name?: string }
  | { type: "delete_section"; scene: number }
  | { type: "capture"; track: number; slot?: number }
  | { type: "add_sample"; wav: string; mode: SampleMode; track?: number; name?: string }
  | { type: "set_sampler"; track: number; settings: SamplerSettings; free?: boolean; live?: boolean }
  | { type: "sampler_view"; track: number; columns?: number }
  | { type: "sampler_part"; track: number }
  | { type: "sampler_hits"; track: number }
  | { type: "punch"; effect: string; on: boolean }
  /** *compare*: every mix chain held off, the song as loud as the mix; no undo. */
  | { type: "compare"; on: boolean }
  | { type: "set_macro"; track: number; param: MacroParam; value: number }
  | { type: "touch"; track: number; param: MacroParam; touching: boolean }
  | { type: "set_automation"; track: number; slot: number; param: MacroParam; points: AutoPoint[] }
  | { type: "clear_automation"; track: number; slot: number; param: MacroParam | null }
  | { type: "sound_file"; track: number }
  | { type: "load_sound_file"; track: number; json: string }
  /** The project file (`.lf`), its bytes as base64; the project is then clean. `written`: the clock, ISO 8601. */
  | { type: "save_project"; written?: string }
  /** The same without marking it clean; `genre` for the mix, `row` for that section alone as the song. */
  | { type: "snapshot"; written?: string; genre?: string; row?: number }
  | { type: "set_preview"; wav: string }
  /** A project file (`lf`, base64) or an older set's text (`json`). */
  | { type: "open_project"; lf?: string; json?: string; minutes?: number }
  /** An older set's text as a project file, changing nothing open (the library's rows from before 0.5.0). */
  | { type: "convert_set"; json: string; written?: string }
  /** A project file under another name, changing nothing open. */
  | { type: "rename_file"; lf: string; name: string; written?: string }
  | { type: "midi"; bytes: number[] }
  | { type: "measure" }
  | { type: "mix_it"; genre: string }
  | { type: "apply_mix"; plan: MixPlan }
  | { type: "set_mix_lock"; track: number; locked: boolean }
  | { type: "tuner"; on: boolean; instrument?: number; string?: number | null; a4?: number; tone?: boolean; level?: number }
  | { type: "tunings" }
  | { type: "write_loop"; track: number; slot: number; bars: number; notes: Note[]; section?: number; chords?: Chords };

/** Every action's name: the one door, as `window.pocket.actions` lists it. A missing or stale name fails the types. */
const ACTION_SET: Record<Action["type"], true> = {
  get_project: true,
  select_track: true,
  set_metronome: true,
  move_note: true,
  set_velocity: true,
  info: true,
  new_project: true,
  open_demo: true,
  add_chord: true,
  play: true,
  stop: true,
  set_bpm: true,
  set_meter: true,
  design_sound: true,
  set_sound_param: true,
  rename_sound: true,
  set_swing: true,
  set_name: true,
  set_scale: true,
  clear_track_scale: true,
  set_count_in: true,
  set_record: true,
  undo: true,
  redo: true,
  checkpoint: true,
  set_solo: true,
  set_pan: true,
  set_humanize: true,
  parts: true,
  set_part: true,
  set_master: true,
  add_effect: true,
  set_effect: true,
  move_effect: true,
  remove_effect: true,
  set_song_mode: true,
  set_groove_mode: true,
  seek: true,
  add_clip: true,
  edit_clip: true,
  delete_clip: true,
  append_scene: true,
  clear_song: true,
  set_song_looping: true,
  set_song_fades: true,
  add_track: true,
  remove_track: true,
  rename_track: true,
  set_mute: true,
  swap: true,
  set_octave: true,
  set_chord_mode: true,
  pads: true,
  pad_on: true,
  pad_off: true,
  note_on: true,
  note_off: true,
  create_pattern: true,
  delete_pattern: true,
  duplicate_pattern: true,
  toggle_step: true,
  add_note: true,
  remove_note: true,
  set_bars: true,
  quantize: true,
  set_notes: true,
  clear_pattern: true,
  rename_pattern: true,
  load_groove: true,
  launch: true,
  launch_scene: true,
  stop_all: true,
  rename_scene: true,
  add_section: true,
  delete_section: true,
  capture: true,
  add_sample: true,
  set_sampler: true,
  sampler_view: true,
  sampler_part: true,
  sampler_hits: true,
  punch: true,
  compare: true,
  set_macro: true,
  touch: true,
  set_automation: true,
  clear_automation: true,
  sound_file: true,
  load_sound_file: true,
  save_project: true,
  snapshot: true,
  set_preview: true,
  open_project: true,
  convert_set: true,
  rename_file: true,
  midi: true,
  measure: true,
  mix_it: true,
  apply_mix: true,
  set_mix_lock: true,
  tuner: true,
  tunings: true,
  write_loop: true,
};
export const ACTIONS = Object.keys(ACTION_SET) as Action["type"][];

export interface Tuning {
  id: string;
  en: string;
  es: string;
  notes: number[];
}

/** A genre *mix it* knows. */
export interface Genre {
  id: string;
  name: string;
  target_lufs: number;
}

/** What *mix it* found, ready to write (`apply_mix`): per track by id, and the master. */
export interface MixPlan {
  genre: string;
  tracks: { id: number; role: string; volume: number; pan: number; room: number; echo: number; chain: number[] }[];
  master: {
    volume: number;
    space: number;
    pump: number;
    echo_time: number;
    echo_sync: number;
    echo_feedback: number;
    echo_tone: number;
    echo_wobble: number;
    echo_drive: number;
    tape: number;
    warmth: number;
    vinyl: number;
    width: number;
    chain: number[];
  };
  lufs: number;
  true_peak: number;
  target_lufs: number;
  bypass_gain_db: number;
}

/** What `measure` answers: how loud, and what to fix. */
export interface Measure {
  lufs: number;
  true_peak: number;
  genre: string;
  target_lufs: number;
  notes: { code: string; track: number | null; en: string; es: string }[];
}

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (p: number) => `${NOTE_NAMES[p % 12]}${Math.floor(p / 12) - 1}`;

const SCALES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  melodic_minor: [0, 2, 3, 5, 7, 9, 11],
  major_pentatonic: [0, 2, 4, 7, 9],
  minor_pentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

/** In-scale MIDI pitches from `low` to `high` inclusive (scale lock for the editor). */
export function scalePitches(scale: Scale, low: number, high: number): number[] {
  const iv = SCALES[scale.kind] ?? SCALES.chromatic;
  const out: number[] = [];
  for (let p = low; p <= high; p++) if (iv.includes((((p - scale.root) % 12) + 12) % 12)) out.push(p);
  return out;
}

/** The chord of the key built on `pitch`: every other note of the scale above it. */
export function chordOn(scale: Scale, pitch: number, kind: ChordKind): number[] {
  const notes = scalePitches(scale, 0, 127);
  const i = notes.indexOf(pitch);
  if (i < 0) return [pitch];
  const steps = { triad: [0, 2, 4], seventh: [0, 2, 4, 6], sus2: [0, 1, 4], sus4: [0, 3, 4], power: [0, 4] }[kind];
  return steps.map((d) => notes[i + d]).filter((p) => p !== undefined);
}

/** `pitch` moved by `degrees` notes of the key; a note outside the key keeps its distance to the one below it. */
export function shiftInKey(scale: Scale, pitch: number, degrees: number): number {
  const notes = scalePitches(scale, 0, 127);
  let i = notes.length - 1;
  while (i > 0 && notes[i] > pitch) i--;
  const to = notes[i + degrees];
  return to === undefined ? -1 : to + (pitch - notes[i]);
}

/** The intervals a line can be doubled at: notes of the key to climb, and the semitones that stands for outside a seven-note key. */
export const INTERVALS: { name: string; degrees: number; semitones: number }[] = [
  { name: "3rd", degrees: 2, semitones: 4 },
  { name: "4th", degrees: 3, semitones: 5 },
  { name: "5th", degrees: 4, semitones: 7 },
  { name: "6th", degrees: 5, semitones: 9 },
  { name: "oct", degrees: 7, semitones: 12 },
];

/** The note an interval above (or below) `pitch`, kept inside the key. */
export function intervalFrom(scale: Scale, pitch: number, interval: (typeof INTERVALS)[number], below: boolean): number {
  const sign = below ? -1 : 1;
  if (interval.semitones === 12) return pitch + 12 * sign;
  const size = (SCALES[scale.kind] ?? SCALES.chromatic).length;
  if (size === 7) return shiftInKey(scale, pitch, interval.degrees * sign);
  // other keys: the plain interval, pulled to the nearest note of the key
  const want = pitch + interval.semitones * sign;
  const notes = scalePitches(scale, 0, 127);
  let best = -1;
  for (const n of notes) if (best < 0 || Math.abs(n - want) < Math.abs(best - want)) best = n;
  return best;
}

/** Hold a pointer on the element it went down on, where the browser allows it. */
export function capture(e: PointerEvent): void {
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    /* a pointer that is already gone */
  }
}
