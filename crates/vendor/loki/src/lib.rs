//! Loki: a pitch shifter. Two ways of changing shape:
//!
//! - **Smooth**: a phase vocoder that moves each peak of the spectrum, with
//!   the bins around it, to its new frequency (Laroche and Dolson, 1999).
//!   Chords and voices keep their tone; drums soften.
//! - **Grain**: two overlapping taps on a delay line, read faster or slower
//!   than they are written. Rough and rhythmic, the old harmonizer sound.
//!
//! Both come out the same number of samples late ([`Loki::latency`]), so the
//! host lines the track up whichever is chosen.

mod vocoder;

use lazy_core::dsp::Smoother;
use lazy_core::plug::{Block, Info, Param, Piece, State};

use vocoder::Vocoder;

pub const PITCH: u32 = 0;
pub const FINE: u32 = 1;
pub const MODE: u32 = 2;
pub const GRAIN: u32 = 3;
pub const FEEDBACK: u32 = 4;
pub const WIDTH: u32 = 5;
pub const MIX: u32 = 6;

pub const MODES: &[&str] = &["Smooth", "Grain"];

pub static PARAMS: [Param; 7] = [
    Param::whole(PITCH, "Pitch", "st", -24.0, 24.0, 0.0),
    Param::plain(FINE, "Fine", "ct", 0, -100.0, 100.0, 0.0),
    Param::choice(MODE, "Mode", MODES, 0),
    Param::plain(GRAIN, "Grain", "ms", 0, 10.0, 120.0, 45.0),
    Param::amount(FEEDBACK, "Feedback", 0.0),
    Param::amount(WIDTH, "Width", 0.0),
    Param::amount(MIX, "Mix", 1.0),
];

lazy_core::simple_state!("loki", PARAMS);

/// The most the two sides are tuned apart at full Width, in cents each way.
const WIDTH_CENTS: f32 = 14.0;

/// Window length of the vocoder, which is also the latency.
fn window(sample_rate: f32) -> usize {
    if sample_rate > 70_000.0 {
        4096
    } else {
        2048
    }
}

/// A delay line read by two crossfading taps.
struct Grains {
    buf: Vec<f32>,
    at: usize,
    phase: f32,
}

impl Grains {
    fn new(len: usize) -> Grains {
        Grains {
            buf: vec![0.0; len.next_power_of_two()],
            at: 0,
            phase: 0.0,
        }
    }

    fn clear(&mut self) {
        self.buf.fill(0.0);
        self.phase = 0.0;
    }

    fn read(&self, delay: f32) -> f32 {
        let mask = self.buf.len() - 1;
        let pos = self.at as f32 + self.buf.len() as f32 - delay;
        let i = pos as usize;
        let f = pos - i as f32;
        let a = self.buf[i & mask];
        let b = self.buf[(i + 1) & mask];
        a + (b - a) * f
    }

    /// Write `x`; read it back `ratio` times as fast, `base` samples late
    /// at least, in grains of `grain` samples.
    fn push(&mut self, x: f32, ratio: f32, grain: f32, base: f32) -> f32 {
        let mask = self.buf.len() - 1;
        self.buf[self.at] = x;
        self.phase += (ratio - 1.0) / grain;
        self.phase -= self.phase.floor();
        let tap = |phase: f32| {
            let w = (std::f32::consts::PI * phase).sin();
            self.read(base + (1.0 - phase) * grain) * w * w
        };
        let y = tap(self.phase) + tap((self.phase + 0.5).fract());
        self.at = (self.at + 1) & mask;
        y
    }
}

struct Side {
    vocoder: Vocoder,
    grains: Grains,
    dry: Vec<f32>,
    dry_at: usize,
    /// The last shifted sample, fed back in.
    last: f32,
    semis: Smoother,
}

pub struct Loki {
    sr: f32,
    n: usize,
    sides: [Side; 2],
    mix: Smoother,
    feedback: Smoother,
}

impl Loki {
    fn ratio(semitones: f32) -> f32 {
        (semitones / 12.0).exp2()
    }
}

impl Piece for Loki {
    type Shared = Shared;
    const INFO: Info = Info {
        name: "Loki",
        cid: [0x4C6F6B69, 0x5069_7463, 0x6853_6869, 0x66744C01],
        instrument: false,
        categories: "Fx|Pitch Shift",
    };

