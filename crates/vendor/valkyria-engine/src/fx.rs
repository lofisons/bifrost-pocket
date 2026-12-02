//! The effects every section can pass through.
//!
//! One fixed chain: drive → tremolo → flanger → phaser → chorus → delay →
//! compressor → EQ → reverb. Everything is allocated in `Fx::new`; `process`
//! only does arithmetic. Each effect has an on switch that is crossfaded, and
//! an effect that is off and faded out costs nothing and leaves the signal
//! untouched, so with all of them off the output is the input, bit for bit.

// Two channels are walked side by side almost everywhere here; an index
// says that more plainly than a chain of zips.
#![allow(clippy::needless_range_loop)]

use std::f32::consts::{LN_2, PI, SQRT_2, TAU};

use crate::engine::MAX_BLOCK;
use crate::params::{self, DIVISIONS};
use crate::shared::Ctl;

// ------------------------------------------------------------ parameters

macro_rules! ix {
    ($($f:ident = $id:literal),* $(,)?) => {
        /// Where each of the rack's parameters sits in the parameter array.
        struct Ix { $($f: usize),* }
        impl Ix {
            fn new() -> Ix { Ix { $($f: params::idx($id)),* } }
            fn max(&self) -> usize { 0 $(.max(self.$f))* }
        }
    };
}

ix! {
    drive_on = "fx.drive.on", drive_type = "fx.drive.type", drive_amount = "fx.drive.amount",
    drive_tone = "fx.drive.tone", drive_mix = "fx.drive.mix",
    trem_on = "fx.tremolo.on", trem_rate = "fx.tremolo.rate", trem_depth = "fx.tremolo.depth",
    trem_pan = "fx.tremolo.pan",
    fl_on = "fx.flanger.on", fl_rate = "fx.flanger.rate", fl_depth = "fx.flanger.depth",
    fl_fb = "fx.flanger.feedback", fl_mix = "fx.flanger.mix",
    ph_on = "fx.phaser.on", ph_rate = "fx.phaser.rate", ph_depth = "fx.phaser.depth",
    ph_fb = "fx.phaser.feedback", ph_mix = "fx.phaser.mix",
    ch_on = "fx.chorus.on", ch_rate = "fx.chorus.rate", ch_depth = "fx.chorus.depth",
    ch_delay = "fx.chorus.delay", ch_mix = "fx.chorus.mix",
    dl_on = "fx.delay.on", dl_time = "fx.delay.time", dl_sync = "fx.delay.sync",
    dl_div = "fx.delay.div", dl_fb = "fx.delay.feedback", dl_pp = "fx.delay.pingpong",
    dl_tone = "fx.delay.tone", dl_mix = "fx.delay.mix",
    cp_on = "fx.comp.on", cp_thr = "fx.comp.threshold", cp_ratio = "fx.comp.ratio",
    cp_att = "fx.comp.attack", cp_rel = "fx.comp.release", cp_makeup = "fx.comp.makeup",
    cp_mb = "fx.comp.multiband", cp_mix = "fx.comp.mix",
    eq_on = "fx.eq.on", eq_lg = "fx.eq.low_gain", eq_lf = "fx.eq.low_freq",
    eq_mg = "fx.eq.mid_gain", eq_mf = "fx.eq.mid_freq", eq_mq = "fx.eq.mid_q",
    eq_hg = "fx.eq.high_gain", eq_hf = "fx.eq.high_freq",
    rv_on = "fx.reverb.on", rv_size = "fx.reverb.size", rv_decay = "fx.reverb.decay",
    rv_damp = "fx.reverb.damp", rv_pre = "fx.reverb.predelay", rv_width = "fx.reverb.width",
    rv_mix = "fx.reverb.mix",
}

/// The parameter array, read defensively: whatever is stored there, an
/// effect sees a finite value inside the range it was written for.
#[derive(Clone, Copy)]
struct P<'a>(&'a [f32]);

impl P<'_> {
    #[inline]
    #[allow(clippy::manual_clamp)]
    fn f(&self, i: usize, lo: f32, hi: f32) -> f32 {
        // max() first turns a NaN into `lo`, which clamp() would not.
        self.0[i].max(lo).min(hi)
    }
    #[inline]
    fn on(&self, i: usize) -> bool {
        self.0[i] >= 0.5
    }
}

// ------------------------------------------------------------ small tools

/// What an effect needs to know about the block it is asked for.
#[derive(Clone, Copy)]
struct Blk {
    n: f32,
    /// How far a smoothed value moves towards its target in this block.
    k: f32,
    /// The effect was silent until now: jump to the targets, nobody hears it.
    snap: bool,
}

/// A parameter on its way to where the knob is. The target is approached
/// once per block by an amount that depends on the block's length, and the
/// way there is a straight line, so neither a block of 1 nor one of 256
/// makes a step.
#[derive(Clone, Copy, Default)]
struct Sm {
    cur: f32,
    end: f32,
    inc: f32,
}

impl Sm {
    fn aim(&mut self, t: f32, b: &Blk) {
        self.aim_k(t, b, b.k);
    }
    fn aim_k(&mut self, t: f32, b: &Blk, k: f32) {
        if b.snap {
            *self = Sm { cur: t, end: t, inc: 0.0 };
            return;
        }
        self.cur = self.end;
        let d = t - self.end;
        // Close enough: arrive, so that a settled effect can stop recomputing.
        self.end = if d.abs() < 1e-6 + 1e-5 * t.abs() { t } else { self.end + d * k };
        self.inc = (self.end - self.cur) / b.n;
    }
    #[inline]
    fn tick(&mut self) -> f32 {
        self.cur += self.inc;
        self.cur
    }
    fn moving(&self) -> bool {
        self.inc != 0.0
    }
}

/// sin(2πp) for p in 0..1, within 0.1 %: for LFOs.
#[inline]
fn fsin01(p: f32) -> f32 {
    let x = if p < 0.5 { p } else { p - 1.0 };
    let y = 8.0 * x - 16.0 * x * x.abs();
    0.225 * (y * y.abs() - y) + y
}

#[inline]
fn wrap01(p: f32) -> f32 {
    if p >= 1.0 {
        p - 1.0
    } else {
        p
    }
}

/// log2 of a positive, normal number, within 1e-5.
#[inline]
fn log2f(x: f32) -> f32 {
    let bits = x.to_bits();
    let mut e = ((bits >> 23) & 0xff) as i32 - 127;
    let mut m = f32::from_bits((bits & 0x007f_ffff) | 0x3f80_0000);
    if m > SQRT_2 {
        m *= 0.5;
        e += 1;
    }
    let s = (m - 1.0) / (m + 1.0);
    let s2 = s * s;
    e as f32 + s * (2.885_39 + s2 * (0.961_796_7 + s2 * 0.577_078))
}

/// 2^x, within 1e-5 (relative), for x in -60..60.
#[inline]
fn exp2f(x: f32) -> f32 {
    let x = x.clamp(-60.0, 60.0);
    let i = (x + 64.5) as i32 - 64;
    let y = (x - i as f32) * LN_2;
    let p = 1.0 + y * (1.0 + y * (0.5 + y * (1.0 / 6.0 + y * (1.0 / 24.0 + y * (1.0 / 120.0)))));
    p * f32::from_bits(((i + 127) as u32) << 23)
}

const DB_PER_LOG2: f32 = 6.020_6;
const LOG2_PER_DB: f32 = 0.166_096_4;

fn db_gain(db: f32) -> f32 {
    10f32.powf(db * 0.05)
}

/// The coefficient of `y += a * (x - y)` for a cutoff in Hz.
fn pole(fc: f32, sr: f32) -> f32 {
    1.0 - (-TAU * fc / sr).exp()
}

/// tanh, cheaply: exact slope at 0, reaches ±1 with a flat tangent at ±3,
/// which is as far as `x` may go.
#[inline]
const fn tanh_core(x: f32) -> f32 {
    let x2 = x * x;
    x * (27.0 + x2) / (27.0 + 9.0 * x2)
}

#[inline]
fn tanh_r(x: f32) -> f32 {
    tanh_core(x.clamp(-3.0, 3.0))
}

/// A delay line of a power-of-two length.
struct Line {
    buf: Vec<f32>,
    pos: usize,
    /// How many samples were written since it was last cleared, so that
    /// clearing a long line that was barely used is cheap.
    used: usize,
}

