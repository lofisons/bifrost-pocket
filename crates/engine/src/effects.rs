//! The effects a track or the master runs, in order, after its sound: pitch
//! shift, tape echo and lo-fi (the vendored `loki`, `draupnir`, `sindri`),
//! and the mix chain *mix it* writes (the mixing engine's per-track `Strip`:
//! trim, cuts, four bands, de-esser, compressor, drive, chorus, width).
//!
//! The model is `Effect` (a kind, on or bypassed, its values in the unit's
//! own units); the audio side is `EffectChain`, built on the control thread
//! and handed to the engine, then changed in place with no allocation.

use lazy_core::plug::{Block, Param, Piece, State, Transport};
use serde::{Deserialize, Serialize};

use crate::mix_chain as mix;

/// A chain holds at most this many effects: the three a person may add, and
/// the mix chain *mix it* puts first (it does not count against the three).
pub const MAX_EFFECTS: usize = 4;
/// How many of a chain's effects a person may add (the mix chain aside).
pub const ADDED_EFFECTS: usize = 3;
/// Values an effect keeps (the most any kind has: the mix chain's).
pub const EFFECT_VALUES: usize = 24;
/// Values the three first kinds kept in a file: written as before.
const OLD_VALUES: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EffectKind {
    PitchShift,
    TapeEcho,
    LoFi,
    MixChain,
}

impl EffectKind {
    pub const ALL: [EffectKind; 4] = [EffectKind::PitchShift, EffectKind::TapeEcho, EffectKind::LoFi, EffectKind::MixChain];

    pub fn id(self) -> &'static str {
        match self {
            EffectKind::PitchShift => "pitch_shift",
            EffectKind::TapeEcho => "tape_echo",
            EffectKind::LoFi => "lo_fi",
            EffectKind::MixChain => "mix_chain",
        }
    }

    /// Whether a person adds it from the menu (the mix chain is the mix's).
    pub fn added(self) -> bool {
        self != EffectKind::MixChain
    }

    pub fn from_id(id: &str) -> Option<EffectKind> {
        EffectKind::ALL.into_iter().find(|k| k.id() == id)
    }

    /// The unit's parameters, in the order of an effect's values.
    pub fn params(self) -> &'static [Param] {
        match self {
            EffectKind::PitchShift => &loki::PARAMS,
            EffectKind::TapeEcho => &draupnir::PARAMS,
            EffectKind::LoFi => &sindri::PARAMS,
            EffectKind::MixChain => &mix::PARAMS,
        }
    }

    /// What the interface needs to draw the effect's knobs: each value's
    /// name, range, starting value, unit and choices.
    pub fn describe(self) -> serde_json::Value {
        use lazy_core::plug::Kind;
        let params: Vec<_> = self
            .params()
            .iter()
            .map(|p| {
                let (kind, unit, choices): (&str, &str, &[&str]) = match p.kind {
                    Kind::Amount => ("amount", "", &[]),
                    Kind::Choice(c) => ("choice", "", c),
                    Kind::Whole(u) => ("whole", u, &[]),
                    Kind::Plain(u, _) => ("plain", u, &[]),
                    Kind::Key => ("whole", "", &[]),
                    Kind::Switch => ("switch", "", &[]),
                };
                serde_json::json!({
                    "name": p.name.to_lowercase(),
                    "min": p.min,
                    "max": p.max,
                    "default": p.default,
                    "kind": kind,
                    "unit": unit,
                    "choices": choices.iter().map(|c| c.to_lowercase()).collect::<Vec<_>>(),
                })
            })
            .collect();
        serde_json::json!({ "id": self.id(), "params": params, "latency": self.latency(48000.0) > 0 })
    }

    /// The value that lets the sound through untouched (bypass); the mix
    /// chain has none and fades to dry by itself.
    fn mix(self) -> Option<u32> {
        match self {
            EffectKind::PitchShift => Some(loki::MIX),
            EffectKind::TapeEcho => Some(draupnir::MIX),
            EffectKind::LoFi => Some(sindri::MIX),
            EffectKind::MixChain => None,
        }
    }

    /// The delay the effect adds, in samples (the other tracks wait for it).
    pub fn latency(self, sr: f32) -> u32 {
        match self {
            EffectKind::PitchShift => loki::Loki::latency(sr),
            _ => 0,
        }
    }
}

