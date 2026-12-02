//! Every knob of the instrument, in one list.
//!
//! The list is the contract between the sound, a plugin host, the window, a
//! preset file and an agent: each of them names a parameter by its `id`
//! (`"osc_a.pos"`), and a host by the hash of that id, so parameters can be
//! added anywhere in the list without breaking saved work.
//!
//! Values are kept in their own units (Hz, seconds, semitones, 0..1); `norm`
//! and `denorm` map them to the 0..1 a host automates and the modulation
//! matrix adds to.

use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq)]
pub enum Kind {
    Float,
    Int,
    Bool,
    /// One of a list; the value is the index.
    Enum(Vec<String>),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Curve {
    Lin,
    /// `min + range * n^k`: k > 1 gives the low end more of the travel.
    Pow(f32),
    /// `min * (max/min)^n`, for frequencies.
    Exp,
}

#[derive(Debug, Clone)]
pub struct ParamDef {
    /// Never changes once released.
    pub id: String,
    /// What a person reads.
    pub name: String,
    /// The first part of the id: which panel it belongs to.
    pub group: String,
    pub min: f32,
    pub max: f32,
    pub default: f32,
    pub kind: Kind,
    pub curve: Curve,
    pub unit: &'static str,
    /// A destination of the modulation matrix.
    pub modulatable: bool,
}

impl ParamDef {
    pub fn clamp(&self, v: f32) -> f32 {
        let v = if v.is_finite() { v } else { self.default };
        let v = v.clamp(self.min, self.max);
        match self.kind {
            Kind::Float => v,
            _ => v.round(),
        }
    }

    /// Value to 0..1.
    pub fn norm(&self, v: f32) -> f32 {
        let v = v.clamp(self.min, self.max);
        if self.max <= self.min {
            return 0.0;
        }
        match self.curve {
            Curve::Lin => (v - self.min) / (self.max - self.min),
            Curve::Pow(k) => ((v - self.min) / (self.max - self.min)).powf(1.0 / k),
            Curve::Exp => (v / self.min).ln() / (self.max / self.min).ln(),
        }
    }

    /// 0..1 to value (not rounded: modulation moves through the in-betweens).
    pub fn denorm(&self, n: f32) -> f32 {
        let n = n.clamp(0.0, 1.0);
        match self.curve {
            Curve::Lin => self.min + (self.max - self.min) * n,
            Curve::Pow(k) => self.min + (self.max - self.min) * n.powf(k),
            Curve::Exp => self.min * (self.max / self.min).powf(n),
        }
    }

    /// How many steps a host should show (0 = continuous).
    pub fn steps(&self) -> i32 {
        match &self.kind {
            Kind::Float => 0,
            Kind::Bool => 1,
            Kind::Int => (self.max - self.min) as i32,
            Kind::Enum(o) => o.len() as i32 - 1,
        }
    }

    /// The value as a person reads it.
    pub fn format(&self, v: f32) -> String {
        match &self.kind {
            Kind::Bool => (if v >= 0.5 { "On" } else { "Off" }).to_string(),
            Kind::Enum(o) => o
                .get(v.round().max(0.0) as usize)
                .cloned()
                .unwrap_or_default(),
            Kind::Int => format!("{}{}", v.round() as i32, unit_suffix(self.unit)),
            Kind::Float => match self.unit {
                "Hz" if v >= 1000.0 => format!("{:.2} kHz", v / 1000.0),
                "Hz" if v >= 100.0 => format!("{v:.0} Hz"),
                "Hz" => format!("{v:.2} Hz"),
                "s" if v < 1.0 => format!("{:.0} ms", v * 1000.0),
                "s" => format!("{v:.2} s"),
                "ms" => format!("{v:.0} ms"),
                "dB" => format!("{v:+.1} dB"),
                "st" => format!("{v:+.2} st"),
                "ct" => format!("{v:+.0} ct"),
                "%" => format!("{:.0} %", v * 100.0),
                "±" => format!("{:+.0} %", v * 100.0),
                u => format!("{v:.2}{}", unit_suffix(u)),
            },
        }
    }

