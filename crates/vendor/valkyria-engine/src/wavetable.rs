//! Wavetables: a row of single-cycle waves an oscillator morphs through.
//!
//! Every frame is kept at eleven band limits (1024 harmonics down to 1), so
//! a voice reads the copy whose highest harmonic stays under half the sample
//! rate at its pitch, and the table never aliases however high it is played.
//! The tables that ship are computed here, not recorded.

use std::f32::consts::{PI, TAU};
use std::sync::{Arc, OnceLock};

use crate::params::USER_TABLES;
use crate::shared::UserTable;

/// Samples in one cycle.
pub const FRAME: usize = 2048;
/// Band limits kept of each frame: `HARMONICS >> m` harmonics at level m.
pub const MIPS: usize = 11;
const HARMONICS: usize = FRAME / 2;
/// The most frames a table may have.
pub const MAX_FRAMES: usize = 256;

pub struct Wavetable {
    pub name: String,
    frames: usize,
    /// `mips[m]` holds every frame at band limit m, each followed by one
    /// guard sample (a copy of its first) so interpolation needs no wrap.
    mips: Vec<Vec<f32>>,
}

impl Wavetable {
    pub fn frames(&self) -> usize {
        self.frames
    }

    /// One frame with all its harmonics, for drawing.
    pub fn frame(&self, i: usize) -> &[f32] {
        let i = i.min(self.frames - 1) * (FRAME + 1);
        &self.mips[0][i..i + FRAME]
    }

    /// One frame at band limit `m`, `FRAME + 1` samples.
    #[inline]
    pub fn mip(&self, m: usize, frame: usize) -> &[f32] {
        let i = frame * (FRAME + 1);
        &self.mips[m][i..i + FRAME + 1]
    }

    /// Every frame at band limit `m`, end to end, `FRAME + 1` samples each.
    #[inline]
    pub fn mip_all(&self, m: usize) -> &[f32] {
        &self.mips[m]
    }

    /// The band limit to read at `hz`: the fullest copy with nothing above
    /// half the sample rate.
    #[inline]
    pub fn mip_for(hz: f32, sr: f32) -> usize {
        let allowed = (0.5 * sr / hz.max(1.0)).max(1.0);
        // level m keeps HARMONICS >> m harmonics
        let m = (HARMONICS as f32 / allowed).log2().ceil();
        (m.max(0.0) as usize).min(MIPS - 1)
    }

    /// Build from `frames * FRAME` samples. Each frame loses its DC and is
    /// band-limited eleven times; `normalize` brings every frame to full
    /// scale, so a morph does not change level.
    pub fn from_samples(name: &str, samples: &[f32], normalize: bool) -> Wavetable {
        let frames = (samples.len() / FRAME).clamp(1, MAX_FRAMES);
        let fft = Fft::new();
        let mut mips: Vec<Vec<f32>> = (0..MIPS).map(|_| vec![0.0; frames * (FRAME + 1)]).collect();
        let mut re = vec![0.0f32; FRAME];
        let mut im = vec![0.0f32; FRAME];
        let mut sre = vec![0.0f32; FRAME];
        let mut sim = vec![0.0f32; FRAME];
        for f in 0..frames {
            for i in 0..FRAME {
                re[i] = samples.get(f * FRAME + i).copied().unwrap_or(0.0);
                im[i] = 0.0;
            }
            fft.run(&mut re, &mut im, false);
            let mut gain = 1.0;
            for (m, mip) in mips.iter_mut().enumerate() {
                let keep = (HARMONICS >> m).max(1);
                for i in 0..FRAME {
                    let h = i.min(FRAME - i);
                    let on = h >= 1 && h <= keep && h < HARMONICS;
                    sre[i] = if on { re[i] } else { 0.0 };
                    sim[i] = if on { im[i] } else { 0.0 };
                }
                fft.run(&mut sre, &mut sim, true);
                if m == 0 && normalize {
                    let peak = sre.iter().fold(0.0f32, |a, x| a.max(x.abs()));
                    gain = if peak > 1e-6 { 0.98 / peak } else { 1.0 };
                }
                let dst = &mut mip[f * (FRAME + 1)..(f + 1) * (FRAME + 1)];
                for i in 0..FRAME {
                    dst[i] = sre[i] * gain;
                }
                dst[FRAME] = dst[0];
            }
        }
        Wavetable { name: name.to_string(), frames, mips }
    }

