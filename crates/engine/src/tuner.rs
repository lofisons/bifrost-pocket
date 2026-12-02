//! The tuner on the audio path: the microphone goes in, a reading comes out
//! about thirty times a second, and the reference tone of the string in hand
//! is added to what is heard. Detection and the tunings are the vendored
//! tuner's (`heimdall`); nothing here allocates once it is made.

use heimdall::{frequency_at, tunings, Tone, Tuner};

/// What the person chose.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TunerSettings {
    pub on: bool,
    /// Index into the tunings table.
    pub instrument: usize,
    /// The string chosen (0 = the thickest), or none for auto.
    pub string: Option<usize>,
    /// A4 in Hz, 430 to 450.
    pub a4: f32,
    pub tone: bool,
    /// 0..1
    pub tone_level: f32,
}

impl Default for TunerSettings {
    fn default() -> Self {
        TunerSettings { on: false, instrument: 0, string: None, a4: 440.0, tone: false, tone_level: 0.35 }
    }
}

/// What it hears.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Reading {
    /// Hz, 0 when nothing is heard.
    pub hz: f32,
    /// The nearest note (MIDI).
    pub note: u8,
    /// How far off the string in hand (or the nearest note when the string is auto and none is near), in cents.
    pub cents: f32,
    /// The string it is taken for (0 = the thickest).
    pub string: u8,
}

pub struct TunerPath {
    pub settings: TunerSettings,
    tuner: Tuner,
    tone: Tone,
    since: usize,
    every: usize,
    /// Samples the tone keeps running after it is let go, for its release.
    release: usize,
    pub reading: Reading,
}

impl TunerPath {
    pub fn new(sr: f32) -> TunerPath {
        let _ = tunings();
        TunerPath { settings: TunerSettings::default(), tuner: Tuner::new(sr as f64), tone: Tone::new(sr as u32), since: 0, every: (sr / 30.0) as usize, release: 0, reading: Reading::default() }
    }

    pub fn set(&mut self, s: TunerSettings) {
        if s.on && !self.settings.on {
            self.tuner.clear();
            self.reading = Reading::default();
        }
        self.settings = s;
    }

    fn strings(&self) -> &'static [u8] {
        let all = tunings();
        &all[self.settings.instrument.min(all.len() - 1)].notes
    }

    /// The string in hand: the chosen one, or the one nearest what is heard.
    fn string_for(&self, hz: f64) -> usize {
        let strings = self.strings();
        if let Some(s) = self.settings.string {
            return s.min(strings.len() - 1);
        }
        let a4 = self.settings.a4 as f64;
        (0..strings.len())
            .min_by(|&a, &b| {
                let ca = (1200.0 * (hz / frequency_at(strings[a], a4)).log2()).abs();
                let cb = (1200.0 * (hz / frequency_at(strings[b], a4)).log2()).abs();
                ca.partial_cmp(&cb).unwrap()
            })
            .unwrap_or(0)
    }

    /// The microphone, mono.
    pub fn input(&mut self, x: &[f32]) {
        if !self.settings.on {
            return;
        }
        self.tuner.push(x);
        self.since += x.len();
        if self.since < self.every {
            return;
        }
        self.since = 0;
        self.reading = match self.tuner.reading() {
            Some(hz) => {
                let a4 = self.settings.a4 as f64;
                let note = (69.0 + 12.0 * (hz / a4).log2()).round().clamp(0.0, 127.0) as u8;
                let string = self.string_for(hz);
                let target = frequency_at(self.strings()[string], a4);
                Reading { hz: hz as f32, note, cents: (1200.0 * (hz / target).log2()) as f32, string: string as u8 }
            }
            None => Reading { hz: 0.0, ..self.reading },
        };
    }

    /// Add the reference tone of the string in hand.
    pub fn tone(&mut self, l: &mut [f32], r: &mut [f32]) {
        let on = self.settings.on && self.settings.tone;
        if on {
            self.release = (self.every * 6).max(4800);
        } else if self.release == 0 {
            return;
        } else {
            self.release = self.release.saturating_sub(l.len());
        }
        let strings = self.strings();
        let string = self.settings.string.unwrap_or(self.reading.string as usize).min(strings.len() - 1);
        let hz = frequency_at(strings[string], self.settings.a4 as f64);
        for i in 0..l.len() {
            let s = self.tone.sample(hz, self.settings.tone_level as f64, on);
            l[i] += s;
            r[i] += s;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn string_sound(hz: f64, sr: f64, seconds: f64) -> Vec<f32> {
        // a plucked string, roughly: harmonics that fade, the second strongest at first
        (0..(sr * seconds) as usize)
            .map(|i| {
                let t = i as f64 / sr;
                let p = std::f64::consts::TAU * hz * t;
                (0.4 * (p.sin() + 0.6 * (2.0 * p).sin() + 0.3 * (3.0 * p).sin()) * (-t * 0.7).exp()) as f32
            })
            .collect()
    }

    #[test]
    fn every_string_of_every_tuning_reads_as_itself_within_two_cents() {
        let sr = 48_000.0;
        for (instrument, t) in tunings().iter().enumerate() {
            for (s, &midi) in t.notes.iter().enumerate() {
                let mut path = TunerPath::new(sr as f32);
                path.set(TunerSettings { on: true, instrument, ..Default::default() });
                for block in string_sound(frequency_at(midi, 440.0), sr, 0.6).chunks(128) {
                    path.input(block);
                }
                let r = path.reading;
                assert!(r.hz > 0.0, "{} string {s}: heard nothing", t.id);
                // the ukulele's re-entrant G is the same note as its other G... read by pitch, not position
                let want = t.notes.iter().position(|&n| n == midi).unwrap();
                assert_eq!(r.string as usize, want, "{} string {s}", t.id);
                assert!(r.cents.abs() < 2.0, "{} string {s}: {} cents", t.id, r.cents);
                assert_eq!(r.note, midi);
            }
        }
    }

    #[test]
    fn a4_moves_the_strings() {
        let sr = 48_000.0;
        let mut path = TunerPath::new(sr as f32);
        path.set(TunerSettings { on: true, a4: 432.0, ..Default::default() });
        for block in string_sound(frequency_at(45, 440.0), sr, 0.6).chunks(128) {
            path.input(block);
        }
        // an A tuned to 440 reads about 32 cents sharp of an A tuned to 432
        assert!((path.reading.cents - 31.8).abs() < 2.0, "{}", path.reading.cents);
    }

    #[test]
    fn the_reference_tone_sounds_only_when_asked() {
        let mut path = TunerPath::new(48_000.0);
        let (mut l, mut r) = (vec![0.0f32; 4800], vec![0.0f32; 4800]);
        path.tone(&mut l, &mut r);
        assert!(l.iter().all(|x| *x == 0.0));
        path.set(TunerSettings { on: true, tone: true, string: Some(0), tone_level: 1.0, ..Default::default() });
        path.tone(&mut l, &mut r);
        assert!(l.iter().fold(0.0f32, |a, x| a.max(x.abs())) > 0.1);
    }
}
