//! How loud the song is while it plays, measured on the master as ITU-R
//! BS.1770 says: integrated loudness (400 ms blocks every 100 ms, gated at
//! −70 LUFS and then 10 LU under what is left), short-term loudness (the last
//! three seconds) and the true peak (four times oversampled). The weighting is
//! the mixing engine's; the gating keeps a histogram of fixed size instead of
//! every block, so nothing is allocated on the audio path.

use freya_engine::analysis::KWeight;

/// Histogram bins: 0.1 LU each from −70 to +5 LUFS.
const BINS: usize = 750;
const FLOOR: f64 = -70.0;
const SHORT_STEPS: usize = 30;
/// Taps of each of the four phases of the oversampler.
const TAPS: usize = 12;

fn to_lufs(ms: f64) -> f64 {
    -0.691 + 10.0 * ms.max(1e-12).log10()
}

pub struct LiveLoudness {
    k: KWeight,
    step: usize,
    acc: f64,
    n: usize,
    steps: [f64; SHORT_STEPS],
    at: usize,
    filled: usize,
    /// For each bin: how many blocks, and their energy summed.
    count: Box<[u32; BINS]>,
    energy: Box<[f64; BINS]>,
    /// True peak: the last samples of each side and the oversampler's phases.
    hist: [[f32; TAPS]; 2],
    phases: [[f32; TAPS]; 4],
    true_peak: f32,
}

