//! Per-track effect chain driven by the macro knobs:
//! filter (cutoff + resonance) -> distortion -> saturation -> volume, with
//! two sends: to the echo and to the reverb the whole mix shares.

use crate::dsp::{soft, Smoother, Svf};
use crate::effects::EffectUnit;
use lazy_core::plug::Transport;
use crate::model::{MacroParam, Macros, Master};

pub struct FxChain {
    sr: f32,
    filter: Svf,
    smooth: [Smoother; 7],
    counter: u32,
    /// The cutoff and resonance the filter was last set for (set again only when they move).
    filter_at: (f32, f32),
    // DC blocker state
    dc_x: f32,
    dc_y: f32,
}

/// Map the 0..1 cutoff macro to Hz (exponential 30 Hz .. 20 kHz).
pub fn cutoff_hz(v: f32) -> f32 {
    30.0 * (20000.0f32 / 30.0).powf(v.clamp(0.0, 1.0))
}

impl FxChain {
    pub fn new(sr: f32, macros: &Macros) -> Self {
        FxChain {
            sr,
            filter: Svf::default(),
            smooth: std::array::from_fn(|i| Smoother::new(macros.0[i], 0.02, sr)),
            counter: 0,
            filter_at: (f32::NAN, f32::NAN),
            dc_x: 0.0,
            dc_y: 0.0,
        }
    }

    /// Process mono `input` into stereo `left`/`right`, and say for each
    /// sample how much of it is sent to the shared reverb and echo and how
    /// much of it is heard dry (all overwritten). The track's effects come
    /// between: the sends are taken from what they give.
    #[allow(clippy::too_many_arguments)]
    pub fn process(
        &mut self,
        input: &[f32],
        left: &mut [f32],
        right: &mut [f32],
        to_reverb: &mut [f32],
        to_echo: &mut [f32],
        dry: &mut [f32],
        macros: &Macros,
    ) {
        for i in 0..input.len() {
            let m: [f32; 7] = std::array::from_fn(|k| self.smooth[k].next(macros.0[k]));
            let cutoff = m[MacroParam::Cutoff.index()];
            let res = m[MacroParam::Resonance.index()];
            if self.counter == 0 {
                if (cutoff.to_bits(), res.to_bits()) != (self.filter_at.0.to_bits(), self.filter_at.1.to_bits()) {
                    self.filter.set(cutoff_hz(cutoff), 0.6 + res * res * 14.0, self.sr);
                    self.filter_at = (cutoff, res);
                }
                self.counter = 8;
            }
            self.counter -= 1;

            // DC blocker (~5 Hz high-pass) so no instrument can push the mix off centre
            let raw = input[i];
            self.dc_y = raw - self.dc_x + 0.9993 * self.dc_y;
            self.dc_x = raw;
            let mut x = self.dc_y;
            if cutoff < 0.999 || res > 0.15 {
                x = self.filter.process(x).low;
            }

            let drive = m[MacroParam::Drive.index()];
            if drive > 0.001 {
                let g = 1.0 + drive * 30.0;
                let d = (x * g).clamp(-1.0, 1.0);
                // asymmetric soft-ish clip blended with the dry signal
                let shaped = d - d * d * d / 3.0;
                x = x * (1.0 - drive) + shaped * 1.4 * drive;
            }

            let sat = m[MacroParam::Saturation.index()];
            if sat > 0.001 {
                let g = 1.0 + sat * 5.0;
                x = soft(x * g) / g.sqrt();
            }

            let vol = m[MacroParam::Volume.index()];
            let gain = vol * vol * 1.4;
            let y = x * gain;
            let rmix = m[MacroParam::Reverb.index()];
            let dmix = m[MacroParam::Delay.index()];
            left[i] = y;
            right[i] = y;
            // a sound deep in the room steps back a little
            dry[i] = 1.0 - 0.3 * rmix;
            to_reverb[i] = rmix * rmix * 1.6;
            to_echo[i] = dmix * 0.9;
        }
    }
}

/// Master bus: the lo-fi unit (tape wow & flutter, warmth, vinyl, crush,
/// age, width: the vendored `sindri`, without its limiter), then volume and
/// a gentle limiter / soft clipper, last.
pub struct MasterBus {
    env: f32,
    release: f32,
    volume: Smoother,
    settings: Master,
    lofi: EffectUnit,
    /// The volume as the song's automation has it now, over the setting.
    pub moved: Option<f32>,
}

impl MasterBus {
    pub fn new(sr: f32) -> Self {
        let m = Master::default();
        MasterBus {
            env: 0.0,
            release: (-1.0 / (0.15 * sr)).exp(),
            volume: Smoother::new(m.volume, 0.03, sr),
            settings: m,
            lofi: EffectUnit::new(&m.lofi(), sr, crate::engine::CHUNK, 120.0).without_limiter(),
            moved: None,
        }
    }

    pub fn set(&mut self, settings: Master) {
        self.settings = settings;
        self.lofi.set(&settings.lofi());
    }

    /// The lo-fi colour over a block, in place.
    pub fn colour(&mut self, l: &mut [f32], r: &mut [f32]) {
        self.lofi.process(l, r, Transport::default());
    }

    /// Volume and the limiter, one frame at a time.
    #[inline]
    pub fn end(&mut self, l: f32, r: f32) -> (f32, f32) {
        let volume = self.volume.next(self.moved.unwrap_or(self.settings.volume));
        let gain = volume * volume * 1.5;
        let (l, r) = (l * gain, r * gain);
        let peak = l.abs().max(r.abs());
        self.env = if peak > self.env {
            peak
        } else {
            peak + (self.env - peak) * self.release
        };
        let lim = if self.env > 0.9 { 0.9 / self.env } else { 1.0 };
        (soft(l * lim), soft(r * lim))
    }
}
