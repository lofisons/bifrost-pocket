//! A project as a project file (`.lf`, format `lf/1`, Bifrost's): what
//! `plans/mjolnir-0.5.0/lf-mapping.md` says, in code.
//!
//! Reading takes the file's `project.json` into Bifrost Pocket's model and keeps the
//! JSON it read. Writing lays what Bifrost Pocket knows over that JSON, matching
//! tracks and patterns by id and clips, lanes, notes and effects by what they
//! are, so that any field of any object Bifrost Pocket does not understand goes back
//! untouched, in place. A value Bifrost Pocket did not change keeps the exact form it
//! had in the file (`set`): a project opened and saved without a change keeps
//! Bifrost's own numbers.
//!
//! What lf has no place for is written as extra fields (lf/1.1, proposed to
//! Bifrost): `scenes`, `pump`, `fadeIn`, `fadeOut`, `key.mode`, a track's
//! `key`, `octave`, `chords`, `humanize`, `parts`, `mixLock`, `mixed`,
//! `mix.resonance`, `mix.saturation`, `mix.filter`, a pattern's `slot` and
//! `automation`, a lane's `pad`, a note's `fine`, a clip's `slot`, a sound's
//! `patch`, `pads`, `mode`; a scene's `slots` and `chords`; the project's `mixGenre`, `mixMarks`,
//! `compareGain`, `nextTrack`, `volume`.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::Arc;

use base64::Engine as _;
use serde_json::{json, Map, Value};

use crate::effects::{Effect, EffectKind, MAX_EFFECTS};
use crate::fx::cutoff_hz;
use crate::instruments::SampleData;
use crate::model::*;
use crate::theory::{ChordKind, Scale, ScaleKind, NOTE_NAMES};
use pocket_lf::Lf;

type Obj = Map<String, Value>;

/// Ticks to a quarter note in an `lf/1` project.
pub const TICKS: u32 = pocket_lf::TICKS;
/// The app and version a file is written by.
pub const APP: &str = "Bifrost Pocket";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Bifrost's eight drums and the pad of Bifrost Pocket's kits each one is (Bifrost's
/// `engine/src/sounds.rs`, `pad()`).
pub const DRUMS: [(&str, u8); 8] =
    [("kick", 0), ("snare", 1), ("clap", 2), ("hat", 3), ("open", 4), ("tom", 5), ("rim", 8), ("perc", 9)];

/// A track's level in lf (0–100) is squared to gain and × 1.4 in Bifrost
/// (`graph.rs`, `Strip::aim`), as Bifrost Pocket's volume knob is (`fx.rs`): the
/// same number, the same gain.
pub fn level_of(volume: f32) -> f64 {
    volume as f64 * 100.0
}
pub fn volume_of(level: f64) -> f32 {
    (level / 100.0) as f32
}

/// The master: Bifrost squares it to gain (`graph.rs`), Bifrost Pocket squares its
/// volume and × 1.5 (`fx.rs`, `MasterFx::end`). Equal gain at
/// `master = 100 · volume · √1.5`: Bifrost Pocket's 0.8 is 98.0, Bifrost's 80 is 0.653.
pub fn master_of(volume: f32) -> f64 {
    volume as f64 * 100.0 * 1.5f64.sqrt()
}
pub fn master_volume_of(master: f64) -> f32 {
    (master / 100.0 / 1.5f64.sqrt()) as f32
}

/// lf's `tone` is a low-pass from 200 Hz at 0 to open at 100 (Bifrost's
/// `200 · 2^(6.6 · tone/100)`); Bifrost Pocket's filter goes from 30 Hz to 20 kHz.
/// The same corner frequency where both have it; Bifrost Pocket's below 200 Hz is
/// kept as `mix.filter`, and both fully open are each other's 100 and 1.
pub fn tone_of(cutoff: f32) -> f64 {
    if cutoff >= 1.0 {
        return 100.0;
    }
    let hz = cutoff_hz(cutoff) as f64;
    (100.0 * (hz / 200.0).log2() / 6.6).clamp(0.0, 100.0)
}
pub fn cutoff_of(tone: f64) -> f32 {
    if tone >= 100.0 {
        return 1.0;
    }
    let hz = 200.0 * 2f64.powf(tone.max(0.0) / 100.0 * 6.6);
    ((hz / 30.0).ln() / (20000.0f64 / 30.0).ln()).clamp(0.0, 1.0) as f32
}

// ------------------------------------------------------------------ numbers

/// A number as JSON: whole numbers without a point.
fn num(v: f64) -> Value {
    if v.is_finite() && v.fract() == 0.0 && v.abs() < 9e15 {
        Value::from(v as i64)
    } else {
        Value::from(v)
    }
}

/// The shortest decimal near `enc` that reads back (`dec`) as `want`.
fn exact(enc: f64, dec: impl Fn(f64) -> f32, want: f32) -> Option<f64> {
    for d in 0..=9 {
        let p = 10f64.powi(d);
        let r = (enc * p).round() / p;
        if dec(r) == want {
            return Some(r);
        }
    }
    (dec(enc) == want).then_some(enc)
}

/// `x × by`, written so that `/ by` gives `x` back exactly.
fn scaled(x: f32, by: f64) -> Value {
    num(exact(x as f64 * by, |v| (v / by) as f32, x).unwrap_or(x as f64 * by))
}

fn f64_at(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
}
fn unscale(v: Option<&Value>, by: f64, absent: f32) -> f32 {
    f64_at(v).map_or(absent, |x| (x / by) as f32)
}
fn bool_at(v: Option<&Value>) -> bool {
    v.and_then(Value::as_bool).unwrap_or(false)
}
fn str_at(v: Option<&Value>) -> Option<&str> {
    v.and_then(Value::as_str)
}
fn list(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array).map_or(&[], |a| a.as_slice())
}

/// Write `k` only when what is there does not already read as `mine`, so that
/// a value Bifrost Pocket did not change keeps its form; `None` from `write` removes it.
fn set<T: PartialEq>(o: &mut Obj, k: &str, mine: &T, read: impl Fn(Option<&Value>) -> T, write: impl Fn(&T) -> Option<Value>) {
    if read(o.get(k)) == *mine {
        return;
    }
    match write(mine) {
        Some(v) => {
            o.insert(k.to_string(), v);
        }
        None => {
            o.remove(k);
        }
    }
}

/// The object at `k`, made when it is not one.
fn obj_mut<'a>(o: &'a mut Obj, k: &str) -> &'a mut Obj {
    if !o.get(k).is_some_and(Value::is_object) {
        o.insert(k.to_string(), Value::Object(Obj::new()));
    }
    o.get_mut(k).and_then(Value::as_object_mut).expect("an object")
}

// ------------------------------------------------------------------ names

