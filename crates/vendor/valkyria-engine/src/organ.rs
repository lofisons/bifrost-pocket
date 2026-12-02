//! The organ section: four organs behind one set of drawbars, and a rotary
//! speaker.
//!
//! * **Tonewheel**: a generator of 91 wheels that always turn. Keys do not
//!   start oscillators, they close nine contacts each, and all the sound does
//!   is add up how strongly every wheel is wired to the output. The cost is
//!   the same for one key and for sixty-one.
//! * **Transistor V / F**: divide-down organs. Twelve top oscillators; every
//!   lower octave is the same phase shifted down, so octaves stay locked.
//! * **Pipe**: one free-running, slightly detuned pipe per rank and key.
//!
//! All four feed the vibrato scanner (a modulated delay) and then the rotary
//! speaker. Nothing here allocates, locks or panics once `new` has returned.

use crate::params;
use crate::shared::Ctl;
use std::f32::consts::{PI, TAU};

const WHEELS: usize = 91;
/// The wheels, padded to a multiple of eight so the generator loop vectorises.
const NW: usize = 96;
/// Tones of a divide-down organ, or keys of a pipe rank.
const NT: usize = 128;
const ROWS: usize = 9;
/// Parameters and contacts are looked at this often, in samples.
const CHUNK: usize = 32;
/// Contacts on their way to closing or opening.
const PEND: usize = 1536;
const TAB: usize = 2048;
const TAB1: usize = TAB + 1;
/// Band-limited copies of each wave: 256, 128, .. 1 harmonics.
const LEVELS: usize = 9;
/// The highest tone the top oscillators of a divide-down organ make
/// (semitones above C0): higher footages break back an octave.
const TOP_TONE: i32 = 107;

const TONEWHEEL: usize = 0;
const VOX: usize = 1;
const FARF: usize = 2;
const PIPE: usize = 3;

const W_VOX_FLUTE: usize = 0;
const W_VOX_REED: usize = 1;
const W_FARF: usize = 2;
const W_PRINCIPAL: usize = 3;
const W_FLUTE: usize = 4;
const W_STOPPED: usize = 5;
const WAVES: usize = 6;

/// Semitones from the key to each drawbar's pitch: 16', 5 1/3', 8', 4',
/// 2 2/3', 2', 1 3/5', 1 1/3', 1'.
const BAR_OFFS: [i32; 9] = [-12, 7, 0, 12, 19, 24, 28, 31, 36];
/// A drawbar is a tapped transformer: about 3 dB a step, and off at 0.
const TAPER: [f32; 9] = [0.0, 0.0891, 0.1259, 0.1778, 0.2512, 0.3548, 0.5012, 0.7079, 1.0];
/// Teeth of the driving and driven gear for C..B: why a tonewheel organ is
/// not quite in equal temperament.
const GEARS: [(f32, f32); 12] = [
    (85.0, 104.0),
    (71.0, 82.0),
    (67.0, 73.0),
    (105.0, 108.0),
    (103.0, 100.0),
    (84.0, 77.0),
    (74.0, 64.0),
    (98.0, 80.0),
    (96.0, 74.0),
    (88.0, 64.0),
    (67.0, 46.0),
    (108.0, 70.0),
];

/// Transistor V: the footages a key reaches (16', 8', 4', 2', 5 1/3',
/// 2 2/3', 1 3/5', 1'); the mixture drawbars pick several of them.
const VOX_OFFS: [i32; 8] = [-12, 0, 12, 24, 7, 19, 28, 36];
/// Transistor F: 16', 8', 4', 2 2/3'.
const FARF_OFFS: [i32; 4] = [-12, 0, 12, 19];
/// Transistor F's tabs, one per drawbar: (footage bus, 0 low / 1 band /
/// 2 high pass, corner in Hz, Q, level). Bass 16, Strings 16, Flute 8,
/// Oboe 8, Trumpet 8, Strings 8, Flute 4, Strings 4, 2 2/3.
const FARF_VOICES: [(usize, u8, f32, f32, f32); 9] = [
    (0, 0, 220.0, 0.8, 1.9),
    (0, 2, 500.0, 0.7, 1.4),
    (1, 0, 600.0, 0.9, 1.5),
    (1, 1, 900.0, 0.9, 1.8),
    (1, 0, 2800.0, 1.7, 1.2),
    (1, 2, 800.0, 0.7, 1.3),
    (2, 0, 1200.0, 0.9, 1.3),
    (2, 2, 1200.0, 0.7, 1.2),
    (3, 0, 2000.0, 0.9, 1.0),
];

/// Pipe ranks, one per drawbar: (wave, harmonic of the 8' pitch, level,
/// detune in cents, the partial the chiff spits at). Mutations are tuned
/// pure, as pipes are.
const RANKS: [(usize, f32, f32, f32, u32); 9] = [
    (W_STOPPED, 0.5, 1.0, -1.0, 3),
    (W_STOPPED, 1.5, 0.55, 0.6, 3),
    (W_PRINCIPAL, 1.0, 1.0, 0.0, 2),
    (W_PRINCIPAL, 2.0, 0.8, 1.3, 2),
    (W_FLUTE, 3.0, 0.5, -0.8, 2),
    (W_PRINCIPAL, 4.0, 0.6, 1.9, 2),
    (W_FLUTE, 5.0, 0.4, 0.5, 2),
    (W_FLUTE, 6.0, 0.4, -1.4, 2),
    (W_PRINCIPAL, 8.0, 0.45, 2.4, 2),
];

/// Level of one fully drawn drawbar of one key, per model: a single key with
/// 888000000 peaks near -12 dBFS.
const LEVEL: [f32; 4] = [0.1045, 0.1045, 0.115, 0.12];
/// How quickly more closed contacts load the output down (in drawbars): the
/// reason a ten-finger chord is not ten times a single key.
const LOAD: [f32; 4] = [20.0, 20.0, 11.0, 30.0];
/// The reed wave is all peak and little body: this evens it with the flute.
const REED: f32 = 1.5;
/// Percussion against one full drawbar: normal, soft.
const PERC_LEVEL: [f32; 2] = [1.6, 0.8];
/// The drawbars drop about 3 dB while normal percussion is on.
const PERC_DUCK: f32 = 0.7;

#[inline]
fn fin(x: f32, or: f32) -> f32 {
    if x.is_finite() {
        x
    } else {
        or
    }
}

/// Denormals cost a hundred times a normal number on some machines, and
/// every filter here ends up there once the keys are released.
#[inline]
fn tiny(x: f32) -> f32 {
    if x.abs() < 1e-15 {
        0.0
    } else {
        x
    }
}

#[inline]
fn par(p: &[f32], i: usize, or: f32) -> f32 {
    fin(p.get(i).copied().unwrap_or(or), or)
}

#[inline]
fn bump(c: &mut u8, up: bool) {
    *c = if up { c.saturating_add(1) } else { c.saturating_sub(1) };
}

/// A key outside the 61 of the manual plays the nearest octave inside it.
fn tw_key(note: usize) -> usize {
    let mut k = note as i32 - 36;
    while k < 0 {
        k += 12;
    }
    while k > 60 {
        k -= 12;
    }
    k as usize
}

/// Which wheel a key's contact for one drawbar is wired to. The manual has
/// no wires to the lowest twelve wheels (16' folds up in the bottom octave)
/// and there are no wheels past 91 (the high drawbars fold down at the top).
fn tw_wheel(key: usize, bar: usize) -> usize {
    let mut w = key as i32 + 12 + BAR_OFFS[bar];
    if w < 12 {
        w += 12;
    }
    while w > WHEELS as i32 - 1 {
        w -= 12;
    }
    w as usize
}

fn wheel_hz(w: usize) -> f32 {
    // the motor turns 20 times a second; wheels have 2..128 teeth, and the
    // top seven have 192 on the gears of the notes a fourth above
    if w < 84 {
        let g = GEARS[w % 12];
        20.0 * g.0 / g.1 * (2u32 << (w / 12)) as f32
    } else {
        let g = GEARS[w - 84 + 5];
        20.0 * g.0 / g.1 * 192.0
    }
}

