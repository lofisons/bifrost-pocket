//! The app, without a window: every action a person can take, as JSON in and
//! JSON out. The browser build, the desktop shell and the plugin all drive the
//! engine through this one door.


use mjolnir_engine::controller::Controller;
use mjolnir_engine::engine::EngineEndpoints;
use mjolnir_engine::effects::{EffectKind, FxTarget};
use mjolnir_engine::grooves::GrooveId;
use mjolnir_engine::model::{
    AutoPoint, Chords, DrumKitId, InstrumentSpec, MacroParam, Master, Note, SynthPreset, TextureKind,
    TrackKind,
};
use mjolnir_engine::session::Session;
use mjolnir_engine::theory::{ChordKind, Scale, ScaleKind};
pub mod measure;
pub mod mix;

use base64::Engine as _;
use serde::Deserialize;
use serde_json::{json, Value};

/// The controller and what the host needs to know about unsaved work.
pub struct App {
    pub ctrl: Controller,
    session: Session,
    /// While set, actions do not open undo steps of their own: whoever set it
    /// opened one for the whole gesture.
    grouped: bool,
}

impl App {
    /// Run `f` as one step of undo, however many actions it sends.
    pub fn as_one_step<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        self.ctrl.checkpoint();
        self.grouped = true;
        let out = f(self);
        self.grouped = false;
        out
    }

    pub fn new(endpoints: EngineEndpoints, sample_rate: f32) -> App {
        let mut ctrl = Controller::new(endpoints, sample_rate);
        ctrl.new_project();
        let session = Session::new(ctrl.project.clone(), std::path::PathBuf::new());
        App { ctrl, session, grouped: false }
    }

    /// Drain engine events and return the transport and meter status.
    pub fn status(&mut self) -> Value {
        self.ctrl.poll();
        serde_json::to_value(self.ctrl.status()).unwrap_or(Value::Null)
    }
}

