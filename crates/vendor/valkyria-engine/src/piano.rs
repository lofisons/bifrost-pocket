//! The piano section.
//!
//! Two of its five instruments are recordings: an upright piano (VSCO-2 CE,
//! CC0; see docs/SAMPLES.md), played either as a soft felt piano, dark, close
//! and full of its own mechanical noises, or honestly, as the upright it is.
//! The other three are models and need no recordings: a tine and a reed
//! electric piano and a clavinet.
//!
//! The recordings ship inside the binary in a small lossy format of their
//! own (`tools/build_piano.py` writes it, `load_bank` reads it). Everything
//! the audio thread calls is free of allocation, locks and panics.

// the two channels are indexed side by side all over this file
#![allow(clippy::needless_range_loop)]

use std::f32::consts::{PI, TAU};
use std::sync::Arc;

use crate::engine::MAX_BLOCK;
use crate::params;
use crate::shared::Ctl;

static INDEX: &str = include_str!("../assets/piano/index.txt");
static PACK: &[u8] = include_bytes!("../assets/piano/pack.bin");

const LAYERS: usize = 3;
const NONE: u16 = u16::MAX;

// ====================================================================
// The recordings
// ====================================================================

/// One recording, stereo, with a frame of silence before and three after so
/// that the interpolator never has to look where it reads.
struct Sample {
    rate: f32,
    frames: usize,
    /// Brings the 16-bit samples to the level the pack's builder chose.
    gain: f32,
    data: Vec<i16>,
}

#[derive(Clone, Copy)]
struct Zone {
    sample: u16,
    /// What the recording sounds at, in fractional MIDI notes.
    pitch: f32,
    /// The lowest partial the builder tuned by (bass notes are tuned by
    /// their overtones).
    partial: u8,
}

/// The recorded notes, decoded. Built off the audio thread by `load_bank`.
pub struct Bank {
    samples: Vec<Sample>,
    /// For each dynamic layer and key, the recording that plays it.
    zones: [[Zone; 128]; LAYERS],
    /// The knock of the action, for the keys whose recordings had it taken
    /// out (the others still carry their own).
    knock: [u16; 128],
    release: Vec<u16>,
    pedal_down: Vec<u16>,
    pedal_up: Vec<u16>,
    intact: bool,
}

impl Bank {
    fn empty() -> Bank {
        Bank {
            samples: Vec::new(),
            zones: [[Zone { sample: NONE, pitch: 60.0, partial: 1 }; 128]; LAYERS],
            knock: [NONE; 128],
            release: Vec::new(),
            pedal_down: Vec::new(),
            pedal_up: Vec::new(),
            intact: false,
        }
    }

    /// True if every recording decoded to exactly what the builder encoded.
    pub fn intact(&self) -> bool {
        self.intact
    }

    /// How many recordings there are, and how many seconds of them.
    pub fn size(&self) -> (usize, f32) {
        (self.samples.len(), self.samples.iter().map(|s| s.frames as f32 / s.rate).sum())
    }

    /// The lowest partial by which the recording behind `note` was tuned.
    pub fn tuning_partial(&self, note: u8) -> u32 {
        self.zones[0][note as usize & 127].partial as u32
    }

    /// The pitch (fractional MIDI note) of the recording that plays `note`.
    pub fn zone_pitch(&self, note: u8) -> f32 {
        self.zones[0][note as usize & 127].pitch
    }
}

/// Reads the bits of one block, most significant first. Past the end it
/// reads ones, which ends any code at once: damaged data decodes to noise,
/// never to a hang.
struct Bits<'a> {
    d: &'a [u8],
    pos: usize,
    acc: u64,
    n: u32,
    used: usize,
}

impl<'a> Bits<'a> {
    fn new(d: &'a [u8], pos: usize) -> Self {
        Bits { d, pos, acc: 0, n: 0, used: 0 }
    }
    fn refill(&mut self) {
        while self.n <= 56 {
            let b = self.d.get(self.pos).copied().unwrap_or(0xFF);
            self.pos += 1;
            self.acc |= (b as u64) << (56 - self.n);
            self.n += 8;
        }
    }
    /// Zeros up to the next one, which is consumed too.
    fn unary(&mut self) -> u32 {
        let mut count = 0u32;
        loop {
            self.refill();
            let lz = self.acc.leading_zeros();
            if lz < self.n {
                self.acc <<= lz + 1;
                self.n -= lz + 1;
                self.used += lz as usize + 1;
                return count.saturating_add(lz);
            }
            count = count.saturating_add(self.n);
            self.used += self.n as usize;
            self.acc = 0;
            self.n = 0;
        }
    }
    fn bits(&mut self, k: u32) -> u32 {
        if k == 0 {
            return 0;
        }
        self.refill();
        let v = (self.acc >> (64 - k)) as u32;
        self.acc <<= k;
        self.n -= k;
        self.used += k as usize;
        v
    }
}

const BLOCK: usize = 1024;
const PART: usize = 256;
const HISTORY: usize = 16;

/// One channel: blocks of samples rounded to a step, then coded exactly as
/// the errors of a linear predictor, in Rice codes.
fn decode_channel(d: &[u8], frames: usize) -> Option<Vec<i32>> {
    let mut y = vec![0i32; frames + HISTORY];
    let mut at = 0usize;
    let mut done = 0usize;
    while done < frames {
        let len = BLOCK.min(frames - done);
        let head = d.get(at..at + 4)?;
        let step = u16::from_le_bytes([head[0], head[1]]) as i64;
        let order = head[2] as usize;
        let shift = head[3] as u32;
        if step == 0 || order > HISTORY || shift > 30 {
            return None;
        }
        at += 4;
        let mut coef = [0i64; HISTORY];
        for (k, c) in coef.iter_mut().enumerate().take(order) {
            let b = d.get(at + 2 * k..at + 2 * k + 2)?;
            *c = i16::from_le_bytes([b[0], b[1]]) as i64;
        }
        at += 2 * order;
        let parts = len.div_ceil(PART);
        let ks = d.get(at..at + parts)?;
        at += parts;
        let mut bits = Bits::new(d, at);
        for i in 0..len {
            let k = (ks[i / PART] as u32).min(24);
            let u = (bits.unary().min(1 << 20) << k) | bits.bits(k);
            let e = if u & 1 == 0 { (u >> 1) as i64 } else { -(((u >> 1) as i64) + 1) };
            let n = HISTORY + done + i;
            let mut acc = 0i64;
            for (j, c) in coef.iter().enumerate().take(order) {
                acc += c * y[n - 1 - j] as i64;
            }
            let v = ((acc >> shift).div_euclid(step) + e) * step;
            y[n] = v.clamp(-32768, 32767) as i32;
        }
        at += bits.used.div_ceil(8);
        done += len;
    }
    Some(y.split_off(HISTORY))
}

/// Twice the rate. The player's interpolator is only clean well below half
/// the rate, and most of the pack is stored at 16 kHz.
fn double(x: &[i32]) -> Vec<i32> {
    const TAPS: usize = 24;
    let mut h = [0f32; TAPS];
    let mut sum = 0.0;
    for (k, h) in h.iter_mut().enumerate() {
        let t = k as f32 + 0.5;
        let w = t / TAPS as f32;
        *h = (PI * t).sin() / (PI * t) * (0.42 + 0.5 * (PI * w).cos() + 0.08 * (TAU * w).cos());
        sum += 2.0 * *h;
    }
    for h in h.iter_mut() {
        *h /= sum;
    }
    let n = x.len();
    let at = |i: isize| if i < 0 || i >= n as isize { 0.0 } else { x[i as usize] as f32 };
    let mut out = vec![0i32; 2 * n];
    for i in 0..n {
        out[2 * i] = x[i];
        let mut acc = 0.0;
        if i >= TAPS && i + TAPS < n {
            for (k, h) in h.iter().enumerate() {
                acc += h * (x[i - k] + x[i + 1 + k]) as f32;
            }
        } else {
            for (k, h) in h.iter().enumerate() {
                acc += h * (at(i as isize - k as isize) + at(i as isize + 1 + k as isize));
            }
        }
        out[2 * i + 1] = acc.round().clamp(-32768.0, 32767.0) as i32;
    }
    out
}