    /// Read what a person (or a host's text field, or a preset file) wrote:
    /// an option's name, on/off, or a number with or without its unit.
    pub fn parse(&self, text: &str) -> Option<f32> {
        let t = text.trim();
        match &self.kind {
            Kind::Enum(o) => {
                if let Some(i) = o.iter().position(|x| x.eq_ignore_ascii_case(t)) {
                    return Some(i as f32);
                }
            }
            Kind::Bool => match t.to_ascii_lowercase().as_str() {
                "on" | "true" | "yes" => return Some(1.0),
                "off" | "false" | "no" => return Some(0.0),
                _ => {}
            },
            _ => {}
        }
        let lower = t.to_ascii_lowercase();
        let end = lower
            .find(|c: char| !(c.is_ascii_digit() || matches!(c, '.' | '-' | '+' | 'e')))
            .unwrap_or(lower.len());
        let n: f32 = lower[..end].trim().parse().ok()?;
        let suffix = lower[end..].trim();
        let v = match (self.unit, suffix) {
            ("Hz", "khz") | ("Hz", "k") => n * 1000.0,
            ("s", "ms") => n / 1000.0,
            ("%", "%") | ("±", "%") => n / 100.0,
            _ => n,
        };
        Some(self.clamp(v))
    }

    /// What a host knows this parameter by: 31 bits of FNV-1a of the id.
    pub fn hash(&self) -> u32 {
        hash_id(&self.id)
    }
}

fn unit_suffix(u: &str) -> String {
    if u.is_empty() {
        String::new()
    } else {
        format!(" {u}")
    }
}

pub fn hash_id(id: &str) -> u32 {
    let mut h: u32 = 0x811c9dc5;
    for b in id.bytes() {
        h ^= b as u32;
        h = h.wrapping_mul(0x01000193);
    }
    h & 0x7fff_ffff
}

// ------------------------------------------------------------- the lists

pub const SECTIONS: [&str; 4] = ["piano", "organ", "synth", "sample"];
pub const SECTION_NAMES: [&str; 4] = ["Piano", "Organ", "Synth", "Sample"];

pub const PIANO_TYPES: [&str; 5] = ["Soft Felt", "Upright", "Tine EP", "Reed EP", "Clav"];
pub const ORGAN_MODELS: [&str; 4] = ["Tonewheel", "Transistor V", "Transistor F", "Pipe"];
pub const DRAWBARS: [&str; 9] = ["16'", "5 1/3'", "8'", "4'", "2 2/3'", "2'", "1 3/5'", "1 1/3'", "1'"];
/// What the nine drawbars are on each organ model, for the window.
pub const DRAWBARS_BY_MODEL: [[&str; 9]; 4] = [
    DRAWBARS,
    ["16'", "8'", "4'", "2'", "II", "III", "IV", "Flute", "Reed"],
    ["Bass 16", "Str 16", "Flute 8", "Oboe 8", "Trmp 8", "Str 8", "Flute 4", "Str 4", "2 2/3"],
    DRAWBARS,
];
pub const ORGAN_PERC: [&str; 3] = ["Off", "2nd", "3rd"];
pub const ORGAN_VIBRATO: [&str; 7] = ["Off", "V1", "C1", "V2", "C2", "V3", "C3"];
pub const ROTARY: [&str; 4] = ["Off", "Stop", "Slow", "Fast"];

pub const WARPS: [&str; 14] = [
    "None", "Sync", "Sync Window", "Bend +", "Bend -", "Bend +/-", "PWM", "Asym", "Flip",
    "Mirror", "Quantize", "FM", "AM", "RM",
];
pub const SUB_SHAPES: [&str; 5] = ["Sine", "Triangle", "Saw", "Square", "Pulse"];
pub const NOISE_TYPES: [&str; 4] = ["White", "Pink", "Brown", "Digital"];
pub const FILTER_TYPES: [&str; 12] = [
    "Low 12", "Low 24", "High 12", "High 24", "Band 12", "Band 24", "Notch", "Peak", "Ladder",
    "Comb +", "Comb -", "Formant",
];
pub const FILTER_ROUTING: [&str; 2] = ["Serial", "Parallel"];
pub const LFO_SHAPES: [&str; 8] = [
    "Sine", "Triangle", "Saw Up", "Saw Down", "Square", "Sample & Hold", "Smooth Random", "Custom",
];
pub const LFO_MODES: [&str; 3] = ["Trigger", "Free", "Envelope"];
/// Note lengths for tempo-synced rates, in beats (quarter notes).
pub const DIVISIONS: [(&str, f32); 18] = [
    ("8/1", 32.0), ("4/1", 16.0), ("2/1", 8.0), ("1/1", 4.0), ("1/2.", 3.0), ("1/2", 2.0),
    ("1/2T", 4.0 / 3.0), ("1/4.", 1.5), ("1/4", 1.0), ("1/4T", 2.0 / 3.0), ("1/8.", 0.75),
    ("1/8", 0.5), ("1/8T", 1.0 / 3.0), ("1/16.", 0.375), ("1/16", 0.25), ("1/16T", 1.0 / 6.0),
    ("1/32", 0.125), ("1/64", 0.0625),
];
pub const VOICE_MODES: [&str; 3] = ["Poly", "Mono", "Legato"];
pub const MOD_SOURCES: [&str; 18] = [
    "None", "Env 1", "Env 2", "Env 3", "LFO 1", "LFO 2", "LFO 3", "LFO 4", "Velocity", "Note",
    "Mod Wheel", "Aftertouch", "Pitch Bend", "Macro 1", "Macro 2", "Macro 3", "Macro 4", "Random",
];
pub const DRIVE_TYPES: [&str; 6] = ["Tube", "Soft Clip", "Hard Clip", "Fold", "Bit Crush", "Downsample"];

pub const NUM_ENVS: usize = 3;
pub const NUM_LFOS: usize = 4;
pub const NUM_MODS: usize = 16;
pub const NUM_MACROS: usize = 4;
/// Wavetables a person brought or an agent wrote, kept with the program.
pub const USER_TABLES: usize = 4;

struct Builder {
    v: Vec<ParamDef>,
}

impl Builder {
    fn push(&mut self, id: &str, name: &str, min: f32, max: f32, default: f32, kind: Kind, curve: Curve, unit: &'static str, m: bool) {
        let group = id.split('.').next().unwrap_or("").to_string();
        self.v.push(ParamDef {
            id: id.to_string(),
            name: name.to_string(),
            group,
            min,
            max,
            default,
            kind,
            curve,
            unit,
            modulatable: m,
        });
    }
    /// 0..1, shown in percent, a modulation destination.
    fn amt(&mut self, id: &str, name: &str, default: f32) {
        self.push(id, name, 0.0, 1.0, default, Kind::Float, Curve::Lin, "%", true);
    }
    /// 0..1, shown in percent, not a destination.
    fn fixed(&mut self, id: &str, name: &str, default: f32) {
        self.push(id, name, 0.0, 1.0, default, Kind::Float, Curve::Lin, "%", false);
    }
    /// -1..1, a destination.
    fn bi(&mut self, id: &str, name: &str, default: f32) {
        self.push(id, name, -1.0, 1.0, default, Kind::Float, Curve::Lin, "±", true);
    }
    fn float(&mut self, id: &str, name: &str, min: f32, max: f32, default: f32, curve: Curve, unit: &'static str, m: bool) {
        self.push(id, name, min, max, default, Kind::Float, curve, unit, m);
    }
    fn int(&mut self, id: &str, name: &str, min: i32, max: i32, default: i32, unit: &'static str) {
        self.push(id, name, min as f32, max as f32, default as f32, Kind::Int, Curve::Lin, unit, false);
    }
    fn on(&mut self, id: &str, name: &str, default: bool) {
        self.push(id, name, 0.0, 1.0, default as u8 as f32, Kind::Bool, Curve::Lin, "", false);
    }
    fn choice(&mut self, id: &str, name: &str, options: &[&str], default: usize) {
        let o: Vec<String> = options.iter().map(|s| s.to_string()).collect();
        self.choice_owned(id, name, o, default);
    }
    fn choice_owned(&mut self, id: &str, name: &str, options: Vec<String>, default: usize) {
        let max = options.len().saturating_sub(1) as f32;
        self.push(id, name, 0.0, max, default as f32, Kind::Enum(options), Curve::Lin, "", false);
    }
}

fn build() -> Vec<ParamDef> {
    let mut b = Builder { v: Vec::new() };
    let div_names: Vec<&str> = DIVISIONS.iter().map(|d| d.0).collect();

    // ---- the whole instrument
    b.float("master.volume", "Volume", 0.0, 1.0, 0.8, Curve::Lin, "%", true);
    b.float("master.tune", "Tune", -100.0, 100.0, 0.0, Curve::Lin, "ct", false);
    b.int("master.transpose", "Transpose", -12, 12, 0, "st");
    b.int("master.bend_range", "Bend Range", 0, 24, 2, "st");
    for i in 1..=NUM_MACROS {
        b.fixed(&format!("macro.{i}"), &format!("Macro {i}"), 0.0);
    }

    // ---- the four sections, each a layer over a zone of the keyboard
    for (s, n) in SECTIONS.iter().zip(SECTION_NAMES) {
        b.on(&format!("{s}.on"), &format!("{n} On"), *s == "piano");
        b.amt(&format!("{s}.level"), &format!("{n} Level"), 0.75);
        b.bi(&format!("{s}.pan"), &format!("{n} Pan"), 0.0);
        b.int(&format!("{s}.octave"), &format!("{n} Octave"), -3, 3, 0, "");
        b.int(&format!("{s}.key_lo"), &format!("{n} Lowest Key"), 0, 127, 0, "");
        b.int(&format!("{s}.key_hi"), &format!("{n} Highest Key"), 0, 127, 127, "");
        b.on(&format!("{s}.sustain"), &format!("{n} Sustain Pedal"), true);
        b.on(&format!("{s}.fx"), &format!("{n} To Effects"), true);
    }

    // ---- piano
    b.choice("piano.type", "Piano Type", &PIANO_TYPES, 0);
    b.amt("piano.tone", "Piano Tone", 0.5);
    b.fixed("piano.dynamics", "Piano Dynamics", 0.6);
    b.fixed("piano.attack", "Piano Soften", 0.3);
    b.fixed("piano.release", "Piano Release", 0.4);
    b.fixed("piano.mechanics", "Piano Mechanics", 0.4);
    b.fixed("piano.resonance", "Piano Resonance", 0.3);
    b.fixed("piano.width", "Piano Width", 0.7);
    b.fixed("piano.warble", "Piano Warble", 0.15);
    b.fixed("piano.age", "Piano Age", 0.2);

    // ---- organ
    b.choice("organ.model", "Organ Model", &ORGAN_MODELS, 0);
    let registration = [8, 8, 8, 0, 0, 0, 0, 0, 0];
    for i in 0..9 {
        b.int(&format!("organ.db{}", i + 1), &format!("Drawbar {}", DRAWBARS[i]), 0, 8, registration[i], "");
    }
    b.choice("organ.perc", "Organ Percussion", &ORGAN_PERC, 0);
    b.on("organ.perc_fast", "Percussion Fast", true);
    b.on("organ.perc_soft", "Percussion Soft", false);
    b.choice("organ.vibrato", "Organ Vibrato", &ORGAN_VIBRATO, 0);
    b.fixed("organ.click", "Key Click", 0.3);
    b.fixed("organ.leak", "Leakage", 0.2);
    b.choice("organ.rotary", "Rotary Speaker", &ROTARY, 2);
    b.fixed("organ.rotary_drive", "Rotary Drive", 0.25);
    b.fixed("organ.rotary_depth", "Rotary Depth", 0.7);

    // ---- sample: Mjolnir's sounds
    let sounds: Vec<String> = crate::library::sounds().iter().map(|s| s.label.clone()).collect();
    let sounds = if sounds.is_empty() { vec!["None".to_string()] } else { sounds };
    b.choice_owned("sample.sound", "Sample Sound", sounds, 0);
    b.amt("sample.tone", "Sample Tone", 1.0);
    b.fixed("sample.width", "Sample Width", 0.4);

    // ---- synth: voices
    b.int("synth.voices", "Voices", 1, 32, 16, "");
    b.choice("synth.mode", "Voice Mode", &VOICE_MODES, 0);
    b.float("synth.glide", "Glide", 0.0, 5.0, 0.0, Curve::Pow(3.0), "s", false);
    b.on("synth.glide_always", "Glide Always", false);
    b.fixed("synth.vel_amp", "Velocity To Level", 0.6);
    b.float("synth.pitch", "Pitch", -24.0, 24.0, 0.0, Curve::Lin, "st", true);

    // ---- synth: two wavetable oscillators
    for (o, n) in [("osc_a", "Osc A"), ("osc_b", "Osc B")] {
        let tables = crate::wavetable::table_names();
        b.on(&format!("{o}.on"), &format!("{n} On"), o == "osc_a");
        b.choice_owned(&format!("{o}.table"), &format!("{n} Wavetable"), tables, 0);
        b.amt(&format!("{o}.pos"), &format!("{n} Position"), 0.0);
        b.choice(&format!("{o}.warp"), &format!("{n} Warp"), &WARPS, 0);
        b.amt(&format!("{o}.warp_amt"), &format!("{n} Warp Amount"), 0.0);
        b.int(&format!("{o}.octave"), &format!("{n} Octave"), -4, 4, 0, "");
        b.int(&format!("{o}.semi"), &format!("{n} Semitones"), -12, 12, 0, "st");
        b.float(&format!("{o}.fine"), &format!("{n} Fine"), -100.0, 100.0, 0.0, Curve::Lin, "ct", true);
        b.float(&format!("{o}.coarse"), &format!("{n} Coarse Pitch"), -48.0, 48.0, 0.0, Curve::Lin, "st", true);
        b.amt(&format!("{o}.level"), &format!("{n} Level"), 0.75);
        b.bi(&format!("{o}.pan"), &format!("{n} Pan"), 0.0);
        b.int(&format!("{o}.unison"), &format!("{n} Unison"), 1, 16, 1, "");
        b.amt(&format!("{o}.detune"), &format!("{n} Detune"), 0.25);
        b.amt(&format!("{o}.blend"), &format!("{n} Blend"), 0.75);
        b.fixed(&format!("{o}.width"), &format!("{n} Width"), 1.0);
        b.fixed(&format!("{o}.phase"), &format!("{n} Phase"), 0.0);
        b.fixed(&format!("{o}.rand_phase"), &format!("{n} Random Phase"), 1.0);
        b.on(&format!("{o}.filter"), &format!("{n} To Filter"), true);
    }

    // ---- synth: sub and noise
    b.on("sub.on", "Sub On", false);
    b.choice("sub.shape", "Sub Shape", &SUB_SHAPES, 0);
    b.int("sub.octave", "Sub Octave", -4, 1, -1, "");
    b.amt("sub.level", "Sub Level", 0.75);
    b.bi("sub.pan", "Sub Pan", 0.0);
    b.on("sub.filter", "Sub To Filter", false);
    b.on("noise.on", "Noise On", false);
    b.choice("noise.type", "Noise Type", &NOISE_TYPES, 0);
    b.amt("noise.level", "Noise Level", 0.25);
    b.bi("noise.pan", "Noise Pan", 0.0);
    b.on("noise.filter", "Noise To Filter", true);

    // ---- synth: two filters
    for (f, n) in [("flt1", "Filter 1"), ("flt2", "Filter 2")] {
        b.on(&format!("{f}.on"), &format!("{n} On"), f == "flt1");
        b.choice(&format!("{f}.type"), &format!("{n} Type"), &FILTER_TYPES, 1);
        b.float(&format!("{f}.cutoff"), &format!("{n} Cutoff"), 20.0, 20000.0, 20000.0, Curve::Exp, "Hz", true);
        b.amt(&format!("{f}.res"), &format!("{n} Resonance"), 0.1);
        b.amt(&format!("{f}.drive"), &format!("{n} Drive"), 0.0);
        b.fixed(&format!("{f}.keytrack"), &format!("{n} Key Track"), 0.0);
        b.amt(&format!("{f}.mix"), &format!("{n} Mix"), 1.0);
    }
    b.choice("flt.routing", "Filter Routing", &FILTER_ROUTING, 0);

    // ---- synth: envelopes (1 is the level of every voice)
    for i in 1..=NUM_ENVS {
        let (e, n) = (format!("env{i}"), format!("Env {i}"));
        let sustain = if i == 1 { 1.0 } else { 0.5 };
        b.float(&format!("{e}.attack"), &format!("{n} Attack"), 0.0, 10.0, 0.002, Curve::Pow(3.0), "s", false);
        b.float(&format!("{e}.hold"), &format!("{n} Hold"), 0.0, 5.0, 0.0, Curve::Pow(3.0), "s", false);
        b.float(&format!("{e}.decay"), &format!("{n} Decay"), 0.001, 15.0, 0.3, Curve::Pow(3.0), "s", false);
        b.fixed(&format!("{e}.sustain"), &format!("{n} Sustain"), sustain);
        b.float(&format!("{e}.release"), &format!("{n} Release"), 0.001, 15.0, 0.1, Curve::Pow(3.0), "s", false);
        b.float(&format!("{e}.curve"), &format!("{n} Curve"), -1.0, 1.0, 0.5, Curve::Lin, "±", false);
    }

    // ---- synth: LFOs
    for i in 1..=NUM_LFOS {
        let (l, n) = (format!("lfo{i}"), format!("LFO {i}"));
        b.choice(&format!("{l}.shape"), &format!("{n} Shape"), &LFO_SHAPES, 0);
        b.float(&format!("{l}.rate"), &format!("{n} Rate"), 0.01, 50.0, 2.0, Curve::Exp, "Hz", true);
        b.on(&format!("{l}.sync"), &format!("{n} Tempo Sync"), false);
        b.choice(&format!("{l}.div"), &format!("{n} Division"), &div_names, 8);
        b.choice(&format!("{l}.mode"), &format!("{n} Mode"), &LFO_MODES, 0);
        b.float(&format!("{l}.delay"), &format!("{n} Delay"), 0.0, 5.0, 0.0, Curve::Pow(3.0), "s", false);
        b.float(&format!("{l}.rise"), &format!("{n} Rise"), 0.0, 5.0, 0.0, Curve::Pow(3.0), "s", false);
        b.fixed(&format!("{l}.phase"), &format!("{n} Phase"), 0.0);
        b.fixed(&format!("{l}.smooth"), &format!("{n} Smooth"), 0.0);
    }

    // ---- effects, in the order the sound passes through them
    b.on("fx.drive.on", "Drive On", false);
    b.choice("fx.drive.type", "Drive Type", &DRIVE_TYPES, 0);
    b.amt("fx.drive.amount", "Drive Amount", 0.3);
    b.fixed("fx.drive.tone", "Drive Tone", 0.7);
    b.amt("fx.drive.mix", "Drive Mix", 1.0);

    b.on("fx.tremolo.on", "Tremolo On", false);
    b.float("fx.tremolo.rate", "Tremolo Rate", 0.1, 20.0, 5.0, Curve::Exp, "Hz", true);
    b.amt("fx.tremolo.depth", "Tremolo Depth", 0.5);
    b.on("fx.tremolo.pan", "Tremolo Auto Pan", false);

    b.on("fx.flanger.on", "Flanger On", false);
    b.float("fx.flanger.rate", "Flanger Rate", 0.02, 10.0, 0.3, Curve::Exp, "Hz", true);
    b.amt("fx.flanger.depth", "Flanger Depth", 0.6);
    b.bi("fx.flanger.feedback", "Flanger Feedback", 0.5);
    b.amt("fx.flanger.mix", "Flanger Mix", 0.5);

    b.on("fx.phaser.on", "Phaser On", false);
    b.float("fx.phaser.rate", "Phaser Rate", 0.02, 10.0, 0.4, Curve::Exp, "Hz", true);
    b.amt("fx.phaser.depth", "Phaser Depth", 0.7);
    b.amt("fx.phaser.feedback", "Phaser Feedback", 0.4);
    b.amt("fx.phaser.mix", "Phaser Mix", 0.5);

    b.on("fx.chorus.on", "Chorus On", false);
    b.float("fx.chorus.rate", "Chorus Rate", 0.02, 10.0, 0.6, Curve::Exp, "Hz", true);
    b.amt("fx.chorus.depth", "Chorus Depth", 0.5);
    b.float("fx.chorus.delay", "Chorus Delay", 1.0, 40.0, 12.0, Curve::Lin, "ms", false);
    b.amt("fx.chorus.mix", "Chorus Mix", 0.5);

    b.on("fx.delay.on", "Delay On", false);
    b.float("fx.delay.time", "Delay Time", 1.0, 2000.0, 375.0, Curve::Pow(2.0), "ms", true);
    b.on("fx.delay.sync", "Delay Tempo Sync", true);
    b.choice("fx.delay.div", "Delay Division", &div_names, 10);
    b.amt("fx.delay.feedback", "Delay Feedback", 0.4);
    b.on("fx.delay.pingpong", "Delay Ping Pong", true);
    b.fixed("fx.delay.tone", "Delay Tone", 0.6);
    b.amt("fx.delay.mix", "Delay Mix", 0.25);

    b.on("fx.comp.on", "Compressor On", false);
    b.float("fx.comp.threshold", "Compressor Threshold", -60.0, 0.0, -18.0, Curve::Lin, "dB", false);
    b.float("fx.comp.ratio", "Compressor Ratio", 1.0, 20.0, 4.0, Curve::Pow(2.0), "", false);
    b.float("fx.comp.attack", "Compressor Attack", 0.1, 200.0, 10.0, Curve::Pow(2.0), "ms", false);
    b.float("fx.comp.release", "Compressor Release", 5.0, 2000.0, 150.0, Curve::Pow(2.0), "ms", false);
    b.float("fx.comp.makeup", "Compressor Makeup", 0.0, 24.0, 0.0, Curve::Lin, "dB", false);
    b.on("fx.comp.multiband", "Compressor Multiband", false);
    b.amt("fx.comp.mix", "Compressor Mix", 1.0);

    b.on("fx.eq.on", "EQ On", false);
    b.float("fx.eq.low_gain", "EQ Low Gain", -18.0, 18.0, 0.0, Curve::Lin, "dB", false);
    b.float("fx.eq.low_freq", "EQ Low Frequency", 30.0, 800.0, 120.0, Curve::Exp, "Hz", false);
    b.float("fx.eq.mid_gain", "EQ Mid Gain", -18.0, 18.0, 0.0, Curve::Lin, "dB", false);
    b.float("fx.eq.mid_freq", "EQ Mid Frequency", 100.0, 8000.0, 1000.0, Curve::Exp, "Hz", false);
    b.float("fx.eq.mid_q", "EQ Mid Q", 0.3, 8.0, 0.8, Curve::Exp, "", false);
    b.float("fx.eq.high_gain", "EQ High Gain", -18.0, 18.0, 0.0, Curve::Lin, "dB", false);
    b.float("fx.eq.high_freq", "EQ High Frequency", 1000.0, 16000.0, 6000.0, Curve::Exp, "Hz", false);

    b.on("fx.reverb.on", "Reverb On", true);
    b.fixed("fx.reverb.size", "Reverb Size", 0.6);
    b.fixed("fx.reverb.decay", "Reverb Decay", 0.5);
    b.fixed("fx.reverb.damp", "Reverb Damping", 0.5);
    b.float("fx.reverb.predelay", "Reverb Pre-delay", 0.0, 200.0, 12.0, Curve::Lin, "ms", false);
    b.fixed("fx.reverb.width", "Reverb Width", 1.0);
    b.amt("fx.reverb.mix", "Reverb Mix", 0.18);

    // ---- the modulation matrix; destinations are every parameter above
    // that said it can be modulated, so this comes last
    let mut dests = vec!["None".to_string()];
    dests.extend(b.v.iter().filter(|p| p.modulatable).map(|p| p.name.clone()));
    for i in 1..=NUM_MODS {
        b.choice(&format!("mod{i}.src"), &format!("Mod {i} Source"), &MOD_SOURCES, 0);
        b.choice_owned(&format!("mod{i}.dst"), &format!("Mod {i} Destination"), dests.clone(), 0);
        b.push(&format!("mod{i}.amt"), &format!("Mod {i} Amount"), -1.0, 1.0, 0.0, Kind::Float, Curve::Lin, "±", false);
    }
    b.v
}

struct Table {
    defs: Vec<ParamDef>,
    by_id: HashMap<String, usize>,
    by_hash: HashMap<u32, usize>,
    /// Destination n of the matrix (1-based; 0 is None) is parameter `dests[n - 1]`.
    dests: Vec<usize>,
}

fn table() -> &'static Table {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(|| {
        let defs = build();
        let by_id = defs.iter().enumerate().map(|(i, d)| (d.id.clone(), i)).collect();
        let by_hash = defs.iter().enumerate().map(|(i, d)| (d.hash(), i)).collect();
        let dests = defs.iter().enumerate().filter(|(_, d)| d.modulatable).map(|(i, _)| i).collect();
        Table { defs, by_id, by_hash, dests }
    })
}

