//! What every plugin piece has in common, whatever the plugin format:
//! parameters, the values shared between the host's threads, and the
//! [`Piece`] trait an engine implements so a wrapper (VST3 today) can run
//! it. No plugin ABI appears here.
//!
//! Threading: [`Values`] is atomics, read and written from any thread. A
//! [`Piece`] lives on the audio thread and never allocates after `new`.

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Kind {
    /// Continuous 0..1, shown as a percentage.
    Amount,
    /// A list of choices.
    Choice(&'static [&'static str]),
    /// Whole numbers in min..=max, with a unit.
    Whole(&'static str),
    /// Continuous min..=max, with a unit and decimals to show.
    Plain(&'static str, u8),
    /// A MIDI key, shown by name (60 is C3).
    Key,
    Switch,
}

/// One parameter. Its `id` is its index in the piece's list.
#[derive(Debug)]
pub struct Param {
    pub id: u32,
    pub name: &'static str,
    pub min: f64,
    pub max: f64,
    pub default: f64,
    pub kind: Kind,
}

impl Param {
    pub const fn amount(id: u32, name: &'static str, default: f64) -> Param {
        Param {
            id,
            name,
            min: 0.0,
            max: 1.0,
            default,
            kind: Kind::Amount,
        }
    }

    pub const fn switch(id: u32, name: &'static str, on: bool) -> Param {
        Param {
            id,
            name,
            min: 0.0,
            max: 1.0,
            default: if on { 1.0 } else { 0.0 },
            kind: Kind::Switch,
        }
    }

    pub const fn choice(
        id: u32,
        name: &'static str,
        choices: &'static [&'static str],
        default: usize,
    ) -> Param {
        Param {
            id,
            name,
            min: 0.0,
            max: (choices.len() - 1) as f64,
            default: default as f64,
            kind: Kind::Choice(choices),
        }
    }

    pub const fn whole(
        id: u32,
        name: &'static str,
        unit: &'static str,
        min: f64,
        max: f64,
        default: f64,
    ) -> Param {
        Param {
            id,
            name,
            min,
            max,
            default,
            kind: Kind::Whole(unit),
        }
    }

    pub const fn key(id: u32, name: &'static str, default: f64) -> Param {
        Param {
            id,
            name,
            min: 0.0,
            max: 127.0,
            default,
            kind: Kind::Key,
        }
    }

    pub const fn plain(
        id: u32,
        name: &'static str,
        unit: &'static str,
        decimals: u8,
        min: f64,
        max: f64,
        default: f64,
    ) -> Param {
        Param {
            id,
            name,
            min,
            max,
            default,
            kind: Kind::Plain(unit, decimals),
        }
    }

    pub fn stepped(&self) -> bool {
        matches!(
            self.kind,
            Kind::Choice(_) | Kind::Whole(_) | Kind::Key | Kind::Switch
        )
    }

    /// Steps between min and max (0 for a continuous parameter).
    pub fn steps(&self) -> i32 {
        if self.stepped() {
            (self.max - self.min).round() as i32
        } else {
            0
        }
    }

    pub fn clamp(&self, v: f64) -> f64 {
        let v = if v.is_finite() { v } else { self.default };
        let v = v.clamp(self.min, self.max);
        if self.stepped() {
            v.round()
        } else {
            v
        }
    }

    pub fn to_norm(&self, plain: f64) -> f64 {
        if self.max > self.min {
            ((self.clamp(plain) - self.min) / (self.max - self.min)).clamp(0.0, 1.0)
        } else {
            0.0
        }
    }

    pub fn from_norm(&self, norm: f64) -> f64 {
        self.clamp(self.min + norm.clamp(0.0, 1.0) * (self.max - self.min))
    }

    pub fn unit(&self) -> &'static str {
        match self.kind {
            Kind::Amount => "%",
            Kind::Whole(u) | Kind::Plain(u, _) => u,
            _ => "",
        }
    }

    /// The value as a person reads it, without its unit.
    pub fn text(&self, plain: f64) -> String {
        let v = self.clamp(plain);
        match self.kind {
            Kind::Amount => format!("{:.0}", v * 100.0),
            Kind::Choice(names) => names[(v as usize).min(names.len() - 1)].to_string(),
            Kind::Whole(_) => {
                if self.min < 0.0 && v > 0.0 {
                    format!("+{v:.0}")
                } else {
                    format!("{v:.0}")
                }
            }
            Kind::Plain(_, d) => {
                if self.min < 0.0 && v > 0.0 {
                    format!("+{v:.*}", d as usize)
                } else {
                    format!("{v:.*}", d as usize)
                }
            }
            Kind::Key => key_name(v as u8),
            Kind::Switch => if v >= 0.5 { "On" } else { "Off" }.to_string(),
        }
    }

    /// The value with its unit, for an editor.
    pub fn display(&self, plain: f64) -> String {
        let (t, u) = (self.text(plain), self.unit());
        match u {
            "" => t,
            "%" => format!("{t}%"),
            _ => format!("{t} {u}"),
        }
    }

    /// Read what a person typed.
    pub fn parse(&self, text: &str) -> Option<f64> {
        let t = text.trim();
        match self.kind {
            Kind::Choice(names) => names
                .iter()
                .position(|n| n.eq_ignore_ascii_case(t))
                .map(|i| i as f64)
                .or_else(|| t.parse::<f64>().ok().map(|v| self.clamp(v))),
            Kind::Key => key_number(t).or_else(|| t.parse::<f64>().ok().map(|v| self.clamp(v))),
            Kind::Switch => match t.to_ascii_lowercase().as_str() {
                "on" | "1" | "yes" | "true" => Some(1.0),
                "off" | "0" | "no" | "false" => Some(0.0),
                _ => None,
            },
            _ => {
                let number: String = t
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '+' | ','))
                    .map(|c| if c == ',' { '.' } else { c })
                    .collect();
                let v: f64 = number.parse().ok()?;
                Some(self.clamp(if self.kind == Kind::Amount {
                    v / 100.0
                } else {
                    v
                }))
            }
        }
    }
}