impl Line {
    fn new(min_len: usize) -> Line {
        let len = (min_len + 4).next_power_of_two();
        // Written once with something that is not zero so that the pages are
        // really there: the audio thread must not be the first to touch them.
        let mut buf = vec![1.0f32; len];
        std::hint::black_box(&mut buf);
        buf.fill(0.0);
        Line { buf, pos: 0, used: 0 }
    }
    fn clear(&mut self) {
        if self.used >= self.buf.len() {
            self.buf.fill(0.0);
        } else {
            for k in 0..self.used {
                let i = self.pos.wrapping_sub(k) & (self.buf.len() - 1);
                self.buf[i] = 0.0;
            }
        }
        self.used = 0;
    }
    /// Tell the line that `n` samples are about to be written.
    fn mark(&mut self, n: usize) {
        self.used = (self.used + n).min(self.buf.len());
    }
    #[inline]
    fn write(&mut self, x: f32) {
        let i = (self.pos + 1) & (self.buf.len() - 1);
        self.buf[i] = x;
        self.pos = i;
    }
    /// The sample written `d` writes ago (0 = the last one).
    #[inline]
    fn tap(&self, d: usize) -> f32 {
        self.buf[self.pos.wrapping_sub(d) & (self.buf.len() - 1)]
    }
    #[inline]
    fn lin(&self, d: f32) -> f32 {
        let di = d as usize;
        let f = d - di as f32;
        let a = self.tap(di);
        a + f * (self.tap(di + 1) - a)
    }
    /// Catmull-Rom between the taps around `d` (which must be at least 1).
    /// It never amplifies any frequency, which a feedback loop relies on.
    #[inline]
    fn cubic(&self, d: f32) -> f32 {
        let di = d as usize;
        let f = d - di as f32;
        let xm = self.tap(di - 1);
        let x0 = self.tap(di);
        let x1 = self.tap(di + 1);
        let x2 = self.tap(di + 2);
        let c1 = 0.5 * (x1 - xm);
        let c2 = xm - 2.5 * x0 + 2.0 * x1 - 0.5 * x2;
        let c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1);
        ((c3 * f + c2) * f + c1) * f + x0
    }
}

/// A Schroeder all-pass around a delay of `len` samples.
struct Ap {
    line: Line,
    len: usize,
}

impl Ap {
    fn new(max_len: usize) -> Ap {
        Ap { line: Line::new(max_len), len: 1 }
    }
    #[inline]
    fn run(&mut self, x: f32, g: f32) -> f32 {
        let d = self.line.tap(self.len - 1);
        let v = x - g * d;
        self.line.write(v);
        d + g * v
    }
}

/// Biquads run in doubles: the crossovers and the EQ sit low enough at high
/// sample rates that single precision would be heard as noise.
const BQ_UNITY: [f64; 5] = [1.0, 0.0, 0.0, 0.0, 0.0];

#[inline]
fn bq_run(c: &[f64; 5], z: &mut [f64; 2], x: f64) -> f64 {
    let y = c[0] * x + z[0];
    z[0] = c[1] * x - c[3] * y + z[1];
    z[1] = c[2] * x - c[4] * y;
    y
}

#[derive(Clone, Copy)]
enum Shape {
    Low,
    High,
    All,
    LowShelf,
    Peak,
    HighShelf,
}

/// The Audio EQ Cookbook's filters; `q` is ignored by the shelves (slope 1).
fn rbj(shape: Shape, f: f64, q: f64, gain_db: f64, sr: f64) -> [f64; 5] {
    let w = std::f64::consts::TAU * (f / sr).clamp(1e-5, 0.45);
    let (sn, cs) = w.sin_cos();
    let a = 10f64.powf(gain_db / 40.0);
    let (b0, b1, b2, a0, a1, a2);
    match shape {
        Shape::Low | Shape::High | Shape::All => {
            let al = sn / (2.0 * q);
            a0 = 1.0 + al;
            a1 = -2.0 * cs;
            a2 = 1.0 - al;
            match shape {
                Shape::Low => {
                    b0 = (1.0 - cs) * 0.5;
                    b1 = 1.0 - cs;
                    b2 = b0;
                }
                Shape::High => {
                    b0 = (1.0 + cs) * 0.5;
                    b1 = -(1.0 + cs);
                    b2 = b0;
                }
                _ => {
                    b0 = 1.0 - al;
                    b1 = -2.0 * cs;
                    b2 = 1.0 + al;
                }
            }
        }
        Shape::Peak => {
            let al = sn / (2.0 * q);
            b0 = 1.0 + al * a;
            b1 = -2.0 * cs;
            b2 = 1.0 - al * a;
            a0 = 1.0 + al / a;
            a1 = -2.0 * cs;
            a2 = 1.0 - al / a;
        }
        Shape::LowShelf => {
            let s = 2.0 * a.sqrt() * sn * std::f64::consts::FRAC_1_SQRT_2;
            b0 = a * ((a + 1.0) - (a - 1.0) * cs + s);
            b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cs);
            b2 = a * ((a + 1.0) - (a - 1.0) * cs - s);
            a0 = (a + 1.0) + (a - 1.0) * cs + s;
            a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cs);
            a2 = (a + 1.0) + (a - 1.0) * cs - s;
        }
        Shape::HighShelf => {
            let s = 2.0 * a.sqrt() * sn * std::f64::consts::FRAC_1_SQRT_2;
            b0 = a * ((a + 1.0) + (a - 1.0) * cs + s);
            b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cs);
            b2 = a * ((a + 1.0) + (a - 1.0) * cs - s);
            a0 = (a + 1.0) - (a - 1.0) * cs + s;
            a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cs);
            a2 = (a + 1.0) - (a - 1.0) * cs - s;
        }
    }
    [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}

/// Numbers too small to matter are very slow to compute with. While the rack
/// runs the processor rounds them to zero; the setting is put back after.
struct Ftz {
    #[cfg(any(target_arch = "x86_64", target_arch = "aarch64"))]
    old: u64,
}

impl Ftz {
    #[inline]
    fn new() -> Ftz {
        #[cfg(target_arch = "x86_64")]
        {
            let mut old: u32 = 0;
            // SAFETY: reads and writes the SSE control register only; setting
            // flush-to-zero and denormals-are-zero changes results by less
            // than 1e-37 and is undone when the guard is dropped.
            unsafe {
                std::arch::asm!("stmxcsr [{}]", in(reg) &mut old, options(nostack, preserves_flags));
                let new: u32 = old | 0x8040;
                std::arch::asm!("ldmxcsr [{}]", in(reg) &new, options(nostack, readonly, preserves_flags));
            }
            Ftz { old: old as u64 }
        }
        #[cfg(target_arch = "aarch64")]
        {
            let old: u64;
            // SAFETY: as above, with the FZ bit of FPCR.
            unsafe {
                std::arch::asm!("mrs {}, fpcr", out(reg) old, options(nomem, nostack, preserves_flags));
                std::arch::asm!("msr fpcr, {}", in(reg) old | (1 << 24), options(nomem, nostack, preserves_flags));
            }
            Ftz { old }
        }
        #[cfg(not(any(target_arch = "x86_64", target_arch = "aarch64")))]
        Ftz {}
    }
}

impl Drop for Ftz {
    #[inline]
    fn drop(&mut self) {
        #[cfg(target_arch = "x86_64")]
        {
            let old = self.old as u32;
            // SAFETY: puts back the value read in `new`.
            unsafe {
                std::arch::asm!("ldmxcsr [{}]", in(reg) &old, options(nostack, readonly, preserves_flags));
            }
        }
        #[cfg(target_arch = "aarch64")]
        // SAFETY: puts back the value read in `new`.
        unsafe {
            std::arch::asm!("msr fpcr, {}", in(reg) self.old, options(nomem, nostack, preserves_flags));
        }
    }
}

// ------------------------------------------------------------ drive

const OS_TAPS: usize = 16;
/// What the 2x oversampling costs in time; the dry signal is held back by
/// the same so that `mix` blends two things that line up.
const OS_LATENCY: usize = 15;

/// One channel of 2x oversampling around a waveshaper: a 31-tap half-band
/// FIR up and the same down. Half of a half-band's taps are zero, so each
/// direction is 16 multiplications.
#[derive(Clone, Copy)]
struct Os {
    // Each history is written twice, 16 apart, so that the last 16 samples
    // are always one contiguous slice.
    x: [f32; 32],
    e: [f32; 32],
    o: [f32; 16],
    p: usize,
}

impl Os {
    const fn new() -> Os {
        Os { x: [0.0; 32], e: [0.0; 32], o: [0.0; 16], p: 0 }
    }
    /// Take a sample in; the two samples of the doubled rate come out.
    #[inline]
    fn up(&mut self, x: f32, h: &[f32; OS_TAPS]) -> (f32, f32) {
        self.p = (self.p + 15) & 15;
        let p = self.p;
        self.x[p] = x;
        self.x[p + 16] = x;
        let w = &self.x[p..p + 16];
        let mut a = 0.0;
        for k in 0..OS_TAPS {
            a += h[k] * w[k];
        }
        (2.0 * a, w[7])
    }
    #[inline]
    fn dry(&self) -> f32 {
        self.x[self.p + OS_LATENCY]
    }
    /// Give the two shaped samples back; one sample of the original rate.
    #[inline]
    fn down(&mut self, a: f32, b: f32, h: &[f32; OS_TAPS]) -> f32 {
        let p = self.p;
        self.e[p] = a;
        self.e[p + 16] = a;
        let w = &self.e[p..p + 16];
        let mut y = 0.5 * self.o[(p + 8) & 15];
        for k in 0..OS_TAPS {
            y += h[k] * w[k];
        }
        self.o[p] = b;
        y
    }
}