/// The tone a divide-down key reaches for one footage.
fn tone(note: usize, off: i32) -> usize {
    let mut t = note as i32 + off - 12;
    while t < 0 {
        t += 12;
    }
    while t > TOP_TONE {
        t -= 12;
    }
    t as usize
}

/// Which band-limited copy of a wave is safe at `f` (cycles per sample).
#[inline]
fn level_for(f: f32) -> Option<usize> {
    let allowed = 0.45 / f.max(1e-9);
    if allowed < 1.0 {
        return None;
    }
    let mut lev = 0;
    while lev < LEVELS - 1 && ((256 >> lev) as f32) > allowed {
        lev += 1;
    }
    Some(lev)
}

#[inline]
fn look(t: &[f32; TAB1], ph: u32) -> f32 {
    let i = (ph >> 21) as usize;
    let f = (ph & 0x1f_ffff) as f32 * (1.0 / 2_097_152.0);
    let a = t[i];
    a + (t[i + 1] - a) * f
}

static SILENT: [f32; TAB1] = [0.0; TAB1];

struct Tables {
    d: Vec<f32>,
}

impl Tables {
    fn harmonic(wave: usize, n: usize) -> f32 {
        let x = n as f32;
        match wave {
            // a divider's square through a heavy low pass
            W_VOX_FLUTE => match n {
                1 => 1.0,
                2 => 0.03,
                3 => 0.1,
                5 => 0.03,
                7 => 0.01,
                _ => 0.0,
            },
            // the unfiltered side: all harmonics, the even ones a little shy
            W_VOX_REED => (if n.is_multiple_of(2) { 0.8 } else { 1.0 }) / x / (1.0 + (x / 20.0) * (x / 20.0)),
            // three squares an octave apart, 1 : 1/2 : 1/4, make a staircase:
            // a sawtooth without every eighth harmonic
            W_FARF => {
                if n.is_multiple_of(8) {
                    0.0
                } else {
                    1.0 / x / (1.0 + (x / 40.0) * (x / 40.0))
                }
            }
            W_PRINCIPAL => x.powf(-1.1) * (-x / 9.0).exp(),
            W_FLUTE => match n {
                1 => 1.0,
                2..=10 => 1.6 / (x * x * x),
                _ => 0.0,
            },
            // a stopped pipe has almost no even harmonics
            _ => {
                if n > 15 {
                    0.0
                } else if n % 2 == 1 {
                    x.powf(-1.8)
                } else {
                    0.02 / x
                }
            }
        }
    }

    fn new() -> Tables {
        let mut sin = vec![0.0f32; TAB];
        for (i, s) in sin.iter_mut().enumerate() {
            *s = (i as f64 / TAB as f64 * std::f64::consts::TAU).sin() as f32;
        }
        let mut d = vec![0.0f32; WAVES * LEVELS * TAB1];
        let mut acc = vec![0.0f32; TAB];
        for wave in 0..WAVES {
            acc.fill(0.0);
            let mut h = 1;
            // from the copy with one harmonic up to the one with all of them
            for lev in (0..LEVELS).rev() {
                while h <= 256 >> lev {
                    let a = Self::harmonic(wave, h);
                    if a != 0.0 {
                        for (i, v) in acc.iter_mut().enumerate() {
                            *v += a * sin[(i * h) & (TAB - 1)];
                        }
                    }
                    h += 1;
                }
                let at = (wave * LEVELS + lev) * TAB1;
                d[at..at + TAB].copy_from_slice(&acc);
            }
            let peak = acc.iter().fold(1e-6f32, |m, v| m.max(v.abs()));
            for lev in 0..LEVELS {
                let at = (wave * LEVELS + lev) * TAB1;
                for v in &mut d[at..at + TAB] {
                    *v /= peak;
                }
                d[at + TAB] = d[at];
            }
        }
        Tables { d }
    }

    #[inline]
    fn get(&self, wave: usize, lev: usize) -> &[f32; TAB1] {
        let at = (wave * LEVELS + lev) * TAB1;
        self.d.get(at..at + TAB1).and_then(|s| s.try_into().ok()).unwrap_or(&SILENT)
    }
}

/// A state variable filter that stays stable at any corner and sample rate.
#[derive(Clone, Copy, Default)]
struct Svf {
    a1: f32,
    a2: f32,
    a3: f32,
    k: f32,
    s1: f32,
    s2: f32,
}

impl Svf {
    fn new(sr: f32, hz: f32, q: f32) -> Svf {
        // a corner below a fifth of the sample rate also keeps the states
        // from falling into denormals between two flushes
        let g = (PI * hz.min(0.2 * sr) / sr).tan();
        let k = 1.0 / q;
        let a1 = 1.0 / (1.0 + g * (g + k));
        Svf { a1, a2: g * a1, a3: g * g * a1, k, s1: 0.0, s2: 0.0 }
    }

    /// (low, band, high)
    #[inline]
    fn tick(&mut self, x: f32) -> (f32, f32, f32) {
        let v3 = x - self.s2;
        let v1 = self.a1 * self.s1 + self.a2 * v3;
        let v2 = self.s2 + self.a2 * self.s1 + self.a3 * v3;
        self.s1 = 2.0 * v1 - self.s1;
        self.s2 = 2.0 * v2 - self.s2;
        (v2, v1, x - self.k * v1 - v2)
    }

    fn flush(&mut self) {
        self.s1 = tiny(self.s1);
        self.s2 = tiny(self.s2);
    }

    fn reset(&mut self) {
        self.s1 = 0.0;
        self.s2 = 0.0;
    }
}

struct Delay {
    buf: Vec<f32>,
    mask: usize,
    w: usize,
}

impl Delay {
    fn new(samples: usize) -> Delay {
        let n = samples.max(16).next_power_of_two();
        Delay { buf: vec![0.0; n], mask: n - 1, w: 0 }
    }

    #[inline]
    fn write(&mut self, x: f32) {
        let i = self.w & self.mask;
        if let Some(s) = self.buf.get_mut(i) {
            *s = tiny(x);
        }
        self.w = self.w.wrapping_add(1);
    }

    #[inline]
    fn at(&self, back: usize) -> f32 {
        let i = self.w.wrapping_sub(1).wrapping_sub(back) & self.mask;
        self.buf.get(i).copied().unwrap_or(0.0)
    }

    #[inline]
    fn lin(&self, d: f32) -> f32 {
        let d = d.max(0.0);
        let k = d as usize;
        let f = d - k as f32;
        let a = self.at(k);
        a + (self.at(k + 1) - a) * f
    }

    /// Third-order: a doppler shift on a linear read dulls and brightens the
    /// treble as it goes.
    #[inline]
    fn herm(&self, d: f32) -> f32 {
        let d = d.max(1.0);
        let k = d as usize;
        let f = d - k as f32;
        let (ym, y0, y1, y2) = (self.at(k - 1), self.at(k), self.at(k + 1), self.at(k + 2));
        let c1 = 0.5 * (y1 - ym);
        let c2 = ym - 2.5 * y0 + 2.0 * y1 - 0.5 * y2;
        let c3 = 0.5 * (y2 - ym) + 1.5 * (y0 - y1);
        ((c3 * f + c2) * f + c1) * f + y0
    }

    fn clear(&mut self) {
        self.buf.fill(0.0);
    }
}

/// The vibrato scanner: the signal goes down a delay line and a pickup sweeps
/// along its taps and back. Vibrato is the pickup alone, chorus adds the
/// undelayed signal. The same unit serves the other models as their vibrato
/// (a common delay sweep is what bending every oscillator together is).
struct Scanner {
    line: Delay,
    sr: f32,
    ph: f32,
    depth: f32,
    mix: f32,
    am: f32,
}

impl Scanner {
    fn new(sr: f32) -> Scanner {
        Scanner { line: Delay::new((sr * 0.004) as usize + 8), sr, ph: 0.0, depth: 0.0, mix: 0.0, am: 0.0 }
    }

