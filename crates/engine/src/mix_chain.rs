//! The mix chain: the mixing engine's per-track chain (`freya_engine::mixer::Strip`)
//! as an effect. *mix it* writes it on each track and on the master, and the
//! person changes it on its page like any other effect.
//!
//! Its values, in order (`PARAMS`): trim; low cut and high cut (0 is off);
//! four bands (a low shelf, two bells, and a high band that is a shelf or a
//! bell); de-esser; the compressor (threshold, ratio, attack, release,
//! makeup); drive; chorus; width. The values are the engine's own units, so
//! what the mix learned is written as it is.

use freya_engine::mixer::Strip;
use freya_engine::model::{Band, BandKind, Chain, Comp};
use lazy_core::plug::{Block, Kind, Param};

use crate::effects::Effect;

pub const TRIM: u32 = 0;
pub const LOW_CUT: u32 = 1;
pub const HIGH_CUT: u32 = 2;
pub const LOW_HZ: u32 = 3;
pub const LOW_DB: u32 = 4;
pub const MID1_HZ: u32 = 5;
pub const MID1_DB: u32 = 6;
pub const MID1_Q: u32 = 7;
pub const MID2_HZ: u32 = 8;
pub const MID2_DB: u32 = 9;
pub const MID2_Q: u32 = 10;
pub const HIGH_HZ: u32 = 11;
pub const HIGH_DB: u32 = 12;
pub const HIGH_Q: u32 = 13;
pub const HIGH_SHAPE: u32 = 14;
pub const DEESS: u32 = 15;
pub const THRESHOLD: u32 = 16;
pub const RATIO: u32 = 17;
pub const ATTACK: u32 = 18;
pub const RELEASE: u32 = 19;
pub const MAKEUP: u32 = 20;
pub const DRIVE: u32 = 21;
pub const CHORUS: u32 = 22;
pub const WIDTH: u32 = 23;

const fn plain(id: u32, name: &'static str, min: f64, max: f64, default: f64, unit: &'static str, decimals: u8) -> Param {
    Param { id, name, min, max, default, kind: Kind::Plain(unit, decimals) }
}

/// The band's frequency on a 20 Hz to 20 kHz ruler; its gain ±18 dB; its Q.
pub static PARAMS: [Param; 24] = [
    plain(TRIM, "trim", -40.0, 40.0, 0.0, "dB", 1),
    plain(LOW_CUT, "low cut", 0.0, 500.0, 0.0, "Hz", 0),
    plain(HIGH_CUT, "high cut", 0.0, 20000.0, 0.0, "Hz", 0),
    plain(LOW_HZ, "low", 20.0, 20000.0, 100.0, "Hz", 0),
    plain(LOW_DB, "low gain", -18.0, 18.0, 0.0, "dB", 1),
    plain(MID1_HZ, "low mid", 20.0, 20000.0, 400.0, "Hz", 0),
    plain(MID1_DB, "low mid gain", -18.0, 18.0, 0.0, "dB", 1),
    plain(MID1_Q, "low mid q", 0.1, 10.0, 1.0, "", 2),
    plain(MID2_HZ, "high mid", 20.0, 20000.0, 3000.0, "Hz", 0),
    plain(MID2_DB, "high mid gain", -18.0, 18.0, 0.0, "dB", 1),
    plain(MID2_Q, "high mid q", 0.1, 10.0, 1.0, "", 2),
    plain(HIGH_HZ, "high", 20.0, 20000.0, 8000.0, "Hz", 0),
    plain(HIGH_DB, "high gain", -18.0, 18.0, 0.0, "dB", 1),
    plain(HIGH_Q, "high q", 0.1, 10.0, 0.7, "", 2),
    Param { id: HIGH_SHAPE, name: "high shape", min: 0.0, max: 1.0, default: 0.0, kind: Kind::Choice(&["shelf", "bell"]) },
    Param::amount(DEESS, "de-ess", 0.0),
    plain(THRESHOLD, "threshold", -60.0, 0.0, 0.0, "dB", 1),
    plain(RATIO, "ratio", 1.0, 20.0, 1.0, ":1", 1),
    plain(ATTACK, "attack", 0.1, 200.0, 10.0, "ms", 1),
    plain(RELEASE, "release", 5.0, 2000.0, 100.0, "ms", 0),
    plain(MAKEUP, "makeup", 0.0, 24.0, 0.0, "dB", 1),
    Param::amount(DRIVE, "drive", 0.0),
    Param::amount(CHORUS, "chorus", 0.0),
    plain(WIDTH, "width", 0.0, 2.0, 1.0, "", 2),
];