/// The non-zero taps of a 31-tap half-band low-pass (Kaiser window, about
/// 60 dB), without the centre one, which is 0.5.
fn halfband() -> [f32; OS_TAPS] {
    fn i0(x: f64) -> f64 {
        let (mut sum, mut term) = (1.0, 1.0);
        for k in 1..30 {
            term *= (x / (2.0 * k as f64)).powi(2);
            sum += term;
        }
        sum
    }
    let beta = 6.0;
    let mut h = [0.0f64; OS_TAPS];
    let mut sum = 0.0;
    for (k, h) in h.iter_mut().enumerate() {
        let m = 2.0 * k as f64 - 15.0;
        let win = i0(beta * (1.0 - (m / 15.0).powi(2)).max(0.0).sqrt()) / i0(beta);
        *h = (std::f64::consts::FRAC_PI_2 * m).sin() / (std::f64::consts::PI * m) * win;
        sum += *h;
    }
    h.map(|h| (h * 0.5 / sum) as f32)
}

/// Asymmetric saturation: the bias makes the two halves of the wave bend
/// differently, which is where a valve's even harmonics come from.
#[inline]
fn tube(x: f32) -> f32 {
    const BIAS: f32 = 0.35;
    // Silence in must be silence out, exactly: the offset the bias makes is
    // the very number the curve gives for it.
    const OFFSET: f32 = tanh_core(BIAS);
    (tanh_r(x + BIAS) - OFFSET) * 1.113_4
}

/// A cubic that lands flat on ±1 at ±1.5.
#[inline]
fn soft_clip(x: f32) -> f32 {
    let x = x.clamp(-1.5, 1.5);
    x - x * x * x * (1.0 / 6.75)
}

#[inline]
fn hard_clip(x: f32) -> f32 {
    x.clamp(-1.0, 1.0)
}

/// A wavefolder: the wave is reflected at ±1 as often as it takes, and the
/// corners of the reflection are rounded so that it folds like a sine.
#[inline]
fn fold(x: f32) -> f32 {
    let x = x.clamp(-64.0, 64.0);
    let p = x * 0.25 + 16.25;
    let p = p - (p as i32) as f32;
    let t = 1.0 - 4.0 * (p - 0.5).abs();
    t * (1.5 - 0.5 * t * t)
}

struct Drive {
    sr: f32,
    /// The type that is sounding; a change of type goes through a fade.
    ty: usize,
    h: [f32; OS_TAPS],
    os: [Os; 2],
    /// Gain into the shaper; for the crushers, the number of steps or the
    /// length of a held sample.
    g: Sm,
    /// Gain after it, which undoes what the first did to the level.
    c: Sm,
    tone: Sm,
    mix: Sm,
    lp: [[f32; 2]; 2],
    dc_x: [f32; 2],
    dc_y: [f32; 2],
    dc_r: f32,
    hold: [f32; 2],
    hold_ph: f32,
}

impl Drive {
    fn new(sr: f32) -> Drive {
        let mut d = Drive {
            sr,
            ty: 0,
            h: halfband(),
            os: [Os::new(); 2],
            g: Sm::default(),
            c: Sm::default(),
            tone: Sm::default(),
            mix: Sm::default(),
            lp: [[0.0; 2]; 2],
            dc_x: [0.0; 2],
            dc_y: [0.0; 2],
            dc_r: 1.0 - pole(10.0, sr),
            hold: [0.0; 2],
            hold_ph: 0.0,
        };
        d.reset();
        d
    }

    fn reset(&mut self) {
        self.os = [Os::new(); 2];
        self.lp = [[0.0; 2]; 2];
        self.dc_x = [0.0; 2];
        self.dc_y = [0.0; 2];
        self.hold = [0.0; 2];
        // The first sample is taken at once.
        self.hold_ph = 1e9;
    }

    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let amt = p.f(ix.drive_amount, 0.0, 1.0);
        let tone = p.f(ix.drive_tone, 0.0, 1.0);
        // A level a played note typically reaches: the output is made to
        // stay there, and a little under as the wave gets squarer.
        const REF: f32 = 0.5;
        let trim = 1.0 - 0.3 * amt;
        let (g, c) = match self.ty {
            0..=2 => {
                let g = 10f32.powf(1.8 * amt);
                let a = g * REF;
                let out = match self.ty {
                    0 => 0.5 * (tube(a) - tube(-a)),
                    1 => soft_clip(a),
                    _ => hard_clip(a),
                };
                (g, REF / out * trim)
            }
            3 => {
                // A folded wave does not get squarer, so no trim.
                let g = 10f32.powf(1.3 * amt);
                (g, REF / (1.5 * g * REF).min(1.0))
            }
            4 => (2f32.powf(0.5 + 14.5 * (1.0 - amt).powf(1.5)), 1.0),
            _ => ((self.sr / 48000.0 * 100f32.powf(amt)).max(1.0), 1.0),
        };
        self.g.aim(g, b);
        self.c.aim(c, b);
        // Fully open means out of the way, at any sample rate.
        let a = if tone >= 0.995 { 1.0 } else { pole((500.0 * 44f32.powf(tone)).min(0.45 * self.sr), self.sr) };
        self.tone.aim(a, b);
        self.mix.aim(p.f(ix.drive_mix, 0.0, 1.0), b);
        match self.ty {
            0 => self.shaped(l, r, true, tube),
            1 => self.shaped(l, r, false, soft_clip),
            2 => self.shaped(l, r, false, hard_clip),
            3 => self.shaped(l, r, false, fold),
            _ => self.crushed(l, r),
        }
    }

    /// The tone control: two gentle low-passes in a row.
    #[inline]
    fn post(&mut self, ch: usize, wet: f32, a: f32) -> f32 {
        let s = &mut self.lp[ch];
        s[0] += a * (wet - s[0]);
        s[1] += a * (s[0] - s[1]);
        s[1]
    }

    fn shaped(&mut self, l: &mut [f32], r: &mut [f32], block_dc: bool, f: impl Fn(f32) -> f32) {
        let h = self.h;
        for i in 0..l.len() {
            let (g, c, a, m) = (self.g.tick(), self.c.tick(), self.tone.tick(), self.mix.tick());
            for (ch, s) in [&mut l[i], &mut r[i]].into_iter().enumerate() {
                let (u0, u1) = self.os[ch].up(*s, &h);
                let mut wet = self.os[ch].down(f(u0 * g), f(u1 * g), &h) * c;
                if block_dc {
                    // An asymmetric curve turns level into an offset.
                    let y = wet - self.dc_x[ch] + self.dc_r * self.dc_y[ch];
                    self.dc_x[ch] = wet;
                    self.dc_y[ch] = y;
                    wet = y;
                }
                let wet = self.post(ch, wet, a);
                let dry = self.os[ch].dry();
                *s = dry + m * (wet - dry);
            }
        }
    }

    /// Bit crush and sample-rate reduction: their aliasing is the point, so
    /// they are not oversampled.
    fn crushed(&mut self, l: &mut [f32], r: &mut [f32]) {
        let bits = self.ty == 4;
        for i in 0..l.len() {
            let (g, a, m) = (self.g.tick(), self.tone.tick(), self.mix.tick());
            let dry = [l[i], r[i]];
            let wet = if bits {
                // Adding and taking away 1.5 * 2^23 rounds to the nearest
                // whole number without a call.
                const R: f32 = 12_582_912.0;
                let q = |x: f32| ((x.clamp(-64.0, 64.0) * g + R) - R) / g;
                [q(dry[0]), q(dry[1])]
            } else {
                self.hold_ph += 1.0;
                if self.hold_ph >= g {
                    self.hold_ph = if self.hold_ph > 2.0 * g { 0.0 } else { self.hold_ph - g };
                    self.hold = dry;
                }
                self.hold
            };
            let wl = self.post(0, wet[0], a);
            let wr = self.post(1, wet[1], a);
            l[i] = dry[0] + m * (wl - dry[0]);
            r[i] = dry[1] + m * (wr - dry[1]);
        }
    }
}

// ------------------------------------------------------------ tremolo

struct Tremolo {
    sr: f32,
    ph: f32,
    inc: Sm,
    depth: Sm,
    pan: Sm,
}

impl Tremolo {
    fn new(sr: f32) -> Tremolo {
        Tremolo { sr, ph: 0.25, inc: Sm::default(), depth: Sm::default(), pan: Sm::default() }
    }
    fn reset(&mut self) {
        // The top of the wave, where the gain is 1.
        self.ph = 0.25;
    }
    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        self.inc.aim(p.f(ix.trem_rate, 0.01, 40.0) / self.sr, b);
        self.depth.aim(p.f(ix.trem_depth, 0.0, 1.0), b);
        self.pan.aim(p.on(ix.trem_pan) as u8 as f32, b);
        for i in 0..l.len() {
            self.ph = wrap01(self.ph + self.inc.tick());
            let s = fsin01(self.ph);
            let d = 0.5 * self.depth.tick();
            // 0 = both sides together, 1 = the right side upside down; on
            // the way between the two the right side stands still.
            let sr = s * (1.0 - 2.0 * self.pan.tick());
            l[i] *= 1.0 - d * (1.0 - s);
            r[i] *= 1.0 - d * (1.0 - sr);
        }
    }
}

// ------------------------------------------------------------ flanger