/// Every UI action. Mirrors `ui/src/lib/api.ts`. Files, devices and
/// dialogs belong to the host: here a project or a sound travels as JSON text.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    GetProject,
    /// The track the MIDI keyboard plays (the selected one).
    SelectTrack {
        track: usize,
        /// The section on screen: a take into an empty loop goes there.
        #[serde(default)]
        slot: Option<usize>,
    },
    SetMetronome {
        on: bool,
    },
    Info,
    NewProject,
    OpenDemo,
    AddChord {
        track: usize,
        slot: usize,
        degree: i32,
        octave: i32,
        kind: ChordKind,
        start: u32,
        length: u32,
    },
    Play,
    Stop,
    /// Time signature, e.g. 3/4 or 7/8.
    SetMeter {
        beats: u32,
        unit: u32,
    },
    SetBpm {
        bpm: f32,
    },
    SetSwing {
        swing: f32,
    },
    SetName {
        name: String,
    },
    SetScale {
        root: u8,
        kind: ScaleKind,
        track: Option<usize>,
    },
    ClearTrackScale {
        track: usize,
    },
    SetCountIn {
        bars: u32,
    },
    SetRecord {
        notes: bool,
        automation: bool,
        quantize: bool,
        #[serde(default)]
        song: bool,
    },
    Undo,
    Redo,
    /// Explicit undo point (e.g. when a knob is grabbed).
    /// Open an undo step for a gesture (a drag, a knob): `name` is what undo
    /// will say it took back.
    Checkpoint {
        #[serde(default)]
        name: Option<String>,
    },

    SetSolo {
        track: usize,
        solo: bool,
    },
    SetPan {
        track: usize,
        pan: f32,
    },
    SetHumanize {
        track: usize,
        amount: f32,
    },
    /// The parts of a track's instrument (drum pads, synth layers) and their levels.
    Parts {
        track: usize,
    },
    /// Level of one part, 0..1. Live like a knob: the UI sends `checkpoint`.
    SetPart {
        track: usize,
        part: usize,
        level: f32,
    },
    SetMaster {
        master: Master,
    },
    /// Add pitch shift, tape echo or lo-fi at the end of a track's chain
    /// (no track: the master's).
    AddEffect {
        #[serde(default)]
        track: Option<usize>,
        kind: EffectKind,
    },
    /// One value of an effect (`param` is its index, `value` in the unit's
    /// own units), live like a knob; or `on` to bypass it, a step of undo.
    SetEffect {
        #[serde(default)]
        track: Option<usize>,
        index: usize,
        #[serde(default)]
        param: Option<usize>,
        #[serde(default)]
        value: Option<f32>,
        #[serde(default)]
        on: Option<bool>,
    },
    MoveEffect {
        #[serde(default)]
        track: Option<usize>,
        from: usize,
        to: usize,
    },
    RemoveEffect {
        #[serde(default)]
        track: Option<usize>,
        index: usize,
    },

    SetSongMode {
        on: bool,
    },
    /// Groove view: recording appends to the timeline and edits keep takes.
    SetGrooveMode {
        on: bool,
    },
    Seek {
        bar: u32,
    },
    AddClip {
        track: usize,
        slot: usize,
        start: u32,
        bars: Option<u32>,
    },
    EditClip {
        index: usize,
        track: usize,
        start: u32,
        bars: u32,
    },
    DeleteClip {
        index: usize,
    },
    AppendScene {
        scene: usize,
    },
    ClearSong,
    SetSongLooping {
        looping: bool,
    },
    SetSongFades {
        fade_in: u32,
        fade_out: u32,
    },

    AddTrack {
        kind: TrackKind,
    },
    RemoveTrack {
        track: usize,
    },
    RenameTrack {
        track: usize,
        name: String,
    },
    SetMute {
        track: usize,
        mute: bool,
    },
    Swap {
        track: usize,
        instrument: InstrumentSpec,
    },
    /// Make the track's sound editable (a designed copy of it).
    DesignSound {
        track: usize,
    },
    /// Turn one knob of a designed sound (`pad` for a kit).
    SetSoundParam {
        track: usize,
        #[serde(default)]
        pad: Option<usize>,
        key: String,
        value: f32,
    },
    RenameSound {
        track: usize,
        #[serde(default)]
        pad: Option<usize>,
        name: String,
    },
    /// The track's sound as the text of a sound file.
    SoundFile {
        track: usize,
    },
    /// Load the text of a sound file into the track.
    LoadSoundFile {
        track: usize,
        json: String,
    },
    SetOctave {
        track: usize,
        octave: i32,
    },
    SetChordMode {
        track: usize,
        mode: Option<ChordKind>,
    },

    Pads {
        track: usize,
    },
    PadOn {
        track: usize,
        pad: usize,
        velocity: f32,
    },
    PadOff {
        track: usize,
        pad: usize,
    },
    NoteOn {
        track: usize,
        pitch: u8,
        velocity: f32,
    },
    NoteOff {
        track: usize,
        pitch: u8,
    },

    CreatePattern {
        track: usize,
        slot: usize,
        bars: u32,
    },
    DeletePattern {
        track: usize,
        slot: usize,
    },
    DuplicatePattern {
        track: usize,
        from: usize,
        to: usize,
    },
    ToggleStep {
        track: usize,
        slot: usize,
        step: u32,
        pitch: u8,
        velocity: f32,
    },
    AddNote {
        track: usize,
        slot: usize,
        note: Note,
    },
    MoveNote {
        track: usize,
        slot: usize,
        start: u32,
        pitch: u8,
        note: Note,
    },
    /// Not undoable by itself: the UI sends `checkpoint` when a drag starts.
    SetVelocity {
        track: usize,
        slot: usize,
        from: u32,
        to: u32,
        velocity: f32,
    },
    RemoveNote {
        track: usize,
        slot: usize,
        start: u32,
        pitch: u8,
    },
    /// Write a ready-made loop (notes already placed in the song's key and
    /// meter) into a cell, making the loop if there is none. One step to undo.
    WriteLoop {
        track: usize,
        slot: usize,
        bars: u32,
        notes: Vec<Note>,
        /// A loop of harmony kept in a section: the section (its row) and the
        /// chords it now plays, in the same step.
        #[serde(default)]
        section: Option<usize>,
        #[serde(default)]
        chords: Option<Chords>,
    },
    SetBars {
        track: usize,
        slot: usize,
        bars: u32,
    },
    Quantize {
        track: usize,
        slot: usize,
    },
    /// Every note of the loop, rewritten together (transpose, harmonise).
    SetNotes {
        track: usize,
        slot: usize,
        notes: Vec<Note>,
    },
    ClearPattern {
        track: usize,
        slot: usize,
    },
    RenamePattern {
        track: usize,
        slot: usize,
        name: String,
    },
    /// A ready-made drum loop into a slot (hats layer, beats replace).
    LoadGroove {
        track: usize,
        slot: usize,
        groove: GrooveId,
    },

    Launch {
        track: usize,
        slot: Option<usize>,
        /// Without waiting for the bar.
        #[serde(default)]
        now: bool,
    },
    LaunchScene {
        scene: usize,
    },
    StopAll,
    RenameScene {
        scene: usize,
        name: String,
    },
    /// A new section (grid row) at the bottom.
    AddSection {
        #[serde(default)]
        name: Option<String>,
    },
    /// Delete a section and its loops; the rows below move up.
    DeleteSection {
        scene: usize,
    },

    /// Keep what was just played on the track as a loop (in `slot`, or the
    /// first free one) even though nothing was recording.
    Capture {
        track: usize,
        #[serde(default)]
        slot: Option<usize>,
    },
    /// A recording or an audio file (a WAV, as base64) becomes a sampler
    /// sound: on a new track, or on `track` when given. `mode` is how it is
    /// played: `keys`, `one_shot`, `hits` or `grains` (`melodic`, `kit` and
    /// `granular` still read).
    AddSample {
        wav: String,
        mode: mjolnir_engine::controller::SampleMode,
        #[serde(default)]
        track: Option<usize>,
        #[serde(default)]
        name: Option<String>,
    },
    /// A sampler sound's settings (start, end and the loop's point snap to
    /// zero crossings unless `free`). `live`: a step of a gesture the UI
    /// opened with `checkpoint`, answered with the settings as kept; else a
    /// step of undo of its own, answered with the project.
    SetSampler {
        track: usize,
        settings: mjolnir_engine::sampler::SamplerSettings,
        #[serde(default)]
        free: bool,
        #[serde(default)]
        live: bool,
    },
    /// What the sampler's page draws: `{peaks, frames, rate, hits}`.
    SamplerView {
        track: usize,
        #[serde(default = "columns")]
        columns: usize,
    },
    /// The part that plays as a WAV file: `{wav}` (base64).
    SamplerPart {
        track: usize,
    },
    /// Every hit of the part, each a WAV file: `{wavs: [base64]}`.
    SamplerHits {
        track: usize,
    },

    SetMacro {
        track: usize,
        param: MacroParam,
        value: f32,
    },
    Touch {
        track: usize,
        param: MacroParam,
        touching: bool,
    },
    SetAutomation {
        track: usize,
        slot: usize,
        param: MacroParam,
        points: Vec<AutoPoint>,
    },
    ClearAutomation {
        track: usize,
        slot: usize,
        param: Option<MacroParam>,
    },

    /// The project as a project file (`.lf`, its bytes as base64); the
    /// project is then clean. `written` is the host's clock (ISO 8601, UTC).
    SaveProject {
        #[serde(default)]
        written: Option<String>,
    },
    /// The project's `preview.wav` (base64), written into its file the next
    /// time it is saved: the first thirty seconds of the last song exported.
    SetPreview { wav: String },
    /// The same file without marking the project clean: the library's copy, a
    /// recovery copy, or what a worker bounces. `genre` is the mix's for the
    /// copy; `row` makes the copy's song that section alone, as one loop.
    Snapshot {
        #[serde(default)]
        written: Option<String>,
        #[serde(default)]
        genre: Option<String>,
        #[serde(default)]
        row: Option<usize>,
    },
    /// Open a project file (`lf`, base64) or an older set's text (`json`:
    /// `.mjolnir`, `.yggdrasil`, `.tinydaw`, `.json`). Answers the project,
    /// with `notice` when the file has something to say once.
    OpenProject {
        #[serde(default)]
        lf: Option<String>,
        #[serde(default)]
        json: Option<String>,
        /// Minutes of recordings on audio tracks this device plays (ten on a
        /// phone, thirty on a desktop, the default).
        #[serde(default)]
        minutes: Option<f64>,
    },
    /// An older set's text as a project file, changing nothing open: the
    /// library's rows from before 0.5.0 are carried over with it.
    ConvertSet {
        json: String,
        #[serde(default)]
        written: Option<String>,
    },
    /// A project file under another name (a copy in the library), changing nothing open.
    RenameFile {
        lf: String,
        name: String,
        #[serde(default)]
        written: Option<String>,
    },
    /// Hold (`on`) or let go a punch effect over the whole mix.
    Punch {
        effect: String,
        on: bool,
    },
    /// *compare*: the song without every mix chain (the tracks' and the
    /// master's), as loud as the mix (`on`), or the mix again. Nothing in the
    /// project changes and nothing is added to undo.
    Compare {
        on: bool,
    },
    /// Bounce the song and each track, measure them, and say what to fix:
    /// `{lufs, true_peak, genre, target_lufs, notes: [{code, track, en, es}]}`.
    /// It renders: a host runs it off the audio path.
    Measure,
    /// Mix the song for a genre (`lofi`, `trap`…), at once: bounce, mix and
    /// write, one step of undo named "mix (genre)". It renders: a host runs
    /// it off the audio path, or makes the plan in a worker and sends
    /// `apply_mix`.
    MixIt {
        genre: String,
    },
    /// Write a mix made elsewhere (a render worker): one step of undo named
    /// "mix (genre)". Values the person moved since the last mix, and locked
    /// strips, are left as they are.
    ApplyMix {
        plan: mix::Plan,
    },
    /// The lock on a strip: the mix leaves a locked track alone.
    SetMixLock {
        track: usize,
        locked: bool,
    },
    /// Open, set or close the tuner: the instrument (an index of the
    /// tunings), the string (none for auto), A4, and the reference tone.
    /// Opening it stops the song.
    Tuner {
        on: bool,
        #[serde(default)]
        instrument: usize,
        #[serde(default)]
        string: Option<usize>,
        #[serde(default = "a440")]
        a4: f32,
        #[serde(default)]
        tone: bool,
        #[serde(default = "tone_level")]
        level: f32,
    },
    /// The tunings, in both languages: `[{id, en, es, notes}]`.
    Tunings,
    /// A raw MIDI message from a controller.
    Midi {
        bytes: Vec<u8>,
    },
}