fn fnv1a(h: u32, v: i32) -> u32 {
    let b = (v as i16).to_le_bytes();
    ((h ^ b[0] as u32).wrapping_mul(0x0100_0193) ^ b[1] as u32).wrapping_mul(0x0100_0193)
}

/// The fields every line of the index ends in.
struct Entry {
    rate: f32,
    frames: usize,
    gain: f32,
    offset: usize,
    bytes: usize,
    sum: u32,
}

fn entry(t: &[&str]) -> Option<Entry> {
    let t = t.get(t.len().checked_sub(6)?..)?;
    Some(Entry {
        rate: t[0].parse().ok()?,
        frames: t[1].parse().ok()?,
        gain: t[2].parse().ok()?,
        offset: t[3].parse().ok()?,
        bytes: t[4].parse().ok()?,
        sum: u32::from_str_radix(t[5], 16).ok()?,
    })
}

/// Decode one recording; the second value says whether it matched its
/// checksum.
fn decode_sample(e: &Entry, pack: &[u8]) -> Option<(Sample, bool)> {
    if e.frames == 0 || e.frames > 4_000_000 || !(4000.0..=96000.0).contains(&e.rate) || !e.gain.is_finite() {
        return None;
    }
    let blob = pack.get(e.offset..e.offset.checked_add(e.bytes)?)?;
    let mut ch = Vec::new();
    let mut at = 0;
    for _ in 0..2 {
        let len = u32::from_le_bytes(blob.get(at..at + 4)?.try_into().ok()?) as usize;
        ch.push(decode_channel(blob.get(at + 4..(at + 4).checked_add(len)?)?, e.frames)?);
        at += 4 + len;
    }
    let mut sum = 0x811C_9DC5;
    for (a, b) in ch[0].iter().zip(&ch[1]) {
        sum = fnv1a(fnv1a(sum, *a), *b);
    }
    let (mut rate, mut frames) = (e.rate, e.frames);
    if rate < 32000.0 {
        ch = ch.iter().map(|c| double(c)).collect();
        rate *= 2.0;
        frames *= 2;
    }
    let mut data = vec![0i16; (frames + 4) * 2];
    for i in 0..frames {
        data[(i + 1) * 2] = ch[0][i] as i16;
        data[(i + 1) * 2 + 1] = ch[1][i] as i16;
    }
    Some((Sample { rate, frames, gain: e.gain / 32768.0, data }, sum == e.sum))
}

fn parse_bank(index: &str, pack: &[u8]) -> Bank {
    let mut bank = Bank::empty();
    let mut lines = index.lines();
    if lines.next().map(str::trim) != Some("VKPIANO 1") {
        return bank;
    }
    let mut intact = true;
    // per layer: (pitch, partial, sample)
    let mut notes: [Vec<(f32, u8, u16)>; LAYERS] = Default::default();
    let mut knocks: Vec<(f32, u16)> = Vec::new();
    for line in lines {
        let t: Vec<&str> = line.split_whitespace().collect();
        if t.is_empty() || t[0].starts_with('#') {
            continue;
        }
        if bank.samples.len() >= NONE as usize {
            break;
        }
        let Some((sample, ok)) = entry(&t).and_then(|e| decode_sample(&e, pack)) else {
            intact = false;
            continue;
        };
        intact &= ok;
        let id = bank.samples.len() as u16;
        let num = |i: usize| t.get(i).and_then(|s| s.parse::<f32>().ok());
        let known = match t[0] {
            "note" if t.len() == 11 => match (num(1), num(2), num(3), num(4)) {
                (Some(layer), Some(key), Some(cents), Some(partial)) if layer >= 0.0 && (layer as usize) < LAYERS => {
                    notes[layer as usize].push((key + cents / 100.0, partial.clamp(1.0, 64.0) as u8, id));
                    true
                }
                _ => false,
            },
            "knock" if t.len() == 8 => num(1).map(|key| knocks.push((key, id))).is_some(),
            "release" => {
                bank.release.push(id);
                true
            }
            "pedal_down" => {
                bank.pedal_down.push(id);
                true
            }
            "pedal_up" => {
                bank.pedal_up.push(id);
                true
            }
            _ => false,
        };
        intact &= known;
        bank.samples.push(sample);
    }
    for (layer, notes) in notes.iter().enumerate() {
        for key in 0..128 {
            // The nearest recording; between two, the higher one played
            // down, which is the kinder direction. By the key it was, not
            // its exact pitch: all layers must agree on the string.
            let far = |n: &(f32, u8, u16)| (n.0.round() - key as f32).abs() - n.0 * 1e-4;
            if let Some(&(pitch, partial, sample)) = notes.iter().min_by(|a, b| far(a).total_cmp(&far(b))) {
                bank.zones[layer][key] = Zone { sample, pitch, partial };
            }
        }
    }
    if let Some(lowest) = knocks.iter().map(|k| k.0).min_by(f32::total_cmp) {
        for key in 0..128 {
            // a knock belongs to the keys its recording plays
            if key as f32 >= lowest - 2.5 {
                let far = |k: &(f32, u16)| (k.0 - key as f32).abs();
                bank.knock[key] = knocks.iter().min_by(|a, b| far(a).total_cmp(&far(b))).map_or(NONE, |k| k.1);
            }
        }
    }
    bank.intact = intact && !bank.samples.is_empty();
    bank
}

/// Decode the recordings that ship inside the engine. Slow (about a second)
/// the first time: never on the audio thread. Every later call, from any
/// service in the program, is handed the same recordings: a host with a
/// piano on every track decodes them once and keeps one copy.
pub fn load_bank() -> Arc<Bank> {
    static BANK: std::sync::OnceLock<Arc<Bank>> = std::sync::OnceLock::new();
    BANK.get_or_init(|| Arc::new(parse_bank(INDEX, PACK))).clone()
}

// ====================================================================
// The instrument
// ====================================================================

const VOICES: usize = 64;
const SHOTS: usize = 24;
/// Enough for the lowest A at 192 kHz, bent down a fourth.
const KS_LEN: usize = 16384;
const COMBS: usize = 12;
const COMB_LEN: usize = 8192;
/// The note of the lowest sympathetic string of the resonator.
const COMB_NOTE: f32 = 28.0;
/// From here up a piano has no dampers.
const NO_DAMPERS: f32 = 90.0;
/// "Mezzo-forte": the velocity at which every type has its nominal level.
const MF: f32 = 0.63;
const TABLE_RATE: f32 = 32000.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Off,
    Sampled,
    Tine,
    Reed,
    Clav,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Stage {
    /// Asked for, not yet set up: that needs the parameters, which only
    /// `process` sees.
    Pending,
    Held,
    /// Key up, held by the pedal.
    Sustained,
    Released,
    /// Struck again: rings on briefly under the new strike.
    Restruck,
    /// Being silenced.
    Dying,
}

#[derive(Clone, Copy)]
struct Layer {
    sample: u16,
    gain: f32,
    pos: f64,
    /// Playback rate at no bend.
    ratio: f64,
}

const NO_LAYER: Layer = Layer { sample: NONE, gain: 0.0, pos: 0.0, ratio: 1.0 };

#[derive(Clone, Copy)]
struct Voice {
    kind: Kind,
    stage: Stage,
    note: u8,
    vel: f32,
    /// Released before it was set up.
    early_off: bool,
    /// Samples to wait before speaking (an old action is not punctual).
    delay: u32,
    /// Recent peak, to know whom to steal.
    level: f32,
    /// Attack ramp, 0..1, and its step.
    att: f32,
    att_inc: f32,
    /// Release gain, 1 until the damper falls.
    rel: f32,
    gain: f32,
    pan: [f32; 2],
    /// Low-pass: cutoff in Hz, the coefficient last used, how far the onset
    /// still closes it, and its state.
    cutoff: f32,
    g: f32,
    closed: f32,
    z: [[f32; 2]; 2],
    /// The upright's presence: how much of what lies above `split` Hz is
    /// added again. Negative for the felt piano, which has none.
    lift: f32,
    split: f32,
    layers: [Layer; 2],
    // ---- the models
    ph: f32,
    ph2: f32,
    /// Cycles per sample at no bend; of the second partial, as a ratio.
    inc: f32,
    ratio2: f32,
    e1: f32,
    e2: f32,
    /// Decay per sample while held.
    d1: f32,
    d2: f32,
    drive: f32,
    offset: f32,
    prev: f32,
    // ---- the clavinet's string
    w: usize,
    /// Loop loss per round trip while held, and the loop filter's blend.
    rho: f32,
    blend: f32,
    last: f32,
    tap: usize,
}