/// `SoftPiano` → `soft_piano` (the names a project's JSON gives the sounds).
fn snake(s: &str) -> String {
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if c.is_ascii_uppercase() {
            if i > 0 {
                out.push('_');
            }
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// A variant from its name in an lf sound id: `ShadowAir` (as Bifrost
/// writes them) or `shadow_air`.
fn variant<T: serde::de::DeserializeOwned>(name: &str) -> Option<T> {
    serde_json::from_value(Value::String(snake(name))).ok()
}

fn debug_name<T: std::fmt::Debug>(t: &T) -> String {
    format!("{t:?}")
}

// ------------------------------------------------------------------ key

fn scale_names(kind: ScaleKind) -> (&'static str, Option<&'static str>) {
    match kind {
        ScaleKind::Major => ("major", None),
        ScaleKind::Minor => ("minor", None),
        ScaleKind::Dorian => ("dorian", None),
        ScaleKind::MajorPentatonic => ("major pentatonic", None),
        ScaleKind::MinorPentatonic => ("minor pentatonic", None),
        ScaleKind::Chromatic => ("chromatic", None),
        ScaleKind::Lydian => ("major", Some("lydian")),
        ScaleKind::Mixolydian => ("major", Some("mixolydian")),
        ScaleKind::Phrygian => ("minor", Some("phrygian")),
        ScaleKind::Locrian => ("minor", Some("locrian")),
        ScaleKind::HarmonicMinor => ("minor", Some("harmonic minor")),
        ScaleKind::MelodicMinor => ("minor", Some("melodic minor")),
        ScaleKind::Blues => ("minor pentatonic", Some("blues")),
    }
}

fn scale_named(name: &str) -> Option<ScaleKind> {
    ScaleKind::ALL.into_iter().find(|k| {
        let (s, m) = scale_names(*k);
        m.unwrap_or(s) == name
    })
}

/// A key as lf has it: `key.mode`, when present and known, wins over `key.scale`.
fn key_read(v: Option<&Value>) -> Option<Scale> {
    let o = v?.as_object()?;
    let root = f64_at(o.get("root")).unwrap_or(9.0).round().rem_euclid(12.0) as u8;
    let kind = str_at(o.get("mode"))
        .and_then(scale_named)
        .or_else(|| str_at(o.get("scale")).and_then(scale_named))
        .unwrap_or(ScaleKind::Minor);
    Some(Scale::new(root, kind))
}

fn key_into(o: &mut Obj, s: Scale) {
    let (scale, mode) = scale_names(s.kind);
    set(o, "root", &s.root, |v| f64_at(v).map_or(255, |r| r.round().rem_euclid(12.0) as u8), |r| Some(Value::from(*r)));
    let now = key_read(Some(&Value::Object(o.clone()))).map(|k| k.kind);
    if now != Some(s.kind) {
        o.insert("scale".into(), scale.into());
        match mode {
            Some(m) => o.insert("mode".into(), m.into()),
            None => o.remove("mode"),
        };
    }
}

// ------------------------------------------------------------------ meter

fn meter_read(p: &Obj) -> Meter {
    let unit = if f64_at(p.get("unit")) == Some(8.0) { 8 } else { 4 };
    let quarters = f64_at(p.get("beats")).unwrap_or(4.0);
    let beats = (quarters * unit as f64 / 4.0).round().max(1.0) as u32;
    Meter { beats, unit }.valid()
}

/// Quarter notes in a bar of the meter: lf counts time in them.
fn quarters(m: Meter) -> f64 {
    m.beats as f64 * 4.0 / m.unit as f64
}

// ------------------------------------------------------------------ effects

fn class_of(kind: EffectKind) -> (&'static str, &'static str) {
    match kind {
        EffectKind::PitchShift => ("loki", "Pitch shift"),
        EffectKind::TapeEcho => ("draupnir", "Tape echo"),
        EffectKind::LoFi => ("sindri", "Lo-fi"),
        EffectKind::MixChain => ("freya", "Mix chain"),
    }
}

/// A knob's name as Bifrost keys `params` (`engine/src/pieces.rs`, `key`).
fn param_key(name: &str) -> String {
    name.to_lowercase().replace(' ', "_")
}

/// One of Bifrost's own effects (`format: BIFROST`, or `ODIN` from before 0.7).
fn insert_class(o: &Obj) -> Option<&str> {
    let plugin = o.get("plugin")?.as_object()?;
    let format = str_at(plugin.get("format"))?;
    (format == "BIFROST" || format == "ODIN").then(|| str_at(plugin.get("class"))).flatten()
}

/// Whether an effect of the file is a plugin (VST3 or CLAP), not one of Bifrost's own.
fn insert_plugin(o: &Obj) -> bool {
    matches!(o.get("plugin").and_then(|p| p.get("format")).and_then(Value::as_str), Some("VST3") | Some("CLAP"))
}

fn insert_kind(o: &Obj) -> Option<EffectKind> {
    let class = insert_class(o)?;
    EffectKind::ALL.into_iter().find(|k| class_of(*k).0 == class)
}

/// An effect from an insert: each knob by its name, absent ones at the unit's
/// own starting value.
fn effect_read(v: &Value) -> Option<Effect> {
    let o = v.as_object()?;
    let kind = insert_kind(o)?;
    let mut e = Effect::new(kind);
    let params = o.get("params").and_then(Value::as_object);
    for (i, p) in kind.params().iter().enumerate() {
        if let Some(x) = params.and_then(|ps| f64_at(ps.get(&param_key(p.name)))) {
            e.values[i] = x as f32;
        }
    }
    e.on = !bool_at(o.get("bypass"));
    Some(e)
}

fn effect_write(o: &mut Obj, e: &Effect, fresh: bool) {
    if !fresh && effect_read(&Value::Object(o.clone())).as_ref() == Some(e) {
        return;
    }
    let (class, name) = class_of(e.kind);
    if insert_class(o) != Some(class) {
        o.insert("plugin".into(), json!({ "format": "BIFROST", "path": "", "class": class, "name": name }));
    }
    let params = obj_mut(o, "params");
    for (i, p) in e.kind.params().iter().enumerate() {
        let key = param_key(p.name);
        let default = p.default as f32;
        if fresh {
            params.insert(key, scaled(e.values[i], 1.0));
        } else {
            set(params, &key, &e.values[i], |v| f64_at(v).map_or(default, |x| x as f32), |x| Some(scaled(*x, 1.0)));
        }
    }
    set(o, "bypass", &!e.on, bool_at, |b| b.then(|| Value::Bool(true)));
}

// ------------------------------------------------------------------ ids

/// Ids already in the file, so that new ones never take one.
struct Ids {
    taken: HashSet<String>,
}

impl Ids {
    fn of(tree: &Value) -> Ids {
        let mut taken = HashSet::new();
        fn walk(v: &Value, taken: &mut HashSet<String>) {
            match v {
                Value::Object(o) => {
                    if let Some(id) = str_at(o.get("id")) {
                        taken.insert(id.to_string());
                    }
                    for x in o.values() {
                        walk(x, taken);
                    }
                }
                Value::Array(a) => a.iter().for_each(|x| walk(x, taken)),
                _ => {}
            }
        }
        walk(tree, &mut taken);
        Ids { taken }
    }

    fn make(&mut self, prefix: &str) -> String {
        let mut n = 1;
        loop {
            let id = format!("{prefix}{n}");
            if self.taken.insert(id.clone()) {
                return id;
            }
            n += 1;
        }
    }
}

// ------------------------------------------------------------------ sounds

/// The recordings a project file holds and the samples Bifrost Pocket plays them as.
#[derive(Debug, Clone, Default)]
pub struct Recordings {
    /// Sample → recording id.
    pub ids: BTreeMap<SampleId, String>,
}

impl Recordings {
    fn sample_of(&self, rec: &str) -> Option<SampleId> {
        self.ids.iter().find(|(_, r)| r.as_str() == rec).map(|(s, _)| *s)
    }
}

fn with_sample(spec: InstrumentSpec, id: SampleId) -> InstrumentSpec {
    match spec {
        InstrumentSpec::SampleMelodic { root, .. } => InstrumentSpec::SampleMelodic { sample: id, root },
        InstrumentSpec::SampleKit { slices, .. } => InstrumentSpec::SampleKit { sample: id, slices },
        InstrumentSpec::Sampler { cuts, settings, .. } => InstrumentSpec::Sampler { sample: id, cuts, settings },
        InstrumentSpec::Granular { texture, sample: Some(_) } => InstrumentSpec::Granular { texture, sample: Some(id) },
        other => other,
    }
}

const SOUND_FIELDS: [&str; 18] =
    ["name", "wave", "tune", "decay", "engine", "id", "plugin", "state", "preset", "from", "to", "root", "slices", "cuts", "sampler", "patch", "pads", "mode"];

/// What a track plays with, from its lf `sound`; None when Bifrost Pocket has no
/// such sound (a plugin, Valkyria's programs until ticket 10, the stand-in synth).
fn sound_read(v: Option<&Value>, recs: &Recordings) -> Option<InstrumentSpec> {
    let o = v?.as_object()?;
    let name = str_at(o.get("name")).unwrap_or("").to_string();
    let id = str_at(o.get("id")).unwrap_or("");
    let b64 = base64::engine::general_purpose::STANDARD;
    match str_at(o.get("engine"))? {
        "mjolnir" => {
            let (what, which) = id.split_once(':')?;
            let patch = o.get("patch").cloned();
            match (what, which) {
                ("kit", "custom") => {
                    let pads = o.get("pads")?;
                    Some(InstrumentSpec::CustomKit {
                        name,
                        pads: serde_json::from_value(pads.get("pads")?.clone()).ok()?,
                        names: serde_json::from_value(pads.get("names")?.clone()).ok()?,
                    })
                }
                ("synth", "custom") => Some(InstrumentSpec::CustomSynth { name, patch: serde_json::from_value(patch?).ok()? }),
                ("kit", kit) => Some(InstrumentSpec::Drums { kit: variant(kit)? }),
                ("preset", preset) => Some(InstrumentSpec::Synth { preset: variant(preset)? }),
                ("texture", texture) => Some(InstrumentSpec::Granular { texture: variant(texture)?, sample: None }),
                ("macro", which) => {
                    if let Some(patch) = patch.and_then(|p| serde_json::from_value(p).ok()) {
                        return Some(InstrumentSpec::Macro { name, patch });
                    }
                    let p = crate::macro_synth::PRESETS.iter().find(|p| p.id == which)?;
                    Some(InstrumentSpec::Macro { name: p.label.to_string(), patch: p.patch })
                }
                _ => None,
            }
        }
        "sampler" => {
            let sample = recs.sample_of(id)?;
            // Bifrost Pocket's own: the sound whole
            let state = str_at(o.get("state"))
                .and_then(|s| b64.decode(s).ok())
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok());
            if let Some(spec) = state.and_then(|s| s.get("spec").cloned()).and_then(|s| serde_json::from_value(s).ok()) {
                return Some(with_sample(spec, sample));
            }
            // Bifrost's: from, to, root and cuts in seconds (made into frames when the recording is read)
            let mut settings = crate::sampler::SamplerSettings { root: f64_at(o.get("root")).unwrap_or(60.0).clamp(0.0, 127.0) as u8, ..Default::default() };
            if str_at(o.get("mode")) == Some("grains") {
                settings.mode = crate::sampler::SamplerMode::Grains;
            }
            Some(InstrumentSpec::Sampler { sample, cuts: Vec::new(), settings })
        }
        _ => None,
    }
}

/// What Bifrost Pocket plays a sound it has not got with: the first kit, or the first sound.
fn stand_in(kind: TrackKind) -> InstrumentSpec {
    match kind {
        TrackKind::Drums => InstrumentSpec::Drums { kit: DrumKitId::ALL[0] },
        TrackKind::Melodic | TrackKind::Audio => InstrumentSpec::Synth { preset: SynthPreset::ALL[0] },
    }
}

fn sound_write(o: &mut Obj, spec: &InstrumentSpec, kind: TrackKind, recs: &Recordings, samples: &HashMap<SampleId, Arc<SampleData>>) {
    let had = sound_read(Some(&Value::Object(o.clone())), recs);
    if had.as_ref() == Some(spec) || (had.is_none() && !o.is_empty() && *spec == stand_in(kind)) {
        return;
    }
    // another sound: what the old one carried goes with it, unknown fields stay
    for f in SOUND_FIELDS {
        o.remove(f);
    }
    let b64 = base64::engine::general_purpose::STANDARD;
    o.insert("name".into(), spec.label().into());
    // what Bifrost's stand-in synth plays when it cannot find the sound
    o.insert("wave".into(), "sine".into());
    o.insert("tune".into(), 0.into());
    o.insert("decay".into(), num(0.4));
    let mut mj = |id: String| {
        o.insert("engine".into(), "mjolnir".into());
        o.insert("id".into(), id.into());
    };
    match spec {
        InstrumentSpec::Drums { kit } => mj(format!("kit:{}", debug_name(kit))),
        InstrumentSpec::Synth { preset } => mj(format!("preset:{}", debug_name(preset))),
        InstrumentSpec::Granular { texture, sample: None } => mj(format!("texture:{}", debug_name(texture))),
        InstrumentSpec::Macro { name, patch } => {
            match crate::macro_synth::PRESETS.iter().find(|p| p.label == name && p.patch == *patch) {
                Some(p) => mj(format!("macro:{}", p.id)),
                None => {
                    mj("macro:custom".into());
                    o.insert("patch".into(), serde_json::to_value(patch).unwrap_or(Value::Null));
                }
            }
        }
        InstrumentSpec::CustomSynth { patch, .. } => {
            mj("synth:custom".into());
            o.insert("patch".into(), serde_json::to_value(patch).unwrap_or(Value::Null));
        }
        InstrumentSpec::CustomKit { pads, names, .. } => {
            mj("kit:custom".into());
            o.insert("pads".into(), json!({ "pads": pads, "names": names }));
        }
        InstrumentSpec::SampleMelodic { sample, .. }
        | InstrumentSpec::SampleKit { sample, .. }
        | InstrumentSpec::Sampler { sample, .. }
        | InstrumentSpec::Granular { sample: Some(sample), .. } => {
            o.insert("engine".into(), "sampler".into());
            o.insert("id".into(), recs.ids.get(sample).cloned().unwrap_or_default().into());
            if let InstrumentSpec::Sampler { cuts, settings, sample } = spec {
                let rate = samples.get(sample).map_or(48000.0, |s| s.sample_rate as f64);
                let frames = samples.get(sample).map_or(0, |s| s.frames.len());
                let end = if settings.end == 0 { frames as u32 } else { settings.end };
                o.insert("from".into(), num(settings.start as f64 / rate));
                o.insert("to".into(), num(end as f64 / rate));
                o.insert("root".into(), settings.root.into());
                o.insert("cuts".into(), Value::Array(cuts.iter().map(|c| num(*c as f64 / rate)).collect()));
                if settings.mode == crate::sampler::SamplerMode::Grains {
                    o.insert("mode".into(), "grains".into());
                }
            }
            let state = json!({ "spec": spec });
            o.insert("state".into(), b64.encode(serde_json::to_vec(&state).unwrap_or_default()).into());
        }
    }
}

// ------------------------------------------------------------------ patterns

/// How a pattern's time is counted in the file read.
#[derive(Clone, Copy)]
struct Time {
    /// Bifrost Pocket's ticks to one of the file's.
    per_tick: f64,
    /// Quarter notes in a bar.
    quarters: f64,
}

fn pad_of_lane(o: &Obj) -> Option<i32> {
    if let Some(p) = f64_at(o.get("pad")) {
        return Some(p.round() as i32);
    }
    let drum = str_at(o.get("drum"))?;
    DRUMS.iter().find(|(d, _)| *d == drum).map(|(_, p)| *p as i32)
}

/// Whether some lane of a pattern is soloed: then only the soloed ones play.
fn soloed(lanes: &[Value]) -> bool {
    lanes.iter().any(|l| bool_at(l.get("solo")))
}

/// The pitch Bifrost Pocket plays a lane's notes at; None for a lane it keeps and
/// does not play (muted, or not soloed where another is).
fn lane_pitch(o: &Obj, kind: TrackKind, soloed: bool) -> Option<u8> {
    if bool_at(o.get("mute")) || (soloed && !bool_at(o.get("solo"))) {
        return None;
    }
    let pitch = match kind {
        TrackKind::Drums => DRUM_BASE_NOTE as i32 + pad_of_lane(o)?,
        TrackKind::Melodic => f64_at(o.get("pitch"))?.round() as i32,
        TrackKind::Audio => return None,
    };
    (0..=127).contains(&pitch).then_some(pitch as u8)
}

fn note_read(o: &Obj, pitch: u8, time: Time) -> Option<Note> {
    if bool_at(o.get("muted")) {
        return None;
    }
    let fine = o.get("fine").and_then(Value::as_object).filter(|f| f64_at(f.get("ticks")) == Some(PPQ as f64));
    let (start, length) = match fine {
        Some(f) => (f64_at(f.get("start"))?, f64_at(f.get("length"))?),
        None => (f64_at(o.get("start"))? * time.per_tick, f64_at(o.get("length")).unwrap_or(1.0) * time.per_tick),
    };
    Some(Note {
        start: start.round().max(0.0) as u32,
        length: length.round().max(1.0) as u32,
        pitch,
        velocity: unscale(o.get("level"), 100.0, 0.8),
        chance: f64_at(o.get("chance")).unwrap_or(100.0).round().clamp(1.0, 100.0) as u8,
        repeat: f64_at(o.get("repeat")).unwrap_or(1.0).round().clamp(1.0, 4.0) as u8,
    })
}

fn note_write(o: &mut Obj, n: &Note, pitch_of: u8, time: Time) {
    if note_read(o, pitch_of, time).as_ref() == Some(n) {
        return;
    }
    let half = PPQ / TICKS;
    let start = (n.start as f64 / half as f64).round();
    let length = (n.length as f64 / half as f64).round().max(1.0);
    o.insert("start".into(), num(start));
    o.insert("length".into(), num(length));
    if start * half as f64 != n.start as f64 || length * half as f64 != n.length as f64 {
        o.insert("fine".into(), json!({ "start": n.start, "length": n.length, "ticks": PPQ }));
    } else {
        o.remove("fine");
    }
    set(o, "level", &n.velocity, |v| unscale(v, 100.0, 0.8), |x| Some(scaled(*x, 100.0)));
    o.insert("chance".into(), n.chance.into());
    o.insert("repeat".into(), n.repeat.into());
}

/// A pattern's knobs inside it: lf's names where it has one.
fn auto_name(p: MacroParam) -> &'static str {
    match p {
        MacroParam::Cutoff => "tone",
        MacroParam::Drive => "drive",
        MacroParam::Delay => "echo",
        MacroParam::Volume => "level",
        MacroParam::Resonance => "resonance",
        MacroParam::Saturation => "saturation",
        MacroParam::Reverb => "room",
    }
}

fn automation_read(v: Option<&Value>) -> Vec<AutomationLane> {
    list(v)
        .iter()
        .filter_map(|a| {
            let param = MacroParam::ALL.into_iter().find(|p| Some(auto_name(*p)) == str_at(a.get("param")))?;
            let points = list(a.get("points"))
                .iter()
                .filter_map(|pt| {
                    Some(AutoPoint { tick: (f64_at(pt.get("tick"))? * (PPQ / TICKS) as f64).round().max(0.0) as u32, value: f64_at(pt.get("value"))? as f32 })
                })
                .collect();
            Some(AutomationLane { param, points })
        })
        .collect()
}

fn automation_write(lanes: &[AutomationLane]) -> Option<Value> {
    (!lanes.is_empty()).then(|| {
        Value::Array(
            lanes
                .iter()
                .map(|l| {
                    json!({
                        "param": auto_name(l.param),
                        "points": l.points.iter().map(|p| json!({ "tick": num(p.tick as f64 / (PPQ / TICKS) as f64), "value": scaled(p.value, 1.0) })).collect::<Vec<_>>(),
                    })
                })
                .collect(),
        )
    })
}

/// A pattern of the file as Bifrost Pocket's loop (its notes in the lanes it plays).
fn pattern_read(o: &Obj, kind: TrackKind, time: Time) -> Pattern {
    let beats = f64_at(o.get("beats")).or_else(|| f64_at(o.get("bars")).map(|b| b * 4.0)).unwrap_or(time.quarters);
    let mut p = Pattern::new(str_at(o.get("name")).unwrap_or(""), (beats / time.quarters).round().max(1.0) as u32);
    p.id = str_at(o.get("id")).unwrap_or("").to_string();
    let solo = soloed(list(o.get("lanes")));
    for lane in list(o.get("lanes")).iter().filter_map(Value::as_object) {
        let Some(pitch) = lane_pitch(lane, kind, solo) else { continue };
        p.notes.extend(list(lane.get("notes")).iter().filter_map(Value::as_object).filter_map(|n| note_read(n, pitch, time)));
    }
    p.sort();
    p.automation = automation_read(o.get("automation"));
    p
}