    /// `depth` is the sweep in samples, `shape` 0 for a sine-like sweep and
    /// towards 1 for the scanner's triangle.
    fn run(&mut self, x: &mut [f32], hz: f32, depth: f32, mix: f32, am: f32, shape: f32) {
        let inc = hz / self.sr;
        let k = 1.0 - (-1.0 / (self.sr * 0.02)).exp();
        for v in x.iter_mut() {
            self.ph += inc;
            if self.ph >= 1.0 {
                self.ph -= 1.0;
            }
            self.depth += (depth - self.depth) * k;
            self.mix += (mix - self.mix) * k;
            self.am += (am - self.am) * k;
            let t = 1.0 - (2.0 * self.ph - 1.0).abs();
            let s = t * t * (3.0 - 2.0 * t);
            let lfo = s + (t - s) * shape;
            let dry = *v;
            self.line.write(dry);
            let wet = self.line.herm(2.0 + self.depth * lfo);
            *v = (wet * (1.0 - 0.45 * self.mix) + dry * 0.55 * self.mix) * (1.0 - self.am * lfo);
        }
        self.depth = tiny(self.depth);
        self.mix = tiny(self.mix);
        self.am = tiny(self.am);
    }
}

#[derive(Clone, Copy, Default)]
struct Rotor {
    /// Radians.
    angle: f32,
    /// Turns a second.
    speed: f32,
}

impl Rotor {
    /// A motor against a flywheel: the speed closes in on its target, more
    /// slowly when coasting down than when driven up.
    fn turn(&mut self, target: f32, up: f32, down: f32, dt: f32) {
        let tau = if target > self.speed { up } else { down };
        self.speed += (target - self.speed) * (1.0 - (-dt / tau).exp());
        if target == 0.0 && self.speed < 0.01 {
            self.speed = 0.0;
        }
        self.angle += TAU * self.speed * dt;
        if self.angle >= TAU {
            self.angle -= TAU;
        }
    }
}

/// What one microphone hears of the rotors at one instant: horn delay, gain
/// and brightness, the cabinet reflection's delay and gain, drum delay and
/// gain. Interpolated between chunks, so neither the rotors nor the depth
/// knob ever step.
type Mic = [f32; 7];

/// The rotary speaker: an overdriven tube amplifier, a crossover at 800 Hz,
/// a treble horn and a bass drum turning at their own speeds, and a pair of
/// microphones.
struct Rotary {
    sr: f32,
    /// 0 bypassed .. 1 through the cabinet.
    mix: f32,
    started: bool,
    drive: f32,
    depth: f32,
    pre: f32,
    post: f32,
    // the clipper is anti-aliased by integrating it between samples, which
    // needs more digits than f32 has
    u1: f64,
    f1: f64,
    xover: Svf,
    horn_lp: Svf,
    horn_peak: Svf,
    drum_peak: Svf,
    horn_line: Delay,
    drum_line: Delay,
    horn: Rotor,
    drum: Rotor,
    mic: [Mic; 2],
    dull: [f32; 2],
    refl: [f32; 2],
    k_dull: f32,
    k_refl: f32,
}

const BIAS: f64 = 0.15;
/// Makes the cabinet about as loud as the bypass.
const WET: f32 = 0.53;

fn ln_cosh(x: f64) -> f64 {
    let a = x.abs();
    a + (-2.0 * a).exp().ln_1p() - std::f64::consts::LN_2
}

impl Rotary {
    fn new(sr: f32) -> Rotary {
        let line = (sr * 0.008) as usize + 8;
        Rotary {
            sr,
            mix: 0.0,
            started: false,
            drive: 0.0,
            depth: 0.7,
            pre: 0.6,
            post: 1.0 / 0.6,
            u1: BIAS,
            f1: ln_cosh(BIAS),
            // Q 0.5: low minus high is then flat, as a crossover should be
            xover: Svf::new(sr, 800.0, 0.5),
            horn_lp: Svf::new(sr, 6000.0, 0.7),
            horn_peak: Svf::new(sr, 1500.0, 1.2),
            drum_peak: Svf::new(sr, 170.0, 1.0),
            horn_line: Delay::new(line),
            drum_line: Delay::new(line),
            // at rest a little to one side each, as they never stop square
            horn: Rotor { angle: 0.5, speed: 0.0 },
            drum: Rotor { angle: 0.7, speed: 0.0 },
            mic: [[0.0; 7]; 2],
            dull: [0.0; 2],
            refl: [0.0; 2],
            k_dull: 1.0 - (-TAU * 1500.0 / sr).exp(),
            k_refl: 1.0 - (-TAU * 2500.0 / sr).exp(),
        }
    }

    fn clear(&mut self) {
        self.horn_line.clear();
        self.drum_line.clear();
        for f in [&mut self.xover, &mut self.horn_lp, &mut self.horn_peak, &mut self.drum_peak] {
            f.reset();
        }
        self.dull = [0.0; 2];
        self.refl = [0.0; 2];
        self.u1 = BIAS;
        self.f1 = ln_cosh(BIAS);
    }

    fn mics(&self) -> [Mic; 2] {
        let depth = self.depth;
        let (sh, ch) = self.horn.angle.sin_cos();
        let (sd, cd) = self.drum.angle.sin_cos();
        // close microphones sit wide apart and hear the horn come and go;
        // distant ones hear mostly the room
        let (st, ct) = ((25.0 + 65.0 * depth) * PI / 180.0).sin_cos();
        let a = 0.3 + 0.6 * depth;
        let a_norm = 1.0 / (1.0 - a + 0.375 * a);
        let ad = 0.15 + 0.45 * depth;
        let ad_norm = 1.0 / (1.0 - 0.5 * ad);
        // the horn's mouth is 19 cm from the axis: 0.55 ms of sound
        let rh = 0.00055 * (0.6 + 0.4 * depth) * self.sr;
        let rd = 0.00035 * (0.6 + 0.4 * depth) * self.sr;
        let mut out = [[0.0; 7]; 2];
        for (m, o) in out.iter_mut().enumerate() {
            let side = if m == 0 { 1.0 } else { -1.0 };
            let c = ch * ct + side * sh * st;
            let face = 0.5 + 0.5 * c;
            // the drum turns the other way
            let c2 = cd * ct - side * sd * st;
            *o = [
                0.0011 * self.sr - rh * c,
                (1.0 - a + a * face * face) * a_norm,
                1.0 - 0.85 * (1.0 - face),
                // off the back of the cabinet: further, and moving the
                // opposite way, which is what makes Fast shimmer
                0.0022 * self.sr + rh * c,
                0.5 * (1.0 - face) * a,
                0.0011 * self.sr - rd * c2,
                (1.0 - ad + ad * (0.5 + 0.5 * c2)) * ad_norm,
            ];
        }
        out
    }

