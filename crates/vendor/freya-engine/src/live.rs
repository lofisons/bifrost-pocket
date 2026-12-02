//! Freya on one signal as it arrives: a track in someone else's mixer, with
//! no file to measure beforehand. The preset of a genre and a role is the
//! same as in a session; what the helper would fit to the file (a working
//! level, where the compressor starts, how hard the master is pushed) is
//! learned here from the first seconds of sound, then held.
//!
//! Nothing in `process` allocates or locks.

use crate::analysis::KWeight;
use crate::auto::WORKING_LUFS;
use crate::dsp::{db_to_gain, gain_to_db, Echo, Limiter, Reverb};
use crate::mixer::{MasterChain, Strip};
use crate::model::{Chain, Genre, Master, Role};
use crate::presets;

/// What a person sets.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub genre: Genre,
    pub role: Role,
    /// 0 to 1: how much of the preset. 0 changes nothing.
    pub amount: f32,
    /// 0 to 1: how much of the preset's reverb and echo.
    pub space: f32,
    /// Pushes the sound harder into the chain, in dB, without making it louder
    /// (on a full mix: into the master, and louder).
    pub input_db: f32,
    pub output_db: f32,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { genre: Genre::Pop, role: Role::Vocal, amount: 1.0, space: 1.0, input_db: 0.0, output_db: 0.0 }
    }
}

/// The delay a role adds at a sample rate, in frames: the master's limiter
/// looks ahead; a track's chain does not.
pub fn latency(role: Role, sr: f32) -> usize {
    if role == Role::Mix {
        Limiter::new(sr).latency()
    } else {
        0
    }
}

/// How long a sound rings after it stops, in frames.
pub fn tail(genre: Genre, sr: f32) -> usize {
    let s = presets::space(genre);
    ((s.decay + 2.0) * sr) as usize
}

const BLOCKS: usize = 80; // 8 seconds of sound, in 100 ms steps
const PEAKS: usize = 160; // the same, in 50 ms windows
/// What is assumed of a sound before any of it was heard.
const GUESS: Heard = Heard { lufs: -18.0, body_db: -6.0, peak_db: -3.0 };

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Heard {
    pub lufs: f32,
    /// How high the loud moments usually reach.
    pub body_db: f32,
    pub peak_db: f32,
}

/// Listens to the first seconds of sound (silence does not count) and says
/// how loud it is, as the offline analysis would.
struct Learner {
    k: KWeight,
    step: usize,
    n: usize,
    acc: f64,
    steps: [f64; 4],
    filled: usize,
    blocks: [f32; BLOCKS],
    count: usize,
    win: usize,
    wn: usize,
    wpeak: f32,
    peaks: [f32; PEAKS],
    pcount: usize,
    peak: f32,
    fresh: usize,
}

impl Learner {
    fn new(sr: f32) -> Self {
        Learner { k: KWeight::new(sr), step: ((sr * 0.1) as usize).max(1), n: 0, acc: 0.0, steps: [0.0; 4], filled: 0, blocks: [0.0; BLOCKS], count: 0, win: ((sr * 0.05) as usize).max(1), wn: 0, wpeak: 0.0, peaks: [0.0; PEAKS], pcount: 0, peak: 0.0, fresh: 0 }
    }

    fn restart(&mut self) {
        self.n = 0;
        self.acc = 0.0;
        self.filled = 0;
        self.count = 0;
        self.wn = 0;
        self.wpeak = 0.0;
        self.pcount = 0;
        self.peak = 0.0;
        self.fresh = 0;
    }

    fn done(&self) -> bool {
        self.count == BLOCKS
    }