fn columns() -> usize {
    1024
}
fn a440() -> f32 {
    440.0
}
fn tone_level() -> f32 {
    0.35
}

impl Action {
    /// Actions that change the project in a way worth undoing.
    fn undoable(&self) -> bool {
        !matches!(
            self,
            Action::GetProject
                | Action::SelectTrack { .. }
                | Action::SetMetronome { .. }
                | Action::SetVelocity { .. }
                | Action::Info
                | Action::NewProject
                | Action::OpenDemo
                | Action::Play
                | Action::Stop
                | Action::SetRecord { .. }
                | Action::SetCountIn { .. }
                | Action::Undo
                | Action::Redo
                | Action::Checkpoint { .. }
                | Action::Pads { .. }
                | Action::PadOn { .. }
                | Action::PadOff { .. }
                | Action::NoteOn { .. }
                | Action::NoteOff { .. }
                | Action::Launch { .. }
                | Action::LaunchScene { .. }
                | Action::StopAll
                | Action::SetMacro { .. }
                | Action::Touch { .. }
                | Action::SetPan { .. }
                | Action::SetHumanize { .. }
                | Action::Parts { .. }
                | Action::SetPart { .. }
                | Action::SetMaster { .. }
                | Action::SetEffect { on: None, .. }
                | Action::SetSoundParam { .. }
                | Action::SoundFile { .. }
                | Action::SetSongMode { .. }
                | Action::SetGrooveMode { .. }
                | Action::Seek { .. }
                | Action::SaveProject { .. }
                | Action::ConvertSet { .. }
                | Action::RenameFile { .. }
                | Action::Snapshot { .. }
                | Action::SetPreview { .. }
                | Action::OpenProject { .. }
                | Action::Midi { .. }
                | Action::Measure
                | Action::Tuner { .. }
                | Action::Tunings
                | Action::Punch { .. }
                | Action::Compare { .. }
                | Action::SetSampler { live: true, .. }
                | Action::SamplerView { .. }
                | Action::SamplerPart { .. }
                | Action::SamplerHits { .. }
        )
    }
}