/// Every parameter, in panel order.
pub fn defs() -> &'static [ParamDef] {
    &table().defs
}

pub fn count() -> usize {
    table().defs.len()
}

pub fn index(id: &str) -> Option<usize> {
    table().by_id.get(id).copied()
}

/// The index of a parameter that must exist: for the sound's own code.
pub fn idx(id: &str) -> usize {
    index(id).unwrap_or_else(|| panic!("no parameter {id}"))
}

pub fn by_hash(hash: u32) -> Option<usize> {
    table().by_hash.get(&hash).copied()
}

pub fn def(i: usize) -> &'static ParamDef {
    &table().defs[i]
}

/// The parameters the matrix can move, in the order of a `modN.dst` choice
/// (whose value 0 is "None", so destination value v is `mod_dests()[v - 1]`).
pub fn mod_dests() -> &'static [usize] {
    &table().dests
}

/// The `modN.dst` value that points at a parameter.
pub fn dest_value(param: usize) -> Option<f32> {
    table().dests.iter().position(|&p| p == param).map(|i| (i + 1) as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_and_hashes_are_unique() {
        let t = table();
        assert_eq!(t.by_id.len(), t.defs.len(), "two parameters share an id");
        assert_eq!(t.by_hash.len(), t.defs.len(), "two parameter ids share a hash");
    }

    #[test]
    fn norm_round_trips_and_defaults_are_in_range() {
        for d in defs() {
            assert!(d.min <= d.default && d.default <= d.max, "{}", d.id);
            for n in [0.0, 0.25, 0.5, 1.0] {
                let back = d.norm(d.denorm(n));
                assert!((back - n).abs() < 1e-3, "{} {n} {back}", d.id);
            }
            let shown = d.format(d.default);
            let read = d.parse(&shown).unwrap_or_else(|| panic!("{} cannot read {shown}", d.id));
            assert!((d.norm(read) - d.norm(d.default)).abs() < 0.02, "{} {shown} {read}", d.id);
        }
    }
}