    pub fn from_user(t: &UserTable) -> Wavetable {
        Wavetable::from_samples(&t.name, &t.samples, true)
    }
}

// ------------------------------------------------------------------- FFT

/// A radix-2 transform of `FRAME` points.
struct Fft {
    cos: Vec<f32>,
    sin: Vec<f32>,
    rev: Vec<u16>,
}

impl Fft {
    fn new() -> Fft {
        let n = FRAME;
        let bits = n.trailing_zeros();
        Fft {
            cos: (0..n / 2).map(|i| (TAU * i as f32 / n as f32).cos()).collect(),
            sin: (0..n / 2).map(|i| (TAU * i as f32 / n as f32).sin()).collect(),
            rev: (0..n).map(|i| ((i as u32).reverse_bits() >> (32 - bits)) as u16).collect(),
        }
    }

    /// In place; the inverse divides by n.
    fn run(&self, re: &mut [f32], im: &mut [f32], inverse: bool) {
        let n = FRAME;
        for i in 0..n {
            let j = self.rev[i] as usize;
            if j > i {
                re.swap(i, j);
                im.swap(i, j);
            }
        }
        let sign = if inverse { 1.0 } else { -1.0 };
        let mut len = 2;
        while len <= n {
            let step = n / len;
            for start in (0..n).step_by(len) {
                for k in 0..len / 2 {
                    let (c, s) = (self.cos[k * step], sign * self.sin[k * step]);
                    let (a, b) = (start + k, start + k + len / 2);
                    let (tr, ti) = (re[b] * c - im[b] * s, re[b] * s + im[b] * c);
                    re[b] = re[a] - tr;
                    im[b] = im[a] - ti;
                    re[a] += tr;
                    im[a] += ti;
                }
            }
            len <<= 1;
        }
        if inverse {
            let k = 1.0 / n as f32;
            for i in 0..n {
                re[i] *= k;
                im[i] *= k;
            }
        }
    }
}

// --------------------------------------------------------- built-in tables

/// One cycle from a list of harmonics: `f(h)` gives harmonic h's amplitude
/// and phase (0 = a sine starting at zero going up).
fn additive(out: &mut [f32], f: impl Fn(usize) -> (f32, f32)) {
    out.fill(0.0);
    for h in 1..HARMONICS {
        let (a, ph) = f(h);
        if a.abs() < 1e-6 {
            continue;
        }
        // stepping the phase in whole samples keeps high harmonics exact
        for (i, o) in out.iter_mut().enumerate() {
            let p = ((i * h) % FRAME) as f32 / FRAME as f32;
            *o += a * (TAU * p + ph).sin();
        }
    }
}

fn saw_h(h: usize) -> f32 {
    1.0 / h as f32
}

fn rnd(seed: u32) -> f32 {
    let mut x = seed.wrapping_mul(0x9E3779B9) ^ 0x85EBCA6B;
    x ^= x >> 15;
    x = x.wrapping_mul(0x2C1B3C6D);
    x ^= x >> 12;
    x = x.wrapping_mul(0x297A2D39);
    x ^= x >> 15;
    (x >> 8) as f32 / (1 << 24) as f32
}

/// A resonance: how much a partial at `hz` is lifted by a formant at
/// `center` of width `bw`.
fn formant(hz: f32, center: f32, bw: f32) -> f32 {
    let d = (hz - center) / bw;
    1.0 / (1.0 + d * d)
}

fn smooth(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}

fn tri(p: f32) -> f32 {
    if p < 0.25 {
        4.0 * p
    } else if p < 0.75 {
        2.0 - 4.0 * p
    } else {
        4.0 * p - 4.0
    }
}

