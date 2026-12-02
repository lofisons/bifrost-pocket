//! Local-only tuning engine. A4 is 440 Hz unless the player calibrates it; MIDI numbers include
//! the octave.
use std::f64::consts::TAU;

pub const TUNINGS: &str = include_str!("../tunings.tsv");
pub const CAPTURE_SIZE: usize = 4096;

#[derive(Clone, Debug)]
pub struct Preset {
    pub id: &'static str,
    /// The name in English, the first language of the interface.
    pub label: &'static str,
    /// The name in Spanish.
    pub label_es: &'static str,
    pub notes: Vec<u8>,
}

pub fn presets() -> Vec<Preset> {
    TUNINGS
        .lines()
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(|line| {
            let mut fields = line.split('\t');
            Preset {
                id: fields.next().expect("preset id"),
                label: fields.next().expect("preset label"),
                label_es: fields.next().expect("preset label in Spanish"),
                notes: fields
                    .next()
                    .expect("preset notes")
                    .split_whitespace()
                    .map(|note| note.parse().expect("MIDI note"))
                    .collect(),
            }
        })
        .collect()
}

/// The standard reference, and the range a player may calibrate to (baroque 415 is a
/// transposition, not a calibration, so it stays out).
pub const A4: f64 = 440.0;
pub const A4_RANGE: (f64, f64) = (430.0, 450.0);

pub fn frequency(midi: u8) -> f64 {
    frequency_at(midi, A4)
}

/// The note's frequency with A4 at `a4` Hz.
pub fn frequency_at(midi: u8, a4: f64) -> f64 {
    a4 * 2.0_f64.powf((f64::from(midi) - 69.0) / 12.0)
}

pub fn note_name(midi: u8) -> String {
    const NAMES: [&str; 12] = [
        "C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B",
    ];
    format!(
        "{}{}",
        NAMES[usize::from(midi % 12)],
        i16::from(midi / 12) - 1
    )
}

pub fn cents(hz: f64, target: f64) -> Option<f64> {
    if hz.is_finite() && target.is_finite() && hz > 0.0 && target > 0.0 {
        Some(1200.0 * (hz / target).log2())
    } else {
        None
    }
}

/// Phase-continuous reference with soft attack/release, no samples or codecs.
pub struct Tone {
    phase: f64,
    amplitude: f64,
    sample_rate: f64,
    smoothing: f64,
}

impl Tone {
    pub fn new(sample_rate: u32) -> Self {
        let sample_rate = f64::from(sample_rate.max(8000));
        Self {
            phase: 0.0,
            amplitude: 0.0,
            sample_rate,
            smoothing: 1.0 - (-1.0 / (0.012 * sample_rate)).exp(),
        }
    }

    pub fn sample(&mut self, hz: f64, volume: f64, playing: bool) -> f32 {
        let valid = hz.is_finite() && (20.0..=1000.0).contains(&hz) && volume.is_finite();
        let target = if playing && valid {
            volume.clamp(0.0, 1.0) * 0.2
        } else {
            0.0
        };
        self.amplitude += (target - self.amplitude) * self.smoothing;
        // Keep the oscillator running during the release ramp, including stop.
        if valid {
            self.phase = (self.phase + hz / self.sample_rate).fract();
        }
        let p = self.phase * TAU;
        ((p.sin() + 0.15 * (2.0 * p).sin() + 0.05 * (3.0 * p).sin()) * self.amplitude) as f32
    }
}

/// YIN on a ~11–12 kHz mono window. Returns no reading for silence or noise.
/// A fixed comparison window avoids the long-lag bias of shrinking windows.
pub fn detect_pitch(samples: &[f32], sample_rate: f64) -> Option<f64> {
    if !sample_rate.is_finite()
        || !(8000.0..=16000.0).contains(&sample_rate)
        || samples.len() < 2048
    {
        return None;
    }
    if samples.iter().any(|v| !v.is_finite()) {
        return None;
    }
    let max_tau = ((sample_rate / 27.0).ceil() as usize).min(samples.len() / 2 - 1);
    let mut difference = vec![0.0; max_tau + 1];
    yin(samples, sample_rate, &mut difference)
}