const SILENT: Voice = Voice {
    kind: Kind::Off,
    stage: Stage::Dying,
    note: 0,
    vel: 0.0,
    early_off: false,
    delay: 0,
    level: 0.0,
    att: 0.0,
    att_inc: 1.0,
    rel: 1.0,
    gain: 0.0,
    pan: [1.0; 2],
    cutoff: 1000.0,
    g: 0.0,
    closed: 0.0,
    z: [[0.0; 2]; 2],
    lift: -1.0,
    split: 1000.0,
    layers: [NO_LAYER; 2],
    ph: 0.0,
    ph2: 0.0,
    inc: 0.0,
    ratio2: 1.0,
    e1: 0.0,
    e2: 0.0,
    d1: 1.0,
    d2: 1.0,
    drive: 1.0,
    offset: 0.0,
    prev: 0.0,
    w: 0,
    rho: 0.0,
    blend: 0.5,
    last: 0.0,
    tap: 1,
};

/// A noise played once: a knock, a release, the pedal.
#[derive(Clone, Copy)]
struct Shot {
    /// A recording of the bank, or (`table`) one of the built-in tables.
    sample: u16,
    table: bool,
    /// Samples of silence before it.
    delay: u32,
    pos: f64,
    /// Playback rate in source frames per output sample.
    inc: f64,
    gain: [f32; 2],
    /// Whether it sets the piano's strings ringing.
    rings: bool,
}

const NO_SHOT: Shot = Shot { sample: NONE, table: false, delay: 0, pos: 0.0, inc: 1.0, gain: [0.0; 2], rings: false };

#[derive(Clone, Copy)]
enum Noise {
    KeyUp { note: u8, kind: Kind },
    PedalDown,
    PedalUp,
}

struct Comb {
    buf: Vec<f32>,
    w: usize,
    /// Round trip in samples.
    delay: f32,
    lp: f32,
    pan: [f32; 2],
}

/// The knobs, as last seen by `process`.
#[derive(Clone, Copy)]
struct Cfg {
    kind: Kind,
    upright: bool,
    tone: f32,
    dynamics: f32,
    soften: f32,
    release: f32,
    mechanics: f32,
    resonance: f32,
    width: f32,
    warble: f32,
    age: f32,
}

struct Ids {
    kind: usize,
    tone: usize,
    dynamics: usize,
    attack: usize,
    release: usize,
    mechanics: usize,
    resonance: usize,
    width: usize,
    warble: usize,
    age: usize,
}

pub struct Piano {
    sr: f32,
    ids: Ids,
    cfg: Cfg,
    bank: Option<Arc<Bank>>,
    voices: Vec<Voice>,
    shots: [Shot; SHOTS],
    noises: [Option<Noise>; 16],
    /// One string per voice for the clavinet.
    strings: Vec<f32>,
    combs: Vec<Comb>,
    sine: Vec<f32>,
    /// Built-in noises for the models: hammer thump, key-off thump, cluck.
    tables: [Vec<f32>; 3],
    keys_down: u128,
    pedal: bool,
    /// 0 = dampers on the strings .. 1 = lifted, smoothed.
    lift: f32,
    /// Peak of what the resonator holds.
    ringing: f32,
    hiss: f32,
    hiss_lp: [f32; 2],
    wow: [f32; 4],
    limiter: f32,
    side: f32,
    /// Something other than a voice still sounds.
    tail: bool,
    rng: u32,
}

fn pitch_hz(note: f32) -> f32 {
    440.0 * ((note - 69.0) / 12.0).exp2()
}

/// A fixed "random" number in -1..1 for each key: what is out of true on an
/// old instrument is out of true the same way every time.
fn key_hash(key: u8, salt: u32) -> f32 {
    let mut x = (key as u32 + 1).wrapping_mul(0x9E37_79B1) ^ salt.wrapping_mul(0x85EB_CA6B);
    x ^= x >> 15;
    x = x.wrapping_mul(0x2C1B_3C6D);
    x ^= x >> 12;
    x = x.wrapping_mul(0x297A_2D39);
    x ^= x >> 15;
    x as f32 / 2_147_483_648.0 - 1.0
}