fn project(c: &Controller, session: &Session) -> Result<Value, String> {
    let mut v = serde_json::to_value(&c.project).map_err(|e| e.to_string())?;
    v["session"] = json!({ "path": session.path, "dirty": session.dirty(&c.project) });
    v["record"] = json!({
        "notes": c.record_notes,
        "automation": c.record_automation,
        "quantize": c.quantize,
        "song": c.record_song,
    });
    v["view"] = json!({ "song_mode": c.song_mode(), "start_bar": c.start_bar() });
    // always present for the UI (the file leaves out a plain 4/4)
    v["meter"] = json!(c.project.meter);
    v["history"] = json!({
        "undo": c.can_undo(),
        "redo": c.can_redo(),
        "undo_name": c.undo_name(),
        "redo_name": c.redo_name(),
    });
    Ok(v)
}

/// The time a file is written at when the host does not say (wasm has no clock).
const EPOCH: &str = "1980-01-01T00:00:00.000Z";
const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

/// A project file's bytes as an answer: `{lf (base64), name, bpm, tracks}`
/// (what the library lists without opening it).
fn file_info(p: &mjolnir_engine::model::Project, bytes: &[u8]) -> Value {
    json!({ "lf": B64.encode(bytes), "name": p.name, "bpm": p.bpm, "tracks": p.tracks.len() })
}

/// A song made of one section alone (the loops its row launches), as long as its longest loop.
fn only_row(p: &mut mjolnir_engine::model::Project, row: usize) {
    let bar = p.bar_ticks();
    let scene = p.scenes.get(row).cloned().unwrap_or_default();
    let loops: Vec<(u32, usize, u32)> = p
        .tracks
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            // a row launches its own slots (a grid built from a file's markers), else slot `row`
            let slot = scene.slots.get(i).copied().flatten().unwrap_or(row);
            t.slots.get(slot).and_then(Option::as_ref).map(|l| (t.id, slot, l.length_ticks(bar) / bar))
        })
        .collect();
    let bars = loops.iter().map(|(_, _, b)| *b).max().unwrap_or(1);
    p.song = mjolnir_engine::model::Song {
        clips: loops.iter().map(|(track, slot, _)| mjolnir_engine::model::SongClip { track: *track, slot: *slot, start: 0, bars, ..Default::default() }).collect(),
        ..Default::default()
    };
}