fn lane_new(pitch: u8, kind: TrackKind) -> Obj {
    let mut o = Obj::new();
    match kind {
        TrackKind::Drums => {
            let pad = pitch as i32 - DRUM_BASE_NOTE as i32;
            let drum = DRUMS.iter().find(|(_, p)| *p as i32 == pad).map(|(d, _)| *d);
            o.insert("key".into(), drum.map_or(format!("pad{pad}"), str::to_string).into());
            o.insert("label".into(), drum.map_or(format!("pad {}", pad + 1), str::to_string).into());
            if let Some(d) = drum {
                o.insert("drum".into(), d.into());
            }
            o.insert("pad".into(), pad.into());
        }
        TrackKind::Melodic | TrackKind::Audio => {
            o.insert("key".into(), format!("n{pitch}").into());
            o.insert("label".into(), format!("{}{}", NOTE_NAMES[(pitch % 12) as usize], pitch as i32 / 12 - 1).into());
            o.insert("pitch".into(), pitch.into());
        }
    }
    o.insert("grid".into(), 12.into());
    o.insert("notes".into(), Value::Array(Vec::new()));
    o
}

/// Lay a loop over a pattern of the file: each lane keeps its notes that are
/// still there (by what they are), its muted ones and its own fields.
fn pattern_write(o: &mut Obj, p: &Pattern, kind: TrackKind, time: Time, parts: &[f32], ids: &mut Ids) {
    if pattern_read(o, kind, time) == *p && !p.id.is_empty() {
        return;
    }
    o.insert("id".into(), p.id.clone().into());
    o.insert("name".into(), p.name.clone().into());
    set(o, "beats", &p.bars, |v| f64_at(v).map_or(0, |b| (b / time.quarters).round().max(1.0) as u32), |b| Some(num(*b as f64 * time.quarters)));
    o.remove("bars");
    let mut by_pitch: BTreeMap<u8, Vec<Note>> = BTreeMap::new();
    for n in &p.notes {
        by_pitch.entry(n.pitch).or_default().push(*n);
    }
    let mut lanes: Vec<Value> = list(o.get("lanes")).to_vec();
    let solo = soloed(&lanes);
    for lane in lanes.iter_mut().filter_map(Value::as_object_mut) {
        let Some(pitch) = lane_pitch(lane, kind, solo) else { continue };
        let mine = by_pitch.remove(&pitch).unwrap_or_default();
        lane_notes(lane, pitch, &mine, time, ids);
    }
    // lanes Bifrost Pocket adds, in pitch (or pad) order
    for (pitch, mine) in by_pitch {
        let mut lane = lane_new(pitch, kind);
        lane_notes(&mut lane, pitch, &mine, time, ids);
        lanes.push(Value::Object(lane));
    }
    // a kit lane's level is its pad's (lf squares it, as Bifrost Pocket's parts are)
    if kind == TrackKind::Drums {
        for lane in lanes.iter_mut().filter_map(Value::as_object_mut) {
            let Some(pitch) = lane_pitch(lane, kind, solo) else { continue };
            let part = parts.get((pitch - DRUM_BASE_NOTE) as usize).copied().unwrap_or(PART_UNITY);
            set(lane, "level", &part, |v| unscale(v, 100.0 / PART_UNITY as f64, PART_UNITY), |x| (*x != PART_UNITY).then(|| scaled(*x, 100.0 / PART_UNITY as f64)));
        }
    }
    o.insert("lanes".into(), Value::Array(lanes));
    set(o, "automation", &p.automation, automation_read, |a| automation_write(a));
}

fn lane_notes(lane: &mut Obj, pitch: u8, mine: &[Note], time: Time, ids: &mut Ids) {
    let kept: Vec<Value> = list(lane.get("notes")).to_vec();
    let read: Vec<Option<Note>> = kept.iter().map(|n| n.as_object().and_then(|o| note_read(o, pitch, time))).collect();
    let mut used = vec![false; kept.len()];
    let mut placed: Vec<Option<usize>> = vec![None; mine.len()];
    // the same note first, then one at the same start (moved in length or level)
    for (i, n) in mine.iter().enumerate() {
        if let Some(k) = (0..kept.len()).find(|&k| !used[k] && read[k].as_ref() == Some(n)) {
            used[k] = true;
            placed[i] = Some(k);
        }
    }
    for (i, n) in mine.iter().enumerate() {
        if placed[i].is_some() {
            continue;
        }
        if let Some(k) = (0..kept.len()).find(|&k| !used[k] && read[k].is_some_and(|r| r.start == n.start)) {
            used[k] = true;
            placed[i] = Some(k);
        }
    }
    let mut out: Vec<Value> = Vec::new();
    let mut at_kept: HashMap<usize, usize> = HashMap::new();
    for (i, k) in placed.iter().enumerate() {
        if let Some(k) = k {
            at_kept.insert(*k, i);
        }
    }
    for (k, v) in kept.iter().enumerate() {
        if read[k].is_none() {
            // a muted note (or one Bifrost Pocket cannot read): kept as it is
            out.push(v.clone());
        } else if let Some(&i) = at_kept.get(&k) {
            let mut o = v.as_object().cloned().unwrap_or_default();
            note_write(&mut o, &mine[i], pitch, time);
            out.push(Value::Object(o));
        }
    }
    for (i, n) in mine.iter().enumerate() {
        if placed[i].is_none() {
            let mut o = Obj::new();
            o.insert("id".into(), ids.make("n").into());
            note_write(&mut o, n, pitch, time);
            out.push(Value::Object(o));
        }
    }
    lane.insert("notes".into(), Value::Array(out));
}

// ------------------------------------------------------------------ the project file read

/// What was read with a project, kept to write it back.
#[derive(Debug, Clone, Default)]
pub struct Kept {
    /// The container read (its entries are copied back as they were).
    pub file: Option<Lf>,
    /// `project.json` as read (or as last written).
    pub tree: Option<Value>,
    /// The recordings Bifrost Pocket plays, by sample.
    pub recordings: Recordings,
    /// Tracks (`t:<id>`) and patterns (`p:<id>`) of the file that Bifrost Pocket
    /// keeps and does not play: written back where they were.
    pub foreign: HashSet<String>,
    /// A recording's WAV as it came in an older set, written as it was.
    pub wavs: HashMap<SampleId, Vec<u8>>,
    /// Said once, when the file is opened.
    pub notice: Option<Notice>,
}

/// A project read from a file.
pub struct Opened {
    pub project: Project,
    pub samples: HashMap<SampleId, Arc<SampleData>>,
    pub kept: Kept,
}

/// What a bus of the file is to Bifrost Pocket.
fn bus_is(o: &Obj, id: &str, class: &str) -> bool {
    if str_at(o.get("id")) == Some(id) {
        return true;
    }
    let fx = list(o.get("effects"));
    fx.len() == 1 && fx[0].as_object().and_then(insert_class) == Some(class)
}

fn bus_id(p: &Obj, id: &str, class: &str) -> Option<String> {
    list(p.get("buses")).iter().filter_map(Value::as_object).find(|b| bus_is(b, id, class)).and_then(|b| str_at(b.get("id"))).map(str::to_string)
}

fn bus_effect<'a>(p: &'a Obj, bus: &Option<String>, class: &str) -> Option<&'a Obj> {
    let bus = bus.as_deref()?;
    let b = list(p.get("buses")).iter().filter_map(Value::as_object).find(|b| str_at(b.get("id")) == Some(bus))?;
    list(b.get("effects")).iter().filter_map(Value::as_object).find(|e| insert_class(e) == Some(class))
}

/// The room's size from the room bus's reverb (Bifrost's `Size`, 0.5 when unset).
fn room_read(p: &Obj, room: &Option<String>) -> f32 {
    match bus_effect(p, room, "reverb") {
        Some(e) => unscale(e.get("params").and_then(|ps| ps.get("size")), 1.0, 0.5),
        None => Master::default().space,
    }
}

fn echo_read(p: &Obj, echo: &Option<String>) -> Echo {
    let Some(e) = bus_effect(p, echo, "draupnir").and_then(|e| effect_read(&Value::Object(e.clone()))) else {
        return Echo::default();
    };
    let v = |i: u32| e.values[i as usize];
    Echo {
        time: v(draupnir::TIME),
        sync: v(draupnir::SYNC).round().max(0.0) as u8,
        feedback: v(draupnir::FEEDBACK),
        tone: v(draupnir::TONE),
        wobble: v(draupnir::WOBBLE),
        drive: v(draupnir::DRIVE),
        ping: v(draupnir::PING) > 0.5,
    }
}

/// The master's lo-fi: the `sindri` Bifrost Pocket keeps last on the song, by its id.
const LOFI_ID: &str = "lofi";

fn is_lofi(v: &Value) -> bool {
    v.as_object().is_some_and(|o| str_at(o.get("id")) == Some(LOFI_ID) && insert_class(o) == Some("sindri"))
}

fn lofi_read(p: &Obj, m: &mut Master) {
    let fx = list(p.get("effects")).iter().find(|e| is_lofi(e)).and_then(effect_read);
    let d = Master::default();
    let v = |i: u32, absent: f32| fx.map_or(absent, |e| e.values[i as usize]);
    m.tape = v(sindri::TAPE, d.tape);
    m.warmth = v(sindri::WARMTH, d.warmth);
    m.vinyl = v(sindri::VINYL, d.vinyl);
    m.crush = v(sindri::CRUSH, d.crush);
    m.age = v(sindri::AGE, d.age);
    m.width = v(sindri::WIDTH, d.width);
}

/// Bifrost Pocket's track knobs from a track's `mix` and `sends`.
struct Buses {
    room: Option<String>,
    echo: Option<String>,
}

fn mix_read(t: &Obj, buses: &Buses) -> (Macros, f32) {
    let mix = t.get("mix").and_then(Value::as_object).cloned().unwrap_or_default();
    let sends = t.get("sends").and_then(Value::as_object);
    let send = |bus: &Option<String>| bus.as_deref().and_then(|b| sends.and_then(|s| s.get(b)));
    let mut m = Macros::default();
    let filter = mix.get("filter");
    m.0[MacroParam::Cutoff.index()] = match filter {
        Some(f) => unscale(Some(f), 100.0, 1.0),
        None => f64_at(mix.get("tone")).map_or(1.0, cutoff_of),
    };
    m.0[MacroParam::Resonance.index()] = unscale(mix.get("resonance"), 100.0, Macros::default().get(MacroParam::Resonance));
    m.0[MacroParam::Drive.index()] = unscale(mix.get("drive"), 100.0, 0.0);
    m.0[MacroParam::Saturation.index()] = unscale(mix.get("saturation"), 100.0, 0.0);
    m.0[MacroParam::Reverb.index()] = unscale(send(&buses.room), 100.0, 0.0);
    m.0[MacroParam::Delay.index()] = match send(&buses.echo) {
        Some(s) => unscale(Some(s), 100.0, 0.0),
        None => unscale(mix.get("space"), 100.0, 0.1),
    };
    m.0[MacroParam::Volume.index()] = f64_at(mix.get("level")).map_or(0.65, volume_of);
    let pan = f64_at(mix.get("pan")).map_or(0.0, |p| ((p - 50.0) / 50.0) as f32);
    (m, pan)
}

fn marks_read(v: Option<&Value>) -> Marks {
    v.and_then(Value::as_object).map_or_else(Marks::new, |o| o.iter().filter_map(|(k, v)| Some((k.clone(), v.as_f64()? as f32))).collect())
}

fn marks_write(m: &Marks) -> Option<Value> {
    (!m.is_empty()).then(|| Value::Object(m.iter().map(|(k, v)| (k.clone(), scaled(*v, 1.0))).collect()))
}

/// A track of the file as Bifrost Pocket's, with the slot each pattern sits in;
/// None for one it keeps and does not play (a kind it does not know).
fn track_read(o: &Obj, id: u32, buses: &Buses, recs: &Recordings, time: Time, foreign: &mut HashSet<String>) -> Option<Track> {
    let kind = match str_at(o.get("kind"))? {
        "drums" => TrackKind::Drums,
        "melodic" => TrackKind::Melodic,
        "audio" => TrackKind::Audio,
        _ => return None,
    };
    let instrument = sound_read(o.get("sound"), recs).unwrap_or_else(|| stand_in(kind));
    let mut t = Track::new(id, str_at(o.get("name")).unwrap_or(""), kind, instrument);
    // what it plays Bifrost Pocket has not got: kept, shown, and not heard
    if o.get("comp").is_some_and(|c| !c.is_null()) {
        t.silent = Some("takes".into());
    } else if kind != TrackKind::Audio && plays_plugin(o) {
        t.silent = Some("plugin".into());
    }
    t.uid = str_at(o.get("id")).unwrap_or("").to_string();
    t.hue = f64_at(o.get("hue")).map(|h| h as f32);
    t.mute = bool_at(o.get("mute"));
    t.solo = bool_at(o.get("solo"));
    (t.macros, t.pan) = mix_read(o, buses);
    t.effects = effects_read(o.get("effects"));
    t.scale = key_read(o.get("key"));
    if let Some(oct) = f64_at(o.get("octave")) {
        t.octave = oct.round() as i32;
    }
    t.chord_mode = o.get("chords").and_then(|c| serde_json::from_value::<ChordKind>(c.clone()).ok());
    t.humanize = unscale(o.get("humanize"), 100.0, 0.0);
    t.mix_lock = bool_at(o.get("mixLock"));
    t.mix_marks = marks_read(o.get("mixed"));
    if kind == TrackKind::Audio {
        // its patterns (Bifrost gives every track one) are kept where they are
        return Some(t);
    }
    let patterns = list(o.get("patterns"));
    for (n, p) in patterns.iter().enumerate() {
        let Some(po) = p.as_object() else { continue };
        let slot = f64_at(po.get("slot")).map_or(n, |s| s.max(0.0) as usize);
        let pid = str_at(po.get("id")).unwrap_or("");
        if slot >= SLOTS_PER_TRACK || t.slots[slot].is_some() || pid.is_empty() {
            foreign.insert(format!("p:{pid}"));
            continue;
        }
        t.slots[slot] = Some(pattern_read(po, kind, time));
    }
    t.parts = match o.get("parts") {
        Some(v) => serde_json::from_value(v.clone()).unwrap_or_default(),
        None => parts_from_lanes(patterns, kind),
    };
    Some(t)
}