struct Flanger {
    sr: f32,
    line: [Line; 2],
    ph: f32,
    inc: Sm,
    depth: Sm,
    fb: Sm,
    norm: Sm,
    mix: Sm,
}

impl Flanger {
    fn new(sr: f32) -> Flanger {
        let len = (0.008 * sr) as usize + 8;
        Flanger {
            sr,
            line: [Line::new(len), Line::new(len)],
            ph: 0.0,
            inc: Sm::default(),
            depth: Sm::default(),
            fb: Sm::default(),
            norm: Sm::default(),
            mix: Sm::default(),
        }
    }
    fn reset(&mut self) {
        self.line.iter_mut().for_each(Line::clear);
        self.ph = 0.0;
    }
    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let ms = self.sr * 0.001;
        self.inc.aim(p.f(ix.fl_rate, 0.005, 20.0) / self.sr, b);
        self.depth.aim(p.f(ix.fl_depth, 0.0, 1.0) * 3.375 * ms, b);
        let fb = p.f(ix.fl_fb, -1.0, 1.0) * 0.95;
        self.fb.aim(fb, b);
        // Feedback makes a comb louder; this keeps noise at the level it had.
        self.norm.aim((1.0 - fb * fb).sqrt(), b);
        self.mix.aim(p.f(ix.fl_mix, 0.0, 1.0), b);
        let base = 0.25 * ms;
        self.line.iter_mut().for_each(|x| x.mark(l.len()));
        for i in 0..l.len() {
            self.ph = wrap01(self.ph + self.inc.tick());
            let (dep, fb, norm, mix) = (self.depth.tick(), self.fb.tick(), self.norm.tick(), self.mix.tick());
            // The right side is a quarter of a cycle behind: the sweep moves.
            let ph = [self.ph, wrap01(self.ph + 0.25)];
            for (ch, s) in [&mut l[i], &mut r[i]].into_iter().enumerate() {
                let d = (base + dep * (1.0 + fsin01(ph[ch]))).max(2.0);
                let y = self.line[ch].cubic(d - 1.0);
                let x = *s;
                self.line[ch].write(x * norm + fb * y);
                *s = x + mix * (y - x);
            }
        }
    }
}

// ------------------------------------------------------------ phaser

const PHASER_STAGES: usize = 6;
/// The sweep is worked out this often and drawn straight in between.
const PHASER_TICK: usize = 16;

struct Phaser {
    sr: f32,
    z: [[f32; PHASER_STAGES]; 2],
    last: [f32; 2],
    a: [f32; 2],
    da: [f32; 2],
    ctr: usize,
    start: bool,
    ph: f32,
    rate: f32,
    depth: Sm,
    fb: Sm,
    mix: Sm,
}

impl Phaser {
    fn new(sr: f32) -> Phaser {
        Phaser {
            sr,
            z: [[0.0; PHASER_STAGES]; 2],
            last: [0.0; 2],
            a: [0.0; 2],
            da: [0.0; 2],
            ctr: 0,
            start: true,
            ph: 0.0,
            rate: 0.0,
            depth: Sm::default(),
            fb: Sm::default(),
            mix: Sm::default(),
        }
    }
    fn reset(&mut self) {
        self.z = [[0.0; PHASER_STAGES]; 2];
        self.last = [0.0; 2];
        self.ctr = 0;
        self.start = true;
        self.ph = 0.0;
    }
    fn coef(&self, ch: usize) -> f32 {
        let s = fsin01(wrap01(self.ph + 0.25 * ch as f32));
        // Up to ±2.2 octaves around 600 Hz; equal steps in pitch, since that
        // is how a sweep is heard.
        let f = (600.0 * (self.depth.end * 2.2 * s).exp2()).min(0.4 * self.sr);
        let t = (PI * f / self.sr).tan();
        (t - 1.0) / (t + 1.0)
    }
    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        self.rate = p.f(ix.ph_rate, 0.005, 20.0);
        self.depth.aim(p.f(ix.ph_depth, 0.0, 1.0), b);
        self.fb.aim(p.f(ix.ph_fb, 0.0, 1.0) * 0.85, b);
        self.mix.aim(p.f(ix.ph_mix, 0.0, 1.0), b);
        for i in 0..l.len() {
            if self.ctr == 0 {
                self.ctr = PHASER_TICK;
                if self.start {
                    self.start = false;
                    self.a = [self.coef(0), self.coef(1)];
                }
                self.ph = wrap01(self.ph + (self.rate * PHASER_TICK as f32 / self.sr).min(0.5));
                for ch in 0..2 {
                    self.da[ch] = (self.coef(ch) - self.a[ch]) / PHASER_TICK as f32;
                }
            }
            self.ctr -= 1;
            let (fb, mix) = (self.fb.tick(), self.mix.tick());
            // Feedback lifts what lies between the notches; the input is
            // taken down a little so that the bass does not swell with it.
            let norm = 1.0 - 0.6 * fb;
            for (ch, s) in [&mut l[i], &mut r[i]].into_iter().enumerate() {
                self.a[ch] += self.da[ch];
                let a = self.a[ch];
                let x = *s;
                let mut y = x * norm + fb * self.last[ch];
                for z in self.z[ch].iter_mut() {
                    let o = a * y + *z;
                    *z = y - a * o;
                    y = o;
                }
                self.last[ch] = y;
                *s = x + mix * (y - x);
            }
        }
    }
}

// ------------------------------------------------------------ chorus

const CHORUS_VOICES: usize = 3;
/// Each voice at its own speed and distance, so that the three never line
/// up into one audible wobble.
const CHORUS_RATE: [f32; CHORUS_VOICES] = [1.0, 0.83, 1.21];
const CHORUS_TIME: [f32; CHORUS_VOICES] = [1.0, 1.21, 0.79];
const CHORUS_PHASE: [f32; CHORUS_VOICES] = [0.0, 0.33, 0.67];

struct Chorus {
    sr: f32,
    line: [Line; 2],
    ph: [f32; CHORUS_VOICES],
    inc: Sm,
    base: Sm,
    dev: Sm,
    mix: Sm,
}

impl Chorus {
    fn new(sr: f32) -> Chorus {
        let len = (0.056 * sr) as usize + 8;
        Chorus {
            sr,
            line: [Line::new(len), Line::new(len)],
            ph: CHORUS_PHASE,
            inc: Sm::default(),
            base: Sm::default(),
            dev: Sm::default(),
            mix: Sm::default(),
        }
    }
    fn reset(&mut self) {
        self.line.iter_mut().for_each(Line::clear);
        self.ph = CHORUS_PHASE;
    }
    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let ms = self.sr * 0.001;
        let rate = p.f(ix.ch_rate, 0.005, 20.0);
        let base = p.f(ix.ch_delay, 1.0, 40.0);
        // The detune a delay sweep makes grows with its speed; a fast chorus
        // gets a shallower sweep so that it shimmers and does not wail.
        let dev = (p.f(ix.ch_depth, 0.0, 1.0) * 4.0 * rate.max(1.0).powf(-0.7)).min(0.45 * base);
        self.inc.aim(rate / self.sr, b);
        self.base.aim(base * ms, b);
        self.dev.aim(dev * ms, b);
        self.mix.aim(p.f(ix.ch_mix, 0.0, 1.0), b);
        self.line.iter_mut().for_each(|x| x.mark(l.len()));
        for i in 0..l.len() {
            let (inc, base, dev, mix) = (self.inc.tick(), self.base.tick(), self.dev.tick(), self.mix.tick());
            self.line[0].write(l[i]);
            self.line[1].write(r[i]);
            let mut wet = [0.0f32; 2];
            for v in 0..CHORUS_VOICES {
                self.ph[v] = wrap01(self.ph[v] + inc * CHORUS_RATE[v]);
                let t = base * CHORUS_TIME[v];
                for (ch, w) in wet.iter_mut().enumerate() {
                    // The two sides a quarter cycle apart: width from mono.
                    let s = fsin01(wrap01(self.ph[v] + 0.25 * ch as f32));
                    *w += self.line[ch].cubic((t + dev * s).max(1.0));
                }
            }
            l[i] += mix * (wet[0] * 0.6 - l[i]);
            r[i] += mix * (wet[1] * 0.6 - r[i]);
        }
    }
}

// ------------------------------------------------------------ delay

struct Delay {
    sr: f32,
    line: [Line; 2],
    max: usize,
    /// The echo's distance in samples, and the one it is fading over to.
    cur: usize,
    next: usize,
    xf: f32,
    xf_inc: f32,
    fb: Sm,
    pp: Sm,
    tone: Sm,
    dry: Sm,
    wet: Sm,
    lp: [f32; 2],
    hp: [f32; 2],
    hp_a: f32,
}

