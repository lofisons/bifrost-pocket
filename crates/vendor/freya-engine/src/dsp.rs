//! The building blocks: filters, dynamics, saturation, modulation, a room
//! and an echo. Nothing here allocates after it is made.

use std::f64::consts::PI;

#[inline]
pub fn db_to_gain(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

#[inline]
pub fn gain_to_db(g: f32) -> f32 {
    20.0 * g.max(1e-9).log10()
}

/// A soft clipper shaped like tanh at a fraction of its cost.
#[inline]
pub fn soft(x: f32) -> f32 {
    if x <= -3.0 {
        -1.0
    } else if x >= 3.0 {
        1.0
    } else {
        x * (27.0 + x * x) / (27.0 + 9.0 * x * x)
    }
}

/// An s-shaped fade: 0 at 0, 1 at 1, flat at both ends.
#[inline]
pub fn s_curve(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

// ------------------------------------------------------------------ filters

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Coefs {
    pub b0: f64,
    pub b1: f64,
    pub b2: f64,
    pub a1: f64,
    pub a2: f64,
}

impl Coefs {
    pub const PASS: Coefs = Coefs { b0: 1.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0 };

    fn norm(b0: f64, b1: f64, b2: f64, a0: f64, a1: f64, a2: f64) -> Coefs {
        Coefs { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }
    }

    fn w(hz: f32, sr: f32) -> (f64, f64) {
        let w0 = 2.0 * PI * (hz as f64).clamp(5.0, sr as f64 * 0.49) / sr as f64;
        (w0.cos(), w0.sin())
    }

    pub fn highpass(hz: f32, q: f32, sr: f32) -> Coefs {
        let (c, s) = Self::w(hz, sr);
        let al = s / (2.0 * q.max(0.1) as f64);
        Self::norm((1.0 + c) / 2.0, -(1.0 + c), (1.0 + c) / 2.0, 1.0 + al, -2.0 * c, 1.0 - al)
    }

    pub fn lowpass(hz: f32, q: f32, sr: f32) -> Coefs {
        let (c, s) = Self::w(hz, sr);
        let al = s / (2.0 * q.max(0.1) as f64);
        Self::norm((1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0, 1.0 + al, -2.0 * c, 1.0 - al)
    }

    pub fn bell(hz: f32, db: f32, q: f32, sr: f32) -> Coefs {
        if db.abs() < 0.01 {
            return Coefs::PASS;
        }
        let (c, s) = Self::w(hz, sr);
        let a = 10f64.powf(db as f64 / 40.0);
        let al = s / (2.0 * q.max(0.1) as f64);
        Self::norm(1.0 + al * a, -2.0 * c, 1.0 - al * a, 1.0 + al / a, -2.0 * c, 1.0 - al / a)
    }

    pub fn low_shelf(hz: f32, db: f32, sr: f32) -> Coefs {
        if db.abs() < 0.01 {
            return Coefs::PASS;
        }
        let (c, s) = Self::w(hz, sr);
        let a = 10f64.powf(db as f64 / 40.0);
        let al = s / 2.0 * 2f64.sqrt();
        let t = 2.0 * a.sqrt() * al;
        Self::norm(
            a * ((a + 1.0) - (a - 1.0) * c + t),
            2.0 * a * ((a - 1.0) - (a + 1.0) * c),
            a * ((a + 1.0) - (a - 1.0) * c - t),
            (a + 1.0) + (a - 1.0) * c + t,
            -2.0 * ((a - 1.0) + (a + 1.0) * c),
            (a + 1.0) + (a - 1.0) * c - t,
        )
    }

    pub fn high_shelf(hz: f32, db: f32, sr: f32) -> Coefs {
        if db.abs() < 0.01 {
            return Coefs::PASS;
        }
        let (c, s) = Self::w(hz, sr);
        let a = 10f64.powf(db as f64 / 40.0);
        let al = s / 2.0 * 2f64.sqrt();
        let t = 2.0 * a.sqrt() * al;
        Self::norm(
            a * ((a + 1.0) + (a - 1.0) * c + t),
            -2.0 * a * ((a - 1.0) + (a + 1.0) * c),
            a * ((a + 1.0) + (a - 1.0) * c - t),
            (a + 1.0) - (a - 1.0) * c + t,
            2.0 * ((a - 1.0) - (a + 1.0) * c),
            (a + 1.0) - (a - 1.0) * c - t,
        )
    }

    /// The gain of this filter at a frequency, in dB (for drawing a curve).
    pub fn response_db(&self, hz: f32, sr: f32) -> f32 {
        let w = 2.0 * PI * hz as f64 / sr as f64;
        let (c1, s1, c2, s2) = (w.cos(), w.sin(), (2.0 * w).cos(), (2.0 * w).sin());
        let nr = self.b0 + self.b1 * c1 + self.b2 * c2;
        let ni = -(self.b1 * s1 + self.b2 * s2);
        let dr = 1.0 + self.a1 * c1 + self.a2 * c2;
        let di = -(self.a1 * s1 + self.a2 * s2);
        (10.0 * ((nr * nr + ni * ni) / (dr * dr + di * di).max(1e-30)).max(1e-30).log10()) as f32
    }
}

/// One biquad over two channels (transposed direct form II).
#[derive(Clone, Copy)]
pub struct Biquad {
    pub c: Coefs,
    z: [[f64; 2]; 2],
}

impl Default for Biquad {
    fn default() -> Self {
        Biquad { c: Coefs::PASS, z: [[0.0; 2]; 2] }
    }
}

impl Biquad {
    pub fn new(c: Coefs) -> Self {
        Biquad { c, z: [[0.0; 2]; 2] }
    }

    #[inline]
    pub fn is_pass(&self) -> bool {
        self.c == Coefs::PASS
    }

    #[inline]
    pub fn tick(&mut self, ch: usize, x: f32) -> f32 {
        let x = x as f64;
        let z = &mut self.z[ch];
        let y = self.c.b0 * x + z[0];
        z[0] = self.c.b1 * x - self.c.a1 * y + z[1];
        z[1] = self.c.b2 * x - self.c.a2 * y;
        y as f32
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        (self.tick(0, l), self.tick(1, r))
    }

    pub fn reset(&mut self) {
        self.z = [[0.0; 2]; 2];
    }
}

// ----------------------------------------------------------------- dynamics

/// A stereo-linked compressor: peak detector, soft knee, level in dB.
#[derive(Clone)]
pub struct Compressor {
    sr: f32,
    thresh: f32,
    slope: f32,
    knee: f32,
    att: f32,
    rel: f32,
    makeup: f32,
    env_db: f32,
    /// How much it is holding back right now, in dB (0 or below).
    pub reduction_db: f32,
}

impl Compressor {
    pub fn new(sr: f32) -> Self {
        let mut c = Compressor { sr, thresh: 0.0, slope: 0.0, knee: 6.0, att: 0.0, rel: 0.0, makeup: 1.0, env_db: -120.0, reduction_db: 0.0 };
        c.set(0.0, 1.0, 10.0, 100.0, 0.0);
        c
    }

    pub fn set(&mut self, thresh_db: f32, ratio: f32, attack_ms: f32, release_ms: f32, makeup_db: f32) {
        self.thresh = thresh_db;
        self.slope = 1.0 - 1.0 / ratio.max(1.0);
        self.att = (-1.0 / (attack_ms.max(0.05) * 0.001 * self.sr)).exp();
        self.rel = (-1.0 / (release_ms.max(1.0) * 0.001 * self.sr)).exp();
        self.makeup = db_to_gain(makeup_db);
    }

    pub fn is_off(&self) -> bool {
        self.slope <= 0.0
    }

    /// The gain to apply for a detector level.
    #[inline]
    pub fn gain(&mut self, level: f32) -> f32 {
        let db = if level > 1e-6 { 20.0 * level.log10() } else { -120.0 };
        let coef = if db > self.env_db { self.att } else { self.rel };
        self.env_db = db + (self.env_db - db) * coef;
        let over = self.env_db - self.thresh;
        let cut = if over <= -self.knee * 0.5 {
            0.0
        } else if over >= self.knee * 0.5 {
            over * self.slope
        } else {
            let x = over + self.knee * 0.5;
            self.slope * x * x / (2.0 * self.knee)
        };
        self.reduction_db = -cut;
        // under the knee nothing is cut: no need to work out a gain of one
        if cut == 0.0 {
            return self.makeup;
        }
        db_to_gain(-cut) * self.makeup
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let g = self.gain(l.abs().max(r.abs()));
        (l * g, r * g)
    }
}

/// Tames sibilance: when the top of the voice jumps out, only the top is
/// turned down.
#[derive(Clone)]
pub struct DeEsser {
    split: Biquad,
    env: f32,
    body: f32,
    att: f32,
    rel: f32,
    slow: f32,
}

impl DeEsser {
    pub fn new(sr: f32) -> Self {
        DeEsser {
            split: Biquad::new(Coefs::highpass(5200.0, 0.7, sr)),
            env: 0.0,
            body: 0.0,
            att: (-1.0 / (0.0005 * sr)).exp(),
            rel: (-1.0 / (0.04 * sr)).exp(),
            slow: (-1.0 / (0.15 * sr)).exp(),
        }
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32, amount: f32) -> (f32, f32) {
        let (hl, hr) = self.split.stereo(l, r);
        let top = hl.abs().max(hr.abs());
        let all = l.abs().max(r.abs());
        let c = if top > self.env { self.att } else { self.rel };
        self.env = top + (self.env - top) * c;
        self.body = all + (self.body - all) * self.slow;
        // an "s" is when the top alone is close to as loud as the whole voice usually is
        let limit = self.body * (0.55 - 0.3 * amount) + 1e-5;
        let g = if self.env > limit { (limit / self.env).max(0.2) } else { 1.0 };
        (l - hl * (1.0 - g), r - hr * (1.0 - g))
    }
}

/// A look-ahead limiter: nothing leaves above the ceiling. The gain falls
/// before a peak arrives and recovers after it, so it is never a clip.
pub struct Limiter {
    look: usize,
    buf: Vec<[f32; 2]>,
    pos: usize,
    // sliding minimum of the wanted gain over the look-ahead
    ring_g: Vec<f32>,
    ring_i: Vec<u64>,
    head: usize,
    len: usize,
    n: u64,
    // a running mean over the same span rounds the corners
    mean: Vec<f32>,
    mean_pos: usize,
    mean_sum: f64,
    rel: f32,
    held: f32,
    ceiling: f32,
    pub reduction_db: f32,
}

impl Limiter {
    pub fn new(sr: f32) -> Self {
        let look = ((0.005 * sr) as usize).max(8);
        Limiter {
            look,
            buf: vec![[0.0; 2]; look - 1],
            pos: 0,
            ring_g: vec![1.0; look + 1],
            ring_i: vec![0; look + 1],
            head: 0,
            len: 0,
            n: 0,
            mean: vec![1.0; look],
            mean_pos: 0,
            mean_sum: look as f64,
            rel: (-1.0 / (0.12 * sr)).exp(),
            held: 1.0,
            ceiling: 1.0,
            reduction_db: 0.0,
        }
    }

    pub fn set_ceiling(&mut self, db: f32) {
        self.ceiling = db_to_gain(db.min(0.0));
    }

    /// The delay it adds, in frames.
    pub fn latency(&self) -> usize {
        self.look - 1
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let peak = l.abs().max(r.abs());
        let want = if peak > self.ceiling { self.ceiling / peak } else { 1.0 };
        // falls at once, recovers slowly
        self.held = want.min(1.0 - (1.0 - self.held) * self.rel);
        let cap = self.ring_g.len();
        // sliding minimum: drop what is older than the window, and what is larger than the newcomer
        while self.len > 0 && self.ring_i[self.head] + self.look as u64 <= self.n {
            self.head = (self.head + 1) % cap;
            self.len -= 1;
        }
        while self.len > 0 && self.ring_g[(self.head + self.len - 1) % cap] >= self.held {
            self.len -= 1;
        }
        let tail = (self.head + self.len) % cap;
        self.ring_g[tail] = self.held;
        self.ring_i[tail] = self.n;
        self.len += 1;
        self.n += 1;
        let min = self.ring_g[self.head];
        self.mean_sum += (min - self.mean[self.mean_pos]) as f64;
        self.mean[self.mean_pos] = min;
        self.mean_pos = (self.mean_pos + 1) % self.look;
        let g = (self.mean_sum / self.look as f64) as f32;
        self.reduction_db = gain_to_db(g.min(1.0));
        let size = self.buf.len();
        let out = self.buf[self.pos];
        self.buf[self.pos] = [l, r];
        self.pos = (self.pos + 1) % size;
        // by now every gain in the mean has seen this sample: the clamp only catches rounding
        let c = self.ceiling;
        debug_assert!((out[0] * g).abs() <= c * 1.001 && (out[1] * g).abs() <= c * 1.001);
        ((out[0] * g).clamp(-c, c), (out[1] * g).clamp(-c, c))
    }
}

// --------------------------------------------------------------- modulation

/// A delay line read at a fractional distance.
#[derive(Clone)]
pub struct Line {
    buf: Vec<f32>,
    pos: usize,
}

impl Line {
    pub fn new(len: usize) -> Self {
        Line { buf: vec![0.0; len.max(4)], pos: 0 }
    }

    #[inline]
    pub fn write(&mut self, x: f32) {
        self.buf[self.pos] = x;
        self.pos += 1;
        if self.pos == self.buf.len() {
            self.pos = 0;
        }
    }

    /// What was written `delay` samples ago (1 = the last one).
    #[inline]
    pub fn read(&self, delay: f32) -> f32 {
        let n = self.buf.len();
        let d = delay.clamp(1.0, (n - 2) as f32);
        let i = d as usize;
        let f = d - i as f32;
        let a = self.buf[(self.pos + n - i) % n];
        let b = self.buf[(self.pos + n - i - 1) % n];
        a + (b - a) * f
    }

    #[inline]
    pub fn at(&self, delay: usize) -> f32 {
        let n = self.buf.len();
        self.buf[(self.pos + n - delay.clamp(1, n - 1)) % n]
    }

    pub fn clear(&mut self) {
        self.buf.fill(0.0);
    }
}

/// A slow sine as a point turning on a circle.
#[derive(Clone, Copy)]
pub struct Lfo {
    pub sin: f32,
    pub cos: f32,
    ss: f32,
    sc: f32,
}

impl Lfo {
    pub fn new(hz: f32, sr: f32) -> Self {
        let w = std::f32::consts::TAU * hz / sr;
        Lfo { sin: 0.0, cos: 1.0, ss: w.sin(), sc: w.cos() }
    }

    #[inline]
    pub fn next(&mut self) {
        let s = self.sin * self.sc + self.cos * self.ss;
        let c = self.cos * self.sc - self.sin * self.ss;
        let k = 1.5 - 0.5 * (s * s + c * c);
        self.sin = s * k;
        self.cos = c * k;
    }
}

/// A two-voice stereo chorus.
#[derive(Clone)]
pub struct Chorus {
    l: Line,
    r: Line,
    lfo: Lfo,
    base: f32,
    depth: f32,
}

impl Chorus {
    pub fn new(sr: f32) -> Self {
        let n = (0.03 * sr) as usize + 8;
        Chorus { l: Line::new(n), r: Line::new(n), lfo: Lfo::new(0.6, sr), base: 0.012 * sr, depth: 0.0035 * sr }
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32, amount: f32) -> (f32, f32) {
        self.l.write(l);
        self.r.write(r);
        self.lfo.next();
        let wl = self.l.read(self.base + self.depth * self.lfo.sin);
        let wr = self.r.read(self.base + self.depth * self.lfo.cos);
        let dry = 1.0 - 0.3 * amount;
        (l * dry + wl * amount * 0.7, r * dry + wr * amount * 0.7)
    }
}

// ----------------------------------------------------------- room and echo

#[derive(Clone)]
struct Allpass {
    line: Line,
    len: usize,
    g: f32,
}

impl Allpass {
    fn new(len: usize, g: f32) -> Self {
        Allpass { line: Line::new(len + 2), len, g }
    }
    #[inline]
    fn tick(&mut self, x: f32) -> f32 {
        let d = self.line.at(self.len);
        let v = x + d * self.g;
        self.line.write(v);
        d - v * self.g
    }
}

const FDN: usize = 8;
const FDN_MS: [f32; FDN] = [29.7, 37.1, 41.1, 43.7, 53.3, 59.9, 67.1, 73.3];

/// The room every track sends to: eight delay lines feeding each other
/// through a lossless mix, each one losing its top as it goes round.
pub struct Reverb {
    sr: f32,
    pre: [Line; 2],
    pre_len: f32,
    diff: [[Allpass; 2]; 2],
    lines: Vec<Line>,
    lens: [usize; FDN],
    gains: [f32; FDN],
    lp: [f32; FDN],
    damp: f32,
    low_cut: Biquad,
}

impl Reverb {
    pub fn new(sr: f32) -> Self {
        let k = sr / 1000.0;
        let lens: [usize; FDN] = std::array::from_fn(|i| (FDN_MS[i] * k) as usize | 1);
        let ap = |ms: f32| Allpass::new((ms * k) as usize, 0.6);
        let mut r = Reverb {
            sr,
            pre: [Line::new((0.2 * sr) as usize), Line::new((0.2 * sr) as usize)],
            pre_len: 1.0,
            diff: [[ap(4.77), ap(3.59)], [ap(5.23), ap(3.91)]],
            lines: lens.iter().map(|l| Line::new(l + 2)).collect(),
            lens,
            gains: [0.0; FDN],
            lp: [0.0; FDN],
            damp: 0.3,
            low_cut: Biquad::new(Coefs::highpass(180.0, 0.7, sr)),
        };
        r.set(1.6, 0.4, 15.0);
        r
    }

    /// `decay` in seconds to fall 60 dB; `damp` 0 (bright) to 1 (dark).
    pub fn set(&mut self, decay: f32, damp: f32, predelay_ms: f32) {
        let decay = decay.clamp(0.1, 12.0);
        for i in 0..FDN {
            self.gains[i] = 10f32.powf(-3.0 * self.lens[i] as f32 / (decay * self.sr));
        }
        self.damp = 0.05 + 0.75 * damp.clamp(0.0, 1.0);
        self.pre_len = (predelay_ms.clamp(0.0, 190.0) * 0.001 * self.sr).max(1.0);
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let (l, r) = self.low_cut.stereo(l, r);
        self.pre[0].write(l);
        self.pre[1].write(r);
        let mut a = self.pre[0].read(self.pre_len);
        let mut b = self.pre[1].read(self.pre_len);
        for ap in &mut self.diff[0] {
            a = ap.tick(a);
        }
        for ap in &mut self.diff[1] {
            b = ap.tick(b);
        }
        let mut v = [0.0f32; FDN];
        let mut sum = 0.0;
        #[allow(clippy::needless_range_loop)]
        for i in 0..FDN {
            let x = self.lines[i].at(self.lens[i]);
            self.lp[i] += (x - self.lp[i]) * (1.0 - self.damp);
            v[i] = self.lp[i] * self.gains[i];
            sum += v[i];
        }
        // a Householder reflection: lossless, and every line hears every other
        let k = sum * (2.0 / FDN as f32);
        #[allow(clippy::needless_range_loop)]
        for i in 0..FDN {
            let input = if i % 2 == 0 { a } else { b };
            self.lines[i].write(v[i] - k + input + 1e-20);
        }
        ((v[0] - v[3] + v[4] - v[7]) * 0.5, (v[1] - v[2] + v[5] - v[6]) * 0.5)
    }
}

/// A ping-pong echo whose repeats lose top and bottom.
pub struct Echo {
    sr: f32,
    l: Line,
    r: Line,
    samples: f32,
    feedback: f32,
    hp: Biquad,
    lp: Biquad,
}

impl Echo {
    pub fn new(sr: f32) -> Self {
        let n = (2.1 * sr) as usize;
        Echo { sr, l: Line::new(n), r: Line::new(n), samples: 0.3 * sr, feedback: 0.3, hp: Biquad::new(Coefs::highpass(250.0, 0.7, sr)), lp: Biquad::new(Coefs::lowpass(4500.0, 0.7, sr)) }
    }

    /// `tone` 0 (dark, like tape) to 1 (clear).
    pub fn set(&mut self, ms: f32, feedback: f32, tone: f32) {
        self.samples = (ms.clamp(20.0, 2000.0) * 0.001 * self.sr).max(1.0);
        self.feedback = feedback.clamp(0.0, 0.9);
        self.lp.c = Coefs::lowpass(1800.0 + 9000.0 * tone.clamp(0.0, 1.0), 0.7, self.sr);
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let dl = self.l.read(self.samples);
        let dr = self.r.read(self.samples);
        let (fl, fr) = self.hp.stereo(dl, dr);
        let (fl, fr) = self.lp.stereo(fl, fr);
        // the left repeat feeds the right line and back: it bounces
        self.l.write((l + r) * 0.5 + fr * self.feedback);
        self.r.write(fl * self.feedback);
        (dl, dr)
    }
}

// --------------------------------------------------------------- the dust

/// What makes a master sound like an old tape left in a car: the pitch
/// drifts, the top is gone, and the record crackles.
pub struct Lofi {
    l: Line,
    r: Line,
    wow: Lfo,
    flutter: Lfo,
    base: f32,
    sr: f32,
    lp: Biquad,
    lp_amount: f32,
    seed: u32,
    crackle: f32,
    hiss_lp: f32,
}

impl Lofi {
    pub fn new(sr: f32) -> Self {
        let n = (0.02 * sr) as usize + 8;
        Lofi { l: Line::new(n), r: Line::new(n), wow: Lfo::new(0.45, sr), flutter: Lfo::new(6.3, sr), base: 0.006 * sr, sr, lp: Biquad::default(), lp_amount: -1.0, seed: 0x9E3779B9, crackle: 0.0, hiss_lp: 0.0 }
    }

    #[inline]
    fn noise(&mut self) -> f32 {
        let mut x = self.seed;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.seed = x;
        (x as f32 / u32::MAX as f32) * 2.0 - 1.0
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32, amount: f32) -> (f32, f32) {
        if amount <= 0.001 {
            return (l, r);
        }
        if (amount - self.lp_amount).abs() > 0.005 {
            self.lp_amount = amount;
            self.lp.c = Coefs::lowpass(16000.0 - 11500.0 * amount, 0.6, self.sr);
        }
        self.l.write(l);
        self.r.write(r);
        self.wow.next();
        self.flutter.next();
        let d = self.base + amount * (0.0011 * self.sr * self.wow.sin + 0.00008 * self.sr * self.flutter.sin);
        let (mut a, mut b) = self.lp.stereo(self.l.read(d), self.r.read(d));
        // crackle: rare clicks that ring for a moment; hiss: quiet filtered noise
        let n = self.noise();
        if self.noise() > 1.0 - 0.00035 * amount {
            self.crackle = n * 0.05 * amount;
        }
        self.crackle *= 0.72;
        self.hiss_lp += (n - self.hiss_lp) * 0.35;
        let dust = self.crackle + self.hiss_lp * 0.0012 * amount;
        a += dust;
        b += dust * 0.9 - self.crackle * 0.3;
        (a, b)
    }
}

// ---------------------------------------------------------------- spectrum

/// An in-place radix-2 FFT. `re` and `im` must be a power of two long.
pub fn fft(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    debug_assert!(n.is_power_of_two() && im.len() == n);
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let ang = -2.0 * PI / len as f64;
        let (wr, wi) = (ang.cos() as f32, ang.sin() as f32);
        for start in (0..n).step_by(len) {
            let (mut cr, mut ci) = (1.0f32, 0.0f32);
            for k in 0..len / 2 {
                let (a, b) = (start + k, start + k + len / 2);
                let tr = re[b] * cr - im[b] * ci;
                let ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
                let ncr = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = ncr;
            }
        }
        len <<= 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(hz: f32, sr: f32, n: usize) -> Vec<f32> {
        (0..n).map(|i| (std::f32::consts::TAU * hz * i as f32 / sr).sin()).collect()
    }

    fn level_through(c: Coefs, hz: f32) -> f32 {
        let sr = 48000.0;
        let mut f = Biquad::new(c);
        let mut peak = 0.0f32;
        for (i, x) in tone(hz, sr, 48000).into_iter().enumerate() {
            let y = f.tick(0, x);
            if i > 24000 {
                peak = peak.max(y.abs());
            }
        }
        gain_to_db(peak)
    }

    #[test]
    fn filters_do_what_they_say() {
        let sr = 48000.0;
        assert!(level_through(Coefs::highpass(200.0, 0.707, sr), 50.0) < -20.0);
        assert!(level_through(Coefs::highpass(200.0, 0.707, sr), 2000.0).abs() < 0.2);
        assert!(level_through(Coefs::lowpass(1000.0, 0.707, sr), 8000.0) < -30.0);
        assert!((level_through(Coefs::bell(1000.0, 6.0, 1.0, sr), 1000.0) - 6.0).abs() < 0.2);
        assert!((level_through(Coefs::low_shelf(200.0, -4.0, sr), 40.0) + 4.0).abs() < 0.4);
        assert!((level_through(Coefs::high_shelf(4000.0, 3.0, sr), 15000.0) - 3.0).abs() < 0.4);
        // the drawn curve agrees with what is heard
        let c = Coefs::bell(1000.0, 6.0, 1.0, sr);
        assert!((c.response_db(1000.0, sr) - 6.0).abs() < 0.05);
    }

    #[test]
    fn compressor_holds_back_what_is_over() {
        let mut c = Compressor::new(48000.0);
        c.set(-20.0, 4.0, 1.0, 50.0, 0.0);
        let mut out = 0.0f32;
        for x in tone(1000.0, 48000.0, 48000) {
            out = out.max(c.stereo(x, x).0.abs());
        }
        // 0 dB in, 20 over at 4:1 leaves 5 over: about -15 dB
        let last = gain_to_db(c.gain(1.0));
        assert!((last + 15.0).abs() < 1.5, "gain {last}");
        assert!(out <= 1.0);
    }

    #[test]
    fn limiter_never_lets_a_peak_through() {
        let sr = 48000.0;
        let mut lim = Limiter::new(sr);
        lim.set_ceiling(-1.0);
        let ceiling = db_to_gain(-1.0) + 1e-6;
        let mut peak = 0.0f32;
        let mut seed = 7u32;
        for i in 0..96000 {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let burst = if (i / 3000) % 2 == 0 { 4.0 } else { 0.2 };
            let x = ((seed >> 8) as f32 / (1 << 24) as f32 * 2.0 - 1.0) * burst;
            let (l, r) = lim.stereo(x, -x);
            peak = peak.max(l.abs()).max(r.abs());
        }
        assert!(peak <= ceiling, "peak {peak}");
        // and it is transparent below the ceiling
        let mut lim = Limiter::new(sr);
        let x = tone(440.0, sr, 4000);
        let n = lim.latency();
        let y: Vec<f32> = x.iter().map(|s| lim.stereo(s * 0.5, s * 0.5).0).collect();
        for i in n..4000 {
            assert!((y[i] - x[i - n] * 0.5).abs() < 1e-5);
        }
    }

    #[test]
    fn reverb_decays_and_stays_finite() {
        let mut r = Reverb::new(48000.0);
        r.set(1.0, 0.4, 0.0);
        let mut early = 0.0f32;
        let mut late = 0.0f32;
        for i in 0..48000 * 3 {
            let x = if i < 100 { 1.0 } else { 0.0 };
            let (l, _) = r.stereo(x, x);
            assert!(l.is_finite());
            if (4800..9600).contains(&i) {
                early = early.max(l.abs());
            }
            if i > 48000 * 2 + 24000 {
                late = late.max(l.abs());
            }
        }
        assert!(early > 0.001 && late < early * 0.01, "early {early} late {late}");
    }

    #[test]
    fn fft_finds_a_tone() {
        let n = 1024;
        let mut re: Vec<f32> = (0..n).map(|i| (std::f32::consts::TAU * 32.0 * i as f32 / n as f32).sin()).collect();
        let mut im = vec![0.0; n];
        fft(&mut re, &mut im);
        let mag: Vec<f32> = (0..n / 2).map(|i| re[i].hypot(im[i])).collect();
        let top = mag.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap().0;
        assert_eq!(top, 32);
    }
}