    fn params() -> &'static [Param] {
        &PARAMS
    }

    fn new(sample_rate: f32, _max_block: usize, _shared: &Shared) -> Loki {
        let n = window(sample_rate);
        let grain_max = (0.125 * sample_rate) as usize;
        let side = || Side {
            vocoder: Vocoder::new(n),
            grains: Grains::new(n + grain_max + 8),
            dry: vec![0.0; n],
            dry_at: 0,
            last: 0.0,
            semis: Smoother::new(0.0, 0.02, sample_rate),
        };
        Loki {
            sr: sample_rate,
            n,
            sides: [side(), side()],
            mix: Smoother::new(1.0, 0.02, sample_rate),
            feedback: Smoother::new(0.0, 0.02, sample_rate),
        }
    }

    fn reset(&mut self) {
        for s in &mut self.sides {
            s.vocoder.clear();
            s.grains.clear();
            s.dry.fill(0.0);
            s.last = 0.0;
        }
    }

    fn latency(sample_rate: f32) -> u32 {
        window(sample_rate) as u32
    }

    fn tail(sample_rate: f32) -> u32 {
        // the latency, and what feedback keeps going
        (sample_rate * 4.0) as u32
    }

    fn process(&mut self, shared: &Shared, block: &mut Block) {
        let v = shared.values();
        let semis = v.getf(PITCH) + v.getf(FINE) / 100.0;
        let spread = v.getf(WIDTH) * WIDTH_CENTS / 100.0;
        let smooth = v.index(MODE) == 0;
        let grain = (v.getf(GRAIN) * 0.001 * self.sr).max(16.0);
        let base = (self.n as f32 - grain * 0.5).max(0.0);
        let (mix_to, fb_to) = (v.getf(MIX), v.getf(FEEDBACK) * 0.85);
        let n = self.n;
        for i in 0..block.out_l.len() {
            let mix = self.mix.next(mix_to);
            let fb = self.feedback.next(fb_to);
            let ins = [block.in_l[i], block.in_r[i]];
            let mut outs = [0.0f32; 2];
            for (c, side) in self.sides.iter_mut().enumerate() {
                let target = semis + if c == 0 { spread } else { -spread };
                let ratio = Loki::ratio(side.semis.next(target));
                let x = ins[c] + fb * side.last.tanh();
                // both are fed, so changing Mode never plays stale sound
                let grains = side.grains.push(x, ratio, grain, base);
                let wet = if smooth {
                    side.vocoder.push(x, ratio)
                } else {
                    side.vocoder.idle(x);
                    grains
                };
                side.last = wet;
                let dry = side.dry[side.dry_at];
                side.dry[side.dry_at] = ins[c];
                side.dry_at = (side.dry_at + 1) % n;
                outs[c] = dry + (wet - dry) * mix;
            }
            block.out_l[i] = outs[0];
            block.out_r[i] = outs[1];
        }
        shared.0.meter.feed(block.out_l, block.out_r);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lazy_core::plug::render;

    const SR: f32 = 48000.0;

    fn sine(freq: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .map(|i| 0.5 * (std::f32::consts::TAU * freq * i as f32 / SR).sin())
            .collect()
    }

    /// Frequency by counting upward zero crossings, and the RMS level.
    fn measure(x: &[f32]) -> (f32, f32) {
        let ups = x.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count();
        let rms = (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt();
        (ups as f32 * SR / x.len() as f32, rms)
    }

    fn shift(freq: f32, set: &[(u32, f64)]) -> Vec<f32> {
        let shared = Shared::default();
        for &(id, v) in set {
            shared.values().set(id, v);
        }
        let mut loki = Loki::new(SR, 512, &shared);
        let x = sine(freq, SR as usize * 2);
        let (mut l, mut r) = (vec![0.0; x.len()], vec![0.0; x.len()]);
        render(&mut loki, &shared, Some((&x, &x)), &mut l, &mut r, 480);
        l
    }

    #[test]
    fn smooth_moves_a_tone_by_the_interval() {
        for (semis, freq) in [(7.0, 220.0), (-5.0, 440.0), (12.0, 330.0), (-12.0, 880.0)] {
            let y = shift(freq, &[(PITCH, semis)]);
            let (got, rms) = measure(&y[SR as usize / 2..]);
            let want = freq * Loki::ratio(semis as f32);
            assert!(
                (got / want - 1.0).abs() < 0.004,
                "{semis} st: {got} Hz, wanted {want}"
            );
            // a sine at 0.5 has an RMS of 0.354
            assert!((rms / 0.3536 - 1.0).abs() < 0.12, "{semis} st: rms {rms}");
        }
    }

    #[test]
    fn grain_moves_a_tone_by_the_interval() {
        for (semis, freq) in [(7.0, 220.0), (-12.0, 440.0)] {
            let y = shift(freq, &[(PITCH, semis), (MODE, 1.0)]);
            let (got, rms) = measure(&y[SR as usize / 2..]);
            let want = freq * Loki::ratio(semis as f32);
            assert!((got / want - 1.0).abs() < 0.03, "{semis}: {got} vs {want}");
            assert!(rms > 0.2 && rms < 0.45, "rms {rms}");
        }
    }

    #[test]
    fn no_shift_is_the_input_one_window_late() {
        for mode in [0.0, 1.0] {
            let y = shift(300.0, &[(MODE, mode)]);
            let x = sine(300.0, y.len());
            let late = Loki::latency(SR) as usize;
            // Grain reads with two taps half a grain apart, which only add
            // back to the input when nothing moves: the delay is the same
            let worst = (late + 24000..y.len())
                .map(|i| (y[i] - x[i - late]).abs())
                .fold(0.0f32, f32::max);
            assert!(worst < 2e-3, "mode {mode}: off by {worst}");
        }
    }

    #[test]
    fn dry_is_the_input_one_window_late() {
        let y = shift(300.0, &[(PITCH, 7.0), (MIX, 0.0)]);
        let x = sine(300.0, y.len());
        let late = Loki::latency(SR) as usize;
        assert!((late + 24000..y.len()).all(|i| (y[i] - x[i - late]).abs() < 1e-4));
    }

    #[test]
    fn feedback_stays_bounded() {
        let y = shift(200.0, &[(PITCH, 12.0), (FEEDBACK, 1.0)]);
        assert!(y.iter().all(|v| v.is_finite() && v.abs() < 8.0));
    }

    #[test]
    fn state_round_trips() {
        let a = Shared::default();
        a.values().set(PITCH, -7.0);
        a.values().set(MODE, 1.0);
        let b = Shared::default();
        assert!(b.load(&a.save()));
        assert_eq!(b.values().get(PITCH), -7.0);
        assert_eq!(b.values().get(MODE), 1.0);
        assert!(!b.load(b"draupnir 1\n"));
    }
}