    /// Add `x` to `l` and `r`: as it is when bypassed (mode 0), else through
    /// the cabinet with the rotors stopped (1), slow (2) or fast (3).
    #[allow(clippy::needless_range_loop)]
    fn run(&mut self, mode: usize, drive: f32, depth: f32, x: &[f32], l: &mut [f32], r: &mut [f32]) {
        let on = mode != 0;
        if !on && self.mix == 0.0 {
            for ((l, r), x) in l.iter_mut().zip(r.iter_mut()).zip(x) {
                *l += x;
                *r += x;
            }
            return;
        }
        let n = x.len().max(1) as f32;
        let dt = n / self.sr;
        let (horn_to, drum_to) = match mode {
            3 => (6.75, 5.9),
            2 => (0.8, 0.7),
            _ => (0.0, 0.0),
        };
        let fresh = !self.started || self.mix == 0.0;
        if !self.started {
            // the cabinet has been running since before the first note
            self.started = true;
            self.horn.speed = horn_to;
            self.drum.speed = drum_to;
            self.depth = depth;
            self.drive = drive;
        }
        // the horn weighs little and follows in under a second; the drum
        // takes several, and the two drifting apart is the swell
        self.horn.turn(horn_to, 0.25, 0.4, dt);
        self.drum.turn(drum_to, 1.3, 1.6, dt);
        let k = 1.0 - (-dt / 0.03).exp();
        self.depth += (depth - self.depth) * k;
        self.drive += (drive - self.drive) * k;

        let to = self.mics();
        if fresh {
            self.mic = to;
        }
        let mut cur = self.mic;
        let mut step = [[0.0f32; 7]; 2];
        for m in 0..2 {
            for j in 0..7 {
                step[m][j] = (to[m][j] - cur[m][j]) / n;
            }
        }
        // from almost clean to a cranked amplifier, without getting as much
        // louder as it gets dirtier
        let pre_to = 0.6 * 40f32.powf(self.drive);
        let post_to = 1.0 / (0.6 * (pre_to / 0.6).powf(0.4));
        if fresh {
            self.pre = pre_to;
            self.post = post_to;
        }
        let (pre_step, post_step) = ((pre_to - self.pre) / n, (post_to - self.post) / n);
        let mix_to = if on { 1.0 } else { 0.0 };
        let k_mix = 1.0 - (-1.0 / (self.sr * 0.01)).exp();
        let bleed = 0.1 + 0.35 * (1.0 - self.depth);
        let wet = WET / (1.0 + bleed);
        let offset = BIAS.tanh() as f32;

        for i in 0..x.len().min(l.len()).min(r.len()) {
            self.pre += pre_step;
            self.post += post_step;
            for m in 0..2 {
                for j in 0..7 {
                    cur[m][j] += step[m][j];
                }
            }
            // the tube stage, a little lopsided so it makes even harmonics
            let u = (x[i] * self.pre) as f64 + BIAS;
            let f = ln_cosh(u);
            let du = u - self.u1;
            let y = if du.abs() > 1e-5 { (f - self.f1) / du } else { (0.5 * (u + self.u1)).tanh() };
            self.u1 = u;
            self.f1 = f;
            let y = (y as f32 - offset) * self.post;

            let (low, _, high) = self.xover.tick(y);
            // the horn: no treble past 6 kHz and a honk around 1.5 kHz
            let (h, _, _) = self.horn_lp.tick(-high);
            let (_, hb, _) = self.horn_peak.tick(h);
            self.horn_line.write(h + 0.5 * hb);
            // the drum in its wooden box
            let (_, db, _) = self.drum_peak.tick(low);
            self.drum_line.write(low + 0.4 * db);

            let mut o = [0.0f32; 2];
            for m in 0..2 {
                let c = &cur[m];
                let s = self.horn_line.herm(c[0]);
                self.dull[m] += self.k_dull * (s - self.dull[m]);
                // facing away, the horn is not only quieter but duller
                let direct = (self.dull[m] + (s - self.dull[m]) * c[2]) * c[1];
                let s2 = self.horn_line.lin(c[3]);
                self.refl[m] += self.k_refl * (s2 - self.refl[m]);
                let drum = self.drum_line.lin(c[5]) * c[6];
                o[m] = direct + self.refl[m] * c[4] + drum;
            }
            self.mix += (mix_to - self.mix) * k_mix;
            let dry = x[i] * (1.0 - self.mix);
            l[i] += dry + (o[0] + bleed * o[1]) * wet * self.mix;
            r[i] += dry + (o[1] + bleed * o[0]) * wet * self.mix;
        }
        self.mic = to;
        self.pre = pre_to;
        self.post = post_to;
        if (mix_to - self.mix).abs() < 1e-4 {
            self.mix = mix_to;
            if !on {
                // nothing stale to come back when it is switched on again
                self.clear();
            }
        }
        for f in [&mut self.xover, &mut self.horn_lp, &mut self.horn_peak, &mut self.drum_peak] {
            f.flush();
        }
        for v in self.dull.iter_mut().chain(self.refl.iter_mut()) {
            *v = tiny(*v);
        }
    }
}

struct Ids {
    model: usize,
    db: [usize; 9],
    perc: usize,
    perc_fast: usize,
    perc_soft: usize,
    vibrato: usize,
    click: usize,
    leak: usize,
    rotary: usize,
    drive: usize,
    depth: usize,
}

/// A contact that will close or open `t` samples from now.
#[derive(Clone, Copy)]
struct Pend {
    t: u32,
    note: u8,
    bit: u8,
    close: bool,
}

/// The tonewheel generator: every wheel a rotating vector, and how loudly it
/// reaches the drawbars (`g` going to `t`) and the percussion (`gp`, `tp`).
struct Wheels {
    re: [f32; NW],
    im: [f32; NW],
    c: [f32; NW],
    s: [f32; NW],
    g: [f32; NW],
    t: [f32; NW],
    gp: [f32; NW],
    tp: [f32; NW],
    hz: [f32; NW],
    level: [f32; NW],
}

pub struct Organ {
    sr: f32,
    id: Ids,
    tabs: Tables,

    down: [bool; 128],
    /// Which of a key's contacts are closed, a bit per drawbar (the
    /// tonewheel) or bit 0 alone (the others).
    closed: [u16; 128],
    nclosed: u32,
    pend: [Pend; PEND],
    pn: usize,
    rng: u32,

    model: usize,
    want: usize,
    fade: f32,
    live: bool,
    tail: u32,
    dirty: bool,
    /// Samples for which levels move slowly: a drawbar, not a contact.
    slow: u32,

    dbt: [f32; 9],
    dbs: [f32; 9],
    perc: usize,
    perc_soft: bool,
    click: f32,
    leak: f32,
    bend: f32,
    bend_wait: u32,
    /// Cycles per sample for 1 Hz, bend included.
    pitch_k: f32,

    wheels: Wheels,
    /// How many closed contacts wire each drawbar (or footage, or rank) to
    /// each wheel (or tone, or pipe).
    cnt: [[u8; NT]; ROWS],
    /// The same for the percussion, 2nd and 3rd harmonic.
    cntp: [[u8; NW]; 2],
    nperc: u32,
    penv: f32,
    osc_live: bool,
    perc_live: bool,

    gr: [[f32; NT]; ROWS],
    tr: [[f32; NT]; ROWS],
    row_live: [bool; ROWS],
    f0: [f32; 12],
    mph: [u32; 12],
    minc: [u32; 12],
    finc: [f32; 12],
    pph: [[u32; NT]; ROWS],
    chiff: [[f32; NT]; ROWS],
    pfreq: [[f32; NT]; ROWS],
    p_att: [f32; NT],
    p_rel: [f32; NT],
    noise: f32,
    /// Smoothed tone-mix (V) and tab (F) levels.
    mixs: [f32; 9],
    load: f32,
    voices: [Svf; 9],

    scanner: Scanner,
    rotary: Rotary,
}