/// Morph between key waves: frame position t (0..1) picks two neighbours.
fn between(keys: usize, t: f32) -> (usize, usize, f32) {
    let x = t.clamp(0.0, 1.0) * (keys - 1) as f32;
    let i = (x.floor() as usize).min(keys - 2);
    (i, i + 1, x - i as f32)
}

struct Builtin {
    name: &'static str,
    frames: usize,
    /// Fill one cycle for frame position t in 0..1.
    make: fn(f32, &mut [f32]),
}

fn basic_shape(k: usize, p: f32) -> f32 {
    match k {
        0 => (TAU * p).sin(),
        1 => tri(p),
        2 => 2.0 * (p + 0.5).fract() - 1.0,
        3 => {
            if p < 0.5 {
                1.0
            } else {
                -1.0
            }
        }
        _ => {
            if p < 0.25 {
                1.0
            } else {
                -1.0
            }
        }
    }
}

fn t_basic(t: f32, out: &mut [f32]) {
    let (a, b, f) = between(5, t);
    for (i, o) in out.iter_mut().enumerate() {
        let p = i as f32 / FRAME as f32;
        let (wa, wb) = (basic_shape(a, p), basic_shape(b, p));
        *o = wa + (wb - wa) * f;
    }
}

fn t_saw_square(t: f32, out: &mut [f32]) {
    // a second saw, inverted, slides half a cycle away: saw to square
    for (i, o) in out.iter_mut().enumerate() {
        let p = i as f32 / FRAME as f32;
        let s1 = 2.0 * p - 1.0;
        let s2 = 2.0 * (p + 0.5 * t).fract() - 1.0;
        *o = s1 - s2 * t;
    }
}

fn t_pwm(t: f32, out: &mut [f32]) {
    let w = 0.5 - 0.47 * t;
    for (i, o) in out.iter_mut().enumerate() {
        *o = if (i as f32 / FRAME as f32) < w { 1.0 } else { -1.0 };
    }
}

fn t_harmonic_sweep(t: f32, out: &mut [f32]) {
    let top = 1.0 + 63.0 * t * t;
    additive(out, |h| {
        let a = (top - h as f32 + 1.0).clamp(0.0, 1.0);
        (a / (h as f32).sqrt(), 0.0)
    });
}

fn t_odd_even(t: f32, out: &mut [f32]) {
    additive(out, |h| {
        if h == 1 {
            return (1.0, 0.0);
        }
        if h > 48 {
            return (0.0, 0.0);
        }
        let w = if h % 2 == 1 { 1.0 - 0.85 * t } else { t };
        (saw_h(h) * w, 0.0)
    });
}

fn t_reso_sweep(t: f32, out: &mut [f32]) {
    let peak = 2.0 * (40.0f32).powf(t);
    additive(out, |h| {
        let hf = h as f32;
        let lp = if hf <= peak { 1.0 } else { (peak / hf).powi(4) };
        let res = 1.0 + 5.0 * formant(hf, peak, 0.12 * peak + 0.4);
        (saw_h(h) * lp * res, 0.0)
    });
}

fn t_vowels(t: f32, out: &mut [f32]) {
    // the first three formants of a, e, i, o, u, for a voice near A2
    const V: [[f32; 3]; 5] = [
        [800.0, 1150.0, 2900.0],
        [400.0, 1900.0, 2600.0],
        [270.0, 2300.0, 3000.0],
        [450.0, 800.0, 2830.0],
        [325.0, 700.0, 2700.0],
    ];
    let (a, b, f) = between(5, t);
    let f = smooth(f);
    let fm: [f32; 3] = std::array::from_fn(|k| V[a][k] + (V[b][k] - V[a][k]) * f);
    additive(out, |h| {
        let hz = 110.0 * h as f32;
        let env = formant(hz, fm[0], 70.0) + 0.6 * formant(hz, fm[1], 100.0) + 0.3 * formant(hz, fm[2], 140.0);
        (saw_h(h) * (0.04 + env), 0.0)
    });
}