/// Whether a track's sound is a plugin (or anything but a sound Bifrost Pocket has).
fn plays_plugin(o: &Obj) -> bool {
    let engine = o.get("sound").and_then(|s| s.get("engine")).and_then(Value::as_str);
    matches!(engine, Some(e) if e != "mjolnir" && e != "sampler" && e != "valkyria")
}

/// A kit's pad levels from its lanes' (Bifrost's): unity when they are all 100.
fn parts_from_lanes(patterns: &[Value], kind: TrackKind) -> Vec<f32> {
    if kind != TrackKind::Drums {
        return Vec::new();
    }
    let mut parts = vec![PART_UNITY; MAX_PARTS];
    let mut any = false;
    for lane in patterns.iter().flat_map(|p| list(p.get("lanes"))).filter_map(Value::as_object) {
        let (Some(pad), Some(level)) = (pad_of_lane(lane), f64_at(lane.get("level"))) else { continue };
        if (0..MAX_PARTS as i32).contains(&pad) && level != 100.0 {
            parts[pad as usize] = (level / 100.0 * PART_UNITY as f64) as f32;
            any = true;
        }
    }
    if any {
        while parts.last() == Some(&PART_UNITY) {
            parts.pop();
        }
        parts
    } else {
        Vec::new()
    }
}

fn effects_read(v: Option<&Value>) -> Vec<Effect> {
    list(v).iter().filter(|e| !is_lofi(e)).filter_map(effect_read).take(MAX_EFFECTS).collect()
}

/// The time a project file counts in.
fn time_of(p: &Obj) -> Time {
    Time { per_tick: PPQ as f64 / TICKS as f64, quarters: quarters(meter_read(p)) }
}

/// A file from before triplets counts 16 ticks to a quarter: its patterns are
/// counted in 48 (as Bifrost's `migrate` does), and lengths in bars in beats.
fn finer(p: &mut Obj) {
    let ticks = f64_at(p.get("ticks")).unwrap_or(16.0);
    let by = TICKS as f64 / ticks;
    for t in p.get_mut("tracks").and_then(Value::as_array_mut).into_iter().flatten() {
        for pat in t.get_mut("patterns").and_then(Value::as_array_mut).into_iter().flatten().filter_map(Value::as_object_mut) {
            if !pat.contains_key("beats") {
                let bars = f64_at(pat.get("bars")).unwrap_or(1.0);
                pat.insert("beats".into(), num(bars * 4.0));
                pat.remove("bars");
            }
            if by == 1.0 {
                continue;
            }
            for lane in pat.get_mut("lanes").and_then(Value::as_array_mut).into_iter().flatten().filter_map(Value::as_object_mut) {
                if let Some(g) = f64_at(lane.get("grid")) {
                    lane.insert("grid".into(), num((g * by).round().max(1.0)));
                }
                for n in lane.get_mut("notes").and_then(Value::as_array_mut).into_iter().flatten().filter_map(Value::as_object_mut) {
                    for (k, least) in [("start", 0.0), ("length", 1.0)] {
                        if let Some(x) = f64_at(n.get(k)) {
                            n.insert(k.into(), num((x * by).round().max(least)));
                        }
                    }
                }
            }
        }
    }
    p.insert("ticks".into(), TICKS.into());
}

/// The loops grid a project made elsewhere is opened with (Bifrost makes
/// none): a row per section where the song has markers, holding for each
/// track the loop its first clip in that section plays; otherwise the n-th
/// pattern of each track in row n.
fn grid_of(p: &Obj, tracks: &[Track]) -> Vec<Scene> {
    let time = time_of(p);
    let mut marks: Vec<(f64, String)> = list(p.get("markers"))
        .iter()
        .filter_map(|m| Some((f64_at(m.get("beat"))?.max(0.0), str_at(m.get("name")).unwrap_or("").to_string())))
        .collect();
    marks.sort_by(|a, b| a.0.total_cmp(&b.0));
    marks.dedup_by(|a, b| a.0 == b.0);
    if !marks.is_empty() {
        if marks[0].0 > 0.0 {
            marks.insert(0, (0.0, "start".into()));
        }
        marks.truncate(SLOTS_PER_TRACK);
        let clips: Vec<SongClip> = list(p.get("clips")).iter().filter_map(Value::as_object).filter_map(|c| clip_read(c, tracks, time)).filter(|c| !c.muted).collect();
        let bar = (time.quarters * PPQ as f64).round() as u32;
        let rows: Vec<Scene> = marks
            .iter()
            .enumerate()
            .map(|(i, (from, name))| {
                let (a, b) = (from * PPQ as f64, marks.get(i + 1).map_or(f64::INFINITY, |m| m.0 * PPQ as f64));
                let slots = tracks
                    .iter()
                    .map(|t| {
                        let mut mine: Vec<&SongClip> = clips.iter().filter(|c| c.track == t.id).filter(|c| {
                            let (s, e, _) = c.ticks(bar);
                            (s as f64) < b && (e as f64) > a
                        }).collect();
                        mine.sort_by_key(|c| c.ticks(bar).0);
                        mine.first().map(|c| c.slot)
                    })
                    .collect();
                Scene { name: name.clone(), slots, chords: None }
            })
            .collect();
        if rows.iter().any(|r| r.slots.iter().any(Option::is_some)) {
            let mut rows = rows;
            own_empty_slots(&mut rows, tracks);
            return rows;
        }
    }
    let rows = tracks.iter().filter_map(|t| t.slots.iter().rposition(Option::is_some)).max().map_or(1, |r| r + 1);
    (0..rows)
        .map(|r| Scene { name: ((b'A' + (r % 26) as u8) as char).to_string(), slots: vec![Some(r); tracks.len()], chords: None })
        .collect()
}

/// A built row where a track plays nothing gets an empty slot of its own (its
/// row's when that is free, else the first no row uses), so the loops face
/// draws every row from the row's own slots and a loop written into that cell
/// is the row's. Launching an empty slot is silence, as no slot is.
fn own_empty_slots(rows: &mut [Scene], tracks: &[Track]) {
    for (t, track) in tracks.iter().enumerate() {
        for r in 0..rows.len() {
            if rows[r].slots[t].is_some() {
                continue;
            }
            let taken = |j: usize| track.slots.get(j).is_some_and(Option::is_some) || rows.iter().any(|s| s.slots[t] == Some(j));
            rows[r].slots[t] = std::iter::once(r).chain(0..SLOTS_PER_TRACK).find(|&j| j < SLOTS_PER_TRACK && !taken(j));
        }
    }
}

/// A scene's chords (extra field `chords`: `{mode, bars}`).
fn chords_read(v: Option<&Value>) -> Option<Chords> {
    let o = v?.as_object()?;
    let bars: Vec<String> = list(o.get("bars")).iter().filter_map(|b| b.as_str().map(str::to_string)).collect();
    (!bars.is_empty()).then(|| Chords { mode: str_at(o.get("mode")).unwrap_or("major").to_string(), bars })
}

fn scenes_read(p: &Obj, tracks: &[Track]) -> Vec<Scene> {
    let Some(rows) = p.get("scenes").and_then(Value::as_array) else {
        return grid_of(p, tracks);
    };
    rows.iter()
        .filter_map(Value::as_object)
        .take(SLOTS_PER_TRACK)
        .map(|s| {
            let slots_of = s.get("slots").and_then(Value::as_object);
            let patterns = s.get("patterns").and_then(Value::as_object);
            let slots = tracks
                .iter()
                .map(|t| match slots_of {
                    Some(so) => so.get(&t.uid).and_then(Value::as_f64).map(|j| j as usize).filter(|j| *j < SLOTS_PER_TRACK),
                    None => {
                        let pid = patterns.and_then(|ps| str_at(ps.get(&t.uid)))?;
                        t.slots.iter().position(|p| p.as_ref().is_some_and(|p| p.id == pid))
                    }
                })
                .collect();
            Scene { name: str_at(s.get("name")).unwrap_or("").to_string(), slots, chords: chords_read(s.get("chords")) }
        })
        .collect()
}

/// A clip of the file as Bifrost Pocket's song clip; None for one it keeps and does
/// not play here (a recording, or on a track or pattern it keeps). One off the
/// bar grid, or starting partway into its loop, keeps its place in ticks.
fn clip_read(c: &Obj, tracks: &[Track], time: Time) -> Option<SongClip> {
    if c.contains_key("audio") {
        return None;
    }
    let t = tracks.iter().find(|t| Some(t.uid.as_str()) == str_at(c.get("trackId")))?;
    let slot = match str_at(c.get("pattern")) {
        Some(pid) => t.slots.iter().position(|p| p.as_ref().is_some_and(|p| p.id == pid))?,
        None => f64_at(c.get("slot"))? as usize,
    };
    let (start, length) = (f64_at(c.get("start"))?.max(0.0), f64_at(c.get("length"))?.max(0.0));
    let offset = f64_at(c.get("offset")).unwrap_or(0.0).max(0.0);
    let ticks = |beats: f64| (beats * PPQ as f64).round() as u32;
    let bar = (time.quarters * PPQ as f64).round().max(1.0) as u32;
    let (s, l, o) = (ticks(start), ticks(length).max(1), ticks(offset));
    let muted = bool_at(c.get("muted"));
    if s % bar == 0 && l % bar == 0 && o == 0 {
        return Some(SongClip { track: t.id, slot, start: s / bar, bars: (l / bar).max(1), fine: None, muted });
    }
    // the bars it touches, for the grid
    let first = s / bar;
    let last = (s + l).div_ceil(bar).max(first + 1);
    Some(SongClip { track: t.id, slot, start: first, bars: last - first, fine: Some(Fine { start: s, length: l, offset: o }), muted })
}

/// Why a recording's clip is kept and not played: sped, stretched, shifted or reversed.
fn shaped(c: &Obj) -> bool {
    let not = |k: &str, plain: f64| f64_at(c.get(k)).is_some_and(|v| (v - plain).abs() > 1e-9);
    not("speed", 1.0) || not("stretch", 1.0) || not("semitones", 0.0) || bool_at(c.get("reverse"))
}

/// A recording's clip of the file (on an audio track Bifrost Pocket reads).
fn audio_read(c: &Obj, tracks: &[Track], recordings: Option<&Obj>) -> Option<AudioClip> {
    let audio = str_at(c.get("audio"))?.to_string();
    let t = tracks.iter().find(|t| Some(t.uid.as_str()) == str_at(c.get("trackId")))?;
    let name = recordings.and_then(|r| r.get(&audio)).and_then(|r| str_at(r.get("name"))).unwrap_or(&audio).to_string();
    Some(AudioClip {
        id: str_at(c.get("id")).unwrap_or("").to_string(),
        track: t.id,
        name,
        start: f64_at(c.get("start"))?.max(0.0),
        length: f64_at(c.get("length"))?.max(0.0),
        offset: f64_at(c.get("offset")).unwrap_or(0.0).max(0.0),
        gain: (f64_at(c.get("gain")).unwrap_or(100.0).clamp(0.0, 400.0) / 100.0) as f32,
        fade_in: f64_at(c.get("fadeIn")).unwrap_or(0.0).max(0.0),
        fade_out: f64_at(c.get("fadeOut")).unwrap_or(0.0).max(0.0),
        muted: bool_at(c.get("muted")),
        silent: shaped(c).then(|| "stretched".to_string()),
        pcm: Held(None),
        peaks: Vec::new(),
        audio,
    })
}

/// The song's automation of what Bifrost Pocket plays: a track's level, pan, tone,
/// drive and echo, and the master's level (`trackId` "master").
fn moving_read(p: &Obj, tracks: &[Track]) -> Vec<Moving> {
    list(p.get("automation"))
        .iter()
        .filter_map(|m| {
            let param = str_at(m.get("param"))?;
            let on = str_at(m.get("trackId")).unwrap_or("");
            let track = if on == "master" {
                if param != "level" {
                    return None;
                }
                None
            } else {
                if !MOVED.contains(&param) {
                    return None;
                }
                Some(tracks.iter().find(|t| t.uid == on)?.id)
            };
            let mut points: Vec<(f64, f64)> = list(m.get("points")).iter().filter_map(|pt| Some((f64_at(pt.get("beat"))?, f64_at(pt.get("value"))?))).filter(|(b, v)| b.is_finite() && v.is_finite()).collect();
            points.sort_by(|a, b| a.0.total_cmp(&b.0));
            (!points.is_empty()).then(|| Moving { track, param: param.to_string(), points })
        })
        .collect()
}

/// The song automation Bifrost Pocket plays on a track.
pub const MOVED: [&str; 5] = ["level", "pan", "tone", "drive", "echo"];