/// One effect of a chain: what it is, whether it is heard, and its values.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Effect {
    pub kind: EffectKind,
    pub on: bool,
    pub values: [f32; EFFECT_VALUES],
}

fn yes() -> bool {
    true
}

/// An effect as a file has it: the three first kinds with eight values (as
/// they always were), the mix chain with its own; a shorter list (an older
/// file) is filled from the kind's starting values.
#[derive(Serialize, Deserialize)]
struct EffectFile {
    kind: EffectKind,
    #[serde(default = "yes")]
    on: bool,
    values: Vec<f32>,
}

impl Serialize for Effect {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let n = self.kind.params().len().max(OLD_VALUES).min(EFFECT_VALUES);
        EffectFile { kind: self.kind, on: self.on, values: self.values[..n].to_vec() }.serialize(s)
    }
}

impl<'de> Deserialize<'de> for Effect {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Effect, D::Error> {
        let f = EffectFile::deserialize(d)?;
        let mut e = Effect::new(f.kind);
        e.on = f.on;
        for (i, v) in f.values.iter().take(EFFECT_VALUES).enumerate() {
            e.values[i] = *v;
        }
        Ok(e)
    }
}

impl Effect {
    /// A new effect with its unit's own starting values.
    pub fn new(kind: EffectKind) -> Effect {
        let mut values = [0.0; EFFECT_VALUES];
        for (i, p) in kind.params().iter().enumerate() {
            values[i] = p.default as f32;
        }
        Effect { kind, on: true, values }
    }

    /// Set a value by its index, kept within the parameter's range. False
    /// when the effect has no such value.
    pub fn set(&mut self, index: usize, value: f32) -> bool {
        let Some(p) = self.kind.params().get(index) else {
            return false;
        };
        let v = (value as f64).clamp(p.min, p.max);
        self.values[index] = v as f32;
        true
    }

    /// Values out of range (an edited file) brought back in.
    pub fn clamped(mut self) -> Effect {
        let params = self.kind.params();
        for i in 0..EFFECT_VALUES {
            self.values[i] = match params.get(i) {
                Some(p) => (self.values[i] as f64).clamp(p.min, p.max) as f32,
                None => 0.0,
            };
        }
        self
    }
}

enum Unit {
    Pitch(loki::Loki, loki::Shared),
    Echo(draupnir::Draupnir, draupnir::Shared),
    Lofi(sindri::Sindri, sindri::Shared),
    Mix(Box<mix::MixUnit>),
}

impl Unit {
    fn values(&self) -> Option<&lazy_core::plug::Values> {
        match self {
            Unit::Pitch(_, s) => Some(s.values()),
            Unit::Echo(_, s) => Some(s.values()),
            Unit::Lofi(_, s) => Some(s.values()),
            Unit::Mix(_) => None,
        }
    }

    fn process(&mut self, block: &mut Block) {
        match self {
            Unit::Pitch(u, s) => u.process(s, block),
            Unit::Echo(u, s) => u.process(s, block),
            Unit::Lofi(u, s) => u.process(s, block),
            Unit::Mix(u) => u.process(block),
        }
    }
}

/// An effect on the audio side.
pub struct EffectUnit {
    kind: EffectKind,
    unit: Unit,
    in_l: Vec<f32>,
    in_r: Vec<f32>,
}