impl LiveLoudness {
    pub fn new(sr: f32) -> LiveLoudness {
        // a windowed sinc cut at the original Nyquist, split into four phases
        let mut phases = [[0.0f32; TAPS]; 4];
        let len = TAPS * 4;
        for (p, phase) in phases.iter_mut().enumerate() {
            for (t, tap) in phase.iter_mut().enumerate() {
                let i = t * 4 + p;
                let x = i as f64 - (len as f64 - 1.0) / 2.0;
                let sinc = if x.abs() < 1e-9 { 1.0 } else { (std::f64::consts::PI * x / 4.0).sin() / (std::f64::consts::PI * x / 4.0) };
                let w = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * (i as f64 + 0.5) / len as f64).cos();
                *tap = (sinc * w) as f32;
            }
        }
        LiveLoudness {
            k: KWeight::new(sr),
            step: (sr * 0.1) as usize,
            acc: 0.0,
            n: 0,
            steps: [0.0; SHORT_STEPS],
            at: 0,
            filled: 0,
            count: Box::new([0; BINS]),
            energy: Box::new([0.0; BINS]),
            hist: [[0.0; TAPS]; 2],
            phases,
            true_peak: 0.0,
        }
    }

    /// Start measuring again (the song starts playing).
    pub fn reset(&mut self) {
        self.acc = 0.0;
        self.n = 0;
        self.steps = [0.0; SHORT_STEPS];
        self.filled = 0;
        self.count.fill(0);
        self.energy.fill(0.0);
        self.true_peak = 0.0;
    }

    #[inline]
    pub fn push(&mut self, l: f32, r: f32) {
        for (side, x) in [l, r].into_iter().enumerate() {
            let h = &mut self.hist[side];
            h.copy_within(1.., 0);
            h[TAPS - 1] = x;
            for phase in &self.phases {
                let y: f32 = phase.iter().zip(h.iter()).map(|(a, b)| a * b).sum();
                self.true_peak = self.true_peak.max(y.abs());
            }
        }
        let (kl, kr) = self.k.stereo(l, r);
        self.acc += (kl * kl + kr * kr) as f64;
        self.n += 1;
        if self.n < self.step {
            return;
        }
        self.steps[self.at] = self.acc / self.step as f64;
        self.at = (self.at + 1) % SHORT_STEPS;
        self.acc = 0.0;
        self.n = 0;
        self.filled += 1;
        if self.filled >= 4 {
            // the last four steps are the newest 400 ms block
            let block: f64 = (1..=4).map(|k| self.steps[(self.at + SHORT_STEPS - k) % SHORT_STEPS]).sum::<f64>() / 4.0;
            let lufs = to_lufs(block);
            if lufs > FLOOR {
                let bin = (((lufs - FLOOR) * 10.0) as usize).min(BINS - 1);
                self.count[bin] += 1;
                self.energy[bin] += block;
            }
        }
    }

    /// Integrated loudness so far, in LUFS (−120 for silence).
    pub fn integrated(&self) -> f32 {
        let (mut n, mut e) = (0u64, 0.0f64);
        for b in 0..BINS {
            n += self.count[b] as u64;
            e += self.energy[b];
        }
        if n == 0 {
            return -120.0;
        }
        let gate = to_lufs(e / n as f64) - 10.0;
        let from = (((gate - FLOOR) * 10.0).ceil().max(0.0) as usize).min(BINS);
        let (mut n, mut e) = (0u64, 0.0f64);
        for b in from..BINS {
            n += self.count[b] as u64;
            e += self.energy[b];
        }
        if n == 0 {
            -120.0
        } else {
            to_lufs(e / n as f64) as f32
        }
    }

    /// The last three seconds, in LUFS.
    pub fn short_term(&self) -> f32 {
        let have = self.filled.min(SHORT_STEPS);
        if have < 4 {
            return -120.0;
        }
        let e: f64 = (1..=have).map(|k| self.steps[(self.at + SHORT_STEPS - k) % SHORT_STEPS]).sum::<f64>() / have as f64;
        to_lufs(e).max(-120.0) as f32
    }

    /// The highest true peak so far, in dBTP.
    pub fn true_peak_db(&self) -> f32 {
        if self.true_peak <= 0.0 {
            -120.0
        } else {
            20.0 * self.true_peak.log10()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(sr: f32, hz: f32, amp: f32, seconds: f32, both: bool) -> Vec<(f32, f32)> {
        (0..(sr * seconds) as usize)
            .map(|i| {
                let s = amp * (std::f32::consts::TAU * hz * i as f32 / sr).sin();
                (s, if both { s } else { 0.0 })
            })
            .collect()
    }

    fn measure(frames: &[(f32, f32)], sr: f32) -> LiveLoudness {
        let mut m = LiveLoudness::new(sr);
        for &(l, r) in frames {
            m.push(l, r);
        }
        m
    }

    #[test]
    fn the_standards_test_tones_read_within_a_tenth() {
        // BS.1770: a 997 Hz sine at full scale on one channel reads −3.01 LUFS;
        // on both, 0; 20 dB down, 20 lower; at 44.1 kHz as at 48
        for sr in [48_000.0, 44_100.0] {
            let one = measure(&tone(sr, 997.0, 1.0, 5.0, false), sr);
            assert!((one.integrated() + 3.01).abs() < 0.1, "{}", one.integrated());
            let both = measure(&tone(sr, 997.0, 1.0, 5.0, true), sr);
            assert!(both.integrated().abs() < 0.1, "{}", both.integrated());
            let quiet = measure(&tone(sr, 997.0, 0.1, 5.0, true), sr);
            assert!((quiet.integrated() + 20.0).abs() < 0.1, "{}", quiet.integrated());
            assert!((quiet.short_term() + 20.0).abs() < 0.1);
        }
    }

    #[test]
    fn the_gate_leaves_out_the_quiet_parts() {
        // −20 LUFS for 10 s and −40 for 10 s: the relative gate (−30) drops the quiet half
        let sr = 48_000.0;
        let mut x = tone(sr, 997.0, 0.1, 10.0, true);
        x.extend(tone(sr, 997.0, 0.01, 10.0, true));
        let m = measure(&x, sr);
        assert!((m.integrated() + 20.0).abs() < 0.2, "{}", m.integrated());
        assert!(m.short_term() < -35.0);
    }

    #[test]
    fn the_true_peak_finds_what_falls_between_samples() {
        // a sine at a quarter of the rate, phased so no sample lands on its top
        let sr = 48_000.0;
        let x: Vec<(f32, f32)> = (0..48_000).map(|i| {
            let s = (std::f32::consts::TAU * 12_000.0 * i as f32 / sr + std::f32::consts::FRAC_PI_4).sin();
            (s, s)
        }).collect();
        let sample_peak = x.iter().fold(0.0f32, |a, f| a.max(f.0.abs()));
        let m = measure(&x, sr);
        assert!(20.0 * sample_peak.log10() < -2.9);
        assert!(m.true_peak_db() > -0.5, "{}", m.true_peak_db());
    }
}
