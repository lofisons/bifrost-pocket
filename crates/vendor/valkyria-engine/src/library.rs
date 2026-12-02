//! The fourth section: the sounds of Mjolnir (its kits, recorded
//! instruments, airs, leads and synth sounds), played from the keys.
//!
//! They come from the `mjolnir-sounds` crate as they are; without the
//! `mjolnir` feature the list is empty and the section is silent.

use std::sync::OnceLock;

pub struct SoundInfo {
    /// Never changes.
    pub id: String,
    pub label: String,
    /// A kit: one hit per key from C1 (note 36) up.
    pub kit: bool,
    #[cfg(feature = "mjolnir")]
    spec: mjolnir_sounds::model::InstrumentSpec,
}

#[cfg(feature = "mjolnir")]
pub fn sounds() -> &'static [SoundInfo] {
    use mjolnir_sounds::macro_synth::PRESETS;
    use mjolnir_sounds::model::{DrumKitId, InstrumentSpec, SynthPreset, TextureKind};
    static ALL: OnceLock<Vec<SoundInfo>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut v = Vec::new();
        // the pitched sounds first: this is a keyboard
        for p in SynthPreset::ALL {
            v.push(SoundInfo {
                id: format!("preset:{p:?}"),
                label: p.label().to_string(),
                kit: false,
                spec: InstrumentSpec::Synth { preset: p },
            });
        }
        for t in TextureKind::ALL {
            v.push(SoundInfo {
                id: format!("texture:{t:?}"),
                label: t.label().to_string(),
                kit: false,
                spec: InstrumentSpec::Granular { texture: t, sample: None },
            });
        }
        for p in PRESETS.iter() {
            v.push(SoundInfo {
                id: format!("macro:{}", p.id),
                label: p.label.to_string(),
                kit: false,
                spec: InstrumentSpec::Macro { name: p.label.to_string(), patch: p.patch },
            });
        }
        for k in DrumKitId::ALL {
            v.push(SoundInfo {
                id: format!("kit:{k:?}"),
                label: format!("Kit: {}", k.label()),
                kit: true,
                spec: InstrumentSpec::Drums { kit: k },
            });
        }
        v
    })
}

#[cfg(not(feature = "mjolnir"))]
pub fn sounds() -> &'static [SoundInfo] {
    static ALL: OnceLock<Vec<SoundInfo>> = OnceLock::new();
    ALL.get_or_init(Vec::new)
}

const WIDTH_DELAY: usize = 1024;

/// One of the sounds, ready to play. Building one allocates and may decode
/// recordings, so it is done away from the audio thread and handed over.
pub struct Player {
    pub index: usize,
    #[cfg(feature = "mjolnir")]
    inst: mjolnir_sounds::instruments::Instrument,
    mono: Vec<f32>,
    lp: f32,
    side_lp: f32,
    delay: Vec<f32>,
    pos: usize,
    sr: f32,
    /// Blocks of silence still to render before the player may rest.
    tail: u32,
}

impl Player {
    pub fn build(index: usize, sr: f32) -> Player {
        let index = index.min(sounds().len().saturating_sub(1));
        Player {
            index,
            #[cfg(feature = "mjolnir")]
            inst: mjolnir_sounds::instruments::Instrument::build(&sounds()[index].spec, None, sr),
            mono: vec![0.0; crate::engine::MAX_BLOCK],
            lp: 0.0,
            side_lp: 0.0,
            delay: vec![0.0; WIDTH_DELAY],
            pos: 0,
            sr,
            tail: 0,
        }
    }

    pub fn note_on(&mut self, note: u8, vel: f32) {
        #[cfg(feature = "mjolnir")]
        self.inst.note_on(note, vel);
        let _ = (note, vel);
        self.tail = u32::MAX;
    }

    pub fn note_off(&mut self, note: u8) {
        #[cfg(feature = "mjolnir")]
        self.inst.note_off(note);
        let _ = note;
    }

    pub fn all_off(&mut self) {
        #[cfg(feature = "mjolnir")]
        self.inst.all_notes_off();
    }

    pub fn active(&self) -> bool {
        self.tail > 0
    }

    /// Add the sound to `l` and `r`. `tone` (0..1) closes a low-pass, `width`
    /// spreads the mono source without changing its sum.
    pub fn process(&mut self, tone: f32, width: f32, l: &mut [f32], r: &mut [f32]) {
        if self.tail == 0 {
            return;
        }
        let n = l.len().min(self.mono.len());
        let mono = &mut self.mono[..n];
        mono.fill(0.0);
        #[cfg(feature = "mjolnir")]
        self.inst.render(mono);
        let cutoff = 200.0 * (100.0f32).powf(tone.clamp(0.0, 1.0));
        let a = if tone >= 0.999 { 1.0 } else { 1.0 - (-std::f32::consts::TAU * cutoff / self.sr).exp() };
        let side_a = 1.0 - (-std::f32::consts::TAU * 4000.0 / self.sr).exp();
        let d = ((0.011 * self.sr) as usize).min(WIDTH_DELAY - 1);
        let mut peak = 0.0f32;
        for i in 0..n {
            // Mjolnir's sounds are made to be turned down by a track's fader: leave room for chords
            self.lp += a * (mono[i] * 0.5 - self.lp);
            let x = self.lp;
            peak = peak.max(x.abs());
            // a delayed, darker copy is the side signal: it cancels in mono
            let delayed = self.delay[(self.pos + WIDTH_DELAY - d) % WIDTH_DELAY];
            self.delay[self.pos] = x;
            self.pos = (self.pos + 1) % WIDTH_DELAY;
            self.side_lp += side_a * (delayed - self.side_lp);
            let side = self.side_lp * width * 0.6;
            l[i] += x + side;
            r[i] += x - side;
        }
        // rest after two seconds of silence
        if peak < 1e-5 {
            let quiet = (2.0 * self.sr / n.max(1) as f32) as u32;
            self.tail = self.tail.min(quiet).saturating_sub(1);
        } else {
            self.tail = u32::MAX;
        }
    }
}

#[cfg(all(test, feature = "mjolnir"))]
mod tests {
    use super::*;

    #[test]
    fn every_sound_makes_sound() {
        assert!(sounds().len() > 30);
        for (i, s) in sounds().iter().enumerate() {
            let mut p = Player::build(i, 48000.0);
            p.note_on(if s.kit { 36 } else { 60 }, 0.8);
            let (mut l, mut r) = (vec![0.0; 256], vec![0.0; 256]);
            let mut peak = 0.0f32;
            for _ in 0..80 {
                l.fill(0.0);
                r.fill(0.0);
                p.process(1.0, 0.5, &mut l, &mut r);
                peak = l.iter().chain(&r).fold(peak, |m, x| m.max(x.abs()));
            }
            assert!(peak > 0.001 && peak.is_finite(), "{} is silent or broken: {peak}", s.label);
        }
    }
}