/// The project in a `project.json` (its JSON tree), the recordings it plays
/// given; the tree is brought to 48 ticks first.
pub fn project_read(tree: &mut Value, recs: &Recordings) -> Result<(Project, HashSet<String>), String> {
    let p = tree.as_object_mut().ok_or("it is damaged: its project is not an object")?;
    if !p.get("tracks").is_some_and(Value::is_array) {
        return Err("it is damaged: it holds no project".into());
    }
    if f64_at(p.get("ticks")) != Some(TICKS as f64) || list(p.get("tracks")).iter().any(|t| list(t.get("patterns")).iter().any(|p| !p.get("beats").is_some_and(Value::is_number))) {
        finer(p);
    }
    let p = &*p;
    let time = time_of(p);
    let buses = Buses { room: bus_id(p, "room", "reverb"), echo: bus_id(p, "echo", "draupnir") };
    let mut foreign = HashSet::new();
    // a track keeps the session number its id says (`t3`), when it is free
    let mut taken: HashSet<u32> = HashSet::new();
    let wanted: Vec<Option<u32>> = list(p.get("tracks"))
        .iter()
        .map(|t| str_at(t.get("id")).and_then(|id| id.strip_prefix('t')).and_then(|n| n.parse::<u32>().ok()).filter(|n| *n > 0))
        .collect();
    let mut tracks: Vec<Track> = Vec::new();
    let mut unplayed: Vec<Unplayed> = Vec::new();
    for (i, t) in list(p.get("tracks")).iter().enumerate() {
        let tid = str_at(t.get("id")).unwrap_or("").to_string();
        let Some(o) = t.as_object() else { continue };
        if tracks.len() >= MAX_TRACKS || tid.is_empty() {
            foreign.insert(format!("t:{tid}"));
            if tracks.len() >= MAX_TRACKS {
                unplayed.push(Unplayed { name: str_at(o.get("name")).unwrap_or("").to_string(), hue: f64_at(o.get("hue")).map(|h| h as f32), why: "tracks".into() });
            }
            continue;
        }
        let id = match wanted[i] {
            Some(n) if !taken.contains(&n) && wanted.iter().filter(|w| **w == Some(n)).count() == 1 => n,
            _ => (1..).find(|n| !taken.contains(n) && !wanted.contains(&Some(*n))).unwrap_or(1),
        };
        match track_read(o, id, &buses, recs, time, &mut foreign) {
            Some(track) => {
                taken.insert(id);
                tracks.push(track);
            }
            None => {
                foreign.insert(format!("t:{tid}"));
            }
        }
    }
    let mut master = Master {
        volume: match p.get("volume") {
            Some(v) => unscale(Some(v), 100.0, 0.8),
            None => master_volume_of(f64_at(p.get("master")).unwrap_or(80.0)),
        },
        space: room_read(p, &buses.room),
        pump: unscale(p.get("pump"), 100.0, 0.0),
        echo: echo_read(p, &buses.echo),
        ..Master::default()
    };
    lofi_read(p, &mut master);
    let scenes = scenes_read(p, &tracks);
    let region = p.get("loop").and_then(Value::as_object).and_then(|l| Some((f64_at(l.get("start"))?.max(0.0), f64_at(l.get("end"))?))).filter(|(a, b)| b > a);
    let recordings = p.get("recordings").and_then(Value::as_object);
    let mut song = Song {
        clips: list(p.get("clips")).iter().filter_map(Value::as_object).filter_map(|c| clip_read(c, &tracks, time)).collect(),
        looping: p.get("loop").and_then(Value::as_object).is_some_and(|l| !bool_at(l.get("off"))),
        fade_in: f64_at(p.get("fadeIn")).map_or(0, |b| b.max(0.0) as u32),
        fade_out: f64_at(p.get("fadeOut")).map_or(0, |b| b.max(0.0) as u32),
        region,
        audio: list(p.get("clips")).iter().filter_map(Value::as_object).filter_map(|c| audio_read(c, &tracks, recordings)).collect(),
        markers: list(p.get("markers")).iter().filter_map(|m| Some(Marker { beat: f64_at(m.get("beat"))?, name: str_at(m.get("name")).unwrap_or("").to_string() })).collect(),
        moving: moving_read(p, &tracks),
    };
    song.sort();
    // a loop over the whole song is the song looping, as Bifrost Pocket writes it
    let bar = time.quarters * PPQ as f64;
    let ends = song.clips.iter().map(|c| c.ticks(bar.round() as u32).1 as f64).chain(song.audio.iter().map(|c| (c.start + c.length) * PPQ as f64)).fold(0.0, f64::max);
    if song.region.is_some_and(|(a, b)| a == 0.0 && b == (ends / bar - 1e-9).ceil().max(1.0)) {
        song.region = None;
    }
    let next = tracks.iter().map(|t| t.id).max().unwrap_or(0) + 1;
    let project = Project {
        id: str_at(p.get("id")).unwrap_or("").to_string(),
        name: str_at(p.get("name")).unwrap_or("").to_string(),
        bpm: f64_at(p.get("bpm")).unwrap_or(120.0) as f32,
        swing: unscale(p.get("swing"), 100.0, 0.0),
        scale: key_read(p.get("key")).unwrap_or_else(|| Scale::new(9, ScaleKind::Minor)),
        tracks,
        scenes,
        song,
        master,
        master_effects: effects_read(p.get("effects")),
        next_track_id: f64_at(p.get("nextTrack")).map_or(next, |n| (n as u32).max(next)),
        meter: meter_read(p),
        mix_genre: str_at(p.get("mixGenre")).map(str::to_string),
        mix_marks: marks_read(p.get("mixMarks")),
        mix_compare_db: f64_at(p.get("compareGain")).map(|g| g as f32),
        unplayed,
    };
    Ok((project, foreign))
}

// ------------------------------------------------------------------ the project file written

/// A new project's tree: what every lf project has, as Bifrost's
/// `emptyProject` makes it.
fn skeleton() -> Value {
    json!({
        "id": "", "name": "", "ticks": TICKS, "bpm": 120, "beats": 4, "unit": 4,
        "key": { "root": 9, "scale": "minor" }, "swing": 0, "metronome": false, "master": 80,
        "loop": null, "markers": [], "instructions": "", "inherit": true,
        "tracks": [], "clips": [], "recordings": {},
        "chats": [{ "id": "chat1", "name": "Chat 1", "made": 0, "messages": [] }]
    })
}

fn track_skeleton() -> Obj {
    json!({ "mix": { "level": 65, "pan": 50, "tone": 100, "drive": 0, "space": 0 } }).as_object().cloned().unwrap_or_default()
}

/// Put Bifrost Pocket's items into a list of the file in Bifrost Pocket's order: an item
/// of the file Bifrost Pocket keeps and does not play stays after the one it came
/// after; one Bifrost Pocket removed goes.
fn ordered(kept: &[Value], mine: Vec<(Option<usize>, Value)>, foreign: impl Fn(&Value) -> bool) -> Vec<Value> {
    let mut after: HashMap<Option<usize>, Vec<Value>> = HashMap::new();
    let mut last: Option<usize> = None;
    for (k, v) in kept.iter().enumerate() {
        if foreign(v) {
            after.entry(last).or_default().push(v.clone());
        } else if mine.iter().any(|(m, _)| *m == Some(k)) {
            last = Some(k);
        }
    }
    let mut out = after.remove(&None).unwrap_or_default();
    for (k, v) in mine {
        out.push(v);
        if let Some(k) = k {
            out.extend(after.remove(&Some(k)).unwrap_or_default());
        }
    }
    // what followed an item that is gone
    let mut rest: Vec<_> = after.into_iter().collect();
    rest.sort_by_key(|(k, _)| *k);
    out.extend(rest.into_iter().flat_map(|(_, v)| v));
    out
}

/// Effects laid over a list of inserts: Bifrost's others (and plugins) stay
/// where they were, Bifrost Pocket's take the places of the ones it read, in order.
fn effects_write(kept: &[Value], mine: &[Effect], tail: Option<Effect>, ids: &mut Ids) -> Vec<Value> {
    let known: Vec<usize> = (0..kept.len()).filter(|&k| !is_lofi(&kept[k]) && effect_read(&kept[k]).is_some()).take(MAX_EFFECTS).collect();
    let foreign = |k: usize| !known.contains(&k) && !is_lofi(&kept[k]);
    let mut out: Vec<(Option<usize>, Value)> = Vec::new();
    for (i, e) in mine.iter().enumerate() {
        let k = known.get(i).copied();
        let (mut o, fresh) = match k.and_then(|k| kept[k].as_object()).filter(|o| insert_kind(o) == Some(e.kind)) {
            Some(o) => (o.clone(), false),
            None => {
                let mut o = Obj::new();
                o.insert("id".into(), ids.make("fx").into());
                (o, true)
            }
        };
        effect_write(&mut o, e, fresh);
        out.push((if fresh { None } else { k }, Value::Object(o)));
    }
    let kept_foreign: Vec<Value> = kept.iter().enumerate().map(|(k, v)| if foreign(k) { v.clone() } else { Value::Null }).collect();
    let mut list = ordered(kept, out, |v| !v.is_null() && kept_foreign.contains(v));
    if let Some(lofi) = tail {
        let mut o = kept.iter().find(|v| is_lofi(v)).and_then(Value::as_object).cloned();
        let fresh = o.is_none();
        let o = o.get_or_insert_with(|| {
            let mut o = Obj::new();
            o.insert("id".into(), LOFI_ID.into());
            o
        });
        effect_write(o, &lofi, fresh);
        list.push(Value::Object(o.clone()));
    }
    list
}

/// Lay a track over the file's track of the same id.
#[allow(clippy::too_many_arguments)]
fn track_write(o: &mut Obj, t: &Track, buses: &Buses, recs: &Recordings, samples: &HashMap<SampleId, Arc<SampleData>>, time: Time, foreign: &HashSet<String>, ids: &mut Ids) {
    o.insert("id".into(), t.uid.clone().into());
    o.insert("name".into(), t.name.clone().into());
    // always written: Bifrost has no default for it
    o.insert("kind".into(), match t.kind {
        TrackKind::Drums => "drums",
        TrackKind::Melodic => "melodic",
        TrackKind::Audio => "audio",
    }.into());
    let hue = t.hue.unwrap_or_else(|| old_hue(t.id));
    set(o, "hue", &hue, |v| f64_at(v).map_or(f32::NAN, |h| h as f32), |h| Some(scaled(*h, 1.0)));
    o.insert("mute".into(), t.mute.into());
    o.insert("solo".into(), t.solo.into());
    mix_write(o, t, buses);
    if t.kind == TrackKind::Audio {
        // its sound, patterns and comp are Bifrost's: kept as they were
        let kept_fx: Vec<Value> = list(o.get("effects")).to_vec();
        let fx = effects_write(&kept_fx, &t.effects, None, ids);
        if fx.is_empty() {
            o.remove("effects");
        } else {
            o.insert("effects".into(), Value::Array(fx));
        }
        set(o, "mixLock", &t.mix_lock, bool_at, |b| b.then(|| Value::Bool(true)));
        set(o, "mixed", &t.mix_marks, marks_read, marks_write);
        if !o.contains_key("patterns") {
            o.insert("patterns".into(), Value::Array(Vec::new()));
        }
        return;
    }
    sound_write(obj_mut(o, "sound"), &t.instrument, t.kind, recs, samples);
    let kept_fx: Vec<Value> = list(o.get("effects")).to_vec();
    let fx = effects_write(&kept_fx, &t.effects, None, ids);
    if fx.is_empty() {
        o.remove("effects");
    } else {
        o.insert("effects".into(), Value::Array(fx));
    }
    set(o, "key", &t.scale, key_read, |s| {
        s.map(|s| {
            let mut k = Obj::new();
            key_into(&mut k, s);
            Value::Object(k)
        })
    });
    let octave = Track::new(t.id, "", t.kind, t.instrument.clone()).octave;
    set(o, "octave", &t.octave, |v| f64_at(v).map_or(octave, |x| x.round() as i32), |x| (*x != octave).then(|| Value::from(*x)));
    set(o, "chords", &t.chord_mode, |v| v.and_then(|c| serde_json::from_value(c.clone()).ok()), |c| c.map(|c| serde_json::to_value(c).unwrap_or(Value::Null)));
    set(o, "humanize", &t.humanize, |v| unscale(v, 100.0, 0.0), |x| (*x != 0.0).then(|| scaled(*x, 100.0)));
    set(o, "mixLock", &t.mix_lock, bool_at, |b| b.then(|| Value::Bool(true)));
    set(o, "mixed", &t.mix_marks, marks_read, marks_write);
    // patterns: in slot order, those Bifrost Pocket keeps and does not play where they were
    let kept_p: Vec<Value> = list(o.get("patterns")).to_vec();
    let mut mine: Vec<(Option<usize>, Value)> = Vec::new();
    for (slot, p) in t.slots.iter().enumerate() {
        let Some(p) = p else { continue };
        let k = kept_p.iter().position(|v| !p.id.is_empty() && str_at(v.get("id")) == Some(p.id.as_str()));
        let mut po = k.and_then(|k| kept_p[k].as_object()).cloned().unwrap_or_default();
        pattern_write(&mut po, p, t.kind, time, &t.parts, ids);
        po.insert("slot".into(), slot.into());
        mine.push((k, Value::Object(po)));
    }
    let is_foreign = |v: &Value| foreign.contains(&format!("p:{}", str_at(v.get("id")).unwrap_or("")));
    let mut patterns = ordered(&kept_p, mine, is_foreign);
    // a pattern's slot is written only where it is not its place in the list
    for (n, p) in patterns.iter_mut().enumerate() {
        let Some(po) = p.as_object_mut() else { continue };
        if is_foreign(&Value::Object(po.clone())) {
            continue;
        }
        if f64_at(po.get("slot")) == Some(n as f64) {
            po.remove("slot");
        }
    }
    o.insert("patterns".into(), Value::Array(patterns));
    let derived = parts_from_lanes(list(o.get("patterns")), t.kind);
    set(o, "parts", &t.parts, |v| match v {
        Some(v) => serde_json::from_value(v.clone()).unwrap_or_default(),
        None => derived.clone(),
    }, |p| (!p.is_empty()).then(|| Value::Array(p.iter().map(|x| scaled(*x, 1.0)).collect())));
}