impl EffectUnit {
    /// Built on the control thread: it allocates its buffers here.
    pub fn new(effect: &Effect, sr: f32, max_block: usize, bpm: f32) -> EffectUnit {
        // the values first: each unit starts from them, not from its own
        fn shared<S: State + Default>(effect: &Effect) -> S {
            let s = S::default();
            for (i, p) in effect.kind.params().iter().enumerate() {
                s.values().set(p.id, effect.values[i] as f64);
            }
            s
        }
        let unit = match effect.kind {
            EffectKind::PitchShift => {
                let s: loki::Shared = shared(effect);
                Unit::Pitch(loki::Loki::new(sr, max_block, &s), s)
            }
            EffectKind::TapeEcho => {
                let s: draupnir::Shared = shared(effect);
                Unit::Echo(draupnir::Draupnir::new(sr, max_block, &s), s)
            }
            EffectKind::LoFi => {
                let s: sindri::Shared = shared(effect);
                Unit::Lofi(sindri::Sindri::new(sr, max_block, &s), s)
            }
            EffectKind::MixChain => Unit::Mix(Box::new(mix::MixUnit::new(effect, sr))),
        };
        let mut u = EffectUnit {
            kind: effect.kind,
            unit,
            in_l: vec![0.0; max_block],
            in_r: vec![0.0; max_block],
        };
        u.set(effect);
        if let Unit::Echo(d, s) = &mut u.unit {
            d.settle(s, bpm as f64);
        }
        u
    }

    pub fn kind(&self) -> EffectKind {
        self.kind
    }

    /// The echo's tape at its speed for `bpm` at once (no glide at the start).
    pub fn settle(&mut self, bpm: f32) {
        if let Unit::Echo(d, s) = &mut self.unit {
            d.settle(s, bpm as f64);
        }
    }

    /// New values (and on or bypassed): no allocation. The unit eases into
    /// them; a bypassed effect has its mix at nothing, so it fades out and
    /// keeps its timing (pitch shift still delays the sound by its window).
    pub fn set(&mut self, effect: &Effect) {
        if let Unit::Mix(m) = &mut self.unit {
            m.set(effect);
            return;
        }
        let Some(v) = self.unit.values() else { return };
        for (i, p) in self.kind.params().iter().enumerate() {
            v.set(p.id, effect.values[i] as f64);
        }
        if let (false, Some(mix)) = (effect.on, self.kind.mix()) {
            v.set(mix, 0.0);
        }
    }

    /// How much a mix chain's compressor holds back right now, in dB (0 or
    /// below; 0 for the other kinds).
    pub fn reduction_db(&self) -> f32 {
        match &self.unit {
            Unit::Mix(m) => m.reduction_db(),
            _ => 0.0,
        }
    }

    /// A mix chain held off while comparing (the other kinds stay as they are).
    pub fn hold_mix(&mut self, held: bool) {
        if let Unit::Mix(m) = &mut self.unit {
            m.hold(held);
        }
    }

    /// The lo-fi unit without its own limiter (the master's comes after).
    pub fn without_limiter(mut self) -> EffectUnit {
        if let Unit::Lofi(s, _) = &mut self.unit {
            s.limit = false;
        }
        self
    }

    /// Process `l` and `r` in place (at most `max_block` frames).
    pub fn process(&mut self, l: &mut [f32], r: &mut [f32], transport: Transport) {
        let n = l.len().min(self.in_l.len());
        self.in_l[..n].copy_from_slice(&l[..n]);
        self.in_r[..n].copy_from_slice(&r[..n]);
        let mut block = Block {
            in_l: &self.in_l[..n],
            in_r: &self.in_r[..n],
            out_l: &mut l[..n],
            out_r: &mut r[..n],
            transport,
        };
        self.unit.process(&mut block);
    }
}

/// Whose effects: a track's (by position) or the master's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FxTarget {
    Track(usize),
    Master,
}

/// A track's or the master's effects, in order.
#[derive(Default)]
pub struct EffectChain {
    pub units: [Option<Box<EffectUnit>>; MAX_EFFECTS],
}

impl EffectChain {
    /// Built on the control thread.
    pub fn new(effects: &[Effect], sr: f32, max_block: usize, bpm: f32) -> EffectChain {
        let mut chain = EffectChain::default();
        for (i, e) in effects.iter().take(MAX_EFFECTS).enumerate() {
            chain.units[i] = Some(Box::new(EffectUnit::new(e, sr, max_block, bpm)));
        }
        chain
    }