/// YIN over `samples` with a difference buffer the caller owns (at least
/// `sample_rate / 27 + 1` long): what `Tuner` runs, without allocating.
fn yin(samples: &[f32], sample_rate: f64, difference: &mut [f64]) -> Option<f64> {
    let rms =
        (samples.iter().map(|v| f64::from(*v).powi(2)).sum::<f64>() / samples.len() as f64).sqrt();
    if rms < 0.008 {
        return None;
    }
    let min_tau = (sample_rate / 550.0).floor() as usize;
    let max_tau = ((sample_rate / 27.0).ceil() as usize)
        .min(samples.len() / 2 - 1)
        .min(difference.len() - 1);
    let window = samples.len() / 2;
    let mut running = 0.0;
    for tau in 1..=max_tau {
        let sum = (0..window)
            .map(|i| {
                let delta = f64::from(samples[i]) - f64::from(samples[i + tau]);
                delta * delta
            })
            .sum::<f64>();
        running += sum;
        difference[tau] = if running > 0.0 {
            sum * tau as f64 / running
        } else {
            1.0
        };
    }
    let mut tau = min_tau;
    while tau < max_tau {
        if difference[tau] < 0.15 {
            while tau + 1 < max_tau && difference[tau + 1] < difference[tau] {
                tau += 1;
            }
            let left = difference[tau - 1];
            let mid = difference[tau];
            let right = difference[tau + 1];
            let denominator = left - 2.0 * mid + right;
            let offset = if denominator.abs() > 1e-12 {
                (0.5 * (left - right) / denominator).clamp(-1.0, 1.0)
            } else {
                0.0
            };
            let hz = sample_rate / (tau as f64 + offset);
            return (27.0..=550.0).contains(&hz).then_some(hz);
        }
        tau += 1;
    }
    None
}

/// The tunings, read from the table once.
pub fn tunings() -> &'static [Preset] {
    static ONCE: std::sync::OnceLock<Vec<Preset>> = std::sync::OnceLock::new();
    ONCE.get_or_init(presets)
}

/// The rate the detector listens at: the input is averaged down to it.
const LISTEN_HZ: f64 = 12_000.0;

/// A tuner on a live input: `push` takes the input as it comes (any rate,
/// any block size) and `reading` answers the pitch of the last 4096 samples
/// at about 12 kHz. Nothing is allocated after `new`, so both can run on the
/// audio path.
pub struct Tuner {
    factor: usize,
    acc: f32,
    acc_n: usize,
    ring: Vec<f32>,
    at: usize,
    filled: usize,
    window: Vec<f32>,
    difference: Vec<f64>,
    rate: f64,
}

impl Tuner {
    pub fn new(sample_rate: f64) -> Tuner {
        let factor = (sample_rate / LISTEN_HZ).round().max(1.0) as usize;
        let rate = sample_rate / factor as f64;
        Tuner {
            factor,
            acc: 0.0,
            acc_n: 0,
            ring: vec![0.0; CAPTURE_SIZE],
            at: 0,
            filled: 0,
            window: vec![0.0; CAPTURE_SIZE],
            difference: vec![0.0; (rate / 27.0).ceil() as usize + 2],
            rate,
        }
    }

    /// The input, mono.
    pub fn push(&mut self, input: &[f32]) {
        for &x in input {
            self.acc += if x.is_finite() { x } else { 0.0 };
            self.acc_n += 1;
            if self.acc_n == self.factor {
                self.ring[self.at] = self.acc / self.factor as f32;
                self.at = (self.at + 1) % CAPTURE_SIZE;
                self.filled = (self.filled + 1).min(CAPTURE_SIZE);
                self.acc = 0.0;
                self.acc_n = 0;
            }
        }
    }

    /// The pitch heard now, in Hz, or none for silence, noise or too little input.
    pub fn reading(&mut self) -> Option<f64> {
        if self.filled < CAPTURE_SIZE || !(8000.0..=16000.0).contains(&self.rate) {
            return None;
        }
        let (a, b) = self.ring.split_at(self.at);
        self.window[..b.len()].copy_from_slice(b);
        self.window[b.len()..].copy_from_slice(a);
        yin(&self.window, self.rate, &mut self.difference)
    }