fn t_sync(t: f32, out: &mut [f32]) {
    let ratio = 1.0 + 7.0 * t;
    for (i, o) in out.iter_mut().enumerate() {
        let p = i as f32 / FRAME as f32;
        let w = 0.5 - 0.5 * (TAU * p).cos();
        *o = (TAU * p * ratio).sin() * w.powf(0.6);
    }
}

fn t_fm_bell(t: f32, out: &mut [f32]) {
    let index = 7.0 * t * t;
    for (i, o) in out.iter_mut().enumerate() {
        let p = TAU * i as f32 / FRAME as f32;
        *o = (p + index * (2.0 * p).sin()).sin();
    }
}

fn t_fm_metal(t: f32, out: &mut [f32]) {
    let index = 5.0 * t;
    for (i, o) in out.iter_mut().enumerate() {
        let p = TAU * i as f32 / FRAME as f32;
        *o = (p + index * (7.0 * p + 1.5 * t * (3.0 * p).sin()).sin()).sin();
    }
}

/// Reflect at +/-1, as a wavefolder does.
fn fold(x: f32) -> f32 {
    let y = (x + 1.0).rem_euclid(4.0);
    if y < 2.0 {
        y - 1.0
    } else {
        3.0 - y
    }
}

fn t_wavefold(t: f32, out: &mut [f32]) {
    let gain = 1.0 + 9.0 * t;
    for (i, o) in out.iter_mut().enumerate() {
        *o = (0.5 * PI * fold(gain * (TAU * i as f32 / FRAME as f32).sin())).sin();
    }
}

fn t_trifold(t: f32, out: &mut [f32]) {
    let gain = 1.0 + 7.0 * t;
    let bias = 0.6 * t;
    for (i, o) in out.iter_mut().enumerate() {
        *o = fold(gain * tri(i as f32 / FRAME as f32) + bias);
    }
}

fn t_steps(t: f32, out: &mut [f32]) {
    let levels = (2.0 + 30.0 * (1.0 - t).powi(2)).round();
    let hold = (1.0 + 63.0 * t * t).round() as usize;
    for (i, o) in out.iter_mut().enumerate() {
        let j = i / hold * hold;
        let s = (TAU * (j as f32 + 0.5 * hold as f32) / FRAME as f32).sin();
        *o = (s * levels * 0.5).round() / (levels * 0.5);
    }
}

fn t_glass(t: f32, out: &mut [f32]) {
    // sparse high partials that fade in and out, each at its own pace
    additive(out, |h| {
        if h == 1 {
            return (1.0, 0.0);
        }
        if rnd(h as u32 * 7 + 3) > 0.22 || h > 96 {
            return (0.0, 0.0);
        }
        let ph = rnd(h as u32 * 13 + 1);
        let a = (0.5 + 0.5 * (TAU * (t * (1.0 + 3.0 * rnd(h as u32)) + ph)).sin()).powi(2);
        (a * 0.6 / (h as f32).powf(0.4), TAU * ph)
    });
}