const KEY_NAMES: [&str; 12] = [
    "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

/// A MIDI key by name; middle C (60) is C3.
pub fn key_name(key: u8) -> String {
    format!("{}{}", KEY_NAMES[key as usize % 12], key as i32 / 12 - 2)
}

fn key_number(text: &str) -> Option<f64> {
    let t = text.trim().to_ascii_uppercase();
    let split = t.find(|c: char| c == '-' || c.is_ascii_digit())?;
    let note = KEY_NAMES.iter().position(|n| *n == &t[..split])?;
    let octave: i32 = t[split..].parse().ok()?;
    let key = (octave + 2) * 12 + note as i32;
    (0..=127).contains(&key).then_some(key as f64)
}

/// The parameter values of one plugin instance.
pub struct Values {
    params: &'static [Param],
    vals: Box<[AtomicU64]>,
    generation: AtomicU64,
}

impl Values {
    pub fn new(params: &'static [Param]) -> Values {
        debug_assert!(params.iter().enumerate().all(|(i, p)| p.id as usize == i));
        Values {
            params,
            vals: params
                .iter()
                .map(|p| AtomicU64::new(p.default.to_bits()))
                .collect(),
            generation: AtomicU64::new(0),
        }
    }

    pub fn params(&self) -> &'static [Param] {
        self.params
    }

    pub fn param(&self, id: u32) -> Option<&'static Param> {
        self.params.get(id as usize)
    }

    pub fn get(&self, id: u32) -> f64 {
        self.vals
            .get(id as usize)
            .map_or(0.0, |v| f64::from_bits(v.load(Ordering::Relaxed)))
    }

    pub fn getf(&self, id: u32) -> f32 {
        self.get(id) as f32
    }

    pub fn on(&self, id: u32) -> bool {
        self.get(id) >= 0.5
    }

    pub fn index(&self, id: u32) -> usize {
        self.get(id).max(0.0) as usize
    }

    pub fn norm(&self, id: u32) -> f64 {
        self.param(id).map_or(0.0, |p| p.to_norm(self.get(id)))
    }

    /// Set a plain value. Returns whether it changed.
    pub fn set(&self, id: u32, value: f64) -> bool {
        let (Some(p), Some(slot)) = (self.param(id), self.vals.get(id as usize)) else {
            return false;
        };
        let v = p.clamp(value).to_bits();
        let changed = slot.swap(v, Ordering::Relaxed) != v;
        if changed {
            self.generation.fetch_add(1, Ordering::Relaxed);
        }
        changed
    }

    pub fn set_norm(&self, id: u32, norm: f64) -> bool {
        match self.param(id) {
            Some(p) => self.set(id, p.from_norm(norm)),
            None => false,
        }
    }

    /// Bumped on every change, so an editor can tell when to redraw.
    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::Relaxed)
    }

    pub fn bump(&self) {
        self.generation.fetch_add(1, Ordering::Relaxed);
    }

    /// One `name=value` line per parameter. Names, not ids, so a saved
    /// state survives parameters being added or reordered.
    pub fn save(&self, out: &mut String) {
        for p in self.params {
            out.push_str(&format!("{}={}\n", key(p.name), self.get(p.id)));
        }
    }

    /// Read one line written by [`Values::save`]. Unknown names are fine.
    pub fn load_line(&self, line: &str) -> bool {
        let Some((name, value)) = line.split_once('=') else {
            return false;
        };
        let (Some(p), Ok(v)) = (
            self.params.iter().find(|p| key(p.name) == name.trim()),
            value.trim().parse::<f64>(),
        ) else {
            return false;
        };
        self.set(p.id, v);
        true
    }
}

