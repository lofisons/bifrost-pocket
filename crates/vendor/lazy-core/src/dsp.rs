//! Small, allocation-free DSP building blocks (ported from Yggdrasil's engine).

use std::f32::consts::PI;

/// Fast xorshift white noise in -1..1.
#[derive(Clone)]
pub struct Noise(u32);

impl Noise {
    pub fn new(seed: u32) -> Self {
        Noise(seed.max(1))
    }
    #[inline]
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> f32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        (x as f32 / u32::MAX as f32) * 2.0 - 1.0
    }
}

/// Topology-preserving-transform state variable filter (Zavalishin).
#[derive(Clone, Default)]
pub struct Svf {
    ic1: f32,
    ic2: f32,
    k: f32,
    a1: f32,
    a2: f32,
    a3: f32,
}

#[derive(Clone, Copy)]
pub struct SvfOut {
    pub low: f32,
    pub band: f32,
    pub high: f32,
}

impl Svf {
    pub fn set(&mut self, cutoff_hz: f32, q: f32, sample_rate: f32) {
        let fc = cutoff_hz.clamp(10.0, sample_rate * 0.49);
        let g = (PI * fc / sample_rate).tan();
        self.k = 1.0 / q.max(0.05);
        self.a1 = 1.0 / (1.0 + g * (g + self.k));
        self.a2 = g * self.a1;
        self.a3 = g * self.a2;
    }

    #[inline]
    pub fn process(&mut self, v0: f32) -> SvfOut {
        let v3 = v0 - self.ic2;
        let v1 = self.a1 * self.ic1 + self.a2 * v3;
        let v2 = self.ic2 + self.a2 * self.ic1 + self.a3 * v3;
        self.ic1 = 2.0 * v1 - self.ic1;
        self.ic2 = 2.0 * v2 - self.ic2;
        SvfOut {
            low: v2,
            band: v1,
            high: v0 - self.k * v1 - v2,
        }
    }

    pub fn reset(&mut self) {
        self.ic1 = 0.0;
        self.ic2 = 0.0;
    }
}

/// Per-sample multiplier of an exponential decay that falls by ~60 dB in
/// `time` seconds.
pub fn exp_coef(time: f32, sr: f32) -> f32 {
    (-6.9 / (time.max(0.0005) * sr)).exp()
}

/// One-shot exponential decay envelope.
#[derive(Clone, Default)]
pub struct Decay {
    pub value: f32,
    coef: f32,
}

impl Decay {
    pub fn trigger(&mut self, level: f32, time: f32, sr: f32) {
        self.value = level;
        self.coef = exp_coef(time, sr);
    }
    #[inline]
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> f32 {
        let v = self.value;
        self.value *= self.coef;
        v
    }
}

#[inline]
fn poly_blep(t: f32, dt: f32) -> f32 {
    if t < dt {
        let t = t / dt;
        t + t - t * t - 1.0
    } else if t > 1.0 - dt {
        let t = (t - 1.0) / dt;
        t * t + t + t + 1.0
    } else {
        0.0
    }
}

/// Band-limited saw / square / sine oscillator.
#[derive(Clone, Default)]
pub struct Osc {
    pub phase: f32,
}

impl Osc {
    #[inline]
    pub fn saw(&mut self, freq: f32, sr: f32) -> f32 {
        let dt = (freq / sr).min(0.5);
        let v = 2.0 * self.phase - 1.0 - poly_blep(self.phase, dt);
        self.advance(dt);
        v
    }
    #[inline]
    pub fn square(&mut self, freq: f32, sr: f32) -> f32 {
        let dt = (freq / sr).min(0.5);
        let mut v = if self.phase < 0.5 { 1.0 } else { -1.0 };
        v += poly_blep(self.phase, dt);
        v -= poly_blep((self.phase + 0.5) % 1.0, dt);
        self.advance(dt);
        v
    }
    #[inline]
    pub fn sine(&mut self, freq: f32, sr: f32) -> f32 {
        let v = (self.phase * 2.0 * PI).sin();
        self.advance(freq / sr);
        v
    }
    #[inline]
    fn advance(&mut self, dt: f32) {
        self.phase += dt;
        if self.phase >= 1.0 {
            self.phase -= self.phase.floor();
        }
    }
}

/// One-pole parameter smoother.
#[derive(Clone)]
pub struct Smoother {
    pub value: f32,
    coef: f32,
}

impl Smoother {
    pub fn new(value: f32, time: f32, sr: f32) -> Self {
        Smoother {
            value,
            coef: (-1.0 / (time * sr)).exp(),
        }
    }
    #[inline]
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self, target: f32) -> f32 {
        self.value = target + (self.value - target) * self.coef;
        self.value
    }
}

pub fn midi_to_hz(pitch: f32) -> f32 {
    440.0 * 2f32.powf((pitch - 69.0) / 12.0)
}

/// Frequency ratio of `semitones`.
#[inline]
pub fn semitones(semitones: f32) -> f32 {
    (semitones / 12.0).exp2()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noise_stays_in_range_and_is_repeatable() {
        let (mut a, mut b) = (Noise::new(7), Noise::new(7));
        for _ in 0..10_000 {
            let x = a.next();
            assert!((-1.0..=1.0).contains(&x));
            assert_eq!(x, b.next());
        }
    }

    #[test]
    fn decay_falls_60_db_in_its_time() {
        let mut d = Decay::default();
        d.trigger(1.0, 0.1, 1000.0);
        for _ in 0..100 {
            d.next();
        }
        assert!((d.value - 0.001).abs() < 0.0005, "{}", d.value);
    }

    #[test]
    fn lowpass_passes_dc_and_kills_nyquist() {
        let mut f = Svf::default();
        f.set(1000.0, 0.7, 48000.0);
        let mut y = 0.0;
        for _ in 0..4800 {
            y = f.process(1.0).low;
        }
        assert!((y - 1.0).abs() < 1e-3);
        f.reset();
        let mut peak = 0.0f32;
        for i in 0..4800 {
            let x = if i % 2 == 0 { 1.0 } else { -1.0 };
            let y = f.process(x).low;
            if i > 2400 {
                peak = peak.max(y.abs());
            }
        }
        assert!(peak < 0.01, "{peak}");
    }
}