impl Delay {
    fn new(sr: f32) -> Delay {
        let max = (2.0 * sr) as usize;
        Delay {
            sr,
            line: [Line::new(max + 2), Line::new(max + 2)],
            max,
            cur: 1,
            next: 1,
            xf: 0.0,
            xf_inc: 1.0 / (0.04 * sr),
            fb: Sm::default(),
            pp: Sm::default(),
            tone: Sm::default(),
            dry: Sm::default(),
            wet: Sm::default(),
            lp: [0.0; 2],
            hp: [0.0; 2],
            hp_a: pole(40.0, sr),
        }
    }
    fn reset(&mut self) {
        self.line.iter_mut().for_each(Line::clear);
        self.xf = 0.0;
        self.lp = [0.0; 2];
        self.hp = [0.0; 2];
    }
    fn process(&mut self, p: P, ix: &Ix, tempo: f32, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let secs = if p.on(ix.dl_sync) {
            let bpm = if tempo.is_finite() && tempo > 1.0 { tempo.min(999.0) } else { 120.0 };
            let div = (p.f(ix.dl_div, 0.0, (DIVISIONS.len() - 1) as f32) + 0.5) as usize;
            let mut s = DIVISIONS[div.min(DIVISIONS.len() - 1)].1 * 60.0 / bpm;
            // Too long for the line: the nearest shorter time that still
            // falls on the beat.
            while s > 2.0 {
                s *= 0.5;
            }
            s
        } else {
            p.f(ix.dl_time, 1.0, 2000.0) * 0.001
        };
        let want = ((secs * self.sr + 0.5) as usize).clamp(1, self.max);
        if b.snap {
            self.cur = want;
            self.xf = 0.0;
        } else if self.xf == 0.0 && want != self.cur {
            // A new time is faded to, not slid to: no pitch bend, no click.
            self.next = want;
            self.xf = self.xf_inc;
        }
        self.fb.aim(p.f(ix.dl_fb, 0.0, 1.0) * 0.98, b);
        self.pp.aim(p.on(ix.dl_pp) as u8 as f32, b);
        let tone = p.f(ix.dl_tone, 0.0, 1.0);
        let a = if tone >= 0.995 { 1.0 } else { pole((300.0 * 70f32.powf(tone)).min(0.45 * self.sr), self.sr) };
        self.tone.aim(a, b);
        // Echoes are not the dry sound again: equal power keeps the level.
        let (wet, dry) = (p.f(ix.dl_mix, 0.0, 1.0) * PI * 0.5).sin_cos();
        self.dry.aim(dry, b);
        self.wet.aim(wet, b);
        self.line.iter_mut().for_each(|x| x.mark(l.len()));
        let [ll, lr] = &mut self.line;
        for i in 0..l.len() {
            let (fb, pp, a) = (self.fb.tick(), self.pp.tick(), self.tone.tick());
            let (mut yl, mut yr) = (ll.tap(self.cur - 1), lr.tap(self.cur - 1));
            if self.xf > 0.0 {
                let x = self.xf;
                yl += x * (ll.tap(self.next - 1) - yl);
                yr += x * (lr.tap(self.next - 1) - yr);
                self.xf += self.xf_inc;
                if self.xf >= 1.0 {
                    self.xf = 0.0;
                    self.cur = self.next;
                }
            }
            // Each echo a little duller and a little thinner than the last,
            // as on tape; also what keeps the loop from ever holding a note.
            self.lp[0] += a * (yl - self.lp[0]);
            self.lp[1] += a * (yr - self.lp[1]);
            self.hp[0] += self.hp_a * (self.lp[0] - self.hp[0]);
            self.hp[1] += self.hp_a * (self.lp[1] - self.hp[1]);
            let (yl, yr) = (self.lp[0] - self.hp[0], self.lp[1] - self.hp[1]);
            let (xl, xr) = (l[i], r[i]);
            // Ping-pong: everything goes in on the left, and each side feeds
            // the other.
            let in_l = xl + pp * (0.5 * (xl + xr) - xl);
            let in_r = xr - pp * xr;
            let fl = yl + pp * (yr - yl);
            let fr = yr + pp * (yl - yr);
            ll.write((in_l + fb * fl).clamp(-8.0, 8.0));
            lr.write((in_r + fb * fr).clamp(-8.0, 8.0));
            let (dry, wet) = (self.dry.tick(), self.wet.tick());
            l[i] = xl * dry + yl * wet;
            r[i] = xr * dry + yr * wet;
        }
    }
}

// ------------------------------------------------------------ compressor

const KNEE_DB: f32 = 6.0;
/// The most a quiet band is brought up by, in dB.
const MB_MAX_UP: f32 = 20.0;

struct Comp {
    sr: f32,
    gr: f32,
    makeup: Sm,
    mix: Sm,
    /// 0 = the one-band compressor, 1 = the three-band one.
    mb: Sm,
    mb_was: bool,
    // The split: Linkwitz-Riley at 120 Hz and 2.5 kHz, and the all-pass that
    // gives the low band the phase the other two got from the second split.
    lp1: [f64; 5],
    hp1: [f64; 5],
    lp2: [f64; 5],
    hp2: [f64; 5],
    ap2: [f64; 5],
    z: [[[f64; 2]; 9]; 2],
    env: [f32; 3],
    env_rel: [f32; 3],
    g: [f32; 3],
}

impl Comp {
    fn new(sr: f32) -> Comp {
        let bq = |shape, f| rbj(shape, f, std::f64::consts::FRAC_1_SQRT_2, 0.0, sr as f64);
        Comp {
            sr,
            gr: 0.0,
            makeup: Sm::default(),
            mix: Sm::default(),
            mb: Sm::default(),
            mb_was: false,
            lp1: bq(Shape::Low, 120.0),
            hp1: bq(Shape::High, 120.0),
            lp2: bq(Shape::Low, 2500.0),
            hp2: bq(Shape::High, 2500.0),
            ap2: bq(Shape::All, 2500.0),
            z: [[[0.0; 2]; 9]; 2],
            env: [0.0; 3],
            // How long a band's level is held: a few cycles of its lowest
            // note, or the gain would follow the wave itself.
            env_rel: [1.0 - pole(8.0, sr), 1.0 - pole(40.0, sr), 1.0 - pole(150.0, sr)],
            g: [0.0; 3],
        }
    }
    fn reset(&mut self) {
        self.gr = 0.0;
        self.mb_was = false;
        self.reset_mb();
    }
    fn reset_mb(&mut self) {
        self.z = [[[0.0; 2]; 9]; 2];
        self.env = [0.0; 3];
        self.g = [0.0; 3];
    }

    /// One side into its three bands, which add up to an all-passed input.
    #[inline]
    fn split(&mut self, ch: usize, x: f32) -> [f32; 3] {
        let z = &mut self.z[ch];
        let x = x as f64;
        let low = bq_run(&self.lp1, &mut z[0], x);
        let low = bq_run(&self.lp1, &mut z[1], low);
        let rest = bq_run(&self.hp1, &mut z[2], x);
        let rest = bq_run(&self.hp1, &mut z[3], rest);
        let low = bq_run(&self.ap2, &mut z[4], low);
        let mid = bq_run(&self.lp2, &mut z[5], rest);
        let mid = bq_run(&self.lp2, &mut z[6], mid);
        let high = bq_run(&self.hp2, &mut z[7], rest);
        let high = bq_run(&self.hp2, &mut z[8], high);
        [low as f32, mid as f32, high as f32]
    }

    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let sr = self.sr;
        let thr = p.f(ix.cp_thr, -60.0, 0.0);
        let ratio = p.f(ix.cp_ratio, 1.0, 20.0);
        let slope = 1.0 / ratio - 1.0;
        let att_s = p.f(ix.cp_att, 0.1, 200.0) * 0.001;
        let rel_s = p.f(ix.cp_rel, 5.0, 2000.0) * 0.001;
        let coef = |secs: f32| 1.0 - (-1.0 / (secs * sr)).exp();
        let (att, rel) = (coef(att_s), coef(rel_s));
        // The low band slower, the high band faster: each about as many
        // cycles of what it carries.
        let mb_att = [coef(att_s * 2.0), att, coef(att_s * 0.5)];
        let mb_rel = [coef(rel_s * 1.5), rel, coef(rel_s * 0.6)];
        // Three bands squeezed towards the threshold from both sides: what is
        // above comes down, what is more than 10 dB below comes up.
        let up_thr = thr - 10.0;
        let up_slope = 1.0 - 1.0 / (1.0 + 0.6 * (ratio - 1.0));

        self.makeup.aim(db_gain(p.f(ix.cp_makeup, 0.0, 24.0)), b);
        self.mix.aim(p.f(ix.cp_mix, 0.0, 1.0), b);
        let mb_to = p.on(ix.cp_mb) as u8 as f32;
        let mb_from = if b.snap { mb_to } else { self.mb.end };
        self.mb.aim(mb_to, b);
        let multi = mb_from > 0.0 || self.mb.end > 0.0;
        let single = mb_from < 1.0 || self.mb.end < 1.0;
        if multi && !self.mb_was {
            self.reset_mb();
        }
        self.mb_was = multi;