    /// Hear one frame. True when there is a better answer than before.
    #[inline]
    fn push(&mut self, l: f32, r: f32) -> bool {
        let a = l.abs().max(r.abs());
        self.wpeak = self.wpeak.max(a);
        self.wn += 1;
        if self.wn == self.win {
            if self.wpeak > 0.001 && self.pcount < PEAKS {
                self.peaks[self.pcount] = self.wpeak;
                self.pcount += 1;
                self.peak = self.peak.max(self.wpeak);
            }
            self.wn = 0;
            self.wpeak = 0.0;
        }
        let (kl, kr) = self.k.stereo(l, r);
        self.acc += (kl * kl + kr * kr) as f64;
        self.n += 1;
        if self.n < self.step {
            return false;
        }
        self.steps.rotate_left(1);
        self.steps[3] = self.acc / self.step as f64;
        self.acc = 0.0;
        self.n = 0;
        self.filled += 1;
        if self.filled < 4 {
            return false;
        }
        let ms = (self.steps.iter().sum::<f64>() / 4.0) as f32;
        // below -60 LUFS nothing is playing: the clock of learning stands still
        if ms < 1.2e-6 {
            return false;
        }
        self.blocks[self.count] = ms;
        self.count += 1;
        self.fresh += 1;
        if self.fresh >= 5 || self.count == 1 || self.done() {
            self.fresh = 0;
            return true;
        }
        false
    }

    fn heard(&self) -> Heard {
        let lufs = |ms: f32| -0.691 + 10.0 * ms.max(1e-12).log10();
        let blocks = &self.blocks[..self.count];
        let mean = blocks.iter().sum::<f32>() / blocks.len().max(1) as f32;
        let gate = lufs(mean) - 10.0;
        let (mut sum, mut n) = (0.0f32, 0);
        for b in blocks {
            if lufs(*b) > gate {
                sum += b;
                n += 1;
            }
        }
        let mut sorted = self.peaks;
        let peaks = &mut sorted[..self.pcount];
        peaks.sort_unstable_by(|a, b| a.total_cmp(b));
        let body = if peaks.is_empty() { self.peak.max(0.001) } else { peaks[((peaks.len() as f32 * 0.95) as usize).min(peaks.len() - 1)] };
        Heard { lufs: lufs(sum / n.max(1) as f32), body_db: gain_to_db(body), peak_db: gain_to_db(self.peak.max(body)) }
    }
}

/// A preset's chain at an amount: 0 does nothing, 1 is the preset.
fn scaled_chain(genre: Genre, role: Role, amount: f32) -> (Chain, f32) {
    let p = presets::role_preset(genre, role);
    let a = amount.clamp(0.0, 1.0);
    let mut c = p.chain;
    // a cut slides out of the way: down to nothing for the low one, up past hearing for the high one
    c.low_cut = if c.low_cut > 0.0 { 10.0 * (c.low_cut / 10.0).powf(a) } else { 0.0 };
    if c.low_cut < 15.0 {
        c.low_cut = 0.0;
    }
    c.high_cut = if c.high_cut > 0.0 { 20000.0 * (c.high_cut / 20000.0).powf(a) } else { 0.0 };
    if c.high_cut > 19000.0 {
        c.high_cut = 0.0;
    }
    for b in &mut c.eq {
        b.db *= a;
    }
    c.comp.ratio = 1.0 + (c.comp.ratio - 1.0) * a;
    c.deess *= a;
    c.drive *= a;
    c.chorus *= a;
    c.width = 1.0 + (c.width - 1.0) * a;
    // the sends follow the amount gently, so half a preset still has a room
    c.reverb *= a.sqrt();
    c.echo *= a.sqrt();
    // stepping back for the kick needs to hear the kick: not here
    c.duck = 0.0;
    (c, p.depth)
}

fn scaled_master(genre: Genre, amount: f32) -> Master {
    let a = amount.clamp(0.0, 1.0);
    let mut m = presets::master(genre);
    m.gain_db = 0.0;
    for b in &mut m.eq {
        b.db *= a;
    }
    m.comp.ratio = 1.0 + (m.comp.ratio - 1.0) * a;
    m.tape *= a;
    m.lofi *= a;
    m.width = 1.0 + (m.width - 1.0) * a;
    m.mono_below = if a >= 0.25 { m.mono_below } else { 0.0 };
    m
}

/// One signal through Freya.
pub struct Channel {
    sr: f32,
    settings: Settings,
    strip: Strip,
    reverb: Reverb,
    echo: Echo,
    master: MasterChain,
    learner: Learner,
    heard: Heard,
    learned: bool,
    /// The gain into the chain: where it is, and where it is going.
    gain: f32,
    gain_to: f32,
    gain_coef: f32,
    out_coef: f32,
    out: f32,
    out_to: f32,
    reverb_send: f32,
    echo_send: f32,
    dirty: bool,
    bypass: bool,
    /// The untouched sound, kept as long as the chain's delay, for bypass.
    dry: Vec<[f32; 2]>,
    dry_pos: usize,
}