impl Organ {
    pub fn new(sr: f32) -> Organ {
        let sr = if sr.is_finite() { sr.clamp(8000.0, 768_000.0) } else { 48000.0 };
        let id = Ids {
            model: params::idx("organ.model"),
            db: std::array::from_fn(|i| params::idx(&format!("organ.db{}", i + 1))),
            perc: params::idx("organ.perc"),
            perc_fast: params::idx("organ.perc_fast"),
            perc_soft: params::idx("organ.perc_soft"),
            vibrato: params::idx("organ.vibrato"),
            click: params::idx("organ.click"),
            leak: params::idx("organ.leak"),
            rotary: params::idx("organ.rotary"),
            drive: params::idx("organ.rotary_drive"),
            depth: params::idx("organ.rotary_depth"),
        };
        let mut rng = 0x9e37_79b9u32;
        let mut rnd = move || {
            rng ^= rng << 13;
            rng ^= rng >> 17;
            rng ^= rng << 5;
            (rng >> 8) as f32 * (1.0 / 16_777_216.0)
        };
        let mut wheels = Wheels {
            re: [0.0; NW],
            im: [0.0; NW],
            c: [1.0; NW],
            s: [0.0; NW],
            g: [0.0; NW],
            t: [0.0; NW],
            gp: [0.0; NW],
            tp: [0.0; NW],
            hz: [0.0; NW],
            level: [0.0; NW],
        };
        for w in 0..WHEELS {
            let (s, c) = (rnd() * TAU).sin_cos();
            wheels.re[w] = c;
            wheels.im[w] = s;
            wheels.hz[w] = wheel_hz(w);
            // the top wheels are wired through more resistance
            let high = ((w as f32 - 60.0) / 30.0).max(0.0);
            wheels.level[w] = 1.0 - 0.4 * high * high.sqrt();
        }
        let mut pfreq = [[0.0; NT]; ROWS];
        let mut pph = [[0u32; NT]; ROWS];
        let mut p_att = [0.0; NT];
        let mut p_rel = [0.0; NT];
        for n in 0..NT {
            let et = 440.0 * 2f32.powf((n as f32 - 69.0) / 12.0);
            for r in 0..ROWS {
                // no two pipes are tuned alike, and no two ranks
                let cents = RANKS[r].3 + (rnd() - 0.5) * 2.4;
                let mut hz = et * RANKS[r].1 * 2f32.powf(cents / 1200.0);
                // a rank that runs out of pipes at the top breaks back
                while hz > 8400.0 {
                    hz *= 0.5;
                }
                pfreq[r][n] = hz;
                pph[r][n] = (rnd() * 4_294_967_000.0) as u32;
            }
            // big pipes take their time to speak, and to stop
            let low = ((84.0 - n as f32) / 60.0).clamp(0.0, 1.0);
            p_att[n] = 0.015 + 0.07 * low * low;
            p_rel[n] = 0.05 + 0.06 * low;
        }
        let f0 = std::array::from_fn(|pc| {
            // twelve coils tuned by hand: A is right, the others nearly
            let cents = if pc == 9 { 0.0 } else { (rnd() - 0.5) * 3.0 };
            440.0 * 2f32.powf((pc as f32 - 57.0 + cents / 100.0) / 12.0)
        });
        let mph = std::array::from_fn(|_| (rnd() * 4_294_967_000.0) as u32);
        let mut o = Organ {
            sr,
            id,
            tabs: Tables::new(),
            down: [false; 128],
            closed: [0; 128],
            nclosed: 0,
            pend: [Pend { t: 0, note: 0, bit: 0, close: false }; PEND],
            pn: 0,
            rng: 0x2545_f491,
            model: TONEWHEEL,
            want: TONEWHEEL,
            fade: 1.0,
            live: false,
            tail: 0,
            dirty: true,
            slow: 0,
            dbt: [0.0; 9],
            dbs: [0.0; 9],
            perc: 0,
            perc_soft: false,
            click: 0.3,
            leak: 0.2,
            bend: 0.0,
            bend_wait: 0,
            pitch_k: 1.0 / sr,
            wheels,
            cnt: [[0; NT]; ROWS],
            cntp: [[0; NW]; 2],
            nperc: 0,
            penv: 1.0,
            osc_live: false,
            perc_live: false,
            gr: [[0.0; NT]; ROWS],
            tr: [[0.0; NT]; ROWS],
            row_live: [false; ROWS],
            f0,
            mph,
            minc: [0; 12],
            finc: [0.0; 12],
            pph,
            chiff: [[0.0; NT]; ROWS],
            pfreq,
            p_att,
            p_rel,
            noise: 0.0,
            mixs: [0.0; 9],
            load: 1.0,
            voices: std::array::from_fn(|v| Svf::new(sr, FARF_VOICES[v].2, FARF_VOICES[v].3)),
            scanner: Scanner::new(sr),
            rotary: Rotary::new(sr),
        };
        // the drawbars start where the program has them, not at a fade-in
        for (b, d) in params::defs().iter().filter(|d| d.id.starts_with("organ.db")).enumerate().take(9) {
            o.dbs[b] = TAPER[(d.default.round() as i32).clamp(0, 8) as usize];
        }
        o.dbt = o.dbs;
        o.set_pitch(0.0);
        o
    }

    pub fn note_on(&mut self, note: u8, vel: f32) {
        if note > 127 {
            return;
        }
        self.down[note as usize] = true;
        // the engine asks `active` before it calls `process`
        self.live = true;
        self.key(note, true, fin(vel, 0.8).clamp(0.0, 1.0));
    }

    pub fn note_off(&mut self, note: u8) {
        if note > 127 {
            return;
        }
        self.down[note as usize] = false;
        self.key(note, false, 0.5);
    }

    pub fn all_off(&mut self) {
        self.pn = 0;
        for n in 0..128 {
            self.down[n] = false;
            for bit in 0..9 {
                self.contact(n as u8, bit, false);
            }
        }
    }

    /// Still sounding (a held key, a release, the rotary's tail).
    pub fn active(&self) -> bool {
        self.live || self.tail > 0
    }

    fn rnd(&mut self) -> f32 {
        self.rng ^= self.rng << 13;
        self.rng ^= self.rng >> 17;
        self.rng ^= self.rng << 5;
        (self.rng >> 8) as f32 * (1.0 / 16_777_216.0)
    }

    fn push(&mut self, t: u32, note: u8, bit: u8, close: bool) {
        if self.pn < PEND {
            self.pend[self.pn] = Pend { t, note, bit, close };
            self.pn += 1;
        } else {
            self.contact(note, bit, close);
        }
    }

    /// A key goes down or comes up.
    fn key(&mut self, note: u8, close: bool, vel: f32) {
        // whatever that key was still about to do, it no longer will
        let mut k = 0;
        for i in 0..self.pn {
            if self.pend[i].note != note {
                self.pend[k] = self.pend[i];
                k += 1;
            }
        }
        self.pn = k;
        if self.model != TONEWHEEL {
            self.contact(note, 0, close);
            return;
        }
        // nine contacts under one key never close together: they meet the
        // busbars one after another along the key's travel, sooner when it
        // is struck hard, and some bounce
        let spread = self.sr * if close { 0.004 * (1.0 - 0.75 * vel) } else { 0.002 };
        for bit in 0..9 {
            let t = (self.rnd() * spread) as u32;
            self.push(t, note, bit, close);
            if close && self.click > 0.15 && self.rnd() < 0.35 {
                let open = t + ((0.0002 + 0.0004 * self.rnd()) * self.sr) as u32;
                let again = open + ((0.0002 + 0.0003 * self.rnd()) * self.sr) as u32;
                self.push(open, note, bit, false);
                self.push(again, note, bit, true);
            }
        }
    }

    /// One contact closes or opens: nothing is heard yet, only the wiring
    /// changes.
    fn contact(&mut self, note: u8, bit: u8, close: bool) {
        let n = note as usize & 127;
        let bit = bit.min(8);
        let m = 1u16 << bit;
        if (self.closed[n] & m != 0) == close {
            return;
        }
        self.closed[n] ^= m;
        self.nclosed = if close { self.nclosed.saturating_add(1) } else { self.nclosed.saturating_sub(1) };
        self.dirty = true;
        match self.model {
            TONEWHEEL => {
                let key = tw_key(n);
                bump(&mut self.cnt[bit as usize][tw_wheel(key, bit as usize)], close);
                if bit == 8 {
                    // the 1' contact is the one the percussion borrows
                    bump(&mut self.cntp[0][tw_wheel(key, 3)], close);
                    bump(&mut self.cntp[1][tw_wheel(key, 4)], close);
                    self.nperc = if close { self.nperc.saturating_add(1) } else { self.nperc.saturating_sub(1) };
                }
            }
            VOX => {
                for (f, off) in VOX_OFFS.iter().enumerate() {
                    bump(&mut self.cnt[f][tone(n, *off)], close);
                }
            }
            FARF => {
                for (f, off) in FARF_OFFS.iter().enumerate() {
                    bump(&mut self.cnt[f][tone(n, *off)], close);
                }
            }
            _ => {
                for r in 0..ROWS {
                    if close && self.cnt[r][n] == 0 {
                        self.chiff[r][n] = 1.0;
                    }
                    bump(&mut self.cnt[r][n], close);
                }
            }
        }
    }