fn t_organ(t: f32, out: &mut [f32]) {
    // drawbar settings from one flute to full organ
    const REG: [[f32; 9]; 5] = [
        [0.0, 0.0, 8.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        [8.0, 0.0, 8.0, 4.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        [8.0, 8.0, 8.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        [8.0, 8.0, 8.0, 8.0, 0.0, 0.0, 0.0, 0.0, 8.0],
        [8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0],
    ];
    // the nine footages as harmonics of the 16' pitch
    const H: [usize; 9] = [1, 3, 2, 4, 6, 8, 10, 12, 16];
    let (a, b, f) = between(5, t);
    additive(out, |h| match H.iter().position(|&x| x == h) {
        Some(k) => ((REG[a][k] + (REG[b][k] - REG[a][k]) * f) / 8.0, 0.0),
        None => (0.0, 0.0),
    });
}

fn t_reed(t: f32, out: &mut [f32]) {
    additive(out, |h| {
        let hf = h as f32;
        let odd = if h % 2 == 1 { 1.0 } else { 0.08 + 0.5 * t };
        let body = 0.3 + formant(hf, 3.0 + 6.0 * t, 2.5);
        (odd * body / hf.powf(1.6 - 0.8 * t), 0.0)
    });
}

fn t_brass(t: f32, out: &mut [f32]) {
    let cutoff = 3.0 + 45.0 * t * t;
    additive(out, |h| {
        let hf = h as f32;
        let lp = 1.0 / (1.0 + (hf / cutoff).powi(4)).sqrt();
        (saw_h(h) * lp * (1.0 + 1.5 * formant(hf, cutoff * 0.7, 2.0)), 0.3 * (hf / cutoff).min(1.5))
    });
}

fn t_strings(t: f32, out: &mut [f32]) {
    additive(out, |h| {
        let hf = h as f32;
        let hz = 196.0 * hf;
        let body = 0.35 + formant(hz, 300.0, 120.0) + 0.8 * formant(hz, 2500.0 + 1500.0 * t, 900.0);
        // phases drift apart along the table: a slow ensemble shimmer
        (body / hf.powf(1.15), TAU * rnd(h as u32) * t * 1.5)
    });
}

fn t_pluck(t: f32, out: &mut [f32]) {
    additive(out, |h| {
        let hf = h as f32;
        // a string plucked at a seventh of its length, high partials dying first
        let pos = (PI * hf / 7.0).sin().abs();
        (pos / hf * (-(hf - 1.0) * t * t * 3.0).exp(), 0.0)
    });
}

fn t_choir(t: f32, out: &mut [f32]) {
    let f1 = 320.0 + 480.0 * t;
    let f2 = 800.0 + 400.0 * t;
    additive(out, |h| {
        let hz = 130.0 * h as f32;
        let env = formant(hz, f1, 90.0) + 0.5 * formant(hz, f2, 120.0) + 0.25 * formant(hz, 2800.0, 300.0);
        ((0.02 + env) / (h as f32).powf(0.9), TAU * rnd(h as u32 + 77) * 0.35)
    });
}

fn t_chirp(t: f32, out: &mut [f32]) {
    let k = 1.0 + 5.0 * t;
    let turns = (1.0 + 2.0 * t).round();
    for (i, o) in out.iter_mut().enumerate() {
        let p = i as f32 / FRAME as f32;
        *o = (TAU * p.powf(k) * turns).sin() * (PI * p).sin().powf(0.3);
    }
}

fn t_noise_bands(t: f32, out: &mut [f32]) {
    let center = 4.0 * (30.0f32).powf(t);
    additive(out, |h| {
        if h > 400 {
            return (0.0, 0.0);
        }
        let hf = h as f32;
        let band = formant(hf, center, center * 0.35);
        ((0.05 + band) / hf.sqrt(), TAU * rnd(h as u32 * 31 + 5))
    });
}

fn t_crush_saw(t: f32, out: &mut [f32]) {
    let bits = 2.0f32.powf(6.0 - 4.5 * t);
    for (i, o) in out.iter_mut().enumerate() {
        let s = 2.0 * (i as f32 / FRAME as f32) - 1.0;
        *o = (s * bits).round() / bits;
    }
}

fn t_sub_growl(t: f32, out: &mut [f32]) {
    for (i, o) in out.iter_mut().enumerate() {
        let p = TAU * i as f32 / FRAME as f32;
        let x = p.sin() + t * 0.8 * (2.0 * p).sin() + t * t * 0.6 * (3.0 * p + 0.5).sin();
        *o = (x * (1.0 + 3.0 * t)).tanh();
    }
}

fn t_bell(t: f32, out: &mut [f32]) {
    // the partials of a bell, pulled to the nearest harmonics of a low root
    const P: [(usize, f32); 8] =
        [(2, 1.0), (4, 0.7), (5, 0.5), (6, 0.6), (8, 0.35), (11, 0.3), (14, 0.2), (19, 0.12)];
    additive(out, |h| match P.iter().find(|p| p.0 == h) {
        Some(&(_, a)) => (a * (1.0 - t * (h as f32 / 24.0)).max(0.0) + if h == 2 { t } else { 0.0 }, 0.0),
        None => (0.0, 0.0),
    });
}

const BUILTINS: &[Builtin] = &[
    Builtin { name: "Basic Shapes", frames: 33, make: t_basic },
    Builtin { name: "Saw to Square", frames: 32, make: t_saw_square },
    Builtin { name: "Pulse Width", frames: 64, make: t_pwm },
    Builtin { name: "Harmonic Sweep", frames: 64, make: t_harmonic_sweep },
    Builtin { name: "Odd Even", frames: 32, make: t_odd_even },
    Builtin { name: "Reso Sweep", frames: 64, make: t_reso_sweep },
    Builtin { name: "Vowels", frames: 64, make: t_vowels },
    Builtin { name: "Sync Sweep", frames: 64, make: t_sync },
    Builtin { name: "FM Bell", frames: 64, make: t_fm_bell },
    Builtin { name: "FM Metal", frames: 64, make: t_fm_metal },
    Builtin { name: "Wavefold", frames: 64, make: t_wavefold },
    Builtin { name: "Triangle Fold", frames: 64, make: t_trifold },
    Builtin { name: "Digital Steps", frames: 48, make: t_steps },
    Builtin { name: "Glass", frames: 64, make: t_glass },
    Builtin { name: "Organ Stops", frames: 33, make: t_organ },
    Builtin { name: "Hollow Reed", frames: 32, make: t_reed },
    Builtin { name: "Brass Swell", frames: 48, make: t_brass },
    Builtin { name: "String Ensemble", frames: 48, make: t_strings },
    Builtin { name: "Pluck Decay", frames: 48, make: t_pluck },
    Builtin { name: "Choir", frames: 48, make: t_choir },
    Builtin { name: "Chirp", frames: 48, make: t_chirp },
    Builtin { name: "Noise Bands", frames: 48, make: t_noise_bands },
    Builtin { name: "Crushed Saw", frames: 32, make: t_crush_saw },
    Builtin { name: "Sub Growl", frames: 32, make: t_sub_growl },
    Builtin { name: "Bell Partials", frames: 32, make: t_bell },
];

pub fn builtin_count() -> usize {
    BUILTINS.len()
}

/// The choices of an oscillator's table: the built-in ones, then the slots
/// for tables that travel with the program.
pub fn table_names() -> Vec<String> {
    let mut v: Vec<String> = BUILTINS.iter().map(|b| b.name.to_string()).collect();
    for i in 1..=USER_TABLES {
        v.push(format!("User {i}"));
    }
    v
}

/// A built-in table, computed the first time it is asked for. Slow the
/// first time: never on the audio thread.
pub fn builtin(index: usize) -> Arc<Wavetable> {
    static CACHE: OnceLock<Vec<OnceLock<Arc<Wavetable>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| BUILTINS.iter().map(|_| OnceLock::new()).collect());
    let index = index.min(BUILTINS.len() - 1);
    cache[index]
        .get_or_init(|| {
            let b = &BUILTINS[index];
            let mut samples = vec![0.0f32; b.frames * FRAME];
            for f in 0..b.frames {
                let t = if b.frames > 1 { f as f32 / (b.frames - 1) as f32 } else { 0.0 };
                (b.make)(t, &mut samples[f * FRAME..(f + 1) * FRAME]);
            }
            Arc::new(Wavetable::from_samples(b.name, &samples, true))
        })
        .clone()
}

// ------------------------------------------------------------ user tables

/// A table from lists of harmonic amplitudes: each inner list is one key
/// frame (`[1.0, 0.5, 0.33]` = fundamental, 2nd, 3rd harmonic), and the table
/// morphs through them over `frames` frames. This is how an agent writes a
/// wave without sending samples.
pub fn from_harmonics(name: &str, keys: &[Vec<f32>], frames: usize) -> Result<UserTable, String> {
    if keys.is_empty() || keys.iter().any(|k| k.iter().all(|a| *a == 0.0)) {
        return Err("every frame of a table needs at least one harmonic above zero".to_string());
    }
    let frames = if keys.len() == 1 { 1 } else { frames.clamp(keys.len(), MAX_FRAMES) };
    let mut samples = vec![0.0f32; frames * FRAME];
    for f in 0..frames {
        let (a, b, mix) = if keys.len() == 1 { (0, 0, 0.0) } else { between(keys.len(), f as f32 / (frames - 1) as f32) };
        additive(&mut samples[f * FRAME..(f + 1) * FRAME], |h| {
            let ka = keys[a].get(h - 1).copied().unwrap_or(0.0);
            let kb = keys[b].get(h - 1).copied().unwrap_or(0.0);
            ((ka + (kb - ka) * mix).clamp(-4.0, 4.0), 0.0)
        });
    }
    Ok(UserTable { name: name.to_string(), samples })
}

/// A table from a WAV file of single cycles laid end to end, 2048 samples
/// each (the layout Serum and Vital export). Any channel count, 8 to 32 bit.
pub fn from_wav(name: &str, bytes: &[u8]) -> Result<UserTable, String> {
    let samples = decode_wav(bytes)?;
    if samples.len() < FRAME {
        return Err(format!("a wavetable file holds cycles of {FRAME} samples; this one has only {}", samples.len()));
    }
    let frames = (samples.len() / FRAME).min(MAX_FRAMES);
    Ok(UserTable { name: name.to_string(), samples: samples[..frames * FRAME].to_vec() })
}

/// The first channel of a WAV file as floats.
pub fn decode_wav(b: &[u8]) -> Result<Vec<f32>, String> {
    let u16le = |i: usize| b.get(i..i + 2).map(|x| u16::from_le_bytes([x[0], x[1]]));
    let u32le = |i: usize| b.get(i..i + 4).map(|x| u32::from_le_bytes([x[0], x[1], x[2], x[3]]));
    if b.len() < 12 || &b[0..4] != b"RIFF" || &b[8..12] != b"WAVE" {
        return Err("not a WAV file".to_string());
    }
    let (mut format, mut channels, mut bits) = (1u16, 1usize, 16usize);
    let mut i = 12;
    while i + 8 <= b.len() {
        let id = &b[i..i + 4];
        let size = u32le(i + 4).unwrap_or(0) as usize;
        let body = i + 8;
        if id == b"fmt " {
            format = u16le(body).ok_or("short WAV")?;
            channels = u16le(body + 2).ok_or("short WAV")?.max(1) as usize;
            bits = u16le(body + 14).ok_or("short WAV")? as usize;
            if format == 0xFFFE {
                format = u16le(body + 24).unwrap_or(1);
            }
        } else if id == b"data" {
            let data = &b[body..body.saturating_add(size).min(b.len())];
            let bytes = bits / 8;
            if bytes == 0 || bytes > 4 {
                return Err(format!("{bits}-bit WAV is not supported"));
            }
            let mut out = Vec::with_capacity(data.len() / (bytes * channels));
            for frame in data.chunks_exact(bytes * channels) {
                let s = &frame[..bytes];
                out.push(match (format, bytes) {
                    (3, 4) => f32::from_le_bytes([s[0], s[1], s[2], s[3]]),
                    (_, 1) => (s[0] as f32 - 128.0) / 128.0,
                    (_, 2) => i16::from_le_bytes([s[0], s[1]]) as f32 / 32768.0,
                    (_, 3) => (i32::from_le_bytes([0, s[0], s[1], s[2]]) >> 8) as f32 / 8388608.0,
                    _ => i32::from_le_bytes([s[0], s[1], s[2], s[3]]) as f32 / 2147483648.0,
                });
            }
            return Ok(out);
        }
        i = body.saturating_add(size).saturating_add(size & 1);
    }
    Err("the WAV file has no audio".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The amplitude of harmonic h of one cycle.
    fn harmonic(w: &[f32], h: usize) -> f32 {
        let (mut re, mut im) = (0.0f64, 0.0f64);
        for (i, x) in w[..FRAME].iter().enumerate() {
            let p = std::f64::consts::TAU * ((i * h) % FRAME) as f64 / FRAME as f64;
            re += *x as f64 * p.cos();
            im += *x as f64 * p.sin();
        }
        (2.0 * (re * re + im * im).sqrt() / FRAME as f64) as f32
    }

    #[test]
    fn every_builtin_is_sane() {
        for i in 0..builtin_count() {
            let t = builtin(i);
            assert!(t.frames() >= 1);
            for f in 0..t.frames() {
                let w = t.frame(f);
                let peak = w.iter().fold(0.0f32, |a, x| a.max(x.abs()));
                assert!(w.iter().all(|x| x.is_finite()), "{} frame {f}", t.name);
                assert!(peak > 0.5 && peak <= 1.0, "{} frame {f} peaks at {peak}", t.name);
                let dc: f32 = w.iter().sum::<f32>() / FRAME as f32;
                assert!(dc.abs() < 1e-3, "{} frame {f} has DC {dc}", t.name);
            }
        }
    }

    #[test]
    fn mips_are_band_limited() {
        let t = builtin(0); // Basic Shapes: the saw is in the middle
        let saw = t.frames() / 2;
        assert!(harmonic(t.mip(0, saw), 900) > 1e-4);
        for m in 1..MIPS {
            let keep = HARMONICS >> m;
            let w = t.mip(m, saw);
            assert!(harmonic(w, keep) > 1e-4, "level {m} lost harmonic {keep}");
            assert!(harmonic(w, keep + 1) < 1e-4, "level {m} kept harmonic {}", keep + 1);
            assert_eq!(w[FRAME], w[0]);
        }
    }

    #[test]
    fn mip_choice_never_aliases() {
        for sr in [44100.0f32, 48000.0, 96000.0] {
            for note in 0..136 {
                let hz = 440.0 * 2f32.powf((note as f32 - 69.0) / 12.0);
                let m = Wavetable::mip_for(hz, sr);
                let top = (HARMONICS >> m).max(1) as f32 * hz;
                assert!(top <= sr * 0.5 || m == MIPS - 1, "{hz} Hz at {sr}: {top}");
            }
        }
    }

    #[test]
    fn harmonics_recipe_and_wav() {
        let t = from_harmonics("x", &[vec![1.0], vec![0.0, 1.0]], 16).unwrap();
        let w = Wavetable::from_user(&t);
        assert_eq!(w.frames(), 16);
        assert!(harmonic(w.frame(0), 1) > 0.9 && harmonic(w.frame(0), 2) < 0.01);
        assert!(harmonic(w.frame(15), 2) > 0.9 && harmonic(w.frame(15), 1) < 0.01);
        assert!(from_harmonics("x", &[vec![0.0]], 4).is_err());

        let mut wav = Vec::new();
        let n = FRAME * 2;
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&((36 + n * 2) as u32).to_le_bytes());
        wav.extend_from_slice(b"WAVEfmt ");
        wav.extend_from_slice(&16u32.to_le_bytes());
        for v in [1u16, 1] {
            wav.extend_from_slice(&v.to_le_bytes());
        }
        wav.extend_from_slice(&44100u32.to_le_bytes());
        wav.extend_from_slice(&88200u32.to_le_bytes());
        for v in [2u16, 16] {
            wav.extend_from_slice(&v.to_le_bytes());
        }
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&((n * 2) as u32).to_le_bytes());
        for i in 0..n {
            let s = (TAU * i as f32 / FRAME as f32).sin();
            wav.extend_from_slice(&((s * 30000.0) as i16).to_le_bytes());
        }
        let t = from_wav("sine", &wav).unwrap();
        assert_eq!(t.samples.len(), n);
        assert!(from_wav("bad", b"nope").is_err());
    }
}