/// The band a track from before the bands was drawn in (`ui/src/lib/bands.ts`,
/// `trackHue`): the band nearest its old colour.
pub fn old_hue(id: u32) -> f32 {
    const OLD: [f32; 8] = [83.0, 261.0, 297.0, 186.0, 351.0, 120.0, 228.0, 324.0];
    let hue = OLD[id as usize % OLD.len()];
    let dist = |b: f32| (((b - hue + 540.0) % 360.0) - 180.0).abs();
    BAND_HUES.into_iter().fold(BAND_HUES[0], |best, b| if dist(b) < dist(best) { b } else { best })
}

fn mix_write(o: &mut Obj, t: &Track, buses: &Buses) {
    let (had, had_pan) = mix_read(o, buses);
    let m = &t.macros;
    let mix = obj_mut(o, "mix");
    let get = |p: MacroParam| m.get(p);
    // tone, and Bifrost Pocket's filter where tone cannot say it
    let cutoff = get(MacroParam::Cutoff);
    if had.get(MacroParam::Cutoff) != cutoff {
        match exact(tone_of(cutoff), cutoff_of, cutoff) {
            Some(tone) => {
                mix.insert("tone".into(), num(tone));
                mix.remove("filter");
            }
            None => {
                mix.insert("tone".into(), num((tone_of(cutoff) * 10.0).round() / 10.0));
                mix.insert("filter".into(), scaled(cutoff, 100.0));
            }
        }
    }
    if had.get(MacroParam::Volume) != get(MacroParam::Volume) {
        let v = get(MacroParam::Volume);
        mix.insert("level".into(), num(exact(level_of(v), volume_of, v).unwrap_or(level_of(v))));
    }
    if had_pan != t.pan {
        mix.insert("pan".into(), scaled_offset(t.pan));
    }
    for (p, k) in [(MacroParam::Drive, "drive"), (MacroParam::Resonance, "resonance"), (MacroParam::Saturation, "saturation")] {
        if had.get(p) != get(p) {
            mix.insert(k.into(), scaled(get(p), 100.0));
        }
    }
    // the sends: the room's, and the echo's (on its bus, as Bifrost's mix writes it)
    let reverb = get(MacroParam::Reverb);
    let delay = get(MacroParam::Delay);
    let echo_changed = had.get(MacroParam::Delay) != delay;
    if echo_changed && buses.echo.is_some() {
        mix.insert("space".into(), 0.into());
    }
    if had.get(MacroParam::Reverb) != reverb {
        if let Some(room) = &buses.room {
            obj_mut(o, "sends").insert(room.clone(), scaled(reverb, 100.0));
        }
    }
    if echo_changed {
        match &buses.echo {
            Some(echo) => {
                obj_mut(o, "sends").insert(echo.clone(), scaled(delay, 100.0));
            }
            None => {
                obj_mut(o, "mix").insert("space".into(), scaled(delay, 100.0));
            }
        }
    }
}

/// A pan of −1..1 as lf's 0–100 (50 the middle), read back exactly.
fn scaled_offset(pan: f32) -> Value {
    let dec = |v: f64| ((v - 50.0) / 50.0) as f32;
    let enc = 50.0 + 50.0 * pan as f64;
    num(exact(enc, dec, pan).unwrap_or(enc))
}

fn bus_write(p: &mut Obj, want: &Option<String>, id: &str, name: &str, class: &str, ids: &mut Ids, params: impl FnOnce(&mut Obj, bool)) {
    let Some(want) = want else { return };
    let buses = p.entry("buses").or_insert_with(|| Value::Array(Vec::new()));
    let Some(list) = buses.as_array_mut() else { return };
    if !list.iter().any(|b| str_at(b.get("id")) == Some(want.as_str())) {
        list.push(json!({
            "id": id, "name": name, "hue": 0, "mute": false,
            // passes what comes in as it is: (level / 100)² × 1.4 = 1
            "mix": { "level": num((1000.0 * (1.0f64 / 1.4).sqrt()).round() / 10.0), "pan": 50, "tone": 100, "drive": 0, "space": 0 },
            "effects": [],
        }));
    }
    let Some(bus) = list.iter_mut().find(|b| str_at(b.get("id")) == Some(want.as_str())).and_then(Value::as_object_mut) else { return };
    let fx = bus.entry("effects").or_insert_with(|| Value::Array(Vec::new()));
    let Some(fx) = fx.as_array_mut() else { return };
    match fx.iter_mut().filter_map(Value::as_object_mut).find(|e| insert_class(e) == Some(class)) {
        Some(e) => params(e, false),
        None => {
            let (class_name, display) = (class, if class == "reverb" { "Reverb" } else { "Tape echo" });
            let mut e = json!({ "id": ids.make("fx"), "plugin": { "format": "BIFROST", "path": "", "class": class_name, "name": display } })
                .as_object()
                .cloned()
                .unwrap_or_default();
            params(&mut e, true);
            fx.push(Value::Object(e));
        }
    }
}

/// The room bus's reverb for Bifrost Pocket's room size: `size` is the knob, and
/// when it moves, how long and how dark the tail is follow it as Bifrost Pocket's
/// plate does (longer and brighter as it grows).
fn room_params(e: &mut Obj, space: f32, fresh: bool) {
    let params = obj_mut(e, "params");
    let had = unscale(params.get("size"), 1.0, 0.5);
    if had == space && !fresh {
        return;
    }
    params.insert("size".into(), scaled(space, 1.0));
    params.insert("decay".into(), num(((1.0 + 4.0 * space as f64) * 10.0).round() / 10.0));
    params.insert("pre_delay".into(), 10.into());
    params.insert("damping".into(), num(((0.62 - 0.3 * space as f64) * 100.0).round() / 100.0));
    params.insert("width".into(), 1.into());
    params.insert("mix".into(), 1.into());
}

/// Lay the project over the tree read (or a new one).
pub fn project_write(project: &Project, kept: &Kept, samples: &HashMap<SampleId, Arc<SampleData>>) -> Value {
    let mut tree = kept.tree.clone().filter(Value::is_object).unwrap_or_else(skeleton);
    let fresh = kept.tree.is_none();
    let mut ids = Ids::of(&tree);
    let p = tree.as_object_mut().expect("an object");
    p.insert("id".into(), project.id.clone().into());
    p.insert("name".into(), project.name.clone().into());
    p.insert("ticks".into(), TICKS.into());
    set(p, "bpm", &project.bpm, |v| f64_at(v).map_or(120.0, |b| b as f32), |b| Some(scaled(*b, 1.0)));
    if meter_read(p) != project.meter {
        p.insert("beats".into(), num(quarters(project.meter)));
        p.insert("unit".into(), project.meter.unit.into());
    }
    let time = Time { per_tick: (PPQ / TICKS) as f64, quarters: quarters(project.meter) };
    let mut key = p.get("key").and_then(Value::as_object).cloned().unwrap_or_default();
    if key_read(p.get("key")) != Some(project.scale) {
        key_into(&mut key, project.scale);
        p.insert("key".into(), Value::Object(key));
    }
    set(p, "swing", &project.swing, |v| unscale(v, 100.0, 0.0), |s| Some(scaled(*s, 100.0)));
    // the master: calibrated; Bifrost Pocket's above Bifrost's 100 is said exactly beside it
    let had = match p.get("volume") {
        Some(v) => unscale(Some(v), 100.0, 0.8),
        None => master_volume_of(f64_at(p.get("master")).unwrap_or(80.0)),
    };
    let v = project.master.volume;
    if had != v {
        match exact(master_of(v), master_volume_of, v).filter(|m| *m <= 100.0) {
            Some(m) => {
                p.insert("master".into(), num(m));
                p.remove("volume");
            }
            None => {
                p.insert("master".into(), num((master_of(v).min(100.0) * 10.0).round() / 10.0));
                p.insert("volume".into(), scaled(v, 100.0));
            }
        }
    }
    set(p, "pump", &project.master.pump, |v| unscale(v, 100.0, 0.0), |x| (*x != 0.0).then(|| scaled(*x, 100.0)));
    set(p, "fadeIn", &project.song.fade_in, |v| f64_at(v).map_or(0, |b| b as u32), |b| (*b != 0).then(|| Value::from(*b)));
    set(p, "fadeOut", &project.song.fade_out, |v| f64_at(v).map_or(0, |b| b as u32), |b| (*b != 0).then(|| Value::from(*b)));
    set(p, "mixGenre", &project.mix_genre, |v| str_at(v).map(str::to_string), |g| g.clone().map(Value::from));
    set(p, "mixMarks", &project.mix_marks, marks_read, marks_write);
    set(p, "compareGain", &project.mix_compare_db, |v| f64_at(v).map(|g| g as f32), |g| g.map(|g| scaled(g, 1.0)));
    let next = project.tracks.iter().map(|t| t.id).max().unwrap_or(0) + 1;
    set(p, "nextTrack", &project.next_track_id, |v| f64_at(v).map_or(next, |n| (n as u32).max(next)), |n| (*n != next).then(|| Value::from(*n)));
    // the song's loop: over the whole song when it loops
    let looping = p.get("loop").and_then(Value::as_object).is_some_and(|l| !bool_at(l.get("off")));
    if looping != project.song.looping {
        match (p.get_mut("loop").and_then(Value::as_object_mut), project.song.looping) {
            (Some(l), false) => {
                l.insert("off".into(), true.into());
            }
            (Some(l), true) => {
                l.remove("off");
            }
            (None, true) => {
                p.insert("loop".into(), json!({ "start": 0, "end": project.song.length_bars().max(1) }));
            }
            (None, false) => {}
        }
    }

    // the room and the echo: buses, when anything sends to them or they are set
    let mut buses = Buses { room: bus_id(p, "room", "reverb"), echo: bus_id(p, "echo", "draupnir") };
    let read_buses = Buses { room: buses.room.clone(), echo: buses.echo.clone() };
    let kept_tracks: Vec<Value> = list(p.get("tracks")).to_vec();
    let kept_track = |uid: &str| kept_tracks.iter().find(|t| str_at(t.get("id")) == Some(uid)).and_then(Value::as_object).cloned();
    let moved = |t: &Track, param: MacroParam| -> bool {
        let had = kept_track(&t.uid).map_or_else(Macros::default, |o| mix_read(&o, &read_buses).0);
        had.get(param) != t.macros.get(param) || (kept_track(&t.uid).is_none() && t.macros.get(param) > 0.0)
    };
    if buses.room.is_none() && (fresh || project.master.space != Master::default().space || project.tracks.iter().any(|t| moved(t, MacroParam::Reverb))) {
        buses.room = Some(if ids.taken.contains("room") { ids.make("room") } else { "room".into() });
    }
    if buses.echo.is_none() && (fresh || project.master.echo != Echo::default() || project.tracks.iter().any(|t| moved(t, MacroParam::Delay))) {
        buses.echo = Some(if ids.taken.contains("echo") { ids.make("echo") } else { "echo".into() });
    }
    let space = project.master.space;
    if buses.room.is_some() && (read_buses.room.is_none() || room_read(p, &read_buses.room) != space) {
        bus_write(p, &buses.room, buses.room.as_deref().unwrap_or("room"), "Room", "reverb", &mut ids, |e, fresh| room_params(e, space, fresh));
    }
    let echo = project.master.echo;
    if buses.echo.is_some() && (read_buses.echo.is_none() || echo_read(p, &read_buses.echo) != echo) {
        bus_write(p, &buses.echo, buses.echo.as_deref().unwrap_or("echo"), "Echo", "draupnir", &mut ids, |e, fresh| effect_write(e, &echo.effect(), fresh));
    }
    // the song's effects, the master's lo-fi last
    let lofi = project.master.lofi();
    let kept_fx: Vec<Value> = list(p.get("effects")).to_vec();
    let d = Master::default();
    let lofi_set = (project.master.tape, project.master.warmth, project.master.vinyl, project.master.crush, project.master.age, project.master.width) != (d.tape, d.warmth, d.vinyl, d.crush, d.age, d.width);
    let tail = (lofi_set || kept_fx.iter().any(is_lofi)).then_some(lofi);
    let fx = effects_write(&kept_fx, &project.master_effects, tail, &mut ids);
    if fx.is_empty() {
        p.remove("effects");
    } else {
        p.insert("effects".into(), Value::Array(fx));
    }

    // tracks, by id; those Bifrost Pocket keeps and does not play where they were
    let mut mine: Vec<(Option<usize>, Value)> = Vec::new();
    for t in &project.tracks {
        let k = kept_tracks.iter().position(|v| str_at(v.get("id")) == Some(t.uid.as_str()));
        let mut o = k.and_then(|k| kept_tracks[k].as_object()).cloned().unwrap_or_else(track_skeleton);
        track_write(&mut o, t, &buses, &kept.recordings, samples, time, &kept.foreign, &mut ids);
        mine.push((k, Value::Object(o)));
    }
    let foreign_track = |v: &Value| kept.foreign.contains(&format!("t:{}", str_at(v.get("id")).unwrap_or("")));
    let tracks = ordered(&kept_tracks, mine, foreign_track);
    p.insert("tracks".into(), Value::Array(tracks));

    // clips: the file's where they are still Bifrost Pocket's, then new ones
    let kept_clips: Vec<Value> = list(p.get("clips")).to_vec();
    let read: Vec<Option<SongClip>> = kept_clips.iter().map(|c| c.as_object().and_then(|c| clip_read(c, &project.tracks, time))).collect();
    let mut used = vec![false; kept_clips.len()];
    let mut new = Vec::new();
    for c in &project.song.clips {
        match (0..kept_clips.len()).find(|&k| !used[k] && read[k].as_ref() == Some(c)) {
            Some(k) => used[k] = true,
            None => new.push(*c),
        }
    }
    let gone_track = |c: &Value| {
        let tid = str_at(c.get("trackId")).unwrap_or("");
        kept.foreign.contains(&format!("t:{tid}")) || kept.foreign.contains(&format!("p:{}", str_at(c.get("pattern")).unwrap_or("")))
    };
    // a recording's clip stays while its track does (Bifrost Pocket does not edit them)
    let on_audio = |c: &Value| c.get("audio").is_some() && project.tracks.iter().any(|t| Some(t.uid.as_str()) == str_at(c.get("trackId")));
    let mut clips: Vec<Value> = kept_clips
        .iter()
        .enumerate()
        .filter(|(k, c)| used[*k] || on_audio(c) || gone_track(c))
        .map(|(_, c)| c.clone())
        .collect();
    for c in new {
        let Some(t) = project.tracks.iter().find(|t| t.id == c.track) else { continue };
        let mut o = Obj::new();
        o.insert("id".into(), ids.make("c").into());
        o.insert("trackId".into(), t.uid.clone().into());
        let bar = (time.quarters * PPQ as f64).round() as u32;
        let (from, to, offset) = c.ticks(bar);
        o.insert("start".into(), num(from as f64 / PPQ as f64));
        o.insert("length".into(), num((to - from) as f64 / PPQ as f64));
        if offset > 0 {
            o.insert("offset".into(), num(offset as f64 / PPQ as f64));
        }
        if c.muted {
            o.insert("muted".into(), true.into());
        }
        match t.slots.get(c.slot).and_then(Option::as_ref) {
            Some(pat) => o.insert("pattern".into(), pat.id.clone().into()),
            None => o.insert("slot".into(), c.slot.into()),
        };
        clips.push(Value::Object(o));
    }
    p.insert("clips".into(), Value::Array(clips));

    // the loops grid
    if scenes_read(p, &project.tracks) != project.scenes {
        let kept_scenes: Vec<Value> = list(p.get("scenes")).to_vec();
        let scenes: Vec<Value> = project
            .scenes
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let mut o = kept_scenes.get(i).and_then(Value::as_object).cloned().unwrap_or_default();
                if str_at(o.get("id")).is_none() {
                    o.insert("id".into(), ids.make("s").into());
                }
                o.insert("name".into(), s.name.clone().into());
                let mut patterns = Obj::new();
                let mut slots = Obj::new();
                for (t, slot) in project.tracks.iter().zip(&s.slots) {
                    if let Some(pat) = slot.and_then(|j| t.slots.get(j)).and_then(Option::as_ref) {
                        patterns.insert(t.uid.clone(), pat.id.clone().into());
                    }
                    slots.insert(t.uid.clone(), slot.map_or(Value::Null, Value::from));
                }
                o.insert("patterns".into(), Value::Object(patterns));
                o.insert("slots".into(), Value::Object(slots));
                match &s.chords {
                    Some(c) => o.insert("chords".into(), json!({ "mode": c.mode, "bars": c.bars })),
                    None => o.remove("chords"),
                };
                Value::Object(o)
            })
            .collect();
        p.insert("scenes".into(), Value::Array(scenes));
        // `slots` only where `patterns` does not say it
        let plain = scenes_without_slots(p, &project.tracks);
        if let Some(list) = p.get_mut("scenes").and_then(Value::as_array_mut) {
            for (s, same) in list.iter_mut().zip(plain) {
                if same {
                    if let Some(o) = s.as_object_mut() {
                        o.remove("slots");
                    }
                }
            }
        }
    }

    // recordings Bifrost Pocket plays that the file does not list yet
    let recs = p.entry("recordings").or_insert_with(|| Value::Object(Obj::new()));
    if let Some(recs) = recs.as_object_mut() {
        for (sample, id) in &kept.recordings.ids {
            if recs.contains_key(id) {
                continue;
            }
            let Some(s) = samples.get(sample) else { continue };
            recs.insert(id.clone(), json!({ "name": format!("Recording {sample}"), "seconds": num((s.frames.len() as f64 / s.sample_rate.max(1) as f64 * 100.0).round() / 100.0), "peaks": peaks(&s.frames, 64) }));
        }
    }
    tree
}

