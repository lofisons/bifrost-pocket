//! The lo-fi master bus (ported from Yggdrasil): tape wow & flutter, warmth,
//! vinyl, then volume and a gentle limiter / soft clipper.

use crate::dsp::{Noise, Smoother};

/// Master settings, each 0..1.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Lofi {
    pub tape: f32,
    pub warmth: f32,
    pub vinyl: f32,
    pub volume: f32,
}

impl Default for Lofi {
    fn default() -> Self {
        Lofi {
            tape: 0.25,
            warmth: 0.3,
            vinyl: 0.15,
            volume: 0.8,
        }
    }
}

impl Lofi {
    /// Clean: no colour, same volume.
    pub fn clean(volume: f32) -> Self {
        Lofi {
            tape: 0.0,
            warmth: 0.0,
            vinyl: 0.0,
            volume,
        }
    }
}

const TAPE_BUF: usize = 4096;

pub struct MasterBus {
    sr: f32,
    env: f32,
    release: f32,
    settings: Lofi,
    smooth: [Smoother; 4],
    tape_l: Vec<f32>,
    tape_r: Vec<f32>,
    tape_idx: usize,
    wow_phase: f32,
    flutter_phase: f32,
    lp_l: f32,
    lp_r: f32,
    noise: Noise,
    crackle: f32,
    hiss_lp: f32,
    /// The warmth's filter and drive for the warmth they were worked out
    /// for (worked out again only when it moves): a, drive, 1 / tanh(drive).
    warm: (f32, f32, f32, f32),
}

impl MasterBus {
    pub fn new(sr: f32, settings: Lofi) -> Self {
        let m = settings;
        MasterBus {
            sr,
            env: 0.0,
            release: (-1.0 / (0.15 * sr)).exp(),
            settings: m,
            smooth: [
                Smoother::new(m.volume, 0.03, sr),
                Smoother::new(m.vinyl, 0.03, sr),
                Smoother::new(m.tape, 0.03, sr),
                Smoother::new(m.warmth, 0.03, sr),
            ],
            tape_l: vec![0.0; TAPE_BUF],
            tape_r: vec![0.0; TAPE_BUF],
            tape_idx: 0,
            wow_phase: 0.0,
            flutter_phase: 0.0,
            lp_l: 0.0,
            lp_r: 0.0,
            noise: Noise::new(4242),
            crackle: 0.0,
            hiss_lp: 0.0,
            warm: (f32::NAN, 0.0, 1.0, 1.0),
        }
    }

    pub fn set(&mut self, settings: Lofi) {
        self.settings = settings;
    }

    pub fn settings(&self) -> Lofi {
        self.settings
    }

    pub fn process(&mut self, l: f32, r: f32) -> (f32, f32) {
        let volume = self.smooth[0].next(self.settings.volume);
        let (l, r) = self.colour(l, r);
        self.end(l, r, volume)
    }

    /// Only the colour (tape, warmth, vinyl): for a host that ends the bus
    /// in its own volume and limiter.
    pub fn colour(&mut self, l: f32, r: f32) -> (f32, f32) {
        let vinyl = self.smooth[1].next(self.settings.vinyl);
        let tape = self.smooth[2].next(self.settings.tape);
        let warmth = self.smooth[3].next(self.settings.warmth);
        let (mut l, mut r) = (l, r);

        // Tape: read a short delay line whose length drifts slowly (wow) and
        // quickly (flutter). Always written so turning it up is seamless.
        self.tape_l[self.tape_idx] = l;
        self.tape_r[self.tape_idx] = r;
        if tape > 0.001 {
            let two_pi = std::f32::consts::TAU;
            self.wow_phase = (self.wow_phase + 0.55 / self.sr) % 1.0;
            self.flutter_phase = (self.flutter_phase + 6.3 / self.sr) % 1.0;
            let ms = 6.0
                + tape
                    * (2.2 * (two_pi * self.wow_phase).sin()
                        + 0.25 * (two_pi * self.flutter_phase).sin());
            let d = (ms * 0.001 * self.sr).clamp(1.0, (TAPE_BUF - 2) as f32);
            let pos = self.tape_idx as f32 + TAPE_BUF as f32 - d;
            let i = pos as usize;
            let frac = pos - i as f32;
            let read = |buf: &[f32]| {
                let a = buf[i % TAPE_BUF];
                let b = buf[(i + 1) % TAPE_BUF];
                a + (b - a) * frac
            };
            let (tl, tr) = (read(&self.tape_l), read(&self.tape_r));
            l = l + (tl - l) * tape.min(1.0);
            r = r + (tr - r) * tape.min(1.0);
        }
        self.tape_idx = (self.tape_idx + 1) % TAPE_BUF;

        // Warmth: low-pass sweeping from ~18 kHz down to ~2.2 kHz plus soft drive.
        if warmth > 0.001 {
            if warmth.to_bits() != self.warm.0.to_bits() {
                let cutoff = 18000.0 * (2200.0f32 / 18000.0).powf(warmth);
                let g = 1.0 + warmth * 1.5;
                self.warm = (warmth, 1.0 - (-std::f32::consts::TAU * cutoff / self.sr).exp(), g, g.tanh());
            }
            let (_, a, g, norm) = self.warm;
            self.lp_l += a * (l - self.lp_l);
            self.lp_r += a * (r - self.lp_r);
            l = (self.lp_l * g).tanh() / norm;
            r = (self.lp_r * g).tanh() / norm;
        } else {
            self.lp_l = l;
            self.lp_r = r;
        }

        // Vinyl: random pops that decay fast, over band-limited hiss.
        if vinyl > 0.001 {
            let n = self.noise.next();
            if (n * 0.5 + 0.5) < vinyl * 0.0004 {
                self.crackle = self.noise.next() * (0.2 + 0.4 * vinyl);
            }
            let pop = self.crackle;
            self.crackle *= 0.86;
            self.hiss_lp += 0.15 * (self.noise.next() - self.hiss_lp);
            let hiss = self.hiss_lp * 0.012 * vinyl;
            l += pop + hiss;
            r += pop * 0.8 + hiss;
        }
        (l, r)
    }

    fn end(&mut self, l: f32, r: f32, volume: f32) -> (f32, f32) {
        let gain = volume * volume * 1.5;
        let (l, r) = (l * gain, r * gain);
        let peak = l.abs().max(r.abs());
        self.env = if peak > self.env {
            peak
        } else {
            peak + (self.env - peak) * self.release
        };
        let lim = if self.env > 0.9 { 0.9 / self.env } else { 1.0 };
        ((l * lim).tanh(), (r * lim).tanh())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_clips_even_when_driven_hard() {
        let mut m = MasterBus::new(48000.0, Lofi::default());
        for i in 0..48000 {
            let x = if i % 100 < 50 { 4.0 } else { -4.0 };
            let (l, r) = m.process(x, x);
            assert!(l.abs() < 1.0 && r.abs() < 1.0);
        }
    }

    #[test]
    fn clean_master_is_silent_on_silence() {
        let mut m = MasterBus::new(48000.0, Lofi::clean(0.8));
        for _ in 0..4800 {
            assert_eq!(m.process(0.0, 0.0), (0.0, 0.0));
        }
    }
}