        for i in 0..l.len() {
            let (mk, mix, mb) = (self.makeup.tick(), self.mix.tick(), self.mb.tick());
            let (xl, xr) = (l[i], r[i]);
            let (mut sl, mut sr) = (0.0, 0.0);
            if single {
                // One level for both sides, or the image would move.
                let db = DB_PER_LOG2 * log2f(xl.abs().max(xr.abs()).clamp(1e-9, 1e9));
                let over = db - thr;
                let tgt = if over <= -0.5 * KNEE_DB {
                    0.0
                } else if over >= 0.5 * KNEE_DB {
                    slope * over
                } else {
                    let k = over + 0.5 * KNEE_DB;
                    slope * k * k / (2.0 * KNEE_DB)
                };
                self.gr += (if tgt < self.gr { att } else { rel }) * (tgt - self.gr);
                let g = 1.0 + mix * (exp2f(self.gr * LOG2_PER_DB) * mk - 1.0);
                sl = xl * g;
                sr = xr * g;
            }
            if multi {
                let bl = self.split(0, xl);
                let br = self.split(1, xr);
                let (mut ml, mut mr) = (0.0, 0.0);
                for k in 0..3 {
                    let pk = bl[k].abs().max(br[k].abs());
                    self.env[k] = pk.max(self.env[k] * self.env_rel[k]);
                    let db = DB_PER_LOG2 * log2f(self.env[k].clamp(1e-9, 1e9));
                    let tgt = if db > thr {
                        slope * (db - thr)
                    } else if db < up_thr {
                        // Silence is not a quiet passage: below -70 dB the
                        // lift lets go, and by -90 dB it is gone.
                        ((up_thr - db) * up_slope).min(MB_MAX_UP) * ((db + 90.0) * 0.05).clamp(0.0, 1.0)
                    } else {
                        0.0
                    };
                    self.g[k] += (if tgt < self.g[k] { mb_att[k] } else { mb_rel[k] }) * (tgt - self.g[k]);
                    // `mix` is the depth: how much of the gain is applied.
                    let g = exp2f(self.g[k] * mix * LOG2_PER_DB);
                    ml += bl[k] * g;
                    mr += br[k] * g;
                }
                let mk = 1.0 + mix * (mk - 1.0);
                sl += mb * (ml * mk - sl);
                sr += mb * (mr * mk - sr);
            }
            l[i] = sl;
            r[i] = sr;
        }
    }
}

// ------------------------------------------------------------ EQ

struct EqBand {
    shape: Shape,
    gain: Sm,
    freq: Sm,
    q: Sm,
    c: [f64; 5],
    to: [f64; 5],
    z: [[f64; 2]; 2],
}

impl EqBand {
    fn new(shape: Shape) -> EqBand {
        EqBand {
            shape,
            gain: Sm::default(),
            freq: Sm::default(),
            q: Sm::default(),
            c: BQ_UNITY,
            to: BQ_UNITY,
            z: [[0.0; 2]; 2],
        }
    }
    /// `set` is gain in dB, frequency in Hz and Q.
    fn process(&mut self, set: [f32; 3], sr: f32, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        self.gain.aim(set[0], b);
        // In octaves, since that is how a moving frequency is heard.
        self.freq.aim(set[1].log2(), b);
        self.q.aim(set[2], b);
        let moving = self.gain.moving() || self.freq.moving() || self.q.moving();
        self.c = self.to;
        if moving || b.snap {
            self.to = if self.gain.end == 0.0 {
                BQ_UNITY
            } else {
                rbj(self.shape, self.freq.end.exp2() as f64, self.q.end as f64, self.gain.end as f64, sr as f64)
            };
        }
        if b.snap {
            self.c = self.to;
        }
        if self.c == self.to {
            if self.c == BQ_UNITY {
                // A band at 0 dB is not there, and holds no state either.
                return;
            }
            let c = self.c;
            for i in 0..l.len() {
                l[i] = bq_run(&c, &mut self.z[0], l[i] as f64) as f32;
                r[i] = bq_run(&c, &mut self.z[1], r[i] as f64) as f32;
            }
        } else {
            // The coefficients go from where they were to where they should
            // be in a straight line across the block.
            let inv = 1.0 / l.len() as f64;
            let mut c = self.c;
            let mut d = [0.0; 5];
            for k in 0..5 {
                d[k] = (self.to[k] - c[k]) * inv;
            }
            for i in 0..l.len() {
                for k in 0..5 {
                    c[k] += d[k];
                }
                l[i] = bq_run(&c, &mut self.z[0], l[i] as f64) as f32;
                r[i] = bq_run(&c, &mut self.z[1], r[i] as f64) as f32;
            }
        }
    }
}

struct Eq {
    sr: f32,
    low: EqBand,
    mid: EqBand,
    high: EqBand,
}

impl Eq {
    fn new(sr: f32) -> Eq {
        Eq {
            sr,
            low: EqBand::new(Shape::LowShelf),
            mid: EqBand::new(Shape::Peak),
            high: EqBand::new(Shape::HighShelf),
        }
    }
    fn reset(&mut self) {
        for b in [&mut self.low, &mut self.mid, &mut self.high] {
            b.z = [[0.0; 2]; 2];
        }
    }
    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let sr = self.sr;
        let top = 0.45 * sr;
        let low = [p.f(ix.eq_lg, -18.0, 18.0), p.f(ix.eq_lf, 20.0, 800.0).min(top), 0.7];
        let mid = [p.f(ix.eq_mg, -18.0, 18.0), p.f(ix.eq_mf, 40.0, 8000.0).min(top), p.f(ix.eq_mq, 0.3, 8.0)];
        let high = [p.f(ix.eq_hg, -18.0, 18.0), p.f(ix.eq_hf, 1000.0, 16000.0).min(top), 0.7];
        self.low.process(low, sr, b, l, r);
        self.mid.process(mid, sr, b, l, r);
        self.high.process(high, sr, b, l, r);
    }
}

// ------------------------------------------------------------ reverb

const RV_LINES: usize = 8;
/// The lengths of the eight lines and of the all-pass inside each, in ms at
/// size 1: no two in a simple ratio, so that their echoes never coincide.
const RV_LINE_MS: [f32; RV_LINES] = [42.83, 50.11, 56.59, 63.83, 72.71, 82.79, 91.43, 100.27];
const RV_AP_MS: [f32; RV_LINES] = [10.31, 12.73, 14.91, 17.29, 19.13, 22.31, 24.07, 26.93];
/// The diffusers the input goes through, left and right.
const RV_IN_MS: [[f32; 6]; 2] = [[4.31, 6.13, 9.67, 13.33, 17.89, 23.27], [4.73, 5.83, 10.37, 12.61, 16.73, 24.71]];
const RV_IN_G: [f32; 6] = [0.72, 0.72, 0.62, 0.62, 0.55, 0.55];
const RV_AP_G: f32 = 0.5;
/// How fast each line's length drifts, in Hz.
const RV_LFO_HZ: [f32; RV_LINES] = [0.13, 0.31, 0.19, 0.47, 0.23, 0.61, 0.37, 0.71];
/// How far it drifts, as the pitch change it makes: under a cent. Enough to
/// keep the tail from settling into fixed tones, too little to hear a
/// piano go out of tune.
const RV_DRIFT: f32 = 0.0004;
const RV_MAX_SCALE: f32 = 1.75;
const RV_IN_SIGN: [f32; RV_LINES] = [1.0, 1.0, -1.0, -1.0, 1.0, 1.0, -1.0, -1.0];
/// Where along each line the left and the right output listen, as a part of
/// its length. The nearest are a few ms in, so the room answers at once, and
/// no two are alike, so the two sides share the room and nothing else.
const RV_TAP: [[f32; RV_LINES]; 2] =
    [[0.11, 0.83, 0.29, 0.61, 0.47, 0.19, 0.71, 0.37], [0.67, 0.23, 0.89, 0.13, 0.31, 0.79, 0.43, 0.53]];
const RV_TAP_SIGN: [f32; RV_LINES] = [1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0, 1.0];
/// Sets how loud the tail is against the sound that made it.
const RV_LEVEL: f32 = 0.26;

/// Eight delay lines feeding each other through a Hadamard matrix, each
/// with an all-pass inside and its length slowly drifting; two shelves in
/// each line make the high and the low end die away sooner than the middle.
/// The input is smeared by six all-passes a side before it goes in, and the
/// output listens at sixteen places along the lines.
struct Reverb {
    sr: f32,
    pre: [Line; 2],
    pre_d: Sm,
    in_ap: [[Ap; 6]; 2],
    line: [Line; RV_LINES],
    ap: [Ap; RV_LINES],
    lfo: [[f32; 2]; RV_LINES],
    lfo_e: [f32; RV_LINES],
    lfo_d: [f32; RV_LINES],
    tap: [[usize; RV_LINES]; 2],
    scale: Sm,
    decay: Sm,
    damp: Sm,
    /// Per line: what is left after one trip, and what the top and the
    /// bottom lose on top of that; then how each changes per sample while a
    /// knob is being turned.
    g: [f32; RV_LINES],
    ch: [f32; RV_LINES],
    cl: [f32; RV_LINES],
    dg: [f32; RV_LINES],
    dch: [f32; RV_LINES],
    dcl: [f32; RV_LINES],
    lh: [f32; RV_LINES],
    ll: [f32; RV_LINES],
    a_h: f32,
    a_l: f32,
    gain: Sm,
    dry: Sm,
    wet: Sm,
    width: Sm,
}