impl Channel {
    pub fn new(sr: f32, settings: Settings) -> Self {
        let mut c = Channel {
            sr,
            settings,
            strip: Strip::new(sr),
            reverb: Reverb::new(sr),
            echo: Echo::new(sr),
            master: MasterChain::new(sr),
            learner: Learner::new(sr),
            heard: GUESS,
            learned: false,
            gain: 1.0,
            gain_to: 1.0,
            gain_coef: (-1.0 / (0.25 * sr)).exp(),
            // a knob turned by hand answers faster than a level that was learned
            out_coef: (-1.0 / (0.03 * sr)).exp(),
            out: 1.0,
            out_to: 1.0,
            reverb_send: 0.0,
            echo_send: 0.0,
            dirty: true,
            bypass: false,
            dry: vec![[0.0; 2]; latency(Role::Mix, sr).max(1)],
            dry_pos: 0,
        };
        c.fit();
        // the first sound should not fade in from somewhere else
        c.gain = c.gain_to;
        c.out = c.out_to;
        c
    }

    pub fn set(&mut self, settings: Settings) {
        if settings != self.settings {
            self.settings = settings;
            self.dirty = true;
        }
    }

    pub fn settings(&self) -> Settings {
        self.settings
    }

    pub fn set_bypass(&mut self, on: bool) {
        self.bypass = on;
    }

    /// Forget how loud the sound was and listen again.
    pub fn relearn(&mut self) {
        self.learner.restart();
        self.learned = false;
    }

    /// What was learned of the sound so far; none until some was heard.
    pub fn heard(&self) -> Option<Heard> {
        self.learned.then_some(self.heard)
    }

    /// Whether it is still listening.
    pub fn learning(&self) -> bool {
        !self.learner.done()
    }

    pub fn latency(&self) -> usize {
        latency(self.settings.role, self.sr)
    }

    /// The gain that is applied before the chain right now, in dB.
    pub fn gain_db(&self) -> f32 {
        gain_to_db(self.gain)
    }

    /// Fit the preset to what was heard, as the helper does to a file.
    fn fit(&mut self) {
        let s = self.settings;
        let h = self.heard;
        let a = s.amount.clamp(0.0, 1.0);
        let space = presets::space(s.genre);
        self.reverb.set(space.decay, space.damp, space.predelay_ms);
        self.echo.set(space.echo_ms, space.echo_feedback, space.echo_tone);
        if s.role == Role::Mix {
            let mut m = scaled_master(s.genre, a);
            // towards the genre's loudness; what that overshoots, the limiter holds
            let push = ((m.target_lufs - h.lufs) * a).clamp(-12.0, 24.0) + s.input_db;
            if m.comp.ratio > 1.0 {
                // the glue follows the average, not the peaks: set it against the loudness, as the helper does
                m.comp.thresh_db = (h.lufs + push - 2.0).clamp(-60.0, 0.0);
                m.comp.makeup_db = 0.0;
            }
            self.master.set(&m);
            self.gain_to = db_to_gain(push);
            self.out_to = db_to_gain(s.output_db);
            self.reverb_send = 0.0;
            self.echo_send = 0.0;
        } else {
            let (mut c, depth) = scaled_chain(s.genre, s.role, a);
            let trim = (WORKING_LUFS - h.lufs).min(-1.0 - h.peak_db).clamp(-40.0, 40.0);
            if c.comp.ratio > 1.0 {
                c.comp.thresh_db = (h.body_db + trim - depth).clamp(-60.0, 0.0);
                c.comp.makeup_db = depth * (1.0 - 1.0 / c.comp.ratio) * 0.4;
            }
            self.reverb_send = c.reverb * s.space.clamp(0.0, 1.0);
            self.echo_send = c.echo * s.space.clamp(0.0, 1.0);
            self.strip.set(0.0, &c);
            // the chain works at its own level and the sound leaves as loud as it came:
            // the mixer it sits in keeps its balance
            self.gain_to = db_to_gain(trim + s.input_db);
            self.out_to = db_to_gain(s.output_db);
        }
        self.dirty = false;
    }