fn smooth(x: f32) -> f32 {
    let x = x.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

/// Coefficient of a one-pole low-pass at `hz`.
fn pole(hz: f32, sr: f32) -> f32 {
    1.0 - (-TAU * (hz / sr).min(0.45)).exp()
}

/// Per-sample factor of a decay with time constant `seconds`.
fn decay(seconds: f32, sr: f32) -> f32 {
    (-1.0 / (seconds.max(1e-4) * sr)).exp()
}

#[inline]
fn hermite(y0: f32, y1: f32, y2: f32, y3: f32, t: f32) -> f32 {
    let c1 = 0.5 * (y2 - y0);
    let c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    let c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    ((c3 * t + c2) * t + c1) * t + y1
}

/// Sine of `x` turns, 0 <= x < 1.
#[inline]
fn sine(table: &[f32], x: f32) -> f32 {
    let p = x * 1024.0;
    let i = (p as usize).min(1023);
    let f = p - i as f32;
    table[i] + (table[i + 1] - table[i]) * f
}

fn xorshift(s: &mut u32) -> u32 {
    *s ^= *s << 13;
    *s ^= *s >> 17;
    *s ^= *s << 5;
    *s
}

/// 0..1
fn random(s: &mut u32) -> f32 {
    (xorshift(s) >> 8) as f32 / 16_777_216.0
}

/// The noises the models make, which no recording provides: the thump of a
/// hammer on a tine, the softer one of a damper coming back, and the cluck
/// of a clavinet string let go.
fn build_tables() -> [Vec<f32>; 3] {
    fn make(seconds: f32, f: &mut dyn FnMut(f32, f32) -> f32) -> Vec<f32> {
        let mut rng = 0x1F2E_3D4Cu32;
        let n = (seconds * TABLE_RATE) as usize;
        let mut lp = 0.0f32;
        let mut v: Vec<f32> = (0..n)
            .map(|i| {
                let t = i as f32 / TABLE_RATE;
                let white = random(&mut rng) * 2.0 - 1.0;
                lp += 0.12 * (white - lp);
                f(t, lp) * ((1.0 - t / seconds) * 5.0).min(1.0)
            })
            .collect();
        let peak = v.iter().fold(1e-9f32, |m, x| m.max(x.abs()));
        v.iter_mut().for_each(|x| *x /= peak);
        v
    }
    let hammer = make(0.06, &mut |t, n| {
        (TAU * 135.0 * t).sin() * (-t / 0.012).exp() + 2.5 * n * (-t / 0.004).exp() * (1.0 - (-t / 0.0005).exp())
    });
    let damper = make(0.08, &mut |t, n| {
        (TAU * 95.0 * t).sin() * (-t / 0.018).exp() * (1.0 - (-t / 0.003).exp()) + 1.2 * n * (-t / 0.009).exp()
    });
    let mut slow = 0.0f32;
    let cluck = make(0.03, &mut |t, n| {
        slow += 0.5 * (n - slow);
        (TAU * 1700.0 * t).sin() * (-t / 0.0022).exp()
            + 0.5 * (TAU * 640.0 * t).sin() * (-t / 0.005).exp()
            + 4.0 * (n - slow) * (-t / 0.003).exp()
    });
    [hammer, damper, cluck]
}

impl Piano {
    pub fn new(sr: f32) -> Piano {
        let sr = if sr.is_finite() { sr.clamp(8000.0, 384_000.0) } else { 48000.0 };
        let ids = Ids {
            kind: params::idx("piano.type"),
            tone: params::idx("piano.tone"),
            dynamics: params::idx("piano.dynamics"),
            attack: params::idx("piano.attack"),
            release: params::idx("piano.release"),
            mechanics: params::idx("piano.mechanics"),
            resonance: params::idx("piano.resonance"),
            width: params::idx("piano.width"),
            warble: params::idx("piano.warble"),
            age: params::idx("piano.age"),
        };
        let damp = pole(5500.0, sr);
        let combs = (0..COMBS)
            .map(|i| {
                // a few cents apart from the tempered scale, each its own way:
                // twelve strings in perfect tune ring like a machine
                let note = COMB_NOTE + i as f32 + 0.04 * key_hash(i as u8, 7);
                let delay = (sr / pitch_hz(note) - (1.0 - damp) / damp).clamp(4.0, COMB_LEN as f32 - 4.0);
                let side = if i % 2 == 0 { -1.0 } else { 1.0 } * (0.35 + 0.3 * key_hash(i as u8, 8).abs());
                Comb { buf: vec![0.0; COMB_LEN], w: 0, delay, lp: 0.0, pan: [1.0 - side, 1.0 + side] }
            })
            .collect();
        let d = |i: usize| params::def(i).default;
        let cfg = Cfg {
            kind: Kind::Sampled,
            upright: false,
            tone: d(ids.tone),
            dynamics: d(ids.dynamics),
            soften: d(ids.attack),
            release: d(ids.release),
            mechanics: d(ids.mechanics),
            resonance: d(ids.resonance),
            width: d(ids.width),
            warble: d(ids.warble),
            age: d(ids.age),
        };
        Piano {
            sr,
            ids,
            cfg,
            bank: None,
            voices: vec![SILENT; VOICES],
            shots: [NO_SHOT; SHOTS],
            noises: [None; 16],
            strings: vec![0.0; VOICES * KS_LEN],
            combs,
            sine: (0..=1024).map(|i| (TAU * i as f32 / 1024.0).sin()).collect(),
            tables: build_tables(),
            keys_down: 0,
            pedal: false,
            lift: 0.0,
            ringing: 0.0,
            hiss: 0.0,
            hiss_lp: [0.0; 2],
            wow: [0.0, 0.31, 0.62, 0.17],
            limiter: 0.0,
            side: cfg.width / 0.7,
            tail: false,
            rng: 0x2545_F491,
        }
    }

    /// Give the piano its recordings; returns the bank it had, to be freed
    /// elsewhere.
    pub fn set_bank(&mut self, bank: Arc<Bank>) -> Option<Arc<Bank>> {
        // what plays from the old bank points into it
        for v in self.voices.iter_mut().filter(|v| v.kind == Kind::Sampled) {
            *v = SILENT;
        }
        for s in self.shots.iter_mut().filter(|s| !s.table) {
            s.sample = NONE;
        }
        self.bank.replace(bank)
    }

    pub fn note_on(&mut self, note: u8, vel: f32) {
        let note = note & 127;
        self.keys_down |= 1 << note;
        let mut free = None;
        let mut quietest = (f32::MAX, 0);
        for (i, v) in self.voices.iter_mut().enumerate() {
            if v.kind == Kind::Off && v.stage != Stage::Pending {
                free.get_or_insert(i);
                continue;
            }
            if v.note == note && matches!(v.stage, Stage::Held | Stage::Sustained | Stage::Released) {
                v.stage = Stage::Restruck;
            }
            let weight = match v.stage {
                Stage::Pending => 1e9,
                Stage::Held => 4.0,
                Stage::Sustained => 1.0,
                Stage::Released | Stage::Restruck => 0.25,
                Stage::Dying => 0.01,
            };
            if v.level * weight < quietest.0 {
                quietest = (v.level * weight, i);
            }
        }
        // with every voice busy the faintest goes; among 64 it is far below
        // the rest
        let i = free.unwrap_or(quietest.1);
        let vel = if vel.is_finite() { vel.clamp(0.0, 1.0) } else { 0.5 };
        self.voices[i] = Voice { stage: Stage::Pending, note, vel, level: 1.0, ..SILENT };
    }

    pub fn note_off(&mut self, note: u8) {
        let note = note & 127;
        let was_down = self.keys_down & (1 << note) != 0;
        self.keys_down &= !(1 << note);
        let mut kind = Kind::Off;
        for v in self.voices.iter_mut().filter(|v| v.note == note) {
            match v.stage {
                Stage::Pending => v.early_off = true,
                Stage::Held => {
                    kind = v.kind;
                    v.stage = if self.pedal { Stage::Sustained } else { Stage::Released };
                }
                _ => {}
            }
        }
        if was_down {
            self.noise(Noise::KeyUp { note, kind });
        }
    }

    pub fn sustain(&mut self, down: bool) {
        if down == self.pedal {
            return;
        }
        self.pedal = down;
        if !down {
            for v in self.voices.iter_mut().filter(|v| v.stage == Stage::Sustained) {
                v.stage = Stage::Released;
            }
        }
        self.noise(if down { Noise::PedalDown } else { Noise::PedalUp });
    }

    pub fn all_off(&mut self) {
        for v in self.voices.iter_mut() {
            if v.stage == Stage::Pending {
                *v = SILENT;
            } else if v.kind != Kind::Off {
                v.stage = Stage::Dying;
            }
        }
        self.noises = [None; 16];
        self.keys_down = 0;
        self.pedal = false;
    }

    pub fn active(&self) -> bool {
        self.tail
            || self.noises[0].is_some()
            || self.voices.iter().any(|v| v.kind != Kind::Off || v.stage == Stage::Pending)
    }

    fn noise(&mut self, n: Noise) {
        if let Some(slot) = self.noises.iter_mut().find(|s| s.is_none()) {
            *slot = Some(n);
        }
    }

    /// Add the piano to `l` and `r` (same length, at most `engine::MAX_BLOCK`).
    pub fn process(&mut self, p: &[f32], ctl: &Ctl, l: &mut [f32], r: &mut [f32]) {
        let n = l.len().min(r.len());
        let get = |i: usize| p.get(i).copied().filter(|v| v.is_finite());
        let amt = |i: usize, or: f32| get(i).unwrap_or(or).clamp(0.0, 1.0);
        let kind = get(self.ids.kind).unwrap_or(0.0).round() as i32;
        let c = self.cfg;
        self.cfg = Cfg {
            kind: match kind {
                2 => Kind::Tine,
                3 => Kind::Reed,
                4 => Kind::Clav,
                _ => Kind::Sampled,
            },
            upright: kind == 1,
            tone: amt(self.ids.tone, c.tone),
            dynamics: amt(self.ids.dynamics, c.dynamics),
            soften: amt(self.ids.attack, c.soften),
            release: amt(self.ids.release, c.release),
            mechanics: amt(self.ids.mechanics, c.mechanics),
            resonance: amt(self.ids.resonance, c.resonance),
            width: amt(self.ids.width, c.width),
            warble: amt(self.ids.warble, c.warble),
            age: amt(self.ids.age, c.age),
        };
        let bend = if ctl.bend.is_finite() { ctl.bend.clamp(-48.0, 48.0) } else { 0.0 };
        let mut at = 0;
        while at < n {
            let end = (at + MAX_BLOCK).min(n);
            self.block(bend, &mut l[at..end], &mut r[at..end]);
            at = end;
        }
    }

    fn block(&mut self, bend: f32, l: &mut [f32], r: &mut [f32]) {
        let n = l.len();
        let sr = self.sr;
        let cfg = self.cfg;
        let seconds = n as f32 / sr;

        // ---- tape: slow wow and a little flutter, on everything alike
        let mut cents = 0.0;
        if cfg.warble > 0.0 {
            let depth = cfg.warble * (0.3 + 0.7 * cfg.warble);
            for (ph, (hz, amount)) in self.wow.iter_mut().zip([(0.47, 15.0), (0.83, 10.0), (6.7, 2.5), (9.1, 1.5)]) {
                *ph = (*ph + hz * seconds).fract();
                cents += depth * amount * sine(&self.sine, *ph);
            }
        }
        let bent = ((bend + cents / 100.0) / 12.0).exp2();

        self.start_voices();
        self.start_noises();

        // what the strings of the piano hear, and what they do not
        let mut wet = [[0.0f32; MAX_BLOCK]; 2];
        let mut dry = [[0.0f32; MAX_BLOCK]; 2];
        let bank = self.bank.as_deref();
        let mut sounding = false;

        for (slot, v) in self.voices.iter_mut().enumerate() {
            if v.kind == Kind::Off {
                continue;
            }
            sounding = true;
            let mut from = 0;
            if v.delay > 0 {
                from = (v.delay as usize).min(n);
                v.delay -= from as u32;
                if from == n {
                    continue;
                }
            }
            // how fast it dies away, if it does
            let low = ((60.0 - v.note as f32) / 40.0).clamp(0.0, 1.0);
            let fall = match v.stage {
                Stage::Released if v.kind == Kind::Sampled => {
                    let damped = 0.03 * 40f32.powf(cfg.release) * (1.0 + low);
                    // the top strings have no dampers and ring on
                    let open = smooth((v.note as f32 - (NO_DAMPERS - 5.0)) / 5.0);
                    Some(damped + open * (1.6f32.max(damped) - damped))
                }
                Stage::Released => Some(0.012 * 30f32.powf(cfg.release) * (1.0 + low)),
                Stage::Restruck if v.kind == Kind::Sampled => {
                    Some(if self.pedal || v.note as f32 >= NO_DAMPERS { 0.08 } else { 0.04 })
                }
                Stage::Restruck => Some(0.03),
                Stage::Dying => Some(0.003),
                _ => None,
            };
            let fall = fall.map_or(1.0, |t| decay(t, sr));
            let alive = match v.kind {
                Kind::Sampled => match bank {
                    Some(bank) => sampled(v, bank, sr, bent as f64, fall, from, n, &mut wet),
                    None => false,
                },
                Kind::Clav => {
                    let string = &mut self.strings[slot * KS_LEN..(slot + 1) * KS_LEN];
                    clav(v, string, sr, bent, fall, from, n, &mut dry)
                }
                _ => reeds(v, &self.sine, sr, bent, fall, from, n, &mut dry),
            };
            if !alive {
                *v = SILENT;
            }
        }

        // ---- knocks, releases, the pedal
        let mut ring = [0.0f32; MAX_BLOCK];
        for s in self.shots.iter_mut().filter(|s| s.sample != NONE) {
            sounding = true;
            let mut from = 0;
            if s.delay > 0 {
                from = (s.delay as usize).min(n);
                s.delay -= from as u32;
            }
            let out = if s.table { &mut dry } else { &mut wet };
            let mut done = false;
            if s.table {
                let t = &self.tables[(s.sample as usize).min(2)];
                for i in from..n {
                    let ip = s.pos as usize;
                    if ip + 1 >= t.len() {
                        done = true;
                        break;
                    }
                    let f = (s.pos - ip as f64) as f32;
                    let x = t[ip] + (t[ip + 1] - t[ip]) * f;
                    out[0][i] += x * s.gain[0];
                    out[1][i] += x * s.gain[1];
                    s.pos += s.inc;
                }
            } else if let Some(smp) = bank.and_then(|b| b.samples.get(s.sample as usize)) {
                for i in from..n {
                    let ip = s.pos as usize;
                    if ip >= smp.frames {
                        done = true;
                        break;
                    }
                    let f = (s.pos - ip as f64) as f32;
                    let d = &smp.data[ip * 2..ip * 2 + 8];
                    let a = hermite(d[0] as f32, d[2] as f32, d[4] as f32, d[6] as f32, f) * smp.gain;
                    let b = hermite(d[1] as f32, d[3] as f32, d[5] as f32, d[7] as f32, f) * smp.gain;
                    out[0][i] += a * s.gain[0];
                    out[1][i] += b * s.gain[1];
                    if s.rings {
                        ring[i] += a * s.gain[0] + b * s.gain[1];
                    }
                    s.pos += s.inc;
                }
            } else {
                done = true;
            }
            if done {
                s.sample = NONE;
            }
        }

        // ---- the other strings and the soundboard: twelve strings, one per
        // pitch class, low enough that every note played is one of their
        // partials. Dampers down they are all but mute; pedal down they ring.
        let lift_to = if self.pedal { 1.0 } else { 0.0 };
        self.lift += (lift_to - self.lift) * (1.0 - (-seconds / 0.04).exp());
        let mut tail = sounding;
        let fed = wet[0][..n].iter().chain(&wet[1][..n]).any(|x| x.abs() > 1e-6);
        if cfg.resonance > 0.0 && (fed || self.ringing > 1e-5) {
            const SEND: f32 = 0.05;
            let mut input = [0.0f32; MAX_BLOCK];
            for i in 0..n {
                // the pedal's own thump goes straight into the strings
                input[i] = SEND * (0.5 * (wet[0][i] + wet[1][i]) + 2.0 * ring[i]) + 1e-18;
            }
            // seconds to fall 60 dB: a breath with the dampers down, a hall
            // with them up
            let t60 = 0.22 + self.lift * self.lift * 6.5;
            let damp = pole(5500.0, sr);
            let out = cfg.resonance * (0.6 + 0.4 * (1.0 - self.lift));
            let mut peak = 0.0f32;
            for c in self.combs.iter_mut() {
                let g = (-6.908 * c.delay / (sr * t60)).exp();
                let whole = c.delay as usize;
                let frac = c.delay - whole as f32;
                let (pl, pr) = (c.pan[0] * out, c.pan[1] * out);
                for i in 0..n {
                    let a = c.buf[(c.w + COMB_LEN - whole) & (COMB_LEN - 1)];
                    let b = c.buf[(c.w + COMB_LEN - whole - 1) & (COMB_LEN - 1)];
                    c.lp += damp * (a + (b - a) * frac - c.lp);
                    // only what comes back is heard: the note itself is
                    // already there
                    let back = g * c.lp;
                    c.buf[c.w] = input[i] + back;
                    c.w = (c.w + 1) & (COMB_LEN - 1);
                    wet[0][i] += back * pl;
                    wet[1][i] += back * pr;
                    peak = peak.max(back.abs());
                }
            }
            self.ringing = peak.max(self.ringing * (-seconds / 0.05).exp());
            tail |= self.ringing > 1e-5;
        }

        // ---- age: the hiss of the tape the old piano was recorded to. It
        // comes up with the playing and sinks away after it.
        let noisy = cfg.age > 0.0 && cfg.kind == Kind::Sampled;
        let to = if sounding && noisy { 1.0 } else { 0.0 };
        self.hiss += (to - self.hiss) * (1.0 - (-seconds / if to > self.hiss { 0.03 } else { 0.5 }).exp());
        if self.hiss > 1e-3 {
            tail = true;
            let level = self.hiss * 0.01 * cfg.age.powf(1.5) * if cfg.upright { 0.3 } else { 1.0 };
            let g = pole(6000.0, sr);
            for i in 0..n {
                for (ch, lp) in self.hiss_lp.iter_mut().enumerate() {
                    let white = (xorshift(&mut self.rng) >> 8) as f32 / 8_388_608.0 - 1.0;
                    *lp += g * (white - *lp);
                    wet[ch][i] += *lp * level;
                }
            }
        }

        // ---- out: width, then a limiter that only works when a whole
        // fistful of keys comes down hard, then a ceiling just under full
        // scale
        const THRESHOLD: f32 = 0.5;
        let side_to = cfg.width / 0.7;
        let side_step = (side_to - self.side) / n as f32;
        let let_go = decay(0.15, sr);
        for i in 0..n {
            self.side += side_step;
            let (a, b) = (wet[0][i] + dry[0][i], wet[1][i] + dry[1][i]);
            let mid = 0.5 * (a + b);
            let side = 0.5 * (a - b) * self.side;
            let (mut a, mut b) = (mid + side, mid - side);
            self.limiter = (self.limiter * let_go).max(a.abs()).max(b.abs());
            if self.limiter > THRESHOLD {
                let g = (THRESHOLD + (self.limiter - THRESHOLD) * 0.3) / self.limiter;
                a *= g;
                b *= g;
            }
            l[i] += ceiling(a);
            r[i] += ceiling(b);
        }
        self.tail = tail || self.limiter > 1e-4;
        if !(self.limiter.is_finite() && self.ringing.is_finite()) {
            self.forget();
        }
    }

    /// Should a number ever go bad inside, forget everything rather than
    /// keep sending it out.
    fn forget(&mut self) {
        self.voices.fill(SILENT);
        self.shots = [NO_SHOT; SHOTS];
        for c in self.combs.iter_mut() {
            c.buf.fill(0.0);
            c.lp = 0.0;
        }
        self.limiter = 0.0;
        self.ringing = 0.0;
        self.hiss_lp = [0.0; 2];
    }

    fn shot(&mut self, s: Shot) {
        if s.sample == NONE || s.gain[0] + s.gain[1] <= 0.0 {
            return;
        }
        // with all busy the one furthest along gives way: these last a
        // fraction of a second
        let slot = match self.shots.iter().position(|x| x.sample == NONE) {
            Some(i) => i,
            None => {
                let mut oldest = (0.0, 0);
                for (i, x) in self.shots.iter().enumerate() {
                    if x.pos >= oldest.0 {
                        oldest = (x.pos, i);
                    }
                }
                oldest.1
            }
        };
        self.shots[slot] = s;
    }

    /// How loud the mechanics are: 1 at the default setting.
    fn mechanics(&self) -> f32 {
        (self.cfg.mechanics / 0.4).powf(1.5) * if self.cfg.upright { 0.4 } else { 1.0 }
    }

    fn key_pan(&self, note: u8, amount: f32) -> [f32; 2] {
        let x = ((note as f32 - 64.5) / 43.5).clamp(-1.0, 1.0) * amount * self.cfg.width;
        [1.0 - x, 1.0 + x]
    }

    fn start_noises(&mut self) {
        let noises = std::mem::take(&mut self.noises);
        let mech = self.mechanics();
        if mech <= 0.0 {
            return;
        }
        let sr = self.sr;
        for noise in noises.into_iter().flatten() {
            let vary = 0.9 + 0.2 * random(&mut self.rng);
            let pick = xorshift(&mut self.rng) as usize;
            let shot = match noise {
                Noise::KeyUp { note, kind } => {
                    let kind = if kind == Kind::Off { self.cfg.kind } else { kind };
                    let level = mech * (0.6 + 0.4 * random(&mut self.rng));
                    let pan = self.key_pan(note, 0.5);
                    if kind == Kind::Sampled {
                        let Some(bank) = self.bank.as_deref() else { continue };
                        if bank.release.is_empty() {
                            continue;
                        }
                        let id = bank.release[pick % bank.release.len()];
                        // with the pedal down the key comes up but no damper lands
                        let g = level * if self.pedal { 0.3 } else { 0.6 };
                        Shot {
                            sample: id,
                            inc: (bank.samples[id as usize].rate / sr * vary) as f64,
                            gain: [g * pan[0], g * pan[1]],
                            ..NO_SHOT
                        }
                    } else {
                        let (table, g) = if kind == Kind::Clav { (2, 0.014) } else { (1, 0.016) };
                        let g = g * level;
                        Shot {
                            sample: table,
                            table: true,
                            inc: (TABLE_RATE / sr * vary) as f64,
                            gain: [g * pan[0], g * pan[1]],
                            ..NO_SHOT
                        }
                    }
                }
                Noise::PedalDown | Noise::PedalUp => {
                    if self.cfg.kind != Kind::Sampled {
                        continue;
                    }
                    let Some(bank) = self.bank.as_deref() else { continue };
                    let set = if matches!(noise, Noise::PedalDown) { &bank.pedal_down } else { &bank.pedal_up };
                    if set.is_empty() {
                        continue;
                    }
                    let id = set[pick % set.len()];
                    let g = mech * 0.35;
                    Shot {
                        sample: id,
                        inc: (bank.samples[id as usize].rate / sr * vary) as f64,
                        gain: [g, g],
                        rings: true,
                        ..NO_SHOT
                    }
                }
            };
            self.shot(shot);
        }
    }

    fn start_voices(&mut self) {
        for i in 0..VOICES {
            if self.voices[i].stage != Stage::Pending {
                continue;
            }
            let mut v = self.voices[i];
            v.stage = if !v.early_off {
                Stage::Held
            } else if self.pedal {
                Stage::Sustained
            } else {
                Stage::Released
            };
            v.kind = self.cfg.kind;
            let cfg = self.cfg;
            let sr = self.sr;
            // age: each key a little out of tune and a little louder or
            // softer than its neighbours, and never quite on time
            let cents = cfg.age * 10.0 * key_hash(v.note, 1);
            let uneven = (cfg.age * 3.0 * key_hash(v.note, 2) / 20.0 * std::f32::consts::LN_10).exp();
            v.delay = (random(&mut self.rng) * cfg.age * 0.015 * sr) as u32;
            v.pan = self.key_pan(v.note, if v.kind == Kind::Sampled { 0.15 } else { 0.6 });
            let knock = match v.kind {
                Kind::Sampled => self.start_sampled(&mut v, cents, uneven),
                Kind::Clav => {
                    let string = &mut self.strings[i * KS_LEN..(i + 1) * KS_LEN];
                    start_clav(&mut v, string, &cfg, sr, cents, uneven);
                    None
                }
                _ => {
                    start_reeds(&mut v, &cfg, sr, cents, uneven);
                    // the hammer's thump, lower and softer than the note
                    let g = 0.014 * self.mechanics() * (0.3 + 0.7 * v.vel) * (1.0 - 0.6 * cfg.soften);
                    Some(Shot {
                        sample: 0,
                        table: true,
                        inc: (TABLE_RATE / sr * (0.8 + 0.4 * v.note as f32 / 127.0)) as f64,
                        gain: [g * v.pan[0], g * v.pan[1]],
                        ..NO_SHOT
                    })
                }
            };
            self.voices[i] = v;
            if let Some(mut k) = knock {
                k.delay = v.delay;
                self.shot(k);
            }
        }
    }

    /// Set up a voice of the recorded piano. Returns the knock that goes
    /// with it.
    fn start_sampled(&mut self, v: &mut Voice, cents: f32, uneven: f32) -> Option<Shot> {
        let cfg = self.cfg;
        let sr = self.sr;
        let Some(bank) = self.bank.as_deref() else {
            *v = SILENT;
            return None;
        };
        let (key, vel) = (v.note as f32, v.vel);
        // Which recordings: a place between the three dynamic layers, 0..2.
        // The felt piano hardly leaves the softest. At the top the softest
        // layer is more action than string, so everything leans up there.
        let lean = ((key - 78.0) / 16.0).clamp(0.0, 1.0);
        let place = if cfg.upright {
            (2.0 * vel.powf(0.9)).clamp(lean, 2.0)
        } else {
            (0.75 * smooth((vel - 0.35) / 0.65)).max(0.7 * lean)
        };
        let (first, mix) = if place <= 1.0 { (0, place) } else { (1, place - 1.0) };
        // The layers of a key are aligned in the pack, so they add more like
        // one wave than like two: a fade between linear and equal-power.
        let gains = [(1.0 - mix).powf(0.75), mix.powf(0.75)];
        v.layers = [NO_LAYER; 2];
        for (j, gain) in gains.into_iter().enumerate() {
            let zone = bank.zones[first + j][v.note as usize];
            let Some(s) = bank.samples.get(zone.sample as usize) else { continue };
            if gain < 0.02 {
                continue;
            }
            v.layers[j] = Layer {
                sample: zone.sample,
                gain,
                pos: 0.0,
                ratio: (s.rate / sr) as f64 * (((key - zone.pitch) as f64 + cents as f64 / 100.0) / 12.0).exp2(),
            };
        }
        // Dynamics: the felt piano is a quiet instrument with little between
        // its soft and its loud; the upright has the range of the real one.
        let range = cfg.dynamics * if cfg.upright { 2.6 } else { 1.2 };
        v.gain = if cfg.upright { UPRIGHT_LEVEL } else { FELT_LEVEL } * (vel.max(0.02) / MF).powf(range) * uneven;
        // Tone: felt between hammer and string is a low-pass that a harder
        // blow pushes open a little. It follows the keyboard, but less than
        // the notes do: the bass keeps twenty partials, the top barely two.
        let (centre, track, by_vel) = if cfg.upright { (9000.0, 0.2, 1.2) } else { (1100.0, 0.4, 1.6) };
        let octaves = (key - 60.0) / 12.0 * track + (vel - MF) * by_vel + (cfg.tone - 0.5) * 4.0;
        v.cutoff = (centre * octaves.exp2()).max(1.3 * pitch_hz(key));
        // The upright at half tone is the recording as it is, which is a
        // dark one; above half, presence is added, below, the top is taken.
        v.lift = if cfg.upright { (cfg.tone - 0.5).max(0.0) * 4.0 } else { -1.0 };
        v.split = 1200.0 * ((key - 60.0) / 40.0).exp2();
        // Soften: the note swells in instead of starting, and starts duller
        // than it goes on. More so the softer it is played.
        let (swell, close) = if cfg.upright { (0.004, 0.2) } else { (0.08, 0.9) };
        let t = 0.0005 + cfg.soften * swell * (1.0 - 0.35 * vel);
        v.att_inc = 1.0 / (t * sr).max(1.0);
        v.closed = cfg.soften * close * (1.0 - 0.5 * vel);
        // The knock of the key. The recordings below middle C still have
        // theirs in them; above, it was taken out and is put back here, as
        // loud as wanted.
        let id = bank.knock[v.note as usize];
        let s = bank.samples.get(id as usize)?;
        let rise = ((key - 72.0) / 30.0).clamp(0.0, 1.0);
        let g = 0.9 * self.mechanics() * (0.35 + 0.65 * vel) * (1.0 + 1.5 * rise) * uneven;
        let pan = self.key_pan(v.note, 0.5);
        Some(Shot {
            sample: id,
            inc: (s.rate / sr) as f64 * (0.97 + 0.06 * random(&mut self.rng)) as f64,
            gain: [g * pan[0], g * pan[1]],
            ..NO_SHOT
        })
    }
}

/// Brings a mezzo-forte middle C of the felt piano to about -14 dBFS.
const FELT_LEVEL: f32 = 0.5;
const UPRIGHT_LEVEL: f32 = 0.39;

/// The last word on level: nothing leaves above full scale, and what stays
/// under 0.8 is not touched.
#[inline]
fn ceiling(x: f32) -> f32 {
    let a = x.abs();
    if a <= 0.8 {
        x
    } else {
        let over = (a - 0.8) / 0.2;
        (0.8 + 0.2 * over / (1.0 + over)).copysign(x)
    }
}

/// Render one voice of the recorded piano; false when it has ended.
#[allow(clippy::too_many_arguments)]
fn sampled(
    v: &mut Voice,
    bank: &Bank,
    sr: f32,
    bent: f64,
    fall: f32,
    from: usize,
    n: usize,
    out: &mut [[f32; MAX_BLOCK]; 2],
) -> bool {
    let mut a = [0.0f32; MAX_BLOCK];
    let mut b = [0.0f32; MAX_BLOCK];
    let mut playing = false;
    for layer in v.layers.iter_mut() {
        let Some(s) = bank.samples.get(layer.sample as usize) else {
            layer.sample = NONE;
            continue;
        };
        let inc = layer.ratio * bent;
        let g = layer.gain * s.gain;
        let mut pos = layer.pos;
        let mut ended = false;
        for i in from..n {
            let ip = pos as usize;
            if ip >= s.frames {
                ended = true;
                break;
            }
            let f = (pos - ip as f64) as f32;
            let d = &s.data[ip * 2..ip * 2 + 8];
            a[i] += g * hermite(d[0] as f32, d[2] as f32, d[4] as f32, d[6] as f32, f);
            b[i] += g * hermite(d[1] as f32, d[3] as f32, d[5] as f32, d[7] as f32, f);
            pos += inc;
        }
        layer.pos = pos;
        if ended {
            layer.sample = NONE;
        } else {
            playing = true;
        }
    }
    // the damper takes the top off first; the onset opens up over 25 ms
    v.closed *= (-((n - from) as f32) / (0.025 * sr)).exp();
    let cutoff = v.cutoff * (1.0 - v.closed) * (0.3 + 0.7 * v.rel);
    let g_to = if cutoff > 0.4 * sr { 1.0 } else { pole(cutoff, sr) };
    if v.g == 0.0 {
        v.g = g_to;
    }
    let g_step = (g_to - v.g) / (n - from) as f32;
    let mut peak = 0.0f32;
    let [zl, zr] = &mut v.z;
    let felt = v.lift < 0.0;
    let split = pole(v.split, sr);
    for i in from..n {
        if v.att < 1.0 {
            v.att = (v.att + v.att_inc).min(1.0);
        }
        v.rel *= fall;
        v.g += g_step;
        let amp = v.gain * v.rel * v.att * v.att * (3.0 - 2.0 * v.att);
        if felt {
            // two poles: felt takes the top away for good
            zl[0] += v.g * (a[i] - zl[0]);
            zl[1] += v.g * (zl[0] - zl[1]);
            zr[0] += v.g * (b[i] - zr[0]);
            zr[1] += v.g * (zr[0] - zr[1]);
        } else {
            // a shelf up, then one gentle pole
            zl[0] += split * (a[i] - zl[0]);
            zl[1] += v.g * (a[i] + v.lift * (a[i] - zl[0]) - zl[1]);
            zr[0] += split * (b[i] - zr[0]);
            zr[1] += v.g * (b[i] + v.lift * (b[i] - zr[0]) - zr[1]);
        }
        let (x, y) = (zl[1] * amp, zr[1] * amp);
        peak = peak.max(x.abs()).max(y.abs());
        out[0][i] += x * v.pan[0];
        out[1][i] += y * v.pan[1];
    }
    v.level = peak.max(v.level * 0.7);
    playing && v.rel > 1e-4
}

/// Set up a tine or reed voice.
fn start_reeds(v: &mut Voice, cfg: &Cfg, sr: f32, cents: f32, uneven: f32) {
    let (key, vel) = (v.note as f32, v.vel);
    let f0 = pitch_hz(key + cents / 100.0);
    let tine = v.kind == Kind::Tine;
    v.inc = f0 / sr;
    // the bar's second mode, far from harmonic: the bell in the attack
    v.ratio2 = if tine { 6.27 } else { 6.14 };
    let high = ((key - 60.0) / 48.0).clamp(-1.0, 1.0);
    // harder playing drives the pickup further: the bark. Less of it up
    // high, where a real one is nearly a sine (and where it would alias).
    let thin = (1.0 - 0.75 * high.max(0.0)) * (0.85 + 0.3 * cfg.tone);
    v.e1 = 1.0;
    // the pickups add dynamics of their own, the reed's most
    let loud = (vel.max(0.02) / MF).powf(cfg.dynamics * if tine { 1.3 } else { 1.0 });
    let bell = v.ratio2 * f0 < 0.4 * sr;
    if tine {
        v.drive = (0.5 + 2.4 * vel.powf(1.3)) * thin;
        // where the tine sits before the pickup: off axis the fundamental,
        // on axis the octave
        v.offset = 0.8 - 0.65 * cfg.tone;
        v.e2 = if bell { 0.22 * vel.powf(1.5) * (1.0 - 0.5 * cfg.soften) } else { 0.0 };
        v.d1 = decay(5.0 * (-high * 1.6).exp2(), sr);
        v.d2 = decay(0.22 * (-high).exp2(), sr);
        v.cutoff = (1800.0 * (cfg.tone * 3.0 + vel * 0.8 + high).exp2()).max(2.0 * f0);
        v.gain = TINE_LEVEL * loud * uneven;
        v.prev = v.offset / (1.0 + v.offset * v.offset).sqrt();
    } else {
        v.drive = ((0.38 + 0.56 * vel.powf(1.2)) * thin).min(0.9);
        v.offset = 0.0;
        v.e2 = if bell { 0.08 * vel * (1.0 - 0.5 * cfg.soften) } else { 0.0 };
        v.d1 = decay(2.6 * (-high * 1.4).exp2(), sr);
        v.d2 = decay(0.08 * (-high).exp2(), sr);
        v.cutoff = (2600.0 * (cfg.tone * 2.5 + vel * 0.6 + 0.6 * high).exp2()).max(2.0 * f0);
        v.gain = REED_LEVEL * loud * uneven;
        v.prev = 0.0;
    }
    v.att_inc = 1.0 / ((0.0003 + cfg.soften * 0.008 * (1.0 - 0.5 * vel)) * sr).max(1.0);
}

const TINE_LEVEL: f32 = 0.094;
const REED_LEVEL: f32 = 0.061;
const CLAV_LEVEL: f32 = 0.046;

/// Render a tine or reed voice: a bar that swings as a decaying sine (and,
/// briefly, its inharmonic second mode) in front of a pickup that is not
/// linear, which is where all the character comes from.
#[allow(clippy::too_many_arguments)]
fn reeds(
    v: &mut Voice,
    table: &[f32],
    sr: f32,
    bent: f32,
    fall: f32,
    from: usize,
    n: usize,
    out: &mut [[f32; MAX_BLOCK]; 2],
) -> bool {
    let inc = (v.inc * bent).min(0.45);
    let inc2 = (inc * v.ratio2).min(0.49);
    let g = pole(v.cutoff, sr);
    let d1 = v.d1 * fall;
    let dc = pole(12.0, sr);
    let mut peak = 0.0f32;
    let tine = v.kind == Kind::Tine;
    // magnetic pickup: the voltage is the rate of change of the flux, so
    // divide the frequency back out, and the pickup's small-signal gain too
    let slope = (1.0 + v.offset * v.offset).powf(-1.5);
    let norm = 1.0 / (TAU * inc * v.drive * slope);
    for i in from..n {
        v.ph += inc;
        if v.ph >= 1.0 {
            v.ph -= 1.0;
        }
        v.ph2 += inc2;
        if v.ph2 >= 1.0 {
            v.ph2 -= 1.0;
        }
        let x = v.e1 * sine(table, v.ph) + v.e2 * sine(table, v.ph2);
        v.e1 *= d1;
        v.e2 *= v.d2;
        let y = if tine {
            let u = v.offset + v.drive * x;
            let flux = u / (1.0 + u * u).sqrt();
            let y = (flux - v.prev) * norm;
            v.prev = flux;
            y
        } else {
            // electrostatic pickup: capacitance goes as one over the gap,
            // steep on one side and flat on the other
            let kx = (v.drive * x).min(0.92);
            let y = (1.0 / (1.0 - kx) - 1.0) / v.drive;
            v.prev += dc * (y - v.prev);
            y - v.prev
        };
        if v.att < 1.0 {
            v.att = (v.att + v.att_inc).min(1.0);
        }
        let z = &mut v.z[0];
        z[0] += g * (y - z[0]);
        z[1] += g * (z[0] - z[1]);
        // one pole of the two, mostly: an electric piano is not a dull thing
        let y = (0.7 * z[0] + 0.3 * z[1]) * v.gain * v.att;
        peak = peak.max(y.abs());
        out[0][i] += y * v.pan[0];
        out[1][i] += y * v.pan[1];
    }
    v.level = peak.max(v.level * 0.7);
    v.e1 > 1e-4
}

/// Phase delay in samples, at `w` radians per sample, of the two-tap
/// average `(1 - s) + s z^-1`.
fn blend_delay(s: f32, w: f32) -> f32 {
    (s * w.sin()).atan2(1.0 - s + s * w.cos()) / w
}

/// Set up a clavinet voice: one period of the tangent's blow in the string.
fn start_clav(v: &mut Voice, string: &mut [f32], cfg: &Cfg, sr: f32, cents: f32, uneven: f32) {
    let (key, vel) = (v.note as f32, v.vel);
    let f0 = pitch_hz(key + cents / 100.0).min(0.2 * sr);
    let period = (sr / f0).min(KS_LEN as f32 - 8.0);
    v.inc = 1.0 / period;
    let high = ((key - 60.0) / 48.0).clamp(-1.0, 1.0);
    let bright = (0.25 + 0.5 * cfg.tone + 0.35 * vel).clamp(0.0, 1.0);
    // Loop: a two-tap average (the string's losses rise with frequency) and
    // a loss per round trip that gives the decay time. A high string goes
    // round far more often in a second, so the average is made milder in
    // proportion: it is set by how long 3 kHz should last, not by taste.
    let top = 0.25 + 1.6 * bright;
    let q = 6.908 / (top * f0 * (1.0 - (TAU * 3000.0 / sr).cos()).max(1e-4));
    v.blend = 0.5 * (1.0 - (1.0 - 4.0 * q.min(0.25)).sqrt());
    let t60 = 5.0 * (-high * 1.5).exp2();
    v.rho = (-6.908 * period / (sr * t60)).exp();
    v.last = 0.0;
    string.fill(0.0);
    let len = (period.round() as usize).clamp(4, KS_LEN - 8);
    // the tangent strikes near the end of the string: a short bump, narrower
    // the harder it is hit, travelling round
    let width = (period * (0.035 + 0.11 * (1.0 - bright))).max(2.0);
    let mut mean = 0.0;
    for i in 0..len {
        let x = i as f32 / width;
        let y = if x < 1.0 { 0.5 - 0.5 * (TAU * x).cos() } else { 0.0 };
        string[len - i] = y;
        mean += y;
    }
    mean /= len as f32;
    for x in string[1..=len].iter_mut() {
        *x -= mean;
    }
    v.w = len + 1;
    // the pickup hears the string at one point: with the wave going round,
    // that is the string minus itself a little earlier
    let place = 0.3 - 0.2 * cfg.tone;
    v.tap = ((period * place).round() as usize).clamp(1, len - 1);
    let mut power = 0.0;
    for i in 0..len {
        let d = string[1 + i] - string[1 + (i + len - v.tap) % len];
        power += d * d;
    }
    let rms = (power / len as f32).sqrt().max(1e-6);
    v.gain = CLAV_LEVEL / rms * (vel.max(0.02) / MF).powf(cfg.dynamics * 1.8) * uneven;
    v.cutoff = (2200.0 * (cfg.tone * 2.5 + vel * 0.7).exp2()).max(2.0 * f0);
    v.att_inc = 1.0 / ((0.0002 + cfg.soften * 0.004 * (1.0 - 0.5 * vel)) * sr).max(1.0);
    v.e1 = 1.0;
}

/// Render a clavinet voice: a plucked-string loop (Karplus-Strong) heard
/// through a pickup.
#[allow(clippy::too_many_arguments)]
fn clav(
    v: &mut Voice,
    string: &mut [f32],
    sr: f32,
    bent: f32,
    fall: f32,
    from: usize,
    n: usize,
    out: &mut [[f32; MAX_BLOCK]; 2],
) -> bool {
    let mask = KS_LEN - 1;
    let period = (1.0 / (v.inc * bent)).clamp(4.5, KS_LEN as f32 - 8.0);
    // Key up, the yarn takes the string: the loop loses much more each
    // round and loses its top.
    let released = fall < 1.0;
    let blend = if released { 0.5 } else { v.blend };
    // The round trip must be one period at the fundamental. The loop filter
    // delays by a fraction that depends on frequency; the read makes up
    // the rest.
    let delay = period - blend_delay(blend, TAU / period);
    let whole = delay as usize;
    let mu = delay - whole as f32;
    let c = [
        -mu * (mu - 1.0) * (mu - 2.0) / 6.0,
        (mu + 1.0) * (mu - 1.0) * (mu - 2.0) / 2.0,
        -(mu + 1.0) * mu * (mu - 2.0) / 2.0,
        (mu + 1.0) * mu * (mu - 1.0) / 6.0,
    ];
    let rho = if released { v.rho * fall.powf(period) } else { v.rho };
    let g = pole(v.cutoff, sr);
    let mut peak = 0.0f32;
    let mut energy = 0.0f32;
    for i in from..n {
        let at = v.w + KS_LEN - whole;
        let r = c[0] * string[(at + 1) & mask]
            + c[1] * string[at & mask]
            + c[2] * string[(at - 1) & mask]
            + c[3] * string[(at - 2) & mask];
        let f = rho * ((1.0 - blend) * r + blend * v.last) + 1e-20;
        v.last = r;
        string[v.w & mask] = f;
        let y = r - string[(v.w + KS_LEN - 1 - v.tap) & mask];
        v.w = (v.w + 1) & mask;
        if v.att < 1.0 {
            v.att = (v.att + v.att_inc).min(1.0);
        }
        let z = &mut v.z[0];
        z[0] += g * (y - z[0]);
        let y = z[0] * v.gain * v.att;
        energy = energy.max(r.abs());
        peak = peak.max(y.abs());
        out[0][i] += y * v.pan[0];
        out[1][i] += y * v.pan[1];
    }
    v.level = peak.max(v.level * 0.7);
    // `e1` follows what is left in the string
    v.e1 = energy.max(v.e1 * 0.9);
    v.e1 > 2e-4
}