impl Reverb {
    fn new(sr: f32) -> Reverb {
        let ms = sr * 0.001;
        let len = |m: f32| (m * RV_MAX_SCALE * ms) as usize + 8;
        let mut rv = Reverb {
            sr,
            pre: [Line::new((0.2 * sr) as usize + 4), Line::new((0.2 * sr) as usize + 4)],
            pre_d: Sm::default(),
            in_ap: RV_IN_MS.map(|c| c.map(|m| Ap::new((m * ms) as usize + 2))),
            line: RV_LINE_MS.map(|m| Line::new(len(m) + (0.002 * sr) as usize)),
            ap: RV_AP_MS.map(|m| Ap::new(len(m))),
            lfo: [[0.0; 2]; RV_LINES],
            lfo_e: RV_LFO_HZ.map(|f| 2.0 * (PI * f / sr).sin()),
            lfo_d: RV_LFO_HZ.map(|f| RV_DRIFT / (TAU * f) * sr),
            tap: [[0; RV_LINES]; 2],
            scale: Sm::default(),
            decay: Sm::default(),
            damp: Sm::default(),
            g: [0.0; RV_LINES],
            ch: [0.0; RV_LINES],
            cl: [0.0; RV_LINES],
            dg: [0.0; RV_LINES],
            dch: [0.0; RV_LINES],
            dcl: [0.0; RV_LINES],
            lh: [0.0; RV_LINES],
            ll: [0.0; RV_LINES],
            a_h: 1.0,
            a_l: pole(150.0, sr),
            gain: Sm::default(),
            dry: Sm::default(),
            wet: Sm::default(),
            width: Sm::default(),
        };
        for (c, aps) in rv.in_ap.iter_mut().enumerate() {
            for (k, ap) in aps.iter_mut().enumerate() {
                ap.len = ((RV_IN_MS[c][k] * ms) as usize).max(1);
            }
        }
        rv.reset();
        rv
    }

    fn reset(&mut self) {
        self.pre.iter_mut().for_each(Line::clear);
        self.in_ap.iter_mut().flatten().for_each(|a| a.line.clear());
        self.line.iter_mut().for_each(Line::clear);
        self.ap.iter_mut().for_each(|a| a.line.clear());
        self.lh = [0.0; RV_LINES];
        self.ll = [0.0; RV_LINES];
        for (i, l) in self.lfo.iter_mut().enumerate() {
            // Spread around the circle, so that the lines never drift together.
            let (s, c) = (TAU * (i as f32 * 0.381_966)).sin_cos();
            *l = [s, c];
        }
    }

    /// Each line's loss per trip for the decay time asked for; returns the
    /// gain the input should get.
    fn tune(&mut self, b: &Blk) -> f32 {
        // 0.3 s to 20 s for the tail to fall by 60 dB.
        let rt = 0.3 * (20.0f32 / 0.3).powf(self.decay.end);
        let damp = self.damp.end;
        self.a_h = pole((10000.0 * 0.15f32.powf(damp)).min(0.4 * self.sr), self.sr);
        // The top is lost to the air, which takes its share per second
        // whatever the walls do: a short room stays bright, a long tail
        // darkens as it goes. The bottom lasts three quarters as long as
        // the middle, for a tail that keeps its bass is mud under a piano.
        let air = 8.0 * 0.06f32.powf(damp);
        let lf = 0.75;
        let mut mean = 0.0;
        for i in 0..RV_LINES {
            let secs = (RV_LINE_MS[i] + RV_AP_MS[i]) * self.scale.end * 0.001;
            let e = -3.0 * secs / rt;
            let to = [10f32.powf(e), 10f32.powf(-3.0 * secs / air) - 1.0, 10f32.powf(e * (1.0 / lf - 1.0)) - 1.0];
            if b.snap {
                (self.g[i], self.ch[i], self.cl[i]) = (to[0], to[1], to[2]);
            }
            self.dg[i] = (to[0] - self.g[i]) / b.n;
            self.dch[i] = (to[1] - self.ch[i]) / b.n;
            self.dcl[i] = (to[2] - self.cl[i]) / b.n;
            mean += secs / RV_LINES as f32;
        }
        // A long tail piles up many more echoes of the same sound; part of
        // that is taken off at the input, so that turning the decay up makes
        // the room longer more than it makes it louder.
        let gm = 10f32.powf(-3.0 * mean / rt);
        (((1.0 - gm * gm) / 0.3).powf(0.3)).min(1.6) * RV_LEVEL
    }

    fn process(&mut self, p: P, ix: &Ix, b: &Blk, l: &mut [f32], r: &mut [f32]) {
        let n = l.len();
        let ms = self.sr * 0.001;
        // A room does not change size at once: slowly, the tail bends
        // in pitch for a moment and nothing clicks.
        let slow = b.n / (b.n + 0.2 * self.sr);
        self.scale.aim_k(0.3 + 1.45 * p.f(ix.rv_size, 0.0, 1.0), b, slow);
        self.decay.aim(p.f(ix.rv_decay, 0.0, 1.0), b);
        self.damp.aim(p.f(ix.rv_damp, 0.0, 1.0), b);
        let retune = b.snap || self.scale.moving() || self.decay.moving() || self.damp.moving();
        let gain = if retune { self.tune(b) } else { self.gain.end };
        self.gain.aim(gain, b);
        self.pre_d.aim_k(p.f(ix.rv_pre, 0.0, 200.0) * ms, b, b.n / (b.n + 0.05 * self.sr));
        let (wet, dry) = (p.f(ix.rv_mix, 0.0, 1.0) * PI * 0.5).sin_cos();
        self.dry.aim(dry, b);
        self.wet.aim(wet, b);
        self.width.aim(p.f(ix.rv_width, 0.0, 1.0), b);

        self.pre.iter_mut().for_each(|x| x.mark(n));
        self.in_ap.iter_mut().flatten().for_each(|a| a.line.mark(n));
        self.line.iter_mut().for_each(|x| x.mark(n));
        self.ap.iter_mut().for_each(|a| a.line.mark(n));

        let line_len = RV_LINE_MS.map(|m| m * ms);
        let ap_len = RV_AP_MS.map(|m| m * ms);
        let resize = b.snap || self.scale.moving();
        for i in 0..n {
            let (pd, gain, scale) = (self.pre_d.tick(), self.gain.tick(), self.scale.tick());
            let mut x = [l[i], r[i]];
            for (c, x) in x.iter_mut().enumerate() {
                self.pre[c].write(*x);
                let mut v = self.pre[c].lin(pd) * gain;
                for (ap, g) in self.in_ap[c].iter_mut().zip(RV_IN_G) {
                    v = ap.run(v, g);
                }
                *x = v;
            }

            let mut v = [0.0f32; RV_LINES];
            let (mut ol, mut or) = (0.0f32, 0.0f32);
            for k in 0..RV_LINES {
                let [s, c] = &mut self.lfo[k];
                *s += self.lfo_e[k] * *c;
                *c -= self.lfo_e[k] * *s;
                let d = line_len[k] * scale + self.lfo_d[k] * *s;
                let y = self.line[k].cubic((d - 1.0).max(1.0));
                if resize {
                    // An all-pass and an output tap are a whole number of
                    // samples away, so while the room changes size they move
                    // a sample at a time.
                    self.ap[k].len = ((ap_len[k] * scale + 0.5) as usize).max(1);
                    self.tap[0][k] = (line_len[k] * scale * RV_TAP[0][k]) as usize;
                    self.tap[1][k] = (line_len[k] * scale * RV_TAP[1][k]) as usize;
                }
                ol += self.line[k].tap(self.tap[0][k]) * RV_TAP_SIGN[k];
                or += self.line[k].tap(self.tap[1][k]) * RV_TAP_SIGN[k];
                let y = self.ap[k].run(y, RV_AP_G);
                if retune {
                    self.g[k] += self.dg[k];
                    self.ch[k] += self.dch[k];
                    self.cl[k] += self.dcl[k];
                }
                self.lh[k] += self.a_h * (y - self.lh[k]);
                self.ll[k] += self.a_l * (y - self.ll[k]);
                v[k] = self.g[k] * (y + self.ch[k] * (y - self.lh[k]) + self.cl[k] * self.ll[k]);
            }
            // Hadamard: every line into every other with equal weight, and
            // not one bit of energy made or lost.
            for h in [1, 2, 4] {
                let mut k = 0;
                while k < RV_LINES {
                    for j in k..k + h {
                        let (a, b) = (v[j], v[j + h]);
                        v[j] = a + b;
                        v[j + h] = a - b;
                    }
                    k += 2 * h;
                }
            }
            for k in 0..RV_LINES {
                self.line[k].write(v[k] * 0.353_553_4 + x[k & 1] * RV_IN_SIGN[k]);
            }

            let (dry, wet, w) = (self.dry.tick(), self.wet.tick(), self.width.tick());
            let (m, s) = (0.5 * (ol + or), 0.5 * (ol - or) * w);
            l[i] = l[i] * dry + (m + s) * wet;
            r[i] = r[i] * dry + (m - s) * wet;
        }
    }
}

// ------------------------------------------------------------ the rack