    /// Become another organ, with the keys that are down still down.
    fn switch_model(&mut self, model: usize) {
        self.model = model;
        self.pn = 0;
        self.closed = [0; 128];
        self.nclosed = 0;
        self.nperc = 0;
        self.cnt = [[0; NT]; ROWS];
        self.cntp = [[0; NW]; 2];
        self.wheels.g = [0.0; NW];
        self.wheels.t = [0.0; NW];
        self.wheels.gp = [0.0; NW];
        self.wheels.tp = [0.0; NW];
        self.gr = [[0.0; NT]; ROWS];
        self.tr = [[0.0; NT]; ROWS];
        self.chiff = [[0.0; NT]; ROWS];
        self.row_live = [false; ROWS];
        self.osc_live = false;
        self.perc_live = false;
        self.snap_mix();
        for v in &mut self.voices {
            v.reset();
        }
        self.dirty = true;
        for n in 0..128 {
            if self.down[n] {
                self.key(n as u8, true, 0.8);
            }
        }
    }

    fn set_pitch(&mut self, bend: f32) {
        self.bend = bend;
        let f = 2f32.powf(bend / 12.0);
        self.pitch_k = f / self.sr;
        let w = &mut self.wheels;
        for i in 0..WHEELS {
            let (s, c) = (TAU * (w.hz[i] * self.pitch_k).min(0.49)).sin_cos();
            w.c[i] = c;
            w.s[i] = s;
        }
        for pc in 0..12 {
            let cycles = self.f0[pc] as f64 * f as f64 / self.sr as f64;
            self.minc[pc] = (cycles * 4_294_967_296.0) as u32;
            self.finc[pc] = cycles as f32;
        }
    }

    /// Close and open the contacts that are due; how long until the next.
    fn apply_due(&mut self) -> u32 {
        let mut next = u32::MAX;
        let mut k = 0;
        for i in 0..self.pn {
            let e = self.pend[i];
            if e.t == 0 {
                self.contact(e.note, e.bit, e.close);
            } else {
                next = next.min(e.t);
                self.pend[k] = e;
                k += 1;
            }
        }
        self.pn = k;
        next
    }

    /// Work out, from the wiring and the drawbars, how loud every wheel,
    /// tone or pipe should be.
    #[allow(clippy::needless_range_loop)]
    fn retarget(&mut self) {
        self.dirty = false;
        let level = LEVEL[self.model & 3];
        match self.model {
            TONEWHEEL => {
                let perc = self.perc != 0;
                let mut direct = [0.0f32; NW];
                let mut total = 0.0;
                for b in 0..9 {
                    if (perc && b == 8) || self.dbs[b] == 0.0 {
                        continue;
                    }
                    for w in 0..WHEELS {
                        direct[w] += self.cnt[b][w] as f32 * self.dbs[b];
                    }
                }
                for w in 0..WHEELS {
                    total += direct[w];
                }
                let load = 1.0 / (1.0 + total / LOAD[TONEWHEEL]);
                let duck = if perc && !self.perc_soft { PERC_DUCK } else { 1.0 };
                // every wheel is faintly everywhere once a key is down, the
                // high ones most
                let bed = self.leak * 0.006 * total.min(1.0);
                let at = |w: i32| if (0..WHEELS as i32).contains(&w) { direct[w as usize] } else { 0.0 };
                let which = (self.perc == 2) as usize;
                let plevel = PERC_LEVEL[self.perc_soft as usize];
                for w in 0..WHEELS {
                    let i = w as i32;
                    // wheels sharing a compartment, four octaves apart, hear
                    // each other best; then the neighbours on the shaft
                    let cross = 0.025 * (at(i - 48) + at(i + 48))
                        + 0.012 * (at(i - 12) + at(i + 12))
                        + 0.008 * (at(i - 1) + at(i + 1));
                    let hiss = bed * if w >= 48 { 1.0 } else { 0.4 };
                    let k = level * self.wheels.level[w] * load;
                    self.wheels.t[w] = (direct[w] + self.leak * cross + hiss) * k * duck;
                    self.wheels.tp[w] = if perc { self.cntp[which][w] as f32 * plevel * k } else { 0.0 };
                }
            }
            VOX => {
                let l = &self.dbs;
                // II = 5 1/3' + 1 3/5', III = 2 2/3' + 2' + 1', IV = 2 2/3' +
                // 2' + 1 3/5' + 1'
                let m = 0.6;
                let foot = [
                    l[0],
                    l[1],
                    l[2],
                    l[3] + m * (l[5] + l[6]),
                    m * l[4],
                    m * (l[5] + l[6]),
                    m * (l[4] + l[6]),
                    m * (l[5] + l[6]),
                ];
                let mut total = 0.0;
                for t in 0..NT {
                    let mut a = 0.0;
                    for f in 0..8 {
                        a += foot[f] * self.cnt[f][t] as f32;
                    }
                    self.tr[0][t] = a;
                    total += a;
                }
                // the bright side stacks up in phase: it loads harder
                let (flute, reed) = self.vox_mix();
                let k = level / (1.0 + total * (flute + 2.0 * REED * reed) / LOAD[VOX]);
                for t in 0..NT {
                    self.tr[0][t] *= k;
                }
                self.row_live[0] |= total > 0.0;
            }
            FARF => {
                // the tabs come after the filters: the buses only carry keys
                let total: f32 = self.dbs.iter().sum::<f32>() * self.nclosed as f32;
                let k = level / (1.0 + total / LOAD[FARF]);
                for f in 0..4 {
                    let mut any = false;
                    for t in 0..NT {
                        self.tr[f][t] = self.cnt[f][t] as f32 * k;
                        any |= self.cnt[f][t] != 0;
                    }
                    self.row_live[f] |= any;
                }
            }
            _ => {
                let mut total = 0.0;
                for r in 0..ROWS {
                    total += self.dbs[r] * RANKS[r].2 * self.nclosed as f32;
                }
                self.load = level / (1.0 + total / LOAD[PIPE]);
                for r in 0..ROWS {
                    let k = self.dbs[r] * RANKS[r].2 * self.load;
                    let mut any = false;
                    for n in 0..NT {
                        self.tr[r][n] = self.cnt[r][n] as f32 * k;
                        any |= self.cnt[r][n] != 0;
                    }
                    self.row_live[r] |= any;
                }
            }
        }
    }

    /// The generator: all wheels turn, and each is heard as much as it is
    /// wired. `k` is how fast a level follows its contacts: the key click.
    #[allow(clippy::needless_range_loop)]
    fn gen_tonewheel(&mut self, k: f32, perc_decay: f32, main: &mut [f32], perc: &mut [f32]) {
        let w = &mut self.wheels;
        let with_perc = self.perc_live || self.perc != 0;
        // the percussion's capacitor: drained while any key holds its
        // contact, recharged only once all are up
        let recharge = 1.0 - (-1.0 / (self.sr * 0.015)).exp();
        for i in 0..main.len().min(perc.len()) {
            let mut a = [0.0f32; 8];
            let mut b = [0.0f32; 8];
            if with_perc {
                for j in 0..NW / 8 {
                    for q in 0..8 {
                        let x = j * 8 + q;
                        let re = w.re[x] * w.c[x] - w.im[x] * w.s[x];
                        let im = w.re[x] * w.s[x] + w.im[x] * w.c[x];
                        w.re[x] = re;
                        w.im[x] = im;
                        let g = w.g[x] + (w.t[x] - w.g[x]) * k;
                        let gp = w.gp[x] + (w.tp[x] - w.gp[x]) * k;
                        w.g[x] = g;
                        w.gp[x] = gp;
                        a[q] += im * g;
                        b[q] += im * gp;
                    }
                }
            } else {
                for j in 0..NW / 8 {
                    for q in 0..8 {
                        let x = j * 8 + q;
                        let re = w.re[x] * w.c[x] - w.im[x] * w.s[x];
                        let im = w.re[x] * w.s[x] + w.im[x] * w.c[x];
                        w.re[x] = re;
                        w.im[x] = im;
                        let g = w.g[x] + (w.t[x] - w.g[x]) * k;
                        w.g[x] = g;
                        a[q] += im * g;
                    }
                }
            }
            main[i] = a.iter().sum();
            if self.nperc == 0 {
                self.penv += (1.0 - self.penv) * recharge;
            } else {
                self.penv *= perc_decay;
            }
            perc[i] = b.iter().sum::<f32>() * self.penv;
        }
        self.penv = self.penv.max(1e-7);
        let (mut live, mut plive) = (false, false);
        for x in 0..WHEELS {
            // rotating a vector a million times lets its length wander
            let m = 1.5 - 0.5 * (w.re[x] * w.re[x] + w.im[x] * w.im[x]);
            w.re[x] *= m;
            w.im[x] *= m;
            if w.t[x] == 0.0 && w.g[x] < 1e-9 {
                w.g[x] = 0.0;
            }
            if w.tp[x] == 0.0 && w.gp[x] < 1e-9 {
                w.gp[x] = 0.0;
            }
            live |= w.g[x] != 0.0 || w.t[x] != 0.0;
            plive |= w.gp[x] != 0.0 || w.tp[x] != 0.0;
        }
        self.osc_live = live || plive;
        self.perc_live = plive;
    }