    /// Process in place. Both sides must be the same length.
    pub fn process(&mut self, left: &mut [f32], right: &mut [f32]) {
        if self.dirty {
            self.fit();
        }
        let mix = self.settings.role == Role::Mix;
        let delay = if mix { self.dry.len() } else { 0 };
        let size = self.dry.len();
        for (lo, ro) in left.iter_mut().zip(right.iter_mut()) {
            let (l, r) = (*lo, *ro);
            if !self.learner.done() && self.learner.push(l, r) {
                self.heard = self.learner.heard();
                self.learned = true;
                self.fit();
            }
            self.gain = self.gain_to + (self.gain - self.gain_to) * self.gain_coef;
            self.out = self.out_to + (self.out - self.out_to) * self.out_coef;
            let (wl, wr) = if mix {
                let (a, b) = self.master.process(l * self.gain, r * self.gain);
                (a * self.out, b * self.out)
            } else {
                let (a, b) = self.strip.process(l * self.gain, r * self.gain);
                // back to the level it came at (the very gain that was put in is taken out),
                // then its share of the room
                let back = self.out / self.gain;
                let (a, b) = (a * back, b * back);
                let (mut a2, mut b2) = (a, b);
                if self.reverb_send > 0.0 {
                    let (x, y) = self.reverb.stereo(a * self.reverb_send, b * self.reverb_send);
                    a2 += x;
                    b2 += y;
                }
                if self.echo_send > 0.0 {
                    let (x, y) = self.echo.stereo(a * self.echo_send, b * self.echo_send);
                    a2 += x;
                    b2 += y;
                }
                (a2, b2)
            };
            // the untouched sound, as late as the chain is
            let old = self.dry[self.dry_pos];
            self.dry[self.dry_pos] = [l, r];
            self.dry_pos = (self.dry_pos + 1) % size;
            if self.bypass {
                (*lo, *ro) = if delay > 0 { (old[0], old[1]) } else { (l, r) };
            } else {
                (*lo, *ro) = (wl, wr);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: f32 = 48000.0;

    /// Something like a voice: harmonics in phrases, with a little noise.
    fn sound(seconds: f32, level: f32) -> (Vec<f32>, Vec<f32>) {
        let n = (seconds * SR) as usize;
        let mut seed = 7u32;
        let l: Vec<f32> = (0..n)
            .map(|i| {
                let t = i as f32 / SR;
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let noise = (seed >> 8) as f32 / (1 << 24) as f32 - 0.5;
                let x: f32 = (1..12).map(|h| (std::f32::consts::TAU * 180.0 * h as f32 * t).sin() / h as f32).sum();
                (x * 0.3 + noise * 0.05) * (0.6 + 0.4 * (t * 3.0).sin()) * level
            })
            .collect();
        let r = l.iter().map(|s| s * 0.9).collect();
        (l, r)
    }

    fn run(c: &mut Channel, l: &mut [f32], r: &mut [f32]) {
        for (a, b) in l.chunks_mut(256).zip(r.chunks_mut(256)) {
            c.process(a, b);
        }
    }

    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|s| s * s).sum::<f32>() / x.len() as f32).sqrt()
    }

    #[test]
    fn every_genre_and_role_stays_finite_and_bounded() {
        let (l0, r0) = sound(2.0, 0.5);
        let peak_in = l0.iter().fold(0.0f32, |a, s| a.max(s.abs()));
        for g in Genre::ALL {
            for role in Role::ALL {
                let mut c = Channel::new(SR, Settings { genre: *g, role: *role, ..Settings::default() });
                let (mut l, mut r) = (l0.clone(), r0.clone());
                run(&mut c, &mut l, &mut r);
                let peak = l.iter().chain(&r).fold(0.0f32, |a, s| {
                    assert!(s.is_finite(), "{g:?} {role:?}");
                    a.max(s.abs())
                });
                assert!(peak > 0.01 && peak < peak_in * 6.0, "{g:?} {role:?}: {peak}");
                if *role == Role::Mix {
                    assert!(peak <= db_to_gain(-1.0) + 1e-5, "{g:?}: {peak}");
                }
            }
        }
    }