fn key(name: &str) -> String {
    name.to_ascii_lowercase().replace(' ', "-")
}

/// A level an editor shows, written by the audio thread.
#[derive(Default)]
pub struct Meter(AtomicU32);

impl Meter {
    /// Keep the loudest sample of a block, falling slowly between blocks.
    pub fn feed(&self, l: &[f32], r: &[f32]) {
        let peak = l
            .iter()
            .chain(r)
            .fold(0.0f32, |m, v| m.max(v.abs()))
            .min(4.0);
        let old = f32::from_bits(self.0.load(Ordering::Relaxed));
        let fall = 0.92f32.powf((l.len() as f32 / 480.0).max(0.05));
        self.0
            .store(peak.max(old * fall).to_bits(), Ordering::Relaxed);
    }

    pub fn get(&self) -> f32 {
        f32::from_bits(self.0.load(Ordering::Relaxed))
    }
}

/// What a wrapper hands a piece between stretches of audio.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Note {
    On { key: u8, vel: f32 },
    Off { key: u8 },
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transport {
    pub playing: bool,
    pub bpm: f64,
}

impl Default for Transport {
    fn default() -> Self {
        Transport {
            playing: false,
            bpm: 120.0,
        }
    }
}

/// A stretch of audio to make. An effect reads `in_l`/`in_r` (never the
/// same memory as the outputs); an instrument gets them empty.
pub struct Block<'a> {
    pub in_l: &'a [f32],
    pub in_r: &'a [f32],
    pub out_l: &'a mut [f32],
    pub out_r: &'a mut [f32],
    pub transport: Transport,
}

/// What a piece is to a host.
pub struct Info {
    pub name: &'static str,
    /// Class id words (never change them: hosts store them in projects).
    pub cid: [u32; 4],
    /// An instrument takes notes and no audio; an effect takes audio.
    pub instrument: bool,
    /// VST3 sub-categories, e.g. `"Fx|Pitch Shift"`.
    pub categories: &'static str,
}

/// State shared between the host's threads and the editor.
pub trait State: Default + Send + Sync + 'static {
    fn values(&self) -> &Values;
    /// Everything a project file must keep.
    fn save(&self) -> Vec<u8>;
    fn load(&self, bytes: &[u8]) -> bool;
    /// Output level for the editor.
    fn meter(&self) -> Option<&Meter> {
        None
    }
}

/// An audio engine a plugin wrapper can run.
pub trait Piece: Sized + Send + 'static {
    type Shared: State;
    const INFO: Info;

    fn params() -> &'static [Param];
    fn new(sample_rate: f32, max_block: usize, shared: &Self::Shared) -> Self;
    /// Silence everything (the host stopped processing).
    fn reset(&mut self);
    /// Delay the piece adds, in samples, for the host to compensate.
    fn latency(_sample_rate: f32) -> u32 {
        0
    }
    /// Samples that still sound after the input stops (`u32::MAX`: forever).
    fn tail(_sample_rate: f32) -> u32 {
        0
    }
    fn note(&mut self, _shared: &Self::Shared, _note: Note) {}
    /// Fill the block's outputs. Parameter values are read from `shared`.
    fn process(&mut self, shared: &Self::Shared, block: &mut Block);
}

/// How an editor tells the host about a knob being turned.
pub trait Edits {
    fn begin(&self, id: u32);
    /// `norm` is the new value, 0..1.
    fn perform(&self, id: u32, norm: f64);
    fn end(&self, id: u32);
    /// Something that is not a parameter changed (the project is unsaved).
    fn dirty(&self) {}
}

/// An editor with no host behind it (tests, snapshots).
pub struct NoEdits;
impl Edits for NoEdits {
    fn begin(&self, _id: u32) {}
    fn perform(&self, _id: u32, _norm: f64) {}
    fn end(&self, _id: u32) {}
}