    /// One bus of a divide-down organ: every tone that some key reaches, at
    /// the phase of its top oscillator shifted down.
    #[allow(clippy::needless_range_loop)]
    fn gen_divided(&mut self, row: usize, waves: [usize; 2], k: f32, a: &mut [f32], b: &mut [f32]) {
        if !self.row_live[row] {
            return;
        }
        let two = waves[0] != waves[1];
        let mut any = false;
        for t in 0..NT {
            let (mut g, to) = (self.gr[row][t], self.tr[row][t]);
            if g == 0.0 && to == 0.0 {
                continue;
            }
            any = true;
            let (pc, oct) = (t % 12, (t / 12) as u32);
            let Some(lev) = level_for(self.finc[pc] * (1u32 << oct) as f32) else {
                self.gr[row][t] = to;
                continue;
            };
            let ta = self.tabs.get(waves[0], lev);
            let (base, inc) = (self.mph[pc], self.minc[pc]);
            if two {
                let tb = self.tabs.get(waves[1], lev);
                for i in 0..a.len().min(b.len()) {
                    let ph = base.wrapping_add(inc.wrapping_mul(i as u32 + 1)) << oct;
                    g += (to - g) * k;
                    a[i] += g * look(ta, ph);
                    b[i] += g * look(tb, ph);
                }
            } else {
                for i in 0..a.len() {
                    let ph = base.wrapping_add(inc.wrapping_mul(i as u32 + 1)) << oct;
                    g += (to - g) * k;
                    a[i] += g * look(ta, ph);
                }
            }
            self.gr[row][t] = if to == 0.0 && g < 1e-7 { 0.0 } else { g };
        }
        self.row_live[row] = any;
    }

    /// Transistor V's last two drawbars: how much flute, how much reed.
    fn vox_mix(&self) -> (f32, f32) {
        // with neither out the real one is silent; here that would make the
        // default registration mute, so it plays the flute
        if self.dbt[7] == 0.0 && self.dbt[8] == 0.0 {
            (1.0, 0.0)
        } else {
            (self.dbt[7], self.dbt[8])
        }
    }

    /// Put the tone drawbars and tabs where the panel has them, without the
    /// glide: for when nothing is sounding.
    fn snap_mix(&mut self) {
        self.mixs = self.dbt;
        if self.model == VOX {
            (self.mixs[0], self.mixs[1]) = self.vox_mix();
        }
    }

    fn step_masters(&mut self, len: usize) {
        for pc in 0..12 {
            self.mph[pc] = self.mph[pc].wrapping_add(self.minc[pc].wrapping_mul(len as u32));
        }
    }

    /// Transistor V: one bus read through two waves, the mellow one and the
    /// bright one, mixed by the last two drawbars.
    fn gen_vox(&mut self, k: f32, out: &mut [f32]) {
        let mut flute = [0.0f32; CHUNK];
        let mut reed = [0.0f32; CHUNK];
        let len = out.len().min(CHUNK);
        self.gen_divided(0, [W_VOX_FLUTE, W_VOX_REED], k, &mut flute[..len], &mut reed[..len]);
        self.step_masters(len);
        let (ft, rt) = self.vox_mix();
        let ks = 1.0 - (-1.0 / (self.sr * 0.008)).exp();
        for i in 0..len {
            self.mixs[0] += (ft - self.mixs[0]) * ks;
            self.mixs[1] += (rt - self.mixs[1]) * ks;
            out[i] = flute[i] * self.mixs[0] + reed[i] * self.mixs[1] * REED;
        }
    }

    /// Transistor F: a bright bus per footage, and each tab its own filter
    /// on one of them.
    #[allow(clippy::needless_range_loop)]
    fn gen_farf(&mut self, k: f32, out: &mut [f32]) {
        let len = out.len().min(CHUNK);
        let mut bus = [[0.0f32; CHUNK]; 4];
        let mut unused = [0.0f32; 0];
        for f in 0..4 {
            let wanted = (0..9).any(|v| FARF_VOICES[v].0 == f && (self.dbt[v] > 0.0 || self.mixs[v] > 1e-5));
            if wanted {
                self.gen_divided(f, [W_FARF, W_FARF], k, &mut bus[f][..len], &mut unused);
            } else {
                // a bus nobody listens to has nothing to release
                let mut any = false;
                for t in 0..NT {
                    self.gr[f][t] = self.tr[f][t];
                    any |= self.tr[f][t] != 0.0;
                }
                self.row_live[f] = any;
            }
        }
        self.step_masters(len);
        let ks = 1.0 - (-1.0 / (self.sr * 0.008)).exp();
        for v in 0..9 {
            let (f, kind, _, _, gain) = FARF_VOICES[v];
            let to = self.dbt[v];
            if to == 0.0 && self.mixs[v] < 1e-5 {
                self.mixs[v] = 0.0;
                self.voices[v].reset();
                continue;
            }
            let filter = &mut self.voices[v];
            let mut m = self.mixs[v];
            for i in 0..len {
                let (lp, bp, hp) = filter.tick(bus[f][i]);
                m += (to - m) * ks;
                out[i] += gain * m * [lp, bp, hp][kind as usize % 3];
            }
            self.mixs[v] = m;
            filter.flush();
        }
    }

    /// The pipes: every rank its own wave and tuning, slow to speak, and a
    /// breath of noise and a spit of overtone before the note settles.
    #[allow(clippy::needless_range_loop)]
    fn gen_pipe(&mut self, out: &mut [f32]) {
        let len = out.len().min(CHUNK);
        let n = len as f32;
        let mut wind = [0.0f32; CHUNK];
        let kn = 1.0 - (-TAU * 300.0 / self.sr).exp();
        for v in wind[..len].iter_mut() {
            let white = self.rnd() - 0.5;
            self.noise += (white - self.noise) * kn;
            *v = self.noise * 14.0;
        }
        self.noise = tiny(self.noise);
        let sine = self.tabs.get(W_FLUTE, LEVELS - 1);
        for r in 0..ROWS {
            if !self.row_live[r] {
                continue;
            }
            let (wave, ratio, rank_level, _, spit) = RANKS[r];
            let chiff_level = 0.3 * self.dbs[r] * rank_level * self.load;
            let mut any = false;
            for key in 0..NT {
                let (g0, to, c0) = (self.gr[r][key], self.tr[r][key], self.chiff[r][key]);
                if g0 == 0.0 && to == 0.0 && c0 == 0.0 {
                    continue;
                }
                any = true;
                // short pipes speak sooner
                let tau = if to > g0 { self.p_att[key] / ratio.sqrt() } else { self.p_rel[key] };
                let x = n / (self.sr * tau);
                let mut g1 = g0 + (to - g0) * x / (1.0 + x);
                if to == 0.0 && g1 < 1e-6 {
                    g1 = 0.0;
                }
                self.gr[r][key] = g1;
                let f = self.pfreq[r][key] * self.pitch_k;
                let ph0 = self.pph[r][key];
                let inc = (f.min(0.5) as f64 * 4_294_967_296.0) as u32;
                self.pph[r][key] = ph0.wrapping_add(inc.wrapping_mul(len as u32));
                let Some(lev) = level_for(f) else { continue };
                let tab = self.tabs.get(wave, lev);
                let dg = (g1 - g0) / n;
                let mut g = g0;
                for i in 0..len {
                    g += dg;
                    out[i] += g * look(tab, ph0.wrapping_add(inc.wrapping_mul(i as u32 + 1)));
                }
                if c0 > 0.0 {
                    let x = n / (self.sr * (0.012 + 0.5 * self.p_att[key]));
                    let mut c1 = c0 / (1.0 + x);
                    if c1 < 1e-4 {
                        c1 = 0.0;
                    }
                    self.chiff[r][key] = c1;
                    let over = if f * spit as f32 <= 0.45 { 0.5 } else { 0.0 };
                    let (mut c, dc) = (c0 * chiff_level, (c1 - c0) * chiff_level / n);
                    for i in 0..len {
                        let ph = ph0.wrapping_add(inc.wrapping_mul(i as u32 + 1));
                        c += dc;
                        out[i] += c * (over * look(sine, ph.wrapping_mul(spit)) + wind[i] * look(sine, ph));
                    }
                }
            }
            self.row_live[r] = any;
        }
    }