/// For each scene, whether its `patterns` alone say what it launches.
fn scenes_without_slots(p: &Obj, tracks: &[Track]) -> Vec<bool> {
    let mut plain = p.clone();
    if let Some(list) = plain.get_mut("scenes").and_then(Value::as_array_mut) {
        for s in list.iter_mut().filter_map(Value::as_object_mut) {
            s.remove("slots");
        }
    }
    let with = scenes_read(p, tracks);
    let without = scenes_read(&plain, tracks);
    with.iter().zip(&without).map(|(a, b)| a == b).collect()
}

/// A recording drawn small: the loudest of each of `n` stretches, 0–1.
fn peaks(frames: &[f32], n: usize) -> Vec<Value> {
    if frames.is_empty() {
        return Vec::new();
    }
    let size = frames.len().div_ceil(n);
    frames.chunks(size).map(|c| num((c.iter().fold(0.0f32, |m, x| m.max(x.abs())) as f64 * 100.0).round() / 100.0)).collect()
}

/// What the project uses, as Bifrost's `featuresOf` lists it (`lib/bifrost/lf.ts`).
pub fn features(tree: &Value) -> Vec<&'static str> {
    let p = tree.as_object().cloned().unwrap_or_default();
    let tracks = list(p.get("tracks"));
    let inserts: Vec<&Value> = list(p.get("effects"))
        .iter()
        .chain(tracks.iter().flat_map(|t| list(t.get("effects"))))
        .chain(list(p.get("buses")).iter().flat_map(|b| list(b.get("effects"))))
        .collect();
    let format = |e: &Value| e.get("plugin").and_then(|p| p.get("format")).and_then(Value::as_str).map(str::to_string);
    let plugin = |f: Option<String>| matches!(f.as_deref(), Some("VST3") | Some("CLAP"));
    let engine = |t: &Value| t.get("sound").and_then(|s| s.get("engine")).and_then(Value::as_str).map(str::to_string);
    let nonempty = |v: Option<&Value>| v.and_then(Value::as_object).is_some_and(|o| !o.is_empty());
    let beats = f64_at(p.get("beats"));
    let used: [(&str, bool); 13] = [
        ("recordings", nonempty(p.get("recordings"))),
        ("comping", tracks.iter().any(|t| t.get("comp").is_some_and(|c| !c.is_null()))),
        ("samplers", tracks.iter().any(|t| engine(t).as_deref() == Some("sampler"))),
        ("plugins", tracks.iter().any(|t| engine(t).as_deref() == Some("vst3")) || inserts.iter().any(|e| plugin(format(e)))),
        ("effects", inserts.iter().any(|e| !plugin(format(e)))),
        ("buses", !list(p.get("buses")).is_empty()),
        ("sends", tracks.iter().any(|t| nonempty(t.get("sends")) || str_at(t.get("out")).is_some_and(|o| !o.is_empty()))),
        ("sidechain", inserts.iter().any(|e| str_at(e.get("sidechain")).is_some_and(|s| !s.is_empty()))),
        ("automation", list(p.get("automation")).iter().any(|a| !list(a.get("points")).is_empty())),
        ("markers", !list(p.get("markers")).is_empty()),
        ("loop", p.get("loop").is_some_and(|l| !l.is_null() && l != &Value::Bool(false))),
        ("chats", list(p.get("chats")).iter().any(|c| !list(c.get("messages")).is_empty()) || p.get("sessions").and_then(Value::as_object).is_some_and(|s| s.values().any(|v| !list(Some(v)).is_empty()))),
        ("time-signature", beats.is_some_and(|b| b != 4.0) || f64_at(p.get("unit")) == Some(8.0)),
    ];
    used.iter().filter(|(_, u)| *u).map(|(f, _)| *f).collect()
}