    pub fn clear(&mut self) {
        self.filled = 0;
        self.acc = 0.0;
        self.acc_n = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_live_tuner_reads_every_string_of_every_tuning_within_two_cents() {
        for sr in [44_100.0, 48_000.0] {
            for preset in tunings() {
                for &midi in &preset.notes {
                    let want = frequency(midi);
                    let mut t = Tuner::new(sr);
                    let mut phase = 0.0f64;
                    let mut block = [0.0f32; 256];
                    for _ in 0..(sr as usize / 2 / 256) {
                        for x in block.iter_mut() {
                            phase = (phase + want / sr).fract();
                            let p = phase * TAU;
                            *x = (0.5 * (p.sin() + 0.3 * (2.0 * p).sin() + 0.1 * (3.0 * p).sin())) as f32;
                        }
                        t.push(&block);
                    }
                    let got = t.reading().unwrap_or_else(|| panic!("{} {midi}: no reading", preset.id));
                    let off = cents(got, want).unwrap();
                    assert!(off.abs() < 2.0, "{} string {midi} at {sr}: {off:.2} cents", preset.id);
                }
            }
        }
    }

    #[test]
    fn standard_tunings_include_octaves_and_reentrant_ukulele() {
        let all = presets();
        assert_eq!(all.len(), 13);
        assert_eq!(all[0].notes, [40, 45, 50, 55, 59, 64]);
        assert_eq!(all[1].notes, [35, 40, 45, 50, 55, 59, 64]);
        assert_eq!(all[8].notes, [67, 60, 64, 69]);
        assert_eq!(all[9].notes, [28, 33, 38, 43]);
        // drops: the thickest string a whole tone down, the rest a standard tuning
        let by = |id: &str| all.iter().find(|p| p.id == id).unwrap().notes.clone();
        assert_eq!(by("dropd"), [38, 45, 50, 55, 59, 64]);
        assert_eq!(by("dropc"), [36, 43, 48, 53, 57, 62]);
        assert_eq!(by("dropb"), [35, 42, 47, 52, 56, 61]);
        assert_eq!(by("dropa7"), [33, 40, 45, 50, 55, 59, 64]);
        assert_eq!(by("bassdropd"), [26, 33, 38, 43]);
        for p in all
            .iter()
            .filter(|p| p.id.starts_with("drop") || p.id == "bassdropd")
        {
            assert_eq!(
                p.notes[1] - p.notes[0],
                7,
                "{}: a fifth between the two thickest",
                p.id
            );
        }
        assert!((frequency(23) - 30.867706).abs() < 0.0001);
        assert_eq!(note_name(40), "E2");
        assert_eq!(note_name(67), "G4");
        assert_eq!(cents(440.0, 440.0), Some(0.0));
        assert!((frequency_at(69, 442.0) - 442.0).abs() < 1e-9);
        assert!((frequency_at(57, 432.0) - 216.0).abs() < 1e-9);
        assert!((cents(880.0, 440.0).unwrap() - 1200.0).abs() < 1e-9);
        assert_eq!(cents(f64::NAN, 440.0), None);
        assert_eq!(cents(0.0, 440.0), None);
    }

    #[test]
    fn detects_every_string_and_detuned_harmonic_signals() {
        for rate in [11025, 12000] {
            for midi in presets().iter().flat_map(|p| &p.notes) {
                for detune in [-37.0, 0.0, 29.0] {
                    let hz = frequency(*midi) * 2.0_f64.powf(detune / 1200.0);
                    let signal = (0..CAPTURE_SIZE)
                        .map(|i| {
                            let p = TAU * hz * i as f64 / f64::from(rate);
                            (0.2 * p.sin() + 0.12 * (2.0 * p).sin() + 0.05 * (3.0 * p).sin()) as f32
                        })
                        .collect::<Vec<_>>();
                    let actual = detect_pitch(&signal, f64::from(rate)).expect("pitched signal");
                    assert!(
                        cents(actual, hz).unwrap().abs() < 3.0,
                        "{midi} {detune} {rate}: {actual} vs {hz}"
                    );
                }
            }
        }
    }

    #[test]
    fn rejects_silence_invalid_input_and_noise() {
        assert_eq!(detect_pitch(&[0.0; CAPTURE_SIZE], 12000.0), None);
        assert_eq!(detect_pitch(&[f32::NAN; CAPTURE_SIZE], 12000.0), None);
        assert_eq!(detect_pitch(&[0.2; CAPTURE_SIZE], 0.0), None);
        let mut seed = 42u32;
        let noise = (0..CAPTURE_SIZE)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                (f64::from(seed) / f64::from(u32::MAX) - 0.5) as f32
            })
            .collect::<Vec<_>>();
        assert_eq!(detect_pitch(&noise, 12000.0), None);
    }

    #[test]
    fn oscillator_is_bounded_click_free_and_releases() {
        let mut tone = Tone::new(48000);
        let mut samples = Vec::new();
        for _ in 0..48000 {
            samples.push(tone.sample(440.0, 0.5, true));
        }
        assert!(samples[0].abs() < 0.001);
        assert!(samples.iter().all(|s| s.is_finite() && s.abs() <= 0.12));
        let crossings = samples
            .windows(2)
            .filter(|w| w[0] <= 0.0 && w[1] > 0.0)
            .count();
        assert!((439..=441).contains(&crossings));
        for _ in 0..48000 {
            tone.sample(440.0, 0.5, false);
        }
        assert!(tone.sample(440.0, 0.5, false).abs() < 1e-10);
        assert!(tone.sample(f64::NAN, f64::INFINITY, true).is_finite());
    }
}
