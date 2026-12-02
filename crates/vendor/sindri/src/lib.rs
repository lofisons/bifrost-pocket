//! Sindri: the lo-fi master the other pieces end in, as an effect for any
//! track. Tape that drifts, warmth that rolls the top off, vinyl dust, and
//! two ways of making a sound older: fewer bits, and fewer samples.

use lazy_core::dsp::Smoother;
use lazy_core::master::{Lofi, MasterBus};
use lazy_core::plug::{Block, Info, Param, Piece, State};

pub const TAPE: u32 = 0;
pub const WARMTH: u32 = 1;
pub const VINYL: u32 = 2;
pub const CRUSH: u32 = 3;
pub const AGE: u32 = 4;
pub const WIDTH: u32 = 5;
pub const VOLUME: u32 = 6;
pub const MIX: u32 = 7;

/// The master's volume at which what goes in comes out as loud.
const UNITY: f64 = 0.8165;

pub static PARAMS: [Param; 8] = [
    Param::amount(TAPE, "Tape", 0.25),
    Param::amount(WARMTH, "Warmth", 0.3),
    Param::amount(VINYL, "Vinyl", 0.15),
    Param::amount(CRUSH, "Crush", 0.0),
    Param::amount(AGE, "Age", 0.0),
    Param::amount(WIDTH, "Width", 0.5),
    Param::amount(VOLUME, "Volume", UNITY),
    Param::amount(MIX, "Mix", 1.0),
];

lazy_core::simple_state!("sindri", PARAMS);

pub struct Sindri {
    master: MasterBus,
    /// Sample and hold: the samples kept, and how far into the next one.
    held: [f32; 2],
    hold: f32,
    width: Smoother,
    mix: Smoother,
    /// End in the unit's own volume and limiter (a host that has its own,
    /// after it, turns this off).
    pub limit: bool,
}

impl Piece for Sindri {
    type Shared = Shared;
    const INFO: Info = Info {
        name: "Sindri",
        cid: [0x53696E64, 0x7269_4C6F, 0x4669_4D61, 0x73746572],
        instrument: false,
        categories: "Fx|Distortion",
    };

    fn params() -> &'static [Param] {
        &PARAMS
    }

    fn new(sample_rate: f32, _max_block: usize, shared: &Shared) -> Sindri {
        let v = shared.values();
        Sindri {
            master: MasterBus::new(sample_rate, Lofi::clean(UNITY as f32)),
            held: [0.0; 2],
            hold: 1.0,
            width: Smoother::new(v.getf(WIDTH), 0.02, sample_rate),
            mix: Smoother::new(v.getf(MIX), 0.02, sample_rate),
            limit: true,
        }
    }

    fn reset(&mut self) {
        self.held = [0.0; 2];
        self.hold = 1.0;
    }

    fn tail(sample_rate: f32) -> u32 {
        (sample_rate * 0.2) as u32
    }

    fn process(&mut self, shared: &Shared, block: &mut Block) {
        let v = shared.values();
        self.master.set(Lofi {
            tape: v.getf(TAPE),
            warmth: v.getf(WARMTH),
            vinyl: v.getf(VINYL),
            volume: v.getf(VOLUME),
        });
        let crush = v.getf(CRUSH);
        // from 16 bits down to 4
        let levels = (15.0 - 12.0 * crush).exp2();
        // keep one sample in every `every`
        let every = 1.0 + v.getf(AGE) * 11.0;
        let (width_to, mix_to) = (v.getf(WIDTH), v.getf(MIX));
        for i in 0..block.out_l.len() {
            let (xl, xr) = (block.in_l[i], block.in_r[i]);
            self.hold += 1.0;
            if self.hold >= every {
                self.hold -= every;
                self.held = [xl, xr];
            }
            let (mut l, mut r) = (self.held[0], self.held[1]);
            if crush > 0.001 {
                l = (l * levels).round() / levels;
                r = (r * levels).round() / levels;
            }
            let (l, r) = if self.limit { self.master.process(l, r) } else { self.master.colour(l, r) };
            // 0 is mono, half is as it came, 1 doubles the sides
            let width = self.width.next(width_to) * 2.0;
            let (mid, side) = ((l + r) * 0.5, (l - r) * 0.5 * width);
            let mix = self.mix.next(mix_to);
            block.out_l[i] = xl + (mid + side - xl) * mix;
            block.out_r[i] = xr + (mid - side - xr) * mix;
        }
        shared.0.meter.feed(block.out_l, block.out_r);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lazy_core::plug::render;

    const SR: f32 = 48000.0;

    fn run(set: &[(u32, f64)], right: f32) -> (Vec<f32>, Vec<f32>, Vec<f32>) {
        let shared = Shared::default();
        for id in [TAPE, WARMTH, VINYL] {
            shared.values().set(id, 0.0);
        }
        for &(id, v) in set {
            shared.values().set(id, v);
        }
        let mut s = Sindri::new(SR, 512, &shared);
        let x: Vec<f32> = (0..SR as usize)
            .map(|i| 0.3 * (std::f32::consts::TAU * 440.0 * i as f32 / SR).sin())
            .collect();
        let xr: Vec<f32> = x.iter().map(|v| v * right).collect();
        let (mut l, mut r) = (vec![0.0; x.len()], vec![0.0; x.len()]);
        render(&mut s, &shared, Some((&x, &xr)), &mut l, &mut r, 256);
        (x, l, r)
    }

    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt()
    }

    #[test]
    fn with_everything_off_it_is_close_to_the_input() {
        let (x, l, _) = run(&[], 1.0);
        let level = rms(&l[4800..]) / rms(&x[4800..]);
        assert!((level - 1.0).abs() < 0.06, "level {level}");
    }

    #[test]
    fn crush_leaves_few_levels() {
        let (_, l, _) = run(&[(CRUSH, 1.0), (VOLUME, 0.5)], 1.0);
        let mut seen: Vec<i32> = l[36000..]
            .iter()
            .map(|v| (v * 1e3).round() as i32)
            .collect();
        seen.sort_unstable();
        seen.dedup();
        assert!(seen.len() <= 16, "{} levels", seen.len());
    }

    #[test]
    fn age_holds_samples() {
        let (_, l, _) = run(&[(AGE, 1.0)], 1.0);
        let repeats = l[4800..].windows(2).filter(|w| w[0] == w[1]).count();
        assert!(repeats > l.len() / 2, "{repeats} repeats");
    }

    #[test]
    fn width_zero_is_mono() {
        let (_, l, r) = run(&[(WIDTH, 0.0)], -0.5);
        assert!(l.iter().zip(&r).all(|(a, b)| (a - b).abs() < 1e-6));
    }

    #[test]
    fn mix_zero_is_the_input() {
        let (x, l, _) = run(&[(MIX, 0.0), (CRUSH, 1.0)], 1.0);
        assert!(l
            .iter()
            .zip(&x)
            .skip(24000)
            .all(|(a, b)| (a - b).abs() < 1e-4));
    }
}