/// The shared state of a piece that is only parameters and a meter.
pub struct Simple {
    tag: &'static str,
    pub values: Values,
    pub meter: Meter,
}

impl Simple {
    /// `tag` names the piece in the saved state.
    pub fn new(tag: &'static str, params: &'static [Param]) -> Simple {
        Simple {
            tag,
            values: Values::new(params),
            meter: Meter::default(),
        }
    }

    pub fn save(&self) -> Vec<u8> {
        let mut text = format!("{} 1\n", self.tag);
        self.values.save(&mut text);
        text.into_bytes()
    }

    pub fn load(&self, bytes: &[u8]) -> bool {
        let Ok(text) = std::str::from_utf8(bytes) else {
            return false;
        };
        let mut lines = text.lines();
        if lines.next().and_then(|l| l.split(' ').next()) != Some(self.tag) {
            return false;
        }
        for line in lines {
            self.values.load_line(line);
        }
        true
    }
}

/// Declare a piece's `Shared` as parameters and a meter.
#[macro_export]
macro_rules! simple_state {
    ($tag:literal, $params:expr) => {
        pub struct Shared(pub $crate::plug::Simple);

        impl Default for Shared {
            fn default() -> Self {
                Shared($crate::plug::Simple::new($tag, &$params))
            }
        }

        impl $crate::plug::State for Shared {
            fn values(&self) -> &$crate::plug::Values {
                &self.0.values
            }
            fn save(&self) -> Vec<u8> {
                self.0.save()
            }
            fn load(&self, bytes: &[u8]) -> bool {
                self.0.load(bytes)
            }
            fn meter(&self) -> Option<&$crate::plug::Meter> {
                Some(&self.0.meter)
            }
        }
    };
}

/// Run a piece over whole buffers, away from any host: tests and the
/// command-line tools.
pub fn render<P: Piece>(
    piece: &mut P,
    shared: &P::Shared,
    input: Option<(&[f32], &[f32])>,
    out_l: &mut [f32],
    out_r: &mut [f32],
    block: usize,
) {
    let frames = out_l.len().min(out_r.len());
    let mut at = 0;
    while at < frames {
        let n = block.min(frames - at);
        let (il, ir): (&[f32], &[f32]) = match input {
            Some((l, r)) => (&l[at..at + n], &r[at..at + n]),
            None => (&[], &[]),
        };
        piece.process(
            shared,
            &mut Block {
                in_l: il,
                in_r: ir,
                out_l: &mut out_l[at..at + n],
                out_r: &mut out_r[at..at + n],
                transport: Transport::default(),
            },
        );
        at += n;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    static PARAMS: [Param; 4] = [
        Param::amount(0, "Mix", 0.5),
        Param::whole(1, "Pitch", "st", -24.0, 24.0, 0.0),
        Param::choice(2, "Mode", &["Clean", "Grain"], 0),
        Param::plain(3, "Fine tune", "ct", 0, -100.0, 100.0, 0.0),
    ];

    #[test]
    fn text_round_trips() {
        assert_eq!(PARAMS[0].display(0.5), "50%");
        assert_eq!(PARAMS[0].parse("25 %"), Some(0.25));
        assert_eq!(PARAMS[1].display(7.0), "+7 st");
        assert_eq!(PARAMS[1].parse("-12 st"), Some(-12.0));
        assert_eq!(PARAMS[2].display(1.0), "Grain");
        assert_eq!(PARAMS[2].parse("grain"), Some(1.0));
        assert_eq!(PARAMS[1].from_norm(PARAMS[1].to_norm(5.0)), 5.0);
        let root = Param::key(0, "Root", 60.0);
        assert_eq!(root.display(60.0), "C3");
        assert_eq!(root.display(0.0), "C-2");
        assert_eq!(root.parse("f#1"), Some(42.0));
        assert_eq!(root.parse("61"), Some(61.0));
    }

    #[test]
    fn values_save_by_name() {
        let v = Values::new(&PARAMS);
        v.set(1, 7.4);
        assert_eq!(v.get(1), 7.0);
        v.set(3, -33.0);
        let mut text = String::new();
        v.save(&mut text);
        let w = Values::new(&PARAMS);
        for line in text.lines() {
            assert!(w.load_line(line), "{line}");
        }
        assert_eq!(w.get(1), 7.0);
        assert_eq!(w.get(3), -33.0);
        assert!(!w.load_line("gone=1"));
    }
}