    pub fn settle(&mut self, bpm: f32) {
        for u in self.units.iter_mut().flatten() {
            u.settle(bpm);
        }
    }

    pub fn len(&self) -> usize {
        self.units.iter().take_while(|u| u.is_some()).count()
    }

    /// Insert at `index` (the rest move along); the unit comes back when
    /// the chain is full.
    pub fn insert(&mut self, index: usize, unit: Box<EffectUnit>) -> Option<Box<EffectUnit>> {
        let len = self.len();
        if len >= MAX_EFFECTS {
            return Some(unit);
        }
        let index = index.min(len);
        self.units[index..=len].rotate_right(1);
        self.units[index] = Some(unit);
        None
    }

    /// Take out the one at `index` (the rest move up).
    pub fn remove(&mut self, index: usize) -> Option<Box<EffectUnit>> {
        let len = self.len();
        if index >= len {
            return None;
        }
        let u = self.units[index].take();
        self.units[index..len].rotate_left(1);
        u
    }

    pub fn shift(&mut self, from: usize, to: usize) {
        let len = self.len();
        if from >= len || to >= len || from == to {
            return;
        }
        if from < to {
            self.units[from..=to].rotate_left(1);
        } else {
            self.units[to..=from].rotate_right(1);
        }
    }

    pub fn get_mut(&mut self, index: usize) -> Option<&mut EffectUnit> {
        self.units.get_mut(index).and_then(|u| u.as_deref_mut())
    }

    pub fn is_empty(&self) -> bool {
        self.units.iter().all(|u| u.is_none())
    }

    /// The most any mix chain in it holds back right now, in dB (0 or below).
    pub fn reduction_db(&self) -> f32 {
        self.units.iter().flatten().map(|u| u.reduction_db()).fold(0.0, f32::min)
    }

    /// Every mix chain in it held off (compare), or let be.
    pub fn hold_mix(&mut self, held: bool) {
        for u in self.units.iter_mut().flatten() {
            u.hold_mix(held);
        }
    }

    /// The delay the chain adds, in samples.
    pub fn latency(&self, sr: f32) -> u32 {
        self.units.iter().flatten().map(|u| u.kind.latency(sr)).sum()
    }

    pub fn process(&mut self, l: &mut [f32], r: &mut [f32], transport: Transport) {
        for u in self.units.iter_mut().flatten() {
            u.process(l, r, transport);
        }
    }
}

/// Keeps a track behind by as many samples as the slowest chain adds, so
/// that a track with pitch shift and one without stay in time.
pub struct Compensation {
    l: Vec<f32>,
    r: Vec<f32>,
    at: usize,
    pub delay: usize,
}