    /// Silence everything that rings on after the sound: called once the
    /// tail is over, so the next note starts from nothing.
    fn clear_tail(&mut self) {
        self.scanner.line.clear();
        self.rotary.clear();
        for v in &mut self.voices {
            v.reset();
        }
    }

    /// Add the organ to `l` and `r` (same length, at most `engine::MAX_BLOCK`).
    pub fn process(&mut self, p: &[f32], ctl: &Ctl, l: &mut [f32], r: &mut [f32]) {
        let n = l.len().min(r.len());
        if n == 0 {
            return;
        }
        let sr = self.sr;
        let choice = |i: usize, max: i32| (par(p, i, 0.0).round() as i32).clamp(0, max) as usize;

        // ---- what the panel says
        for b in 0..9 {
            self.dbt[b] = TAPER[choice(self.id.db[b], 8)];
        }
        self.want = choice(self.id.model, 3);
        if self.want != self.model && !self.osc_live && !self.row_live.contains(&true) {
            // nothing sounding to fade out first
            self.switch_model(self.want);
        }
        let perc = choice(self.id.perc, 2);
        let perc_soft = par(p, self.id.perc_soft, 0.0) >= 0.5;
        let leak = par(p, self.id.leak, 0.2).clamp(0.0, 1.0);
        let slow_len = (sr * 0.012) as u32;
        if perc != self.perc || perc_soft != self.perc_soft || leak != self.leak {
            self.perc = perc;
            self.perc_soft = perc_soft;
            self.leak = leak;
            self.dirty = true;
            self.slow = slow_len;
        }
        // about -30 dB after a quarter of a second, or after one
        let perc_tau = if par(p, self.id.perc_fast, 1.0) >= 0.5 { 0.07 } else { 0.28 };
        let perc_decay = (-1.0 / (sr * perc_tau)).exp();
        self.click = par(p, self.id.click, 0.3).clamp(0.0, 1.0);
        // from a contact eased shut over milliseconds to one that snaps
        let click_tau = 0.004 * 0.0125f32.powf(self.click);
        let k_click = 1.0 - (-1.0 / (sr * click_tau)).exp();
        let k_slow = k_click.min(1.0 - (-1.0 / (sr * 0.003)).exp());

        let bend = fin(ctl.bend, 0.0).clamp(-48.0, 48.0);
        self.bend_wait = self.bend_wait.saturating_sub(n as u32);
        if (bend - self.bend).abs() > 1e-5 && self.bend_wait == 0 {
            // 91 sines and cosines: not for every sample of a bend
            self.set_pitch(bend);
            self.bend_wait = 16;
        }

        // the scanner turns at 412 rpm; the others have a plain vibrato
        // (V: light, F: as deep as it gets, pipes: a tremulant)
        let vib = choice(self.id.vibrato, 6);
        let (hz, sweeps, ams, shape): (f32, [f32; 3], [f32; 3], f32) = match self.model {
            TONEWHEEL => (6.87, [0.30, 0.60, 1.0], [0.0; 3], 0.5),
            VOX => (7.0, [0.25, 0.47, 0.78], [0.0; 3], 0.0),
            FARF => (6.3, [0.43, 0.86, 1.55], [0.0; 3], 0.0),
            _ => (5.3, [0.145, 0.29, 0.47], [0.06, 0.12, 0.2], 0.0),
        };
        let (sweep, am, chorus) = if vib == 0 {
            (0.0, 0.0, 0.0)
        } else {
            let d = (vib - 1) / 2;
            (sweeps[d] * 0.001 * sr, ams[d], if vib % 2 == 0 { 1.0 } else { 0.0 })
        };

        let rotary = choice(self.id.rotary, 3);
        let drive = par(p, self.id.drive, 0.25).clamp(0.0, 1.0);
        let depth = par(p, self.id.depth, 0.7).clamp(0.0, 1.0);

        if self.tail == 0 {
            // out of silence: whatever was changed meanwhile was changed
            // long ago, and nothing glides into the first note
            self.dbs = self.dbt;
            self.snap_mix();
            self.dirty = true;
            self.slow = 0;
            self.scanner.depth = sweep;
            self.scanner.mix = chorus;
            self.scanner.am = am;
            self.rotary.started = false;
        }

        // ---- the sound, a few samples at a time
        let fade_step = 1.0 / (sr * 0.003);
        let mut pos = 0;
        while pos < n {
            let next = self.apply_due();
            let len = (n - pos).min(CHUNK).min(next.max(1) as usize);
            for e in &mut self.pend[..self.pn] {
                e.t = e.t.saturating_sub(len as u32);
            }

            // drawbars glide: a step in level is a click of its own
            let kd = 1.0 - (-(len as f32) / (sr * 0.008)).exp();
            for b in 0..9 {
                let d = self.dbt[b] - self.dbs[b];
                if d != 0.0 {
                    self.dbs[b] = if d.abs() > 1e-4 { self.dbs[b] + d * kd } else { self.dbt[b] };
                    self.dirty = true;
                    self.slow = slow_len;
                }
            }
            if self.dirty {
                self.retarget();
            }
            let k = if self.slow > 0 { k_slow } else { k_click };
            self.slow = self.slow.saturating_sub(len as u32);

            let mut main = [0.0f32; CHUNK];
            let mut percussion = [0.0f32; CHUNK];
            match self.model {
                TONEWHEEL => self.gen_tonewheel(k, perc_decay, &mut main[..len], &mut percussion[..len]),
                VOX => self.gen_vox(k, &mut main[..len]),
                FARF => self.gen_farf(k, &mut main[..len]),
                _ => self.gen_pipe(&mut main[..len]),
            }
            // the percussion joins after the scanner: it never has vibrato
            self.scanner.run(&mut main[..len], hz, sweep, chorus, am, shape);

            // changing organ: out, swap, in
            let down = self.want != self.model;
            for i in 0..len {
                self.fade = if down { (self.fade - fade_step).max(0.0) } else { (self.fade + fade_step).min(1.0) };
                let x = (main[i] + percussion[i]) * self.fade;
                // nothing gets here that loud; if it does, it leaves bent
                // rather than clipped
                main[i] = if x.abs() <= 0.7 { x } else { x.signum() * (0.7 + 0.3 * ((x.abs() - 0.7) / 0.3).tanh()) };
            }
            if down && self.fade == 0.0 {
                self.switch_model(self.want);
            }
            self.rotary.run(rotary, drive, depth, &main[..len], &mut l[pos..pos + len], &mut r[pos..pos + len]);
            pos += len;
        }

        // ---- is anything still sounding?
        let live = self.nclosed > 0
            || self.pn > 0
            || self.osc_live
            || self.row_live.contains(&true)
            || self.fade < 1.0
            || self.want != self.model;
        if live {
            // what the scanner, the filters and the cabinet still hold
            self.tail = (sr * 0.3) as u32;
        } else if self.tail > 0 {
            self.tail = self.tail.saturating_sub(n as u32);
            if self.tail == 0 {
                self.clear_tail();
            }
        }
        self.live = live;
    }
}