const DRIVE: usize = 0;
const TREMOLO: usize = 1;
const FLANGER: usize = 2;
const PHASER: usize = 3;
const CHORUS: usize = 4;
const DELAY: usize = 5;
const COMP: usize = 6;
const EQ: usize = 7;
const REVERB: usize = 8;

/// Fade the processed block in or out against the untouched one; returns
/// where the fade got to.
fn crossfade(mut g: f32, on: bool, step: f32, dl: &[f32], dr: &[f32], l: &mut [f32], r: &mut [f32]) -> f32 {
    let step = if on { step } else { -step };
    for i in 0..l.len() {
        g = (g + step).clamp(0.0, 1.0);
        let w = g * g * (3.0 - 2.0 * g);
        l[i] = dl[i] + w * (l[i] - dl[i]);
        r[i] = dr[i] + w * (r[i] - dr[i]);
    }
    g
}

/// Out of the way below +6 dBFS, and never lets more than about +15 dBFS
/// through: a resonance fed back at full, or 24 dB of make-up on a loud
/// sound, must not be able to hurt anyone.
#[inline]
fn guard(x: f32) -> f32 {
    if x.abs() <= 2.0 {
        x
    } else {
        (2.0 + 4.0 * ((x.abs() - 2.0) * 0.25).tanh()).copysign(x)
    }
}

pub struct Fx {
    ix: Ix,
    ix_max: usize,
    /// How far each effect is faded in, 0..1.
    fade: [f32; 9],
    fade_step: f32,
    /// Smoothing time in samples.
    tau: f32,
    /// Nothing has sounded yet: effects that are on start fully on.
    fresh: bool,
    drive: Drive,
    tremolo: Tremolo,
    flanger: Flanger,
    phaser: Phaser,
    chorus: Chorus,
    delay: Delay,
    comp: Comp,
    eq: Eq,
    reverb: Reverb,
    dry_l: [f32; MAX_BLOCK],
    dry_r: [f32; MAX_BLOCK],
}

impl Fx {
    pub fn new(sr: f32) -> Fx {
        let sr = if sr.is_finite() && sr > 0.0 { sr.clamp(8000.0, 384_000.0) } else { 48000.0 };
        let ix = Ix::new();
        Fx {
            ix_max: ix.max(),
            ix,
            fade: [0.0; 9],
            fade_step: 1.0 / (0.015 * sr),
            tau: 0.02 * sr,
            fresh: true,
            drive: Drive::new(sr),
            tremolo: Tremolo::new(sr),
            flanger: Flanger::new(sr),
            phaser: Phaser::new(sr),
            chorus: Chorus::new(sr),
            delay: Delay::new(sr),
            comp: Comp::new(sr),
            eq: Eq::new(sr),
            reverb: Reverb::new(sr),
            dry_l: [0.0; MAX_BLOCK],
            dry_r: [0.0; MAX_BLOCK],
        }
    }

    /// Silence everything that is still ringing.
    pub fn reset(&mut self) {
        self.drive.reset();
        self.tremolo.reset();
        self.flanger.reset();
        self.phaser.reset();
        self.chorus.reset();
        self.delay.reset();
        self.comp.reset();
        self.eq.reset();
        self.reverb.reset();
        self.fade = [0.0; 9];
        self.fresh = true;
    }

    /// Process `l` and `r` in place (same length, at most `engine::MAX_BLOCK`).
    pub fn process(&mut self, p: &[f32], ctl: &Ctl, l: &mut [f32], r: &mut [f32]) {
        let n = l.len().min(r.len());
        if n == 0 || p.len() <= self.ix_max {
            return;
        }
        let _ftz = Ftz::new();
        // Longer than promised is still served, in pieces.
        for (l, r) in l[..n].chunks_mut(MAX_BLOCK).zip(r[..n].chunks_mut(MAX_BLOCK)) {
            self.block(P(p), ctl, l, r);
        }
    }

    fn block(&mut self, p: P, ctl: &Ctl, l: &mut [f32], r: &mut [f32]) {
        let n = l.len();
        let nf = n as f32;
        let k = nf / (nf + self.tau);
        let fresh = self.fresh;
        let step = self.fade_step;
        let Fx { ix, fade, drive, tremolo, flanger, phaser, chorus, delay, comp, eq, reverb, dry_l, dry_r, .. } = self;
        let mut any = false;

        // One effect: skipped while off and faded out, woken with a clean
        // state, and crossfaded against its input while it comes or goes.
        macro_rules! stage {
            ($k:expr, $on:expr, $fx:ident, |$b:ident| $run:expr) => {{
                let on: bool = $on;
                if fresh {
                    fade[$k] = on as u8 as f32;
                }
                let g0 = fade[$k];
                if on || g0 > 0.0 {
                    any = true;
                    let wake = fresh || g0 == 0.0;
                    if wake && !fresh {
                        $fx.reset();
                    }
                    let $b = &Blk { n: nf, k, snap: wake };
                    let steady = on && g0 >= 1.0;
                    if !steady {
                        dry_l[..n].copy_from_slice(l);
                        dry_r[..n].copy_from_slice(r);
                    }
                    $run;
                    if !steady {
                        fade[$k] = crossfade(g0, on, step, &dry_l[..n], &dry_r[..n], l, r);
                    }
                }
            }};
        }

        // Another type of drive is another effect: the old one fades out,
        // the new one fades in.
        let ty = (p.f(ix.drive_type, 0.0, 5.0) + 0.5) as usize;
        if fresh || fade[DRIVE] == 0.0 {
            drive.ty = ty;
        }
        stage!(DRIVE, p.on(ix.drive_on) && ty == drive.ty, drive, |b| drive.process(p, ix, b, l, r));
        stage!(TREMOLO, p.on(ix.trem_on), tremolo, |b| tremolo.process(p, ix, b, l, r));
        stage!(FLANGER, p.on(ix.fl_on), flanger, |b| flanger.process(p, ix, b, l, r));
        stage!(PHASER, p.on(ix.ph_on), phaser, |b| phaser.process(p, ix, b, l, r));
        stage!(CHORUS, p.on(ix.ch_on), chorus, |b| chorus.process(p, ix, b, l, r));
        stage!(DELAY, p.on(ix.dl_on), delay, |b| delay.process(p, ix, ctl.tempo, b, l, r));
        stage!(COMP, p.on(ix.cp_on), comp, |b| comp.process(p, ix, b, l, r));
        stage!(EQ, p.on(ix.eq_on), eq, |b| eq.process(p, ix, b, l, r));
        stage!(REVERB, p.on(ix.rv_on), reverb, |b| reverb.process(p, ix, b, l, r));
        self.fresh = false;

        if any {
            let mut check = 0.0f32;
            for i in 0..n {
                l[i] = guard(l[i]);
                r[i] = guard(r[i]);
                check += l[i] * 0.0 + r[i] * 0.0;
            }
            // Something that is not a number got in (it can only have come
            // with the input): better a moment of silence than a rack that
            // stays broken until it is rebuilt.
            if check != 0.0 {
                self.reset();
                l.fill(0.0);
                r.fill(0.0);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fast_math_is_close() {
        let mut x = 1e-9f32;
        while x < 1e4 {
            assert!((log2f(x) - x.log2()).abs() < 2e-5, "log2 {x}");
            x *= 1.37;
        }
        let mut x = -50.0f32;
        while x < 50.0 {
            let (a, b) = (exp2f(x), x.exp2());
            assert!((a - b).abs() <= 2e-5 * b, "exp2 {x}: {a} {b}");
            x += 0.173;
        }
        for i in 0..1000 {
            let p = i as f32 / 1000.0;
            assert!((fsin01(p) - (TAU * p).sin()).abs() < 2e-3);
        }
    }

    #[test]
    fn oversampler_is_transparent_in_the_audible_band() {
        let h = halfband();
        for f in [100.0f32, 1000.0, 5000.0, 12000.0, 16000.0] {
            let mut os = Os::new();
            let mut err = 0.0f32;
            let mut past = [0.0f32; 64];
            for i in 0..4000usize {
                let x = (TAU * f * i as f32 / 48000.0).sin();
                let (a, b) = os.up(x, &h);
                let y = os.down(a, b, &h);
                past[i % 64] = x;
                if i > 200 {
                    let then = past[(i - OS_LATENCY) % 64];
                    err = err.max((y - then).abs());
                    assert_eq!(os.dry(), then);
                }
            }
            assert!(err < 0.01, "{f} Hz: err {err}");
        }
    }

    #[test]
    fn shapers_are_bounded_and_straight_at_zero() {
        for f in [tube as fn(f32) -> f32, soft_clip, hard_clip] {
            assert!(f(0.0).abs() < 1e-4);
            assert!(((f(1e-3) - f(-1e-3)) / 2e-3 - 1.0).abs() < 0.01);
            for i in -1000..1000 {
                assert!(f(i as f32 * 0.1).abs() < 1.6);
            }
        }
        for i in -1000..1000 {
            assert!(fold(i as f32 * 0.1).abs() <= 1.0001);
        }
        assert!((fold(0.01) / 0.01 - 1.5).abs() < 0.01);
    }
}