impl Compensation {
    pub fn new(max: usize) -> Compensation {
        let len = (max + 1).next_power_of_two();
        Compensation {
            l: vec![0.0; len],
            r: vec![0.0; len],
            at: 0,
            delay: 0,
        }
    }

    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        if self.delay == 0 {
            return;
        }
        let mask = self.l.len() - 1;
        let d = self.delay.min(mask);
        for i in 0..l.len() {
            self.l[self.at] = l[i];
            self.r[self.at] = r[i];
            let from = (self.at + self.l.len() - d) & mask;
            l[i] = self.l[from];
            r[i] = self.r[from];
            self.at = (self.at + 1) & mask;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_effect_has_its_units_starting_values() {
        let e = Effect::new(EffectKind::TapeEcho);
        assert_eq!(e.values[draupnir::TIME as usize], 380.0);
        assert_eq!(e.values[draupnir::FEEDBACK as usize], 0.45);
        let mut e = Effect::new(EffectKind::PitchShift);
        assert!(e.set(loki::PITCH as usize, 40.0));
        assert_eq!(e.values[loki::PITCH as usize], 24.0);
        assert!(!e.set(7, 1.0));
    }

    #[test]
    fn the_kinds_say_their_names() {
        for k in EffectKind::ALL {
            assert_eq!(EffectKind::from_id(k.id()), Some(k));
            assert!(k.params().len() <= EFFECT_VALUES);
        }
        let json = serde_json::to_string(&Effect::new(EffectKind::LoFi)).unwrap();
        assert!(json.contains("\"lo_fi\""), "{json}");
    }

    #[test]
    fn a_file_keeps_eight_values_for_the_first_kinds_and_reads_older_ones() {
        let echo = Effect::new(EffectKind::TapeEcho);
        let v: serde_json::Value = serde_json::to_value(echo).unwrap();
        assert_eq!(v["values"].as_array().unwrap().len(), 8, "{v}");
        let back: Effect = serde_json::from_value(v).unwrap();
        assert_eq!(back, echo);
        let mix = Effect::new(EffectKind::MixChain);
        let v = serde_json::to_value(mix).unwrap();
        assert_eq!(v["values"].as_array().unwrap().len(), 24);
        // an older file: the values it has, the rest from the kind's starting values
        let old: Effect = serde_json::from_str(r#"{"kind":"mix_chain","values":[3.0]}"#).unwrap();
        assert_eq!(old.values[0], 3.0);
        assert_eq!(old.values[mix::LOW_HZ as usize], 100.0);
        assert!(old.on);
    }

    #[test]
    fn a_bypassed_effect_lets_the_sound_through() {
        let mut e = Effect::new(EffectKind::LoFi);
        e.on = false;
        let mut u = EffectUnit::new(&e, 48000.0, 256, 120.0);
        let mut last = (0.0, 0.0);
        for _ in 0..40 {
            let (mut l, mut r) = ([0.25f32; 256], [0.25f32; 256]);
            u.process(&mut l, &mut r, Transport::default());
            last = (l[255], r[255]);
        }
        assert!((last.0 - 0.25).abs() < 1e-4 && (last.1 - 0.25).abs() < 1e-4, "{last:?}");
    }

    #[test]
    fn a_chain_inserts_moves_and_removes_in_place() {
        let unit = |k| Box::new(EffectUnit::new(&Effect::new(k), 48000.0, 16, 120.0));
        let mut c = EffectChain::default();
        assert!(c.insert(0, unit(EffectKind::LoFi)).is_none());
        assert!(c.insert(0, unit(EffectKind::TapeEcho)).is_none());
        assert!(c.insert(5, unit(EffectKind::PitchShift)).is_none());
        let kinds = |c: &EffectChain| c.units.iter().flatten().map(|u| u.kind()).collect::<Vec<_>>();
        assert_eq!(kinds(&c), [EffectKind::TapeEcho, EffectKind::LoFi, EffectKind::PitchShift]);
        assert!(c.insert(3, unit(EffectKind::MixChain)).is_none(), "the mix chain makes four");
        assert!(c.insert(0, unit(EffectKind::LoFi)).is_some(), "four at most");
        assert_eq!(c.remove(3).map(|u| u.kind()), Some(EffectKind::MixChain));
        c.shift(0, 2);
        assert_eq!(kinds(&c), [EffectKind::LoFi, EffectKind::PitchShift, EffectKind::TapeEcho]);
        c.shift(2, 0);
        assert_eq!(kinds(&c), [EffectKind::TapeEcho, EffectKind::LoFi, EffectKind::PitchShift]);
        assert_eq!(c.remove(1).map(|u| u.kind()), Some(EffectKind::LoFi));
        assert_eq!(kinds(&c), [EffectKind::TapeEcho, EffectKind::PitchShift]);
        assert_eq!(c.latency(48000.0), 2048);
    }

    #[test]
    fn compensation_delays_by_what_it_is_asked() {
        let mut c = Compensation::new(4096);
        c.delay = 3;
        let (mut l, mut r) = ([0.0f32; 8], [0.0f32; 8]);
        l[0] = 1.0;
        r[1] = 1.0;
        c.process(&mut l, &mut r);
        assert_eq!(l[3], 1.0);
        assert_eq!(r[4], 1.0);
    }
}