/// The mixing engine's chain (and the trim before it) from a mix chain's values.
pub fn chain_of(v: &[f32]) -> (f32, Chain) {
    let g = |i: u32| v[i as usize];
    let high = if g(HIGH_SHAPE) >= 0.5 { Band::bell(g(HIGH_HZ), g(HIGH_DB), g(HIGH_Q)) } else { Band::high(g(HIGH_HZ), g(HIGH_DB)) };
    let chain = Chain {
        low_cut: g(LOW_CUT),
        high_cut: g(HIGH_CUT),
        eq: [Band::low(g(LOW_HZ), g(LOW_DB)), Band::bell(g(MID1_HZ), g(MID1_DB), g(MID1_Q)), Band::bell(g(MID2_HZ), g(MID2_DB), g(MID2_Q)), high],
        comp: Comp { thresh_db: g(THRESHOLD), ratio: g(RATIO), attack_ms: g(ATTACK), release_ms: g(RELEASE), makeup_db: g(MAKEUP) },
        deess: g(DEESS),
        drive: g(DRIVE),
        chorus: g(CHORUS),
        width: g(WIDTH),
        ..Chain::default()
    };
    (g(TRIM), chain)
}

/// A mix chain's values from the mixing engine's chain and a trim (its sends
/// and duck are the mix's to write elsewhere).
pub fn values_of(trim_db: f32, c: &Chain) -> [f32; 24] {
    let mut v = [0.0f32; 24];
    for p in PARAMS.iter() {
        v[p.id as usize] = p.default as f32;
    }
    let mut put = |i: u32, x: f32| {
        let p = &PARAMS[i as usize];
        v[i as usize] = (x as f64).clamp(p.min, p.max) as f32;
    };
    put(TRIM, trim_db);
    put(LOW_CUT, c.low_cut);
    put(HIGH_CUT, c.high_cut);
    put(LOW_HZ, c.eq[0].hz);
    put(LOW_DB, c.eq[0].db);
    put(MID1_HZ, c.eq[1].hz);
    put(MID1_DB, c.eq[1].db);
    put(MID1_Q, c.eq[1].q);
    put(MID2_HZ, c.eq[2].hz);
    put(MID2_DB, c.eq[2].db);
    put(MID2_Q, c.eq[2].q);
    put(HIGH_HZ, c.eq[3].hz);
    put(HIGH_DB, c.eq[3].db);
    put(HIGH_Q, c.eq[3].q);
    put(HIGH_SHAPE, if c.eq[3].kind == BandKind::Bell { 1.0 } else { 0.0 });
    put(DEESS, c.deess);
    put(THRESHOLD, c.comp.thresh_db);
    put(RATIO, c.comp.ratio);
    put(ATTACK, c.comp.attack_ms);
    put(RELEASE, c.comp.release_ms);
    put(MAKEUP, c.comp.makeup_db);
    put(DRIVE, c.drive);
    put(CHORUS, c.chorus);
    put(WIDTH, c.width);
    v
}

/// The chain on the audio side. Built on the control thread (the chorus
/// allocates its line there); set and run with no allocation. Bypassed, it
/// eases to the dry sound over a few milliseconds, so turning it off and on
/// (and comparing) does not click.
pub struct MixUnit {
    strip: Strip,
    on: bool,
    /// Held off while the song is compared with the untouched sound.
    held: bool,
    wet: f32,
    step: f32,
}