fn target(track: Option<usize>) -> FxTarget {
    track.map_or(FxTarget::Master, FxTarget::Track)
}

fn catalog() -> Value {
    json!({
        "scales": ScaleKind::ALL.iter().map(|k| json!({ "id": k, "label": k.label() })).collect::<Vec<_>>(),
        "kits": DrumKitId::ALL.iter().map(|k| json!({ "id": k, "label": k.label(), "category": k.category() })).collect::<Vec<_>>(),
        "presets": SynthPreset::ALL.iter().map(|k| json!({ "id": k, "label": k.label(), "category": k.category(), "open": k.zoned().is_none() && k.sampled().is_none(), "octave": k.home_octave() })).collect::<Vec<_>>(),
        "textures": TextureKind::ALL.iter().map(|k| json!({ "id": k, "label": k.label(), "category": k.category(), "octave": 3 })).collect::<Vec<_>>(),
        "grooves": GrooveId::ALL.iter().map(|g| json!({ "id": g, "label": g.label(), "kind": g.kind() })).collect::<Vec<_>>(),
        "macros": MacroParam::ALL.iter().map(|k| json!({ "id": k, "label": k.label() })).collect::<Vec<_>>(),
        "meters": mjolnir_engine::model::Meter::COMMON,
        "macro_sounds": mjolnir_engine::macro_synth::PRESETS.iter().map(|p| json!({
            "id": p.id, "label": p.label, "category": p.category, "octave": p.octave, "patch": p.patch,
        })).collect::<Vec<_>>(),
        "macro_params": mjolnir_engine::macro_synth::MACRO_PARAMS,
        "punch": mjolnir_engine::space::PunchKind::ALL.iter().map(|k| k.id()).collect::<Vec<_>>(),
        "synth_params": mjolnir_engine::sound::SYNTH_PARAMS,
        "drum_params": mjolnir_engine::sound::DRUM_PARAMS,
        "effects": EffectKind::ALL.iter().map(|k| k.describe()).collect::<Vec<_>>(),
        "max_effects": mjolnir_engine::effects::ADDED_EFFECTS,
        "genres": freya_engine::model::Genre::ALL.iter().map(|g| json!({
            "id": g.id(), "name": mix::genre_words(*g), "target_lufs": freya_engine::presets::master(*g).target_lufs,
        })).collect::<Vec<_>>(),
    })
}

impl App {
    /// Execute one UI action and answer with JSON: the project after a change,
    /// `null` after a live gesture.
    pub fn handle(&mut self, action: Action) -> Result<Value, String> {
        self.handle_named(action, "change")
    }

    /// Execute one action sent as JSON (`{"type": "move_note", …}`): its type
    /// names the step of undo it opens, for the status line.
    pub fn handle_json(&mut self, bytes: &[u8]) -> Result<Value, String> {
        let v: Value = serde_json::from_slice(bytes).map_err(|e| format!("unknown action: {e}"))?;
        let name = v.get("type").and_then(Value::as_str).unwrap_or("change").to_owned();
        let action: Action = serde_json::from_value(v).map_err(|e| format!("unknown action: {e}"))?;
        self.handle_named(action, &name)
    }

    fn handle_named(&mut self, action: Action, name: &str) -> Result<Value, String> {
        let stepped = action.undoable() && !self.grouped;
        let name = match &action {
            Action::MixIt { genre } => mix::step_name(genre),
            Action::ApplyMix { plan } => mix::step_name(&plan.genre),
            _ => name.to_owned(),
        };
        if stepped {
            self.ctrl.step_name = name;
            self.ctrl.checkpoint();
        }
        let out = self.carry_out(action);
        if stepped {
            self.ctrl.settle();
        }
        out
    }