/// Milliseconds since 1970 of an ISO 8601 time in UTC (0 when it is not one).
fn millis(iso: &str) -> f64 {
    let n = |r: std::ops::Range<usize>| iso.get(r).and_then(|s| s.parse::<i64>().ok());
    let (Some(y), Some(mo), Some(d)) = (n(0..4), n(5..7), n(8..10)) else { return 0.0 };
    let (h, mi, s) = (n(11..13).unwrap_or(0), n(14..16).unwrap_or(0), n(17..19).unwrap_or(0));
    let ms = n(20..23).unwrap_or(0);
    // days from civil (Howard Hinnant)
    let y = if mo <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (mo + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    ((((days * 24 + h) * 60 + mi) * 60 + s) * 1000 + ms) as f64
}

/// The project in brief, for a list that does not read it (`summary.json`).
pub fn summary(tree: &Value, written: &str, bpm: f32) -> Value {
    let p = tree.as_object().cloned().unwrap_or_default();
    let quarters = quarters(meter_read(&p));
    let clips = list(p.get("clips"));
    let end = clips.iter().filter_map(|c| Some(f64_at(c.get("start"))? + f64_at(c.get("length"))?)).fold(0.0, f64::max);
    let bars = ((end / quarters - 1e-9).ceil()).max(8.0);
    let tracks = list(p.get("tracks"));
    json!({
        "id": p.get("id").cloned().unwrap_or(Value::Null),
        "name": p.get("name").cloned().unwrap_or(Value::Null),
        "bpm": p.get("bpm").cloned().unwrap_or(Value::Null),
        "beats": p.get("beats").cloned().unwrap_or(4.into()),
        "unit": p.get("unit").cloned().unwrap_or(4.into()),
        "key": p.get("key").cloned().unwrap_or(Value::Null),
        "bars": num(bars),
        "seconds": num((bars * quarters * 60.0 / bpm.max(1.0) as f64 * 10.0).round() / 10.0),
        "tracks": tracks.iter().map(|t| json!({ "name": t.get("name"), "hue": t.get("hue"), "kind": t.get("kind") })).collect::<Vec<_>>(),
        "lanes": tracks.iter().map(|t| {
            let id = t.get("id");
            let spans: Vec<Value> = clips.iter().filter(|c| c.get("trackId") == id).filter_map(|c| {
                let (s, l) = (f64_at(c.get("start"))?, f64_at(c.get("length"))?);
                let song = bars * quarters;
                Some(json!([num((s / song * 1000.0).round() / 1000.0), num((l / song * 1000.0).round() / 1000.0)]))
            }).collect();
            json!({ "hue": t.get("hue"), "spans": spans })
        }).collect::<Vec<_>>(),
        "changed": num(millis(written)),
    })
}

/// JSON as Bifrost writes it: indented by one space.
fn pretty(v: &Value) -> Vec<u8> {
    let mut out = Vec::new();
    let fmt = serde_json::ser::PrettyFormatter::with_indent(b" ");
    let mut ser = serde_json::Serializer::with_formatter(&mut out, fmt);
    serde::Serialize::serialize(v, &mut ser).expect("JSON");
    out
}

/// Give every track and loop an id of its own before saving: a loop made
/// since (or copied) gets `p<n>`, a track without one `t<id>`.
pub fn assign_ids(project: &mut Project, kept: &Kept) {
    let mut ids = kept.tree.as_ref().map_or_else(|| Ids { taken: HashSet::new() }, Ids::of);
    // the file's own ids that Bifrost Pocket's model holds are theirs, not taken by another
    let mut seen: HashSet<String> = HashSet::new();
    for t in &mut project.tracks {
        if t.uid.is_empty() || !seen.insert(format!("t:{}", t.uid)) || kept.foreign.contains(&format!("t:{}", t.uid)) {
            t.uid = ids.make(&format!("t{}-", t.id));
            seen.insert(format!("t:{}", t.uid));
        }
    }
    for t in &mut project.tracks {
        for p in t.slots.iter_mut().flatten() {
            if p.id.is_empty() || !seen.insert(format!("p:{}", p.id)) || kept.foreign.contains(&format!("p:{}", p.id)) {
                p.id = ids.make("p");
                seen.insert(format!("p:{}", p.id));
            }
        }
    }
    for t in &project.tracks {
        ids.taken.insert(t.uid.clone());
    }
    if project.id.is_empty() {
        // made from what the project is, the first time it is saved
        let text = serde_json::to_vec(project).unwrap_or_default();
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        for b in text {
            h ^= b as u64;
            h = h.wrapping_mul(0x100_0000_01b3);
        }
        project.id = format!("m{:x}", h & 0xffff_ffff_ffff);
    }
}

/// Recordings Bifrost Pocket plays get an id in the file: the one they came with, or `r<n>`.
fn name_recordings(project: &Project, kept: &mut Kept) {
    let taken: HashSet<String> = kept.tree.as_ref().and_then(|t| t.get("recordings")).and_then(Value::as_object).map_or_else(HashSet::new, |r| r.keys().cloned().collect());
    for sample in project.tracks.iter().filter_map(|t| t.instrument.sample()) {
        if kept.recordings.ids.contains_key(&sample) {
            continue;
        }
        let mut n = sample;
        let id = loop {
            let id = format!("r{n}");
            if !taken.contains(&id) && !kept.recordings.ids.values().any(|v| *v == id) {
                break id;
            }
            n += 1000;
        };
        kept.recordings.ids.insert(sample, id);
    }
}

/// The project file's bytes: the project laid over what was read, each
/// recording Bifrost Pocket plays as `audio/<id>.wav` (copied as it was when it
/// came from the file), every other entry as it was. `kept` becomes what
/// was written.
pub fn write(project: &Project, samples: &HashMap<SampleId, Arc<SampleData>>, kept: &mut Kept, written: &str) -> Vec<u8> {
    name_recordings(project, kept);
    let tree = project_write(project, kept, samples);
    let mut file = kept.file.clone().unwrap_or_default();
    file.set_project(String::from_utf8(pretty(&tree)).unwrap_or_default());
    file.set_entry(pocket_lf::SUMMARY, pretty(&summary(&tree, written, project.bpm)));
    for (sample, id) in &kept.recordings.ids {
        let used = project.tracks.iter().any(|t| t.instrument.sample() == Some(*sample));
        if !used || file.audio(id).is_some() {
            continue;
        }
        let wav = match kept.wavs.get(sample) {
            Some(w) => w.clone(),
            None => match samples.get(sample) {
                Some(s) => crate::sampling::to_wav_bytes(s),
                None => continue,
            },
        };
        file.set_audio(id, wav);
    }
    let feats = features(&tree);
    let by = pocket_lf::Writer { app: APP, version: VERSION, written };
    let bytes = file.write(&by, TICKS, &feats);
    kept.tree = Some(tree);
    kept.file = Lf::read(bytes.clone()).ok();
    bytes
}

/// Seconds of recordings on audio tracks a desktop plays (a phone, `PHONE`):
/// past them the longest are left silent and named in the notice.
pub const DESKTOP: f64 = 30.0 * 60.0;
pub const PHONE: f64 = 10.0 * 60.0;

/// Open a project file's bytes (as a desktop does).
pub fn read(bytes: Vec<u8>) -> Result<Opened, String> {
    read_with(bytes, DESKTOP)
}

/// A recording of the file as the project holds it: 16-bit, one channel.
pub fn pcm_of(wav: &[u8]) -> Option<Pcm16> {
    let data = crate::sampling::from_wav_bytes(wav).ok()?;
    Some(Pcm16 { frames: data.frames.iter().map(|x| (x.clamp(-1.0, 1.0) * 32767.0).round() as i16).collect(), rate: data.sample_rate })
}

/// The recordings the audio clips play, read from the file: each once, the
/// longest left silent while all of them would pass `limit` seconds.
fn load_audio(file: &Lf, song: &mut Song, limit: f64, bpm: f64) {
    let mut held: HashMap<String, Option<Arc<Pcm16>>> = HashMap::new();
    for c in song.audio.iter().filter(|c| c.silent.is_none()) {
        held.entry(c.audio.clone()).or_insert_with(|| file.audio(&c.audio).and_then(pcm_of).map(Arc::new));
    }
    let mut total: f64 = held.values().flatten().map(|p| p.seconds()).sum();
    let mut by_length: Vec<(String, f64)> = held.iter().filter_map(|(id, p)| Some((id.clone(), p.as_ref()?.seconds()))).collect();
    by_length.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    let mut long: HashSet<String> = HashSet::new();
    for (id, seconds) in by_length {
        if total <= limit {
            break;
        }
        total -= seconds;
        long.insert(id);
    }
    for c in song.audio.iter_mut().filter(|c| c.silent.is_none()) {
        if long.contains(&c.audio) {
            c.silent = Some("long".into());
            continue;
        }
        match held.get(&c.audio).cloned().flatten() {
            Some(p) => {
                c.peaks = clip_peaks(&p, c.offset, c.length, bpm);
                c.pcm = Held(Some(p));
            }
            None => c.silent = Some("missing".into()),
        }
    }
}

/// What a clip plays of its recording drawn small: the loudest of each of
/// 64 stretches from `offset` for `length` beats at `bpm`, 0–1.
fn clip_peaks(p: &Pcm16, offset: f64, length: f64, bpm: f64) -> Vec<f32> {
    const N: usize = 64;
    let per_beat = 60.0 / bpm.max(1.0) * p.rate as f64;
    let from = (offset * per_beat) as usize;
    let to = (((offset + length) * per_beat) as usize).min(p.frames.len());
    (0..N)
        .map(|i| {
            let (a, b) = (from + (to.saturating_sub(from)) * i / N, from + (to.saturating_sub(from)) * (i + 1) / N);
            let peak = p.frames.get(a..b.max(a)).map_or(0, |w| w.iter().map(|x| x.unsigned_abs()).max().unwrap_or(0));
            (peak as f32 / 32768.0 * 100.0).round() / 100.0
        })
        .collect()
}

/// Open a project file's bytes, playing up to `limit` seconds of recordings
/// on its audio tracks.
pub fn read_with(bytes: Vec<u8>, limit: f64) -> Result<Opened, String> {
    let file = Lf::read(bytes)?;
    let text = file.project().ok_or("it is damaged: its project is not text")?;
    let mut tree: Value = serde_json::from_str(text).map_err(|_| "it is damaged: its project is not JSON".to_string())?;
    // the recordings Bifrost Pocket plays: those a sampler sound names, read now
    let mut recs = Recordings::default();
    let mut samples = HashMap::new();
    let mut n: SampleId = 1;
    let named: Vec<String> = list(tree.get("tracks"))
        .iter()
        .filter_map(|t| t.get("sound"))
        .filter(|s| str_at(s.get("engine")) == Some("sampler"))
        .filter_map(|s| str_at(s.get("id")).map(str::to_string))
        .collect();
    for id in named {
        if recs.sample_of(&id).is_some() {
            continue;
        }
        let Some(data) = file.audio(&id).and_then(|w| crate::sampling::from_wav_bytes(w).ok()) else { continue };
        samples.insert(n, Arc::new(data));
        recs.ids.insert(n, id);
        n += 1;
    }
    let (mut project, foreign) = project_read(&mut tree, &recs)?;
    // Bifrost's sampler sounds in seconds become frames now the recordings are read
    let tree_tracks = list(tree.get("tracks")).to_vec();
    for t in &mut project.tracks {
        let Some(sound) = tree_tracks.iter().find(|x| str_at(x.get("id")) == Some(t.uid.as_str())).and_then(|x| x.get("sound")) else { continue };
        if sound.get("state").is_some() {
            continue;
        }
        if let InstrumentSpec::Sampler { sample, cuts, settings } = &mut t.instrument {
            let Some(s) = samples.get(sample) else { continue };
            let rate = s.sample_rate as f64;
            let frames = |x: f64| (x * rate).round().max(0.0) as u32;
            settings.start = f64_at(sound.get("from")).map_or(0, frames);
            settings.end = f64_at(sound.get("to")).map_or(0, frames).min(s.frames.len() as u32);
            *cuts = list(sound.get("cuts")).iter().filter_map(Value::as_f64).map(frames).collect();
        }
    }
    project.normalize();
    load_audio(&file, &mut project.song, limit, project.bpm as f64);
    let notice = notice_of(&tree, &project, file.notice.clone());
    Ok(Opened { project, samples, kept: Kept { file: Some(file), tree: Some(tree), recordings: recs, foreign, wavs: HashMap::new(), notice } })
}

/// One thing a song has that Bifrost Pocket keeps and does not play: what it is
/// (`plugin`, `effect`, `takes`, `stretched`, `bus`, `sidechain`,
/// `automation`, `tracks`, `long`, `missing`) and what it is on (a track's
/// name, a bus's, a recording's; empty for the song).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Thing {
    pub what: String,
    pub on: String,
}

/// What is said once when a file is opened: a newer format, and each thing
/// the song has that is kept and not played, a line each.
#[derive(Debug, Clone, Default, PartialEq, serde::Serialize)]
pub struct Notice {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub newer: Option<String>,
    pub things: Vec<Thing>,
}

impl Notice {
    /// The notice in English, a line each (as the interface shows it).
    pub fn text(&self) -> String {
        let mut lines: Vec<String> = self.newer.iter().cloned().collect();
        let n = self.things.len();
        if n > 0 {
            lines.push(format!("this song has {n} {} bifrost pocket can't play:", if n == 1 { "thing" } else { "things" }));
            for t in &self.things {
                let on = |what: &str| if t.on.is_empty() { format!("{what} on the song") } else { format!("{what} on {}", t.on) };
                lines.push(match t.what.as_str() {
                    "plugin" => on("a plugin"),
                    "effect" => on("an effect"),
                    "takes" => on("takes"),
                    "stretched" => on("a stretched recording"),
                    "bus" => format!("a bus: {}", t.on),
                    "sidechain" => on("a sidechain"),
                    "automation" => on("automation"),
                    "tracks" => format!("{}: more than {MAX_TRACKS} tracks", t.on),
                    "long" => format!("{}: more recordings than this device plays", t.on),
                    "missing" => format!("{}: its recording is not in the file", t.on),
                    other => format!("{other}: {}", t.on),
                });
            }
            lines.push("they are still in the file → open it in Bifrost to hear them".into());
        }
        lines.join("\n")
    }
}

/// What the song has that Bifrost Pocket keeps and does not play, read from the
/// file and from what reading it made (`project`: silent tracks and clips,
/// tracks past the sixteen).
fn notice_of(tree: &Value, project: &Project, newer: Option<String>) -> Option<Notice> {
    let mut things: Vec<Thing> = Vec::new();
    let mut say = |what: &str, on: &str| {
        let t = Thing { what: what.into(), on: on.into() };
        if !things.contains(&t) {
            things.push(t);
        }
    };
    let name_of = |id: &str| list(tree.get("tracks")).iter().find(|t| str_at(t.get("id")) == Some(id)).and_then(|t| str_at(t.get("name"))).unwrap_or(id).to_string();
    for t in list(tree.get("tracks")) {
        let name = str_at(t.get("name")).unwrap_or("a track");
        let id = str_at(t.get("id")).unwrap_or("");
        if project.unplayed.iter().any(|u| u.name == name) && !project.tracks.iter().any(|x| x.uid == id) {
            say("tracks", name);
            continue;
        }
        if t.get("comp").is_some_and(|c| !c.is_null()) {
            say("takes", name);
        }
        if t.as_object().is_some_and(|o| str_at(o.get("kind")) != Some("audio") && plays_plugin(o)) {
            say("plugin", name);
        }
        for e in list(t.get("effects")).iter().filter_map(Value::as_object) {
            if insert_kind(e).is_none() {
                say(if insert_plugin(e) { "plugin" } else { "effect" }, name);
            }
            if str_at(e.get("sidechain")).is_some_and(|s| !s.is_empty()) {
                say("sidechain", name);
            }
        }
    }
    for e in list(tree.get("effects")).iter().filter_map(Value::as_object) {
        if insert_kind(e).is_none() && !is_lofi(&Value::Object(e.clone())) {
            say(if insert_plugin(e) { "plugin" } else { "effect" }, "");
        }
    }
    for b in list(tree.get("buses")).iter().filter_map(Value::as_object) {
        if !bus_is(b, "room", "reverb") && !bus_is(b, "echo", "draupnir") {
            say("bus", str_at(b.get("name")).or_else(|| str_at(b.get("id"))).unwrap_or(""));
        }
    }
    for c in &project.song.audio {
        let on = project.tracks.iter().find(|t| t.id == c.track).map_or("", |t| t.name.as_str());
        match c.silent.as_deref() {
            Some("stretched") => say("stretched", on),
            Some("long") => say("long", &c.name),
            Some("missing") => say("missing", &c.name),
            _ => {}
        }
    }
    for m in list(tree.get("automation")) {
        let param = str_at(m.get("param")).unwrap_or("");
        let on = str_at(m.get("trackId")).unwrap_or("");
        let played = if on == "master" { param == "level" } else { MOVED.contains(&param) };
        if !played && !list(m.get("points")).is_empty() {
            say("automation", &if on == "master" { String::new() } else { name_of(on) });
        }
    }
    let notice = Notice { newer, things };
    (notice.newer.is_some() || !notice.things.is_empty()).then_some(notice)
}

/// An older set (`.mjolnir`, `.yggdrasil`, `.tinydaw`, `.json`: the project
/// and its recordings as base64 WAV), read as 0.4.0 read it and brought to
/// the current shape; from then on it is an lf project.
pub fn read_old(json: &str) -> Result<Opened, String> {
    let file: crate::controller::ProjectFile = serde_json::from_str(json).map_err(|e| format!("invalid file: {e}"))?;
    let b64 = base64::engine::general_purpose::STANDARD;
    let mut samples = HashMap::new();
    let mut wavs = HashMap::new();
    for (id, data) in file.samples {
        let bytes = b64.decode(data).map_err(|e| e.to_string())?;
        samples.insert(id, Arc::new(crate::sampling::from_wav_bytes(&bytes)?));
        wavs.insert(id, bytes);
    }
    let mut project = file.project;
    project.normalize();
    crate::controller::migrate_samplers(&mut project, &samples);
    migrate_old(&mut project);
    Ok(Opened { project, samples, kept: Kept { wavs, ..Kept::default() } })
}

/// What an older set gains on the way to lf: every track a band (the one it
/// was drawn in) and its clips in order.
pub fn migrate_old(project: &mut Project) {
    for t in &mut project.tracks {
        if t.hue.is_none() {
            t.hue = Some(old_hue(t.id));
        }
    }
    project.song.sort();
}

/// Open either: a project file (a zip) or an older set's text.
pub fn open(bytes: Vec<u8>) -> Result<Opened, String> {
    open_with(bytes, DESKTOP)
}

/// The same, playing up to `limit` seconds of recordings on audio tracks.
pub fn open_with(bytes: Vec<u8>, limit: f64) -> Result<Opened, String> {
    if pocket_lf::is_lf(&bytes) {
        read_with(bytes, limit)
    } else {
        let text = String::from_utf8(bytes).map_err(|_| "it is neither a project file nor a set".to_string())?;
        read_old(&text)
    }
}