    #[test]
    fn nothing_of_the_preset_changes_nothing() {
        for role in [Role::Vocal, Role::Kick, Role::Guitar, Role::Bass] {
            let mut c = Channel::new(SR, Settings { role, amount: 0.0, ..Settings::default() });
            let (l0, r0) = sound(3.0, 0.3);
            let (mut l, mut r) = (l0.clone(), r0.clone());
            run(&mut c, &mut l, &mut r);
            let worst = l.iter().zip(&l0).chain(r.iter().zip(&r0)).fold(0.0f32, |a, (p, q)| a.max((p - q).abs()));
            assert!(worst < 1e-4, "{role:?}: {worst}");
        }
        // and bypass is the sound itself, late by the chain's delay on a full mix
        let mut c = Channel::new(SR, Settings { role: Role::Mix, ..Settings::default() });
        c.set_bypass(true);
        let (l0, r0) = sound(1.0, 0.3);
        let (mut l, mut r) = (l0.clone(), r0);
        run(&mut c, &mut l, &mut r);
        let d = c.latency();
        assert!(d > 0);
        assert!((d..l.len()).all(|i| l[i] == l0[i - d]));
    }

    #[test]
    fn a_track_leaves_about_as_loud_as_it_came() {
        for level in [0.03, 0.3, 0.9] {
            let mut c = Channel::new(SR, Settings { role: Role::Guitar, space: 0.0, ..Settings::default() });
            let (l0, r0) = sound(10.0, level);
            let (mut l, mut r) = (l0.clone(), r0);
            run(&mut c, &mut l, &mut r);
            let from = (9.0 * SR) as usize;
            let change = gain_to_db(rms(&l[from..]) / rms(&l0[from..]));
            assert!(change.abs() < 4.0, "level {level}: {change} dB");
        }
    }

    #[test]
    fn learning_brings_quiet_and_loud_to_the_same_place() {
        let mut gains = Vec::new();
        let mut outs = Vec::new();
        for level in [0.1, 0.3, 0.8] {
            let mut c = Channel::new(SR, Settings { role: Role::Mix, genre: Genre::Pop, ..Settings::default() });
            assert!(c.heard().is_none());
            let (mut l, mut r) = sound(12.0, level);
            run(&mut c, &mut l, &mut r);
            assert!(!c.learning(), "eight seconds of sound is enough");
            let h = c.heard().unwrap();
            // the level into the chain lands on the working level whatever came in
            gains.push(h.lufs + c.gain_db());
            outs.push(gain_to_db(rms(&l[(10.0 * SR) as usize..])));
            // and then it holds: more sound does not move it
            let before = c.gain_db();
            let (mut l, mut r) = sound(3.0, level * 0.3);
            run(&mut c, &mut l, &mut r);
            assert!((c.gain_db() - before).abs() < 0.01);
            // until asked to listen again
            c.relearn();
            let (mut l, mut r) = sound(10.0, level * 3.0);
            run(&mut c, &mut l, &mut r);
            assert!(before - c.gain_db() > 5.0, "{} then {}", before, c.gain_db());
        }
        assert!((gains[0] - gains[2]).abs() < 1.0 && (gains[1] - gains[2]).abs() < 1.0, "{gains:?}");
        assert!((outs[0] - outs[2]).abs() < 2.0, "{outs:?}");
    }

    #[test]
    fn silence_teaches_nothing() {
        let mut c = Channel::new(SR, Settings::default());
        let (mut l, mut r) = (vec![0.0f32; 48000 * 3], vec![0.0f32; 48000 * 3]);
        run(&mut c, &mut l, &mut r);
        assert!(c.heard().is_none() && c.learning());
        assert!(l.iter().all(|s| s.abs() < 1e-6));
    }

    #[test]
    fn the_gain_moves_without_a_step() {
        // a loud sound after the guess of a quiet one: the gain glides to its place
        let mut c = Channel::new(SR, Settings { role: Role::Mix, ..Settings::default() });
        let (mut l, mut r) = sound(4.0, 0.9);
        let mut last = c.gain_db();
        for (a, b) in l.chunks_mut(64).zip(r.chunks_mut(64)) {
            c.process(a, b);
            assert!((c.gain_db() - last).abs() < 0.5, "a jump of {} dB", c.gain_db() - last);
            last = c.gain_db();
        }
    }
}