impl MixUnit {
    pub fn new(effect: &Effect, sr: f32) -> MixUnit {
        let mut u = MixUnit { strip: Strip::new(sr), on: effect.on, held: false, wet: if effect.on { 1.0 } else { 0.0 }, step: 1.0 / (0.02 * sr).max(1.0) };
        u.set(effect);
        u
    }

    pub fn set(&mut self, effect: &Effect) {
        let (trim, chain) = chain_of(&effect.values);
        self.strip.set(trim, &chain);
        self.on = effect.on;
    }

    /// Held off (compare) or let be: it eases there like a bypass.
    pub fn hold(&mut self, held: bool) {
        self.held = held;
    }

    pub fn reduction_db(&self) -> f32 {
        if self.wet <= 0.0 {
            0.0
        } else {
            self.strip.reduction_db().min(0.0)
        }
    }

    pub fn process(&mut self, block: &mut Block) {
        let n = block.out_l.len().min(block.in_l.len());
        let target = if self.on && !self.held { 1.0 } else { 0.0 };
        for i in 0..n {
            let (l, r) = (block.in_l[i], block.in_r[i]);
            if self.wet == target && target == 0.0 {
                block.out_l[i] = l;
                block.out_r[i] = r;
                continue;
            }
            let (wl, wr) = self.strip.process(l, r);
            if self.wet != target {
                self.wet = if self.wet < target { (self.wet + self.step).min(target) } else { (self.wet - self.step).max(target) };
            }
            block.out_l[i] = l + (wl - l) * self.wet;
            block.out_r[i] = r + (wr - r) * self.wet;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::effects::{EffectKind, EffectUnit};

    #[test]
    fn values_and_chain_go_both_ways() {
        let p = freya_engine::presets::role_preset(freya_engine::model::Genre::Metalcore, freya_engine::model::Role::Guitar);
        let v = values_of(-6.5, &p.chain);
        let (trim, c) = chain_of(&v);
        assert_eq!(trim, -6.5);
        assert_eq!(c.eq, p.chain.eq, "the high band of a metalcore guitar is a bell, and stays one");
        assert_eq!(c.comp, p.chain.comp);
        assert_eq!((c.low_cut, c.high_cut, c.width), (p.chain.low_cut, p.chain.high_cut, p.chain.width));
    }

    #[test]
    fn a_new_mix_chain_lets_the_sound_through() {
        let e = Effect::new(EffectKind::MixChain);
        let mut u = EffectUnit::new(&e, 48000.0, 256, 120.0);
        let (mut l, mut r) = ([0.25f32; 256], [-0.25f32; 256]);
        u.process(&mut l, &mut r, Default::default());
        assert!((l[200] - 0.25).abs() < 1e-4 && (r[200] + 0.25).abs() < 1e-4, "{} {}", l[200], r[200]);
    }

    #[test]
    fn its_compressor_says_how_much_it_holds_back_and_bypass_fades_to_dry() {
        let mut e = Effect::new(EffectKind::MixChain);
        e.values[THRESHOLD as usize] = -30.0;
        e.values[RATIO as usize] = 8.0;
        e.values[ATTACK as usize] = 1.0;
        let mut u = EffectUnit::new(&e, 48000.0, 256, 120.0);
        let mut out = 0.0;
        for _ in 0..40 {
            let (mut l, mut r) = ([0.5f32; 256], [0.5f32; 256]);
            u.process(&mut l, &mut r, Default::default());
            out = l[255];
        }
        assert!(u.reduction_db() < -10.0, "{}", u.reduction_db());
        assert!(out < 0.2, "{out}");
        e.on = false;
        u.set(&e);
        for _ in 0..40 {
            let (mut l, mut r) = ([0.5f32; 256], [0.5f32; 256]);
            u.process(&mut l, &mut r, Default::default());
            out = l[255];
        }
        assert!((out - 0.5).abs() < 1e-5, "{out}");
        assert_eq!(u.reduction_db(), 0.0);
    }
}