    fn carry_out(&mut self, action: Action) -> Result<Value, String> {
        let App { ctrl: c, session, .. } = self;
        match action {
            // ---- high-frequency actions: no project in the response
            Action::PadOn {
                track,
                pad,
                velocity,
            } => return c.pad_on(track, pad, velocity).map(|_| Value::Null),
            Action::PadOff { track, pad } => return c.pad_off(track, pad).map(|_| Value::Null),
            Action::NoteOn {
                track,
                pitch,
                velocity,
            } => return c.note_on(track, pitch, velocity).map(|_| Value::Null),
            Action::NoteOff { track, pitch } => {
                return c.note_off(track, pitch).map(|_| Value::Null)
            }
            Action::SetMetronome { on } => {
                c.set_metronome(on);
                return Ok(Value::Null);
            }
            Action::SelectTrack { track, slot } => {
                c.set_focus(track);
                c.focus_slot = slot;
                return Ok(Value::Null);
            }
            Action::Touch {
                track,
                param,
                touching,
            } => {
                if touching {
                    c.checkpoint();
                }
                c.touch(track, param, touching)?;
                return if touching {
                    Ok(Value::Null)
                } else {
                    project(c, session)
                };
            }
            Action::SetMacro {
                track,
                param,
                value,
            } => {
                c.set_macro(track, param, value)?;
                return Ok(Value::Null);
            }
            Action::Pads { track } => {
                return serde_json::to_value(c.pad_layout(track)?).map_err(|e| e.to_string())
            }
            Action::Info => {
                return Ok(json!({ "catalog": catalog(), "sample_rate": c.sample_rate() }))
            }
            Action::Punch { effect, on } => {
                let kind =
                    mjolnir_engine::space::PunchKind::from_id(&effect).ok_or("no such effect")?;
                c.punch(kind, on);
                return Ok(Value::Null);
            }
            Action::Compare { on } => {
                c.compare(on);
                return Ok(Value::Null);
            }
            Action::Midi { bytes } => {
                c.midi_message(&bytes);
                return Ok(Value::Null);
            }
            Action::Tuner { on, instrument, string, a4, tone, level } => {
                c.set_tuner(mjolnir_engine::tuner::TunerSettings { on, instrument, string, a4: a4.clamp(430.0, 450.0), tone, tone_level: level.clamp(0.0, 1.0) });
                return Ok(Value::Null);
            }
            Action::Tunings => {
                let list: Vec<Value> = heimdall::tunings().iter().map(|t| json!({ "id": t.id, "en": t.label, "es": t.label_es, "notes": t.notes })).collect();
                return Ok(Value::Array(list));
            }
            Action::Measure => {
                let sr = c.sample_rate() as u32;
                return serde_json::to_value(measure::measure(&c.project, c.samples(), sr)).map_err(|e| e.to_string());
            }
            Action::SoundFile { track } => return Ok(json!({ "json": c.sound_file(track)? })),
            Action::SetSampler { track, settings, free, live } => {
                let kept = c.set_sampler(track, settings, free)?;
                if live {
                    return Ok(json!({ "settings": kept }));
                }
            }
            Action::SamplerView { track, columns } => {
                return serde_json::to_value(c.sampler_view(track, columns)?).map_err(|e| e.to_string())
            }
            Action::SamplerPart { track } => {
                use base64::Engine as _;
                let wav = c.sampler_part(track)?;
                return Ok(json!({ "wav": base64::engine::general_purpose::STANDARD.encode(wav) }));
            }
            Action::SamplerHits { track } => {
                use base64::Engine as _;
                let b64 = base64::engine::general_purpose::STANDARD;
                let wavs: Vec<String> = c.sampler_hits(track)?.iter().map(|w| b64.encode(w)).collect();
                return Ok(json!({ "wavs": wavs }));
            }
            Action::SetPreview { wav } => {
                c.set_preview(B64.decode(wav).map_err(|e| e.to_string())?);
                return Ok(json!({ "preview": true }));
            }
            Action::Snapshot { written, genre, row } => {
                let when = written.as_deref().unwrap_or(EPOCH);
                let bytes = c.copy_lf(when, |p| {
                    if let Some(g) = genre {
                        p.mix_genre = Some(g);
                    }
                    if let Some(row) = row {
                        only_row(p, row);
                    }
                });
                let mut out = file_info(&c.project, &bytes);
                out["dirty"] = json!(session.dirty(&c.project));
                return Ok(out);
            }
            Action::SaveProject { written } => {
                let bytes = c.save_lf(written.as_deref().unwrap_or(EPOCH));
                session.clean(&c.project, None);
                let mut out = file_info(&c.project, &bytes);
                out["project"] = project(c, session)?;
                return Ok(out);
            }
            Action::ConvertSet { json, written } => {
                let mut opened = mjolnir_engine::lf::read_old(&json)?;
                mjolnir_engine::lf::assign_ids(&mut opened.project, &opened.kept);
                let bytes = mjolnir_engine::lf::write(&opened.project, &opened.samples, &mut opened.kept, written.as_deref().unwrap_or(EPOCH));
                return Ok(file_info(&opened.project, &bytes));
            }
            Action::RenameFile { lf, name, written } => {
                let bytes = B64.decode(lf).map_err(|e| e.to_string())?;
                let mut opened = mjolnir_engine::lf::open(bytes)?;
                opened.project.name = name;
                mjolnir_engine::lf::assign_ids(&mut opened.project, &opened.kept);
                let bytes = mjolnir_engine::lf::write(&opened.project, &opened.samples, &mut opened.kept, written.as_deref().unwrap_or(EPOCH));
                return Ok(file_info(&opened.project, &bytes));
            }
            Action::Capture { track, slot } => {
                let slot = c.capture(track, slot)?;
                return Ok(json!({ "project": project(c, session)?, "slot": slot }));
            }
            Action::SetPan { track, pan } => return c.set_pan(track, pan).map(|_| Value::Null),
            Action::SetHumanize { track, amount } => {
                return c.set_humanize(track, amount).map(|_| Value::Null)
            }
            Action::Parts { track } => {
                return serde_json::to_value(c.parts(track)?).map_err(|e| e.to_string())
            }
            Action::SetPart { track, part, level } => {
                return c.set_part(track, part, level).map(|_| Value::Null)
            }
            Action::SetMaster { master } => {
                c.set_master(master);
                return Ok(Value::Null);
            }
            Action::SetEffect {
                track,
                index,
                param,
                value,
                on,
            } => {
                let value = param.zip(value);
                c.set_effect(target(track), index, value, on)?;
                if on.is_none() {
                    return Ok(Value::Null);
                }
            }
            Action::AddEffect { track, kind } => {
                c.add_effect(target(track), kind)?;
            }
            Action::MoveEffect { track, from, to } => c.move_effect(target(track), from, to)?,
            Action::RemoveEffect { track, index } => c.remove_effect(target(track), index)?,

            // ---- everything else mutates the project and returns it
            Action::GetProject => {}
            Action::NewProject | Action::OpenDemo => {
                if matches!(action, Action::NewProject) {
                    c.new_project();
                } else {
                    c.open_demo();
                }
                session.clean(&c.project, None);
            }
            Action::AddChord {
                track,
                slot,
                degree,
                octave,
                kind,
                start,
                length,
            } => c.add_chord(track, slot, degree, octave, kind, start, length)?,
            Action::Play => {
                // anything recorded during this take can be undone in one step
                if c.record_notes || c.record_automation || c.record_song {
                    c.checkpoint();
                }
                c.play()
            }
            Action::Stop => c.stop(),
            Action::SetMeter { beats, unit } => {
                c.set_meter(mjolnir_engine::model::Meter { beats, unit });
            }
            Action::SetBpm { bpm } => c.set_bpm(bpm),
            Action::SetSwing { swing } => c.set_swing(swing),
            Action::SetName { name } => c.project.name = name,
            Action::SetScale { root, kind, track } => c.set_scale(Scale::new(root, kind), track)?,
            Action::ClearTrackScale { track } => c.clear_track_scale(track)?,
            Action::SetCountIn { bars } => c.count_in_bars = bars.min(2),
            Action::SetRecord {
                notes,
                automation,
                quantize,
                song,
            } => {
                c.record_notes = notes;
                c.record_automation = automation;
                c.quantize = quantize;
                c.record_song = song;
            }
            Action::Undo => c.undo()?,
            Action::Redo => c.redo()?,
            Action::Checkpoint { name } => {
                c.step_name = name.unwrap_or_else(|| "change".into());
                c.checkpoint()
            }
            Action::SetSolo { track, solo } => c.set_solo(track, solo)?,
            Action::SetSongMode { on } => c.set_song_mode(on),
            Action::SetGrooveMode { on } => c.groove = on,
            Action::Seek { bar } => c.seek(bar),
            Action::AddClip {
                track,
                slot,
                start,
                bars,
            } => {
                c.add_clip(track, slot, start, bars)?;
            }
            Action::EditClip {
                index,
                track,
                start,
                bars,
            } => {
                c.edit_clip(index, track, start, bars)?;
            }
            Action::DeleteClip { index } => c.delete_clip(index)?,
            Action::AppendScene { scene } => c.append_scene(scene, None)?,
            Action::ClearSong => c.clear_song(),
            Action::SetSongLooping { looping } => c.set_song_looping(looping),
            Action::SetSongFades { fade_in, fade_out } => c.set_song_fades(fade_in, fade_out),
            Action::AddTrack { kind } => {
                let spec = match kind {
                    TrackKind::Drums => InstrumentSpec::Drums {
                        kit: DrumKitId::Shadow,
                    },
                    TrackKind::Melodic => InstrumentSpec::Synth {
                        preset: SynthPreset::SoftPiano,
                    },
                    TrackKind::Audio => return Err("mjolnir does not make audio tracks → they come from Bifrost".into()),
                };
                c.add_track(kind, spec)?;
            }
            Action::RemoveTrack { track } => c.remove_track(track)?,
            Action::RenameTrack { track, name } => c.rename_track(track, name)?,
            Action::SetMute { track, mute } => c.set_mute(track, mute)?,
            Action::Swap { track, instrument } => c.swap_instrument(track, instrument)?,
            Action::DesignSound { track } => c.design_sound(track)?,
            Action::SetSoundParam {
                track,
                pad,
                key,
                value,
            } => {
                // a knob drag: no project in the reply (the UI keeps its own copy)
                return c
                    .set_sound_param(track, pad, &key, value)
                    .map(|_| Value::Null);
            }
            Action::RenameSound { track, pad, name } => c.rename_sound(track, pad, name)?,
            Action::LoadSoundFile { track, json } => c.load_sound_file(track, &json)?,
            Action::AddSample {
                wav,
                mode,
                track,
                name,
            } => {
                use base64::Engine as _;
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(wav.as_bytes())
                    .map_err(|_| "the audio could not be read")?;
                let (sample, _) = c.import_wav(&bytes)?;
                let index = match track {
                    Some(t) => {
                        let spec = c.sample_spec(sample, mode)?;
                        c.swap_instrument(t, spec)?;
                        t
                    }
                    None => c.add_sample_track(sample, mode)?,
                };
                if let Some(name) = name.filter(|n| !n.trim().is_empty()) {
                    c.rename_track(index, name)?;
                }
            }
            Action::SetOctave { track, octave } => c.set_octave(track, octave)?,
            Action::SetChordMode { track, mode } => c.set_chord_mode(track, mode)?,
            Action::CreatePattern { track, slot, bars } => c.create_pattern(track, slot, bars)?,
            Action::DeletePattern { track, slot } => c.delete_pattern(track, slot)?,
            Action::DuplicatePattern { track, from, to } => c.duplicate_pattern(track, from, to)?,
            Action::ToggleStep {
                track,
                slot,
                step,
                pitch,
                velocity,
            } => {
                c.toggle_step(track, slot, step, pitch, velocity)?;
            }
            Action::AddNote { track, slot, note } => c.add_note(track, slot, note)?,
            Action::MoveNote {
                track,
                slot,
                start,
                pitch,
                note,
            } => {
                c.move_note(track, slot, start, pitch, note)?;
            }
            Action::SetVelocity {
                track,
                slot,
                from,
                to,
                velocity,
            } => {
                c.set_velocity(track, slot, from, to, velocity)?;
            }
            Action::RemoveNote {
                track,
                slot,
                start,
                pitch,
            } => {
                c.remove_note(track, slot, start, pitch)?;
            }
            Action::WriteLoop { track, slot, bars, notes, section, chords } => {
                c.write_loop(track, slot, bars, notes)?;
                if let (Some(row), Some(chords)) = (section, chords) {
                    c.set_chords(row, Some(chords))?;
                }
            }
            Action::SetBars { track, slot, bars } => c.set_pattern_bars(track, slot, bars)?,
            Action::Quantize { track, slot } => c.quantize_pattern(track, slot)?,
            Action::SetNotes { track, slot, notes } => c.set_pattern_notes(track, slot, notes)?,
            Action::ClearPattern { track, slot } => c.clear_pattern(track, slot)?,
            Action::RenamePattern { track, slot, name } => c.rename_pattern(track, slot, name)?,
            Action::LoadGroove {
                track,
                slot,
                groove,
            } => c.load_groove(track, slot, groove)?,
            Action::Launch { track, slot, now } => c.launch(track, slot, now)?,
            Action::LaunchScene { scene } => c.launch_scene(scene)?,
            Action::StopAll => c.stop_all_clips(),
            Action::RenameScene { scene, name } => c.rename_scene(scene, name)?,
            Action::AddSection { name } => {
                c.add_section(name)?;
            }
            Action::DeleteSection { scene } => c.delete_section(scene)?,
            Action::SetAutomation {
                track,
                slot,
                param,
                points,
            } => c.set_automation(track, slot, param, points)?,
            Action::ClearAutomation { track, slot, param } => {
                c.clear_automation(track, slot, param)?
            }
            Action::OpenProject { lf, json, minutes } => {
                let bytes = match (lf, json) {
                    (Some(lf), _) => B64.decode(lf).map_err(|e| format!("it is not a project file: {e}"))?,
                    (None, Some(json)) => json.into_bytes(),
                    (None, None) => return Err("there is no project to open".into()),
                };
                let limit = minutes.map_or(mjolnir_engine::lf::DESKTOP, |m| m.max(0.0) * 60.0);
                let notice = c.open_bytes_with(bytes, limit)?;
                session.clean(&c.project, None);
                let mut out = project(c, session)?;
                out["notice"] = json!(notice);
                return Ok(out);
            }
            Action::MixIt { genre } => {
                let g = freya_engine::model::Genre::from_id(&genre).ok_or("no such genre")?;
                let plan = mix::plan(&c.project, c.samples(), c.sample_rate() as u32, g)?;
                let mut next = c.project.clone();
                mix::apply(&mut next, &plan);
                c.replace_values(next);
            }
            Action::ApplyMix { plan } => {
                freya_engine::model::Genre::from_id(&plan.genre).ok_or("no such genre")?;
                let mut next = c.project.clone();
                mix::apply(&mut next, &plan);
                c.replace_values(next);
            }
            Action::SetMixLock { track, locked } => {
                let t = c.project.tracks.get_mut(track).ok_or("no such track")?;
                t.mix_lock = locked;
            }
        }
        project(c, session)
    }
}
