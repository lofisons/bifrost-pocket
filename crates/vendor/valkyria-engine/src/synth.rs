//! The wavetable synth: two wavetable oscillators with unison and warp, a
//! sub and a noise source, two filters, three envelopes, four LFOs and a
//! modulation matrix, per voice.
//!
//! Sound is computed per sample; envelopes, LFOs and the matrix every
//! `CHUNK` samples, with what they move ramped across the chunk.

use std::f32::consts::{PI, TAU};
use std::sync::Arc;

use crate::params::{self, ParamDef, DIVISIONS, NUM_ENVS, NUM_LFOS, NUM_MACROS, NUM_MODS};
use crate::shared::{Ctl, ShapePoint};
use crate::wavetable::{Wavetable, FRAME};

/// Samples between two readings of the envelopes, LFOs and the matrix.
pub const CHUNK: usize = 16;
pub const MAX_POLY: usize = 32;
/// Voices beyond the polyphony, where stolen notes fade out.
const SLOTS: usize = MAX_POLY + 8;
pub const MAX_UNISON: usize = 16;
pub const NSRC: usize = 18;
const COMB: usize = 2048;
/// What one oscillator at full level peaks at, leaving room for chords.
const VOICE_GAIN: f32 = 0.3;

// Sources, in the order of `params::MOD_SOURCES`.
const S_ENV: usize = 1;
const S_LFO: usize = 4;
const S_VEL: usize = 8;
const S_NOTE: usize = 9;
const S_WHEEL: usize = 10;
const S_AT: usize = 11;
const S_BEND: usize = 12;
const S_MACRO: usize = 13;
const S_RAND: usize = 17;

/// The parameters the matrix moves per voice. Their order here is the
/// voice's own index of them.
const DESTS: [&str; 33] = [
    "synth.pitch",
    "osc_a.pos", "osc_a.warp_amt", "osc_a.fine", "osc_a.coarse", "osc_a.level", "osc_a.pan", "osc_a.detune", "osc_a.blend",
    "osc_b.pos", "osc_b.warp_amt", "osc_b.fine", "osc_b.coarse", "osc_b.level", "osc_b.pan", "osc_b.detune", "osc_b.blend",
    "sub.level", "sub.pan", "noise.level", "noise.pan",
    "flt1.cutoff", "flt1.res", "flt1.drive", "flt1.mix",
    "flt2.cutoff", "flt2.res", "flt2.drive", "flt2.mix",
    "lfo1.rate", "lfo2.rate", "lfo3.rate", "lfo4.rate",
];
const NDEST: usize = DESTS.len();
const D_PITCH: usize = 0;
const D_OSC: usize = 1;
const O_POS: usize = 0;
const O_WARP: usize = 1;
const O_FINE: usize = 2;
const O_COARSE: usize = 3;
const O_LEVEL: usize = 4;
const O_PAN: usize = 5;
const O_DETUNE: usize = 6;
const O_BLEND: usize = 7;
const O_STRIDE: usize = 8;
const D_SUB_LEVEL: usize = 17;
const D_SUB_PAN: usize = 18;
const D_NOISE_LEVEL: usize = 19;
const D_NOISE_PAN: usize = 20;
const D_FLT: usize = 21;
const F_CUTOFF: usize = 0;
const F_RES: usize = 1;
const F_DRIVE: usize = 2;
const F_MIX: usize = 3;
const F_STRIDE: usize = 4;
const D_LFO_RATE: usize = 29;

// ------------------------------------------------------------ LFO shapes

pub const SHAPE_LEN: usize = 1024;

/// A drawn LFO shape, rendered to a table of values in -1..1.
pub struct LfoShape {
    pub table: Vec<f32>,
}

impl LfoShape {
    /// From points in 0..1 (x, y). With none, a triangle.
    pub fn from_points(points: &[ShapePoint]) -> LfoShape {
        let mut pts: Vec<ShapePoint> = points.to_vec();
        if pts.is_empty() {
            pts = vec![
                ShapePoint { x: 0.0, y: 0.0, curve: 0.0 },
                ShapePoint { x: 0.5, y: 1.0, curve: 0.0 },
                ShapePoint { x: 1.0, y: 0.0, curve: 0.0 },
            ];
        }
        pts.sort_by(|a, b| a.x.total_cmp(&b.x));
        let table = (0..=SHAPE_LEN)
            .map(|i| {
                let x = i as f32 / SHAPE_LEN as f32;
                let y = match pts.iter().position(|p| p.x > x) {
                    Some(0) => pts[0].y,
                    None => pts[pts.len() - 1].y,
                    Some(k) => {
                        let (a, b) = (pts[k - 1], pts[k]);
                        let t = (x - a.x) / (b.x - a.x).max(1e-6);
                        a.y + (b.y - a.y) * bend(t, a.curve)
                    }
                };
                2.0 * y.clamp(0.0, 1.0) - 1.0
            })
            .collect();
        LfoShape { table }
    }

    #[inline]
    pub fn at(&self, phase: f32) -> f32 {
        let x = phase.clamp(0.0, 1.0) * SHAPE_LEN as f32;
        let i = (x as usize).min(SHAPE_LEN - 1);
        self.table[i] + (self.table[i + 1] - self.table[i]) * (x - i as f32)
    }
}

/// A line from 0 to 1 that bows down (curve > 0) or up (curve < 0).
pub fn bend(t: f32, curve: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    if curve >= 0.0 {
        t.powf(1.0 + 3.0 * curve)
    } else {
        1.0 - (1.0 - t).powf(1.0 - 3.0 * curve)
    }
}

/// The value (-1..1) of a shape at a phase, for the shapes that depend on
/// nothing else. The two random shapes answer 0: they have no picture.
pub fn lfo_wave(shape: usize, phase: f32, custom: Option<&LfoShape>) -> f32 {
    let p = phase - phase.floor();
    match shape {
        0 => (TAU * p).sin(),
        1 => tri(p),
        2 => 2.0 * p - 1.0,
        3 => 1.0 - 2.0 * p,
        4 => {
            if p < 0.5 {
                1.0
            } else {
                -1.0
            }
        }
        7 => custom.map_or_else(|| tri(p), |s| s.at(p)),
        _ => 0.0,
    }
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

#[inline]
fn tanh_fast(x: f32) -> f32 {
    let x = x.clamp(-3.0, 3.0);
    x * (27.0 + x * x) / (27.0 + 9.0 * x * x)
}

#[inline]
fn hz_of(note: f32) -> f32 {
    440.0 * ((note - 69.0) * (1.0 / 12.0)).exp2()
}

#[inline]
fn rng(state: &mut u32) -> f32 {
    let mut x = *state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    (x >> 8) as f32 * (1.0 / (1 << 24) as f32)
}

// ----------------------------------------------------- what a block reads

#[derive(Clone, Copy, Default)]
struct OscCfg {
    on: bool,
    warp: usize,
    semis: f32,
    unison: usize,
    width: f32,
    phase: f32,
    rand_phase: f32,
    to_filter: bool,
}

#[derive(Clone, Copy, Default)]
struct FltCfg {
    on: bool,
    kind: usize,
    keytrack: f32,
}

#[derive(Clone, Copy, Default)]
struct EnvCfg {
    a: f32,
    h: f32,
    d: f32,
    s: f32,
    r: f32,
    /// The exponent of the decay and release curves.
    k: f32,
}

#[derive(Clone, Copy, Default)]
struct LfoCfg {
    shape: usize,
    sync: bool,
    beats: f32,
    mode: usize,
    delay: f32,
    rise: f32,
    phase: f32,
    smooth: f32,
}

#[derive(Clone, Copy, Default)]
struct Slot {
    src: usize,
    dst: usize,
    amt: f32,
}

/// The parameters as one block of sound needs them.
struct Cfg {
    sr: f32,
    tempo: f32,
    bend: f32,
    osc: [OscCfg; 2],
    sub_on: bool,
    sub_shape: usize,
    sub_semis: f32,
    sub_filter: bool,
    noise_on: bool,
    noise_type: usize,
    noise_filter: bool,
    flt: [FltCfg; 2],
    parallel: bool,
    env: [EnvCfg; NUM_ENVS],
    lfo: [LfoCfg; NUM_LFOS],
    vel_amp: f32,
    glide: f32,
    glide_always: bool,
    mode: usize,
    poly: usize,
    /// The destinations in their own units and in 0..1.
    base: [f32; NDEST],
    base_norm: [f32; NDEST],
    slots: [Slot; NUM_MODS],
    nslots: usize,
    touched: [bool; NDEST],
    /// The sources that are the same for every voice.
    common: [f32; NSRC],
}

struct Ids {
    dest: [usize; NDEST],
    osc: [[usize; 9]; 2],
    sub: [usize; 4],
    noise: [usize; 3],
    flt: [[usize; 3]; 2],
    routing: usize,
    env: [[usize; 6]; NUM_ENVS],
    lfo: [[usize; 8]; NUM_LFOS],
    mods: [[usize; 3]; NUM_MODS],
    macros: [usize; NUM_MACROS],
    voices: usize,
    mode: usize,
    glide: usize,
    glide_always: usize,
    vel_amp: usize,
    bend_range: usize,
    tune: usize,
}

impl Ids {
    fn new() -> Ids {
        let i = params::idx;
        let osc = ["osc_a", "osc_b"].map(|o| {
            ["on", "warp", "octave", "semi", "unison", "width", "phase", "rand_phase", "filter"].map(|k| i(&format!("{o}.{k}")))
        });
        let flt = ["flt1", "flt2"].map(|f| ["on", "type", "keytrack"].map(|k| i(&format!("{f}.{k}"))));
        let env: [[usize; 6]; NUM_ENVS] = std::array::from_fn(|n| {
            ["attack", "hold", "decay", "sustain", "release", "curve"].map(|k| i(&format!("env{}.{k}", n + 1)))
        });
        let lfo: [[usize; 8]; NUM_LFOS] = std::array::from_fn(|n| {
            ["shape", "sync", "div", "mode", "delay", "rise", "phase", "smooth"].map(|k| i(&format!("lfo{}.{k}", n + 1)))
        });
        let mods: [[usize; 3]; NUM_MODS] =
            std::array::from_fn(|n| ["src", "dst", "amt"].map(|k| i(&format!("mod{}.{k}", n + 1))));
        Ids {
            dest: DESTS.map(i),
            osc,
            sub: ["on", "shape", "octave", "filter"].map(|k| i(&format!("sub.{k}"))),
            noise: ["on", "type", "filter"].map(|k| i(&format!("noise.{k}"))),
            flt,
            routing: i("flt.routing"),
            env,
            lfo,
            mods,
            macros: std::array::from_fn(|n| i(&format!("macro.{}", n + 1))),
            voices: i("synth.voices"),
            mode: i("synth.mode"),
            glide: i("synth.glide"),
            glide_always: i("synth.glide_always"),
            vel_amp: i("synth.vel_amp"),
            bend_range: i("master.bend_range"),
            tune: i("master.tune"),
        }
    }
}

// ---------------------------------------------------------------- a voice

#[derive(Clone, Copy, Default)]
struct Env {
    /// 0 off, 1 attack, 2 hold, 3 decay, 4 sustain, 5 release, 6 stolen.
    stage: u8,
    t: f32,
    level: f32,
    start: f32,
}

impl Env {
    fn trigger(&mut self) {
        self.stage = 1;
        self.t = 0.0;
        self.start = self.level;
    }

    fn release(&mut self) {
        if self.stage != 0 && self.stage < 5 {
            self.stage = 5;
            self.t = 0.0;
            self.start = self.level;
        }
    }

    /// Fade out in a few milliseconds, whatever the envelope says.
    fn steal(&mut self) {
        if self.stage != 0 {
            self.stage = 6;
            self.t = 0.0;
            self.start = self.level;
        }
    }

    fn advance(&mut self, c: &EnvCfg, dt: f32) -> f32 {
        self.t += dt;
        match self.stage {
            1 => {
                if self.t >= c.a {
                    self.level = 1.0;
                    self.stage = 2;
                    self.t = 0.0;
                } else {
                    self.level = self.start + (1.0 - self.start) * (self.t / c.a);
                }
            }
            2 => {
                self.level = 1.0;
                if self.t >= c.h {
                    self.stage = 3;
                    self.t = 0.0;
                }
            }
            3 => {
                let x = self.t / c.d;
                if x >= 1.0 {
                    self.level = c.s;
                    self.stage = 4;
                } else {
                    self.level = c.s + (1.0 - c.s) * (1.0 - x).powf(c.k);
                }
            }
            4 => self.level = c.s,
            5 | 6 => {
                let x = self.t / if self.stage == 6 { 0.004 } else { c.r };
                if x >= 1.0 {
                    self.level = 0.0;
                    self.stage = 0;
                } else {
                    self.level = self.start * (1.0 - x).powf(if self.stage == 6 { 1.0 } else { c.k });
                }
            }
            _ => self.level = 0.0,
        }
        self.level
    }
}

#[derive(Clone, Copy, Default)]
struct Lfo {
    phase: f32,
    t: f32,
    held: f32,
    prev: f32,
    out: f32,
    last: f32,
}

impl Lfo {
    fn advance(&mut self, c: &LfoCfg, hz: f32, dt: f32, free: f32, custom: Option<&LfoShape>, seed: &mut u32) -> f32 {
        self.t += dt;
        let running = self.t >= c.delay;
        let p = if c.mode == 1 {
            let p = free + c.phase;
            p - p.floor()
        } else {
            if running {
                self.phase += hz * dt;
            }
            if c.mode == 2 {
                self.phase = self.phase.min(0.9999);
                self.phase
            } else {
                self.phase - self.phase.floor()
            }
        };
        if p < self.last {
            self.prev = self.held;
            self.held = 2.0 * rng(seed) - 1.0;
        }
        self.last = p;
        let raw = match c.shape {
            5 => self.held,
            6 => self.prev + (self.held - self.prev) * (p * p * (3.0 - 2.0 * p)),
            s => lfo_wave(s, p, custom),
        };
        let fade = if !running {
            0.0
        } else if c.rise > 0.0 {
            ((self.t - c.delay) / c.rise).min(1.0)
        } else {
            1.0
        };
        let target = raw * fade;
        if c.smooth <= 0.0 {
            self.out = target;
        } else {
            self.out += (target - self.out) * (1.0 - (-dt / (c.smooth * 0.2)).exp());
        }
        self.out
    }
}

#[derive(Clone, Copy)]
struct OscState {
    phase: [f32; MAX_UNISON],
    /// Where each unison voice sits in the spread, with a little disorder.
    spread: [f32; MAX_UNISON],
    pos: f32,
    gl: f32,
    gr: f32,
}

#[derive(Clone, Copy, Default)]
struct Svf {
    ic1: f32,
    ic2: f32,
}

#[derive(Clone, Copy, Default)]
struct Filt {
    svf: [[Svf; 3]; 2],
    ladder: [[f32; 4]; 2],
    g: f32,
    comb_pos: usize,
    comb_lp: [f32; 2],
    comb_len: f32,
}

struct Voice {
    active: bool,
    note: u8,
    vel: f32,
    gate: bool,
    /// When it started, for choosing whom to steal.
    age: u64,
    pitch: f32,
    target: f32,
    glide_rate: f32,
    env: [Env; NUM_ENVS],
    lfo: [Lfo; NUM_LFOS],
    rand: f32,
    seed: u32,
    osc: [OscState; 2],
    sub_phase: f32,
    sub_g: [f32; 2],
    noise_g: [f32; 2],
    pink: [[f32; 3]; 2],
    brown: [f32; 2],
    digi: [f32; 2],
    digi_phase: f32,
    flt: [Filt; 2],
    comb: Box<[[[f32; COMB]; 2]; 2]>,
    amp: f32,
    eff: [f32; NDEST],
    src: [f32; NSRC],
}

impl Voice {
    fn new(n: u32) -> Voice {
        Voice {
            active: false,
            note: 0,
            vel: 0.0,
            gate: false,
            age: 0,
            pitch: 60.0,
            target: 60.0,
            glide_rate: 0.0,
            env: [Env::default(); NUM_ENVS],
            lfo: [Lfo::default(); NUM_LFOS],
            rand: 0.0,
            seed: 0x9E3779B9u32.wrapping_mul(n + 1) | 1,
            osc: [OscState { phase: [0.0; MAX_UNISON], spread: [0.0; MAX_UNISON], pos: 0.0, gl: 0.0, gr: 0.0 }; 2],
            sub_phase: 0.0,
            sub_g: [0.0; 2],
            noise_g: [0.0; 2],
            pink: [[0.0; 3]; 2],
            brown: [0.0; 2],
            digi: [0.0; 2],
            digi_phase: 0.0,
            flt: [Filt::default(); 2],
            comb: Box::new([[[0.0; COMB]; 2]; 2]),
            amp: 0.0,
            eff: [0.0; NDEST],
            src: [0.0; NSRC],
        }
    }

    /// Start the note from nothing (a fresh voice) or carry on (legato).
    fn start(&mut self, cfg: &Cfg, note: u8, vel: f32, from: Option<f32>, retrigger: bool, fresh: bool) {
        self.note = note;
        self.vel = vel;
        self.gate = true;
        self.target = note as f32;
        match from {
            Some(p) if cfg.glide > 0.0005 => {
                self.pitch = p;
                self.glide_rate = (self.target - p).abs() / cfg.glide;
            }
            _ => self.pitch = self.target,
        }
        if fresh {
            self.active = true;
            self.amp = 0.0;
            self.rand = rng(&mut self.seed);
            for e in &mut self.env {
                *e = Env::default();
            }
            for (o, c) in self.osc.iter_mut().zip(&cfg.osc) {
                for u in 0..MAX_UNISON {
                    o.phase[u] = (c.phase + c.rand_phase * rng(&mut self.seed)).fract();
                    o.spread[u] = 0.0;
                }
                o.pos = -1.0;
                o.gl = 0.0;
                o.gr = 0.0;
            }
            self.sub_phase = 0.0;
            self.sub_g = [0.0; 2];
            self.noise_g = [0.0; 2];
            self.flt = [Filt::default(); 2];
            self.flt[0].g = -1.0;
            self.flt[1].g = -1.0;
            for f in self.comb.iter_mut() {
                for ch in f.iter_mut() {
                    ch.fill(0.0);
                }
            }
            self.eff = cfg.base;
        }
        if retrigger {
            for e in &mut self.env {
                e.trigger();
            }
            for (l, c) in self.lfo.iter_mut().zip(&cfg.lfo) {
                let (prev, held) = (2.0 * rng(&mut self.seed) - 1.0, 2.0 * rng(&mut self.seed) - 1.0);
                *l = Lfo { phase: c.phase, t: 0.0, held, prev, out: if fresh { 0.0 } else { l.out }, last: c.phase };
            }
        }
    }
}

struct Scratch {
    osc: [[[f32; CHUNK]; 2]; 2],
    modb: [[f32; CHUNK]; 2],
    f: [[f32; CHUNK]; 2],
    d: [[f32; CHUNK]; 2],
    w: [[f32; CHUNK]; 2],
}

// --------------------------------------------------------------- the synth

pub struct Synth {
    sr: f32,
    ids: Ids,
    defs: [&'static ParamDef; NDEST],
    /// For each parameter: is it one of `DESTS`.
    mine: Vec<bool>,
    /// Destination value of a `modN.dst` to the voice's own index.
    local: Vec<u8>,
    voices: Vec<Voice>,
    tables: [Option<Arc<Wavetable>>; 2],
    shapes: [Option<Arc<LfoShape>>; NUM_LFOS],
    cfg: Cfg,
    scratch: Scratch,
    clock: u64,
    free: [f32; NUM_LFOS],
    /// Keys held in mono and legato, oldest first.
    stack: [u8; 16],
    held: usize,
    last_pitch: Option<f32>,
    last_src: [f32; NSRC],
}

impl Synth {
    pub fn new(sr: f32) -> Synth {
        let ids = Ids::new();
        let mut mine = vec![false; params::count()];
        for &d in &ids.dest {
            mine[d] = true;
        }
        // value v of a destination choice names params::mod_dests()[v - 1]
        let mut local = vec![u8::MAX; params::mod_dests().len() + 1];
        for (v, &p) in params::mod_dests().iter().enumerate() {
            if let Some(k) = ids.dest.iter().position(|&d| d == p) {
                local[v + 1] = k as u8;
            }
        }
        let cfg = Cfg {
            sr,
            tempo: 120.0,
            bend: 0.0,
            osc: [OscCfg::default(); 2],
            sub_on: false,
            sub_shape: 0,
            sub_semis: 0.0,
            sub_filter: false,
            noise_on: false,
            noise_type: 0,
            noise_filter: false,
            flt: [FltCfg::default(); 2],
            parallel: false,
            env: [EnvCfg::default(); NUM_ENVS],
            lfo: [LfoCfg::default(); NUM_LFOS],
            vel_amp: 0.0,
            glide: 0.0,
            glide_always: false,
            mode: 0,
            poly: 16,
            base: [0.0; NDEST],
            base_norm: [0.0; NDEST],
            slots: [Slot::default(); NUM_MODS],
            nslots: 0,
            touched: [false; NDEST],
            common: [0.0; NSRC],
        };
        Synth {
            sr,
            defs: ids.dest.map(params::def),
            ids,
            mine,
            local,
            voices: (0..SLOTS as u32).map(Voice::new).collect(),
            tables: [None, None],
            shapes: [None, None, None, None],
            cfg,
            scratch: Scratch {
                osc: [[[0.0; CHUNK]; 2]; 2],
                modb: [[0.0; CHUNK]; 2],
                f: [[0.0; CHUNK]; 2],
                d: [[0.0; CHUNK]; 2],
                w: [[0.0; CHUNK]; 2],
            },
            clock: 0,
            free: [0.0; NUM_LFOS],
            stack: [0; 16],
            held: 0,
            last_pitch: None,
            last_src: [0.0; NSRC],
        }
    }

    pub fn set_table(&mut self, osc: usize, t: Arc<Wavetable>) -> Option<Arc<Wavetable>> {
        self.tables[osc.min(1)].replace(t)
    }

    pub fn set_lfo_shape(&mut self, lfo: usize, s: Arc<LfoShape>) -> Option<Arc<LfoShape>> {
        self.shapes[lfo.min(NUM_LFOS - 1)].replace(s)
    }

    pub fn active(&self) -> bool {
        self.voices.iter().any(|v| v.active)
    }

    pub fn voice_count(&self) -> usize {
        self.voices.iter().filter(|v| v.active).count()
    }

    /// Whether the matrix moves this parameter per voice (inside the synth).
    pub fn handles(&self, param: usize) -> bool {
        self.mine[param]
    }

    /// The modulation sources as the newest voice has them, indexed like
    /// `params::MOD_SOURCES`.
    pub fn sources(&self, p: &[f32], ctl: &Ctl) -> [f32; NSRC] {
        let mut s = self.last_src;
        self.common(p, ctl, &mut s);
        s
    }

    fn common(&self, p: &[f32], ctl: &Ctl, s: &mut [f32; NSRC]) {
        s[S_WHEEL] = ctl.mod_wheel;
        s[S_AT] = ctl.aftertouch;
        let range = p[self.ids.bend_range].max(0.01);
        s[S_BEND] = ((ctl.bend - p[self.ids.tune] / 100.0) / range).clamp(-1.0, 1.0);
        for m in 0..NUM_MACROS {
            s[S_MACRO + m] = p[self.ids.macros[m]];
        }
    }

    fn read(&mut self, p: &[f32], ctl: &Ctl) {
        let on = |i: usize| p[i] >= 0.5;
        let ids = &self.ids;
        let mut c = std::mem::replace(&mut self.cfg.common, [0.0; NSRC]);
        self.common(p, ctl, &mut c);
        let cfg = &mut self.cfg;
        cfg.common = c;
        cfg.sr = self.sr;
        cfg.tempo = ctl.tempo;
        cfg.bend = ctl.bend;
        for (o, i) in cfg.osc.iter_mut().zip(&ids.osc) {
            *o = OscCfg {
                on: on(i[0]),
                warp: p[i[1]] as usize,
                semis: 12.0 * p[i[2]] + p[i[3]],
                unison: (p[i[4]] as usize).clamp(1, MAX_UNISON),
                width: p[i[5]],
                phase: p[i[6]],
                rand_phase: p[i[7]],
                to_filter: on(i[8]),
            };
        }
        cfg.sub_on = on(ids.sub[0]);
        cfg.sub_shape = p[ids.sub[1]] as usize;
        cfg.sub_semis = 12.0 * p[ids.sub[2]];
        cfg.sub_filter = on(ids.sub[3]);
        cfg.noise_on = on(ids.noise[0]);
        cfg.noise_type = p[ids.noise[1]] as usize;
        cfg.noise_filter = on(ids.noise[2]);
        for (f, i) in cfg.flt.iter_mut().zip(&ids.flt) {
            *f = FltCfg { on: on(i[0]), kind: p[i[1]] as usize, keytrack: p[i[2]] };
        }
        cfg.parallel = on(ids.routing);
        for (e, i) in cfg.env.iter_mut().zip(&ids.env) {
            *e = EnvCfg { a: p[i[0]], h: p[i[1]], d: p[i[2]].max(0.001), s: p[i[3]], r: p[i[4]].max(0.001), k: 4f32.powf(p[i[5]]) };
        }
        for (l, i) in cfg.lfo.iter_mut().zip(&ids.lfo) {
            *l = LfoCfg {
                shape: p[i[0]] as usize,
                sync: on(i[1]),
                beats: DIVISIONS[(p[i[2]] as usize).min(DIVISIONS.len() - 1)].1,
                mode: p[i[3]] as usize,
                delay: p[i[4]],
                rise: p[i[5]],
                phase: p[i[6]],
                smooth: p[i[7]],
            };
        }
        cfg.vel_amp = p[ids.vel_amp];
        cfg.glide = p[ids.glide];
        cfg.glide_always = on(ids.glide_always);
        cfg.mode = p[ids.mode] as usize;
        cfg.poly = (p[ids.voices] as usize).clamp(1, MAX_POLY);
        for d in 0..NDEST {
            cfg.base[d] = p[ids.dest[d]];
            cfg.base_norm[d] = self.defs[d].norm(cfg.base[d]);
        }
        cfg.nslots = 0;
        cfg.touched = [false; NDEST];
        for m in &ids.mods {
            let (src, dst, amt) = (p[m[0]] as usize, p[m[1]] as usize, p[m[2]]);
            if src == 0 || src >= NSRC || amt == 0.0 {
                continue;
            }
            let Some(&k) = self.local.get(dst).filter(|k| **k != u8::MAX) else { continue };
            cfg.slots[cfg.nslots] = Slot { src, dst: k as usize, amt };
            cfg.nslots += 1;
            cfg.touched[k as usize] = true;
        }
    }

    pub fn note_on(&mut self, note: u8, vel: f32) {
        self.clock += 1;
        let mono = self.cfg.mode != 0;
        if mono {
            self.stack_remove(note);
            if self.held < self.stack.len() {
                self.stack[self.held] = note;
                self.held += 1;
            }
            // one voice: reuse the one that sounds, if any
            if let Some(i) = self.voices.iter().position(|v| v.active && v.env[0].stage != 6) {
                let legato = self.voices[i].gate;
                let from = (legato || self.cfg.glide_always).then_some(self.voices[i].pitch);
                let retrigger = self.cfg.mode == 1 || !legato;
                let (cfg, clock) = (&self.cfg, self.clock);
                let v = &mut self.voices[i];
                v.age = clock;
                v.start(cfg, note, vel, from, retrigger, false);
                self.last_pitch = Some(note as f32);
                return;
            }
        }
        let limit = if mono { 1 } else { self.cfg.poly };
        let sounding = self.voices.iter().filter(|v| v.active && v.env[0].stage != 6).count();
        if sounding >= limit {
            // let go of a released voice if there is one, else the oldest
            let victim = self
                .voices
                .iter()
                .enumerate()
                .filter(|(_, v)| v.active && v.env[0].stage != 6)
                .min_by_key(|(_, v)| (v.gate, v.age))
                .map(|(i, _)| i);
            if let Some(i) = victim {
                self.voices[i].env[0].steal();
                self.voices[i].gate = false;
            }
        }
        let slot = self.voices.iter().position(|v| !v.active).unwrap_or_else(|| {
            // every slot busy: take over the quietest fading one
            self.voices
                .iter()
                .enumerate()
                .min_by(|a, b| (a.1.env[0].stage != 6, a.1.amp).partial_cmp(&(b.1.env[0].stage != 6, b.1.amp)).unwrap())
                .map(|(i, _)| i)
                .unwrap_or(0)
        });
        let from = if self.cfg.glide_always { self.last_pitch } else { None };
        let (cfg, clock) = (&self.cfg, self.clock);
        let v = &mut self.voices[slot];
        v.age = clock;
        v.start(cfg, note, vel, from, true, true);
        self.last_pitch = Some(note as f32);
    }

    fn stack_remove(&mut self, note: u8) {
        if let Some(i) = self.stack[..self.held].iter().position(|&n| n == note) {
            self.stack.copy_within(i + 1..self.held, i);
            self.held -= 1;
        }
    }

    pub fn note_off(&mut self, note: u8) {
        if self.cfg.mode != 0 {
            let top = self.held > 0 && self.stack[self.held - 1] == note;
            self.stack_remove(note);
            if self.held > 0 {
                // fall back to the key still held under it
                if top {
                    let back = self.stack[self.held - 1];
                    let cfg = &self.cfg;
                    if let Some(v) = self.voices.iter_mut().find(|v| v.active && v.gate && v.note == note) {
                        let vel = v.vel;
                        let from = Some(v.pitch);
                        v.start(cfg, back, vel, from, cfg.mode == 1, false);
                    }
                }
                return;
            }
        }
        for v in self.voices.iter_mut().filter(|v| v.active && v.gate && v.note == note) {
            v.gate = false;
            for e in &mut v.env {
                e.release();
            }
        }
    }

    pub fn all_off(&mut self) {
        self.held = 0;
        for v in self.voices.iter_mut().filter(|v| v.active) {
            v.gate = false;
            for e in &mut v.env {
                e.release();
            }
        }
    }

    /// Add the synth to `l` and `r`.
    pub fn process(&mut self, p: &[f32], ctl: &Ctl, l: &mut [f32], r: &mut [f32]) {
        self.read(p, ctl);
        let n = l.len().min(r.len());
        let (cfg, tables, shapes, defs, free) = (&self.cfg, &self.tables, &self.shapes, &self.defs, &self.free);
        let mut newest = (0u64, usize::MAX);
        for (i, v) in self.voices.iter_mut().enumerate() {
            if !v.active {
                continue;
            }
            let mut pos = 0;
            let mut fr = *free;
            while pos < n && v.active {
                let len = CHUNK.min(n - pos);
                chunk(v, cfg, tables, shapes, &fr, defs, len, &mut self.scratch, &mut l[pos..pos + len], &mut r[pos..pos + len]);
                for (k, (f, c)) in fr.iter_mut().zip(&cfg.lfo).enumerate() {
                    *f = (*f + lfo_hz(c, cfg.base[D_LFO_RATE + k], cfg.tempo) * len as f32 / cfg.sr).fract();
                }
                pos += len;
            }
            if v.age >= newest.0 {
                newest = (v.age, i);
            }
        }
        for (k, (f, c)) in self.free.iter_mut().zip(&cfg.lfo).enumerate() {
            *f = (*f + lfo_hz(c, cfg.base[D_LFO_RATE + k], cfg.tempo) * n as f32 / cfg.sr).fract();
        }
        if newest.1 != usize::MAX {
            self.last_src = self.voices[newest.1].src;
        } else {
            // nothing sounds: envelopes rest, free LFOs still turn
            for e in 0..NUM_ENVS {
                self.last_src[S_ENV + e] = 0.0;
            }
            for k in 0..NUM_LFOS {
                let c = &cfg.lfo[k];
                self.last_src[S_LFO + k] =
                    if c.mode == 1 { lfo_wave(c.shape, self.free[k] + c.phase, shapes[k].as_deref()) } else { 0.0 };
            }
        }
    }
}

fn lfo_hz(c: &LfoCfg, rate: f32, tempo: f32) -> f32 {
    if c.sync {
        tempo / 60.0 / c.beats
    } else {
        rate
    }
}

/// One voice for up to `CHUNK` samples, added to `out_l` and `out_r`.
#[allow(clippy::too_many_arguments)]
fn chunk(
    v: &mut Voice,
    cfg: &Cfg,
    tables: &[Option<Arc<Wavetable>>; 2],
    shapes: &[Option<Arc<LfoShape>>; NUM_LFOS],
    free: &[f32; NUM_LFOS],
    defs: &[&'static ParamDef; NDEST],
    n: usize,
    sc: &mut Scratch,
    out_l: &mut [f32],
    out_r: &mut [f32],
) {
    let sr = cfg.sr;
    let dt = n as f32 / sr;

    // ---- what moves things
    let mut src = cfg.common;
    for (i, e) in v.env.iter_mut().enumerate() {
        src[S_ENV + i] = e.advance(&cfg.env[i], dt);
    }
    for i in 0..NUM_LFOS {
        let hz = lfo_hz(&cfg.lfo[i], v.eff[D_LFO_RATE + i], cfg.tempo);
        src[S_LFO + i] = v.lfo[i].advance(&cfg.lfo[i], hz, dt, free[i], shapes[i].as_deref(), &mut v.seed);
    }
    src[S_VEL] = v.vel;
    src[S_NOTE] = ((v.note as f32 - 60.0) / 60.0).clamp(-1.0, 1.0);
    src[S_RAND] = v.rand;
    v.src = src;

    // ---- the matrix
    v.eff = cfg.base;
    if cfg.nslots > 0 {
        let mut acc = [0.0f32; NDEST];
        for s in &cfg.slots[..cfg.nslots] {
            acc[s.dst] += s.amt * src[s.src];
        }
        for d in 0..NDEST {
            if cfg.touched[d] {
                v.eff[d] = defs[d].denorm(cfg.base_norm[d] + acc[d]);
            }
        }
    }
    let e = v.eff;

    // ---- pitch
    if v.pitch != v.target {
        let step = v.glide_rate * dt;
        v.pitch = if (v.target - v.pitch).abs() <= step { v.target } else { v.pitch + step * (v.target - v.pitch).signum() };
    }
    let pitch = v.pitch + e[D_PITCH] + cfg.bend;

    for b in sc.f.iter_mut().chain(sc.d.iter_mut()) {
        b[..n].fill(0.0);
    }

    // ---- the two oscillators; one that is warped by the other goes second
    let needs = |o: usize| cfg.osc[o].on && cfg.osc[o].warp >= 11;
    let order = if needs(0) && !needs(1) { [1, 0] } else { [0, 1] };
    for o in order {
        let c = &cfg.osc[o];
        let (Some(table), true) = (&tables[o], c.on) else {
            sc.modb[o][..n].fill(0.0);
            continue;
        };
        let d = D_OSC + o * O_STRIDE;
        let hz = hz_of(pitch + c.semis + e[d + O_FINE] / 100.0 + e[d + O_COARSE]).min(sr * 0.45);
        let st = &mut v.osc[o];
        let pos = e[d + O_POS].clamp(0.0, 1.0);
        let pos0 = if st.pos < 0.0 { pos } else { st.pos };
        st.pos = pos;
        let [ol, or] = &mut sc.osc[o];
        ol[..n].fill(0.0);
        or[..n].fill(0.0);
        let other = sc.modb[1 - o];
        render_osc(st, c, table, hz, pos0, pos, e[d + O_WARP], e[d + O_DETUNE], e[d + O_BLEND], &other, sr, n, ol, or, &mut v.seed);
        for i in 0..n {
            sc.modb[o][i] = 0.5 * (ol[i] + or[i]);
        }
        let level = e[d + O_LEVEL].clamp(0.0, 1.0);
        let level = level * level;
        let pan = e[d + O_PAN].clamp(-1.0, 1.0);
        let (tl, tr) = (level * (1.0 - pan).min(1.0), level * (1.0 + pan).min(1.0));
        let (sl, sr_) = ((tl - st.gl) / n as f32, (tr - st.gr) / n as f32);
        let [bl, br] = if c.to_filter { &mut sc.f } else { &mut sc.d };
        for i in 0..n {
            st.gl += sl;
            st.gr += sr_;
            bl[i] += ol[i] * st.gl;
            br[i] += or[i] * st.gr;
        }
    }

    // ---- sub
    if cfg.sub_on {
        let hz = hz_of(pitch + cfg.sub_semis).min(sr * 0.45);
        let inc = hz / sr;
        let level = e[D_SUB_LEVEL].clamp(0.0, 1.0);
        let level = level * level;
        let pan = e[D_SUB_PAN].clamp(-1.0, 1.0);
        let (tl, tr) = (level * (1.0 - pan).min(1.0), level * (1.0 + pan).min(1.0));
        let (sl, sr_) = ((tl - v.sub_g[0]) / n as f32, (tr - v.sub_g[1]) / n as f32);
        let [bl, br] = if cfg.sub_filter { &mut sc.f } else { &mut sc.d };
        let mut ph = v.sub_phase;
        for i in 0..n {
            ph += inc;
            ph -= ph.floor();
            let s = match cfg.sub_shape {
                0 => (TAU * ph).sin(),
                1 => tri(ph),
                2 => 2.0 * ph - 1.0 - blep(ph, inc),
                3 => (if ph < 0.5 { 1.0 } else { -1.0 }) + blep(ph, inc) - blep((ph + 0.5).fract(), inc),
                _ => (if ph < 0.25 { 1.0 } else { -1.0 }) + blep(ph, inc) - blep((ph + 0.75).fract(), inc) + 0.5,
            };
            v.sub_g[0] += sl;
            v.sub_g[1] += sr_;
            bl[i] += s * v.sub_g[0];
            br[i] += s * v.sub_g[1];
        }
        v.sub_phase = ph;
    }

    // ---- noise
    if cfg.noise_on {
        let level = e[D_NOISE_LEVEL].clamp(0.0, 1.0);
        let level = level * level;
        let pan = e[D_NOISE_PAN].clamp(-1.0, 1.0);
        let t = [level * (1.0 - pan).min(1.0), level * (1.0 + pan).min(1.0)];
        let step = [(t[0] - v.noise_g[0]) / n as f32, (t[1] - v.noise_g[1]) / n as f32];
        let [bl, br] = if cfg.noise_filter { &mut sc.f } else { &mut sc.d };
        // the digital noise is pitched: it holds each value for a fraction of the note's period
        let digi_inc = (hz_of(pitch) * 8.0 / sr).min(1.0);
        for i in 0..n {
            let mut s = [0.0f32; 2];
            if cfg.noise_type == 3 {
                v.digi_phase += digi_inc;
                if v.digi_phase >= 1.0 {
                    v.digi_phase -= 1.0;
                    v.digi = [2.0 * rng(&mut v.seed) - 1.0, 2.0 * rng(&mut v.seed) - 1.0];
                }
                s = v.digi;
            } else {
                for (ch, s) in s.iter_mut().enumerate() {
                    let w = 2.0 * rng(&mut v.seed) - 1.0;
                    *s = match cfg.noise_type {
                        1 => {
                            // three one-poles approximate a -3 dB per octave slope
                            let pk = &mut v.pink[ch];
                            pk[0] = 0.99765 * pk[0] + w * 0.0990460;
                            pk[1] = 0.96300 * pk[1] + w * 0.2965164;
                            pk[2] = 0.57000 * pk[2] + w * 1.0526913;
                            (pk[0] + pk[1] + pk[2] + w * 0.1848) * 0.25
                        }
                        2 => {
                            v.brown[ch] = (v.brown[ch] + w * 0.04).clamp(-1.0, 1.0) * 0.998;
                            v.brown[ch] * 2.5
                        }
                        _ => w,
                    };
                }
            }
            v.noise_g[0] += step[0];
            v.noise_g[1] += step[1];
            bl[i] += s[0] * v.noise_g[0];
            br[i] += s[1] * v.noise_g[1];
        }
    }

    // ---- filters
    let key = pitch - 60.0;
    let fparams = |f: usize| {
        let d = D_FLT + f * F_STRIDE;
        let cutoff = e[d + F_CUTOFF] * (key * cfg.flt[f].keytrack / 12.0).exp2();
        (cutoff, e[d + F_RES].clamp(0.0, 1.0), e[d + F_DRIVE].clamp(0.0, 1.0), e[d + F_MIX].clamp(0.0, 1.0))
    };
    let [fl, fr] = &mut sc.f;
    match (cfg.flt[0].on, cfg.flt[1].on, cfg.parallel) {
        (true, true, true) => {
            let [wl, wr] = &mut sc.w;
            wl[..n].copy_from_slice(&fl[..n]);
            wr[..n].copy_from_slice(&fr[..n]);
            let (c, r, dr, m) = fparams(0);
            run_filter(&mut v.flt[0], &mut v.comb[0], cfg.flt[0].kind, c, r, dr, m, sr, n, fl, fr);
            let (c, r, dr, m) = fparams(1);
            run_filter(&mut v.flt[1], &mut v.comb[1], cfg.flt[1].kind, c, r, dr, m, sr, n, wl, wr);
            for i in 0..n {
                fl[i] = 0.5 * (fl[i] + wl[i]);
                fr[i] = 0.5 * (fr[i] + wr[i]);
            }
        }
        (a, b, _) => {
            for f in 0..2 {
                if [a, b][f] {
                    let (c, r, dr, m) = fparams(f);
                    run_filter(&mut v.flt[f], &mut v.comb[f], cfg.flt[f].kind, c, r, dr, m, sr, n, fl, fr);
                }
            }
        }
    }

    // ---- level
    let vel = 1.0 - cfg.vel_amp + cfg.vel_amp * v.vel * v.vel;
    let target = src[S_ENV] * vel * VOICE_GAIN;
    let step = (target - v.amp) / n as f32;
    for i in 0..n {
        v.amp += step;
        out_l[i] += (sc.f[0][i] + sc.d[0][i]) * v.amp;
        out_r[i] += (sc.f[1][i] + sc.d[1][i]) * v.amp;
    }
    if v.env[0].stage == 0 {
        v.active = false;
    }
}

/// The correction that rounds a step in a naive saw or square: `p` is the
/// phase just after the step, `inc` the phase per sample.
#[inline]
fn blep(p: f32, inc: f32) -> f32 {
    if p < inc {
        let t = p / inc;
        2.0 * t - t * t - 1.0
    } else if p > 1.0 - inc {
        let t = (p - 1.0) / inc;
        t * t + 2.0 * t + 1.0
    } else {
        0.0
    }
}

/// Bend a phase toward its start: 0 leaves it, 1 holds it low for most of the cycle.
#[inline]
fn bend_phase(p: f32, a: f32) -> f32 {
    p / (p + (1.0 - p) * (1.0 + 9.0 * a))
}

#[allow(clippy::too_many_arguments)]
fn render_osc(
    st: &mut OscState,
    c: &OscCfg,
    table: &Wavetable,
    hz: f32,
    pos0: f32,
    pos1: f32,
    warp: f32,
    detune: f32,
    blend: f32,
    other: &[f32; CHUNK],
    sr: f32,
    n: usize,
    ol: &mut [f32; CHUNK],
    or: &mut [f32; CHUNK],
    seed: &mut u32,
) {
    let u = c.unison;
    let mut inc = [0.0f32; MAX_UNISON];
    let mut gl = [0.0f32; MAX_UNISON];
    let mut gr = [0.0f32; MAX_UNISON];
    // up to a semitone either way at full detune; most of the travel is fine
    let cents = detune * detune * 100.0;
    let (g_mid, g_side) = if u == 1 { (1.0, 1.0) } else { ((blend * PI * 0.5).cos(), (blend * PI * 0.5).sin()) };
    let mut power = 0.0;
    for k in 0..u {
        let x = if u == 1 { 0.0 } else { 2.0 * k as f32 / (u - 1) as f32 - 1.0 };
        if st.spread[k] == 0.0 {
            // a little disorder, fixed for the life of the note, keeps the beating from sounding regular
            st.spread[k] = 1.0 + 0.12 * (rng(seed) - 0.5);
        }
        let off = x * st.spread[k];
        inc[k] = hz * (off * cents / 1200.0).exp2() / sr;
        let middle = if u % 2 == 1 { k == u / 2 } else { k == u / 2 || k + 1 == u / 2 };
        let g = if middle { g_mid } else { g_side };
        let pan = (if k % 2 == 0 { -1.0 } else { 1.0 }) * x.abs() * c.width;
        gl[k] = g * (1.0 - pan).min(1.0);
        gr[k] = g * (1.0 + pan).min(1.0);
        power += g * g;
    }
    let norm = 1.0 / power.max(1e-6).sqrt();
    for k in 0..u {
        gl[k] *= norm;
        gr[k] *= norm;
    }
    let a = warp.clamp(0.0, 1.0);
    let ratio = 1.0 + 7.0 * a;
    let top = hz * (cents / 1200.0).exp2() * if c.warp == 1 || c.warp == 2 { ratio } else { 1.0 };
    let m = Wavetable::mip_for(top, sr);
    let t = table.mip_all(m);
    let frames = table.frames();
    macro_rules! run {
        ($w:expr) => {
            run(&mut st.phase, t, frames, pos0, pos1, n, &inc, &gl, &gr, u, ol, or, $w)
        };
    }
    match c.warp {
        1 => run!(|p, _| ((p * ratio).fract(), 1.0)),
        2 => run!(|p, _| ((p * ratio).fract(), 4.0 * p * (1.0 - p))),
        3 => run!(|p, _| (bend_phase(p, a), 1.0)),
        4 => run!(|p, _| (1.0 - bend_phase(1.0 - p, a), 1.0)),
        5 => {
            if a < 0.5 {
                let k = 1.0 - 2.0 * a;
                run!(|p, _| (1.0 - bend_phase(1.0 - p, k), 1.0))
            } else {
                let k = 2.0 * a - 1.0;
                run!(|p, _| (bend_phase(p, k), 1.0))
            }
        }
        6 => {
            let w = 1.0 - 0.95 * a;
            run!(|p, _| if p < w { (p / w, 1.0) } else { (0.0, 0.0) })
        }
        7 => {
            let k = 0.5 + 0.45 * a;
            run!(|p, _| (if p < k { p * 0.5 / k } else { 0.5 + (p - k) * 0.5 / (1.0 - k) }, 1.0))
        }
        8 => {
            let k = 1.0 - a;
            run!(|p, _| (p, if p < k { 1.0 } else { -1.0 }))
        }
        9 => run!(|p, _| (bend_phase(if p < 0.5 { 2.0 * p } else { 2.0 - 2.0 * p }, a), 1.0)),
        10 => {
            let steps = (8.0 - 7.0 * a).exp2().round();
            run!(|p, _| ((p * steps).floor() / steps, 1.0))
        }
        11 => run!(|p, i| {
            let x = p + 2.0 * a * other[i];
            (x - x.floor(), 1.0)
        }),
        12 => run!(|p, i| (p, 1.0 - a + a * (0.5 + 0.5 * other[i]))),
        13 => run!(|p, i| (p, 1.0 - a + a * other[i])),
        _ => run!(|p, _| (p, 1.0)),
    }
}

/// Read a wavetable for every unison voice. `warp` turns a phase into the
/// phase to read at and a gain.
#[allow(clippy::too_many_arguments)]
#[inline(always)]
fn run<W: Fn(f32, usize) -> (f32, f32)>(
    phase: &mut [f32; MAX_UNISON],
    table: &[f32],
    frames: usize,
    pos0: f32,
    pos1: f32,
    n: usize,
    inc: &[f32; MAX_UNISON],
    gl: &[f32; MAX_UNISON],
    gr: &[f32; MAX_UNISON],
    unison: usize,
    ol: &mut [f32; CHUNK],
    or: &mut [f32; CHUNK],
    warp: W,
) {
    // where in the row of frames each sample reads: the position glides across the chunk
    let mut base = [0usize; CHUNK];
    let mut mix = [0.0f32; CHUNK];
    if frames > 1 {
        for i in 0..n {
            let x = (pos0 + (pos1 - pos0) * (i + 1) as f32 / n as f32) * (frames - 1) as f32;
            let f = (x as usize).min(frames - 2);
            base[i] = f * (FRAME + 1);
            mix[i] = x - f as f32;
        }
    }
    const NEXT: usize = FRAME + 1;
    for u in 0..unison {
        let mut ph = phase[u];
        let (d, a_l, a_r) = (inc[u], gl[u], gr[u]);
        for i in 0..n {
            ph += d;
            ph -= ph.floor();
            let (wp, amp) = warp(ph, i);
            let x = wp * FRAME as f32;
            let k = (x as usize).min(FRAME - 1);
            let fr = x - k as f32;
            let b = base[i] + k;
            let mut s = table[b] + (table[b + 1] - table[b]) * fr;
            if frames > 1 {
                let s1 = table[b + NEXT] + (table[b + NEXT + 1] - table[b + NEXT]) * fr;
                s += (s1 - s) * mix[i];
            }
            s *= amp;
            ol[i] += s * a_l;
            or[i] += s * a_r;
        }
        phase[u] = ph;
    }
}

// ----------------------------------------------------------------- filters

const VOWELS: [[f32; 3]; 5] = [
    [800.0, 1150.0, 2900.0],
    [400.0, 1900.0, 2600.0],
    [270.0, 2300.0, 3000.0],
    [450.0, 800.0, 2830.0],
    [325.0, 700.0, 2700.0],
];

/// Where a cutoff sits among the vowels: the three formants for it.
fn vowel(cutoff: f32) -> [f32; 3] {
    let t = ((cutoff / 20.0).ln() / (1000.0f32).ln()).clamp(0.0, 1.0) * 4.0;
    let i = (t as usize).min(3);
    let f = t - i as f32;
    std::array::from_fn(|k| VOWELS[i][k] + (VOWELS[i + 1][k] - VOWELS[i][k]) * f)
}

#[inline(always)]
fn svf(s: &mut Svf, x: f32, g: f32, k: f32) -> (f32, f32, f32) {
    let a1 = 1.0 / (1.0 + g * (g + k));
    let a2 = g * a1;
    let v3 = x - s.ic2;
    let v1 = a1 * s.ic1 + a2 * v3;
    let v2 = s.ic2 + a2 * s.ic1 + g * a2 * v3;
    s.ic1 = 2.0 * v1 - s.ic1;
    s.ic2 = 2.0 * v2 - s.ic2;
    // low, band, high
    (v2, v1, x - k * v1 - v2)
}

#[allow(clippy::too_many_arguments)]
fn run_filter(
    f: &mut Filt,
    comb: &mut [[f32; COMB]; 2],
    kind: usize,
    cutoff: f32,
    res: f32,
    drive: f32,
    mix: f32,
    sr: f32,
    n: usize,
    l: &mut [f32; CHUNK],
    r: &mut [f32; CHUNK],
) {
    let fc = cutoff.clamp(20.0, (sr * 0.45).min(20000.0));
    let g1 = (PI * fc / sr).tan();
    if f.g < 0.0 {
        f.g = g1;
        f.comb_len = sr / fc;
    }
    let (g0, dg) = (f.g, (g1 - f.g) / n as f32);
    f.g = g1;
    let k = 2.0 - 1.96 * res;
    let pre = 1.0 + 7.0 * drive;
    let post = 1.0 / pre.sqrt();
    let len1 = (sr / fc).clamp(2.0, (COMB - 2) as f32);
    let (len0, dlen) = (f.comb_len.clamp(2.0, (COMB - 2) as f32), (len1 - f.comb_len.clamp(2.0, (COMB - 2) as f32)) / n as f32);
    f.comb_len = len1;
    let formants = if kind == 11 { vowel(fc) } else { [0.0; 3] };
    let pos0 = f.comb_pos;
    for (ch, buf) in [l, r].into_iter().enumerate() {
        let s = &mut f.svf[ch];
        let lad = &mut f.ladder[ch];
        let mut g = g0;
        let mut len = len0;
        let mut pos = pos0;
        for x in buf[..n].iter_mut() {
            g += dg;
            let dry = *x;
            let inp = if drive > 0.001 { tanh_fast(dry * pre) * post } else { dry };
            let wet = match kind {
                0 => svf(&mut s[0], inp, g, k).0,
                1 => {
                    let a = svf(&mut s[0], inp, g, 1.4).0;
                    svf(&mut s[1], a, g, k).0
                }
                2 => svf(&mut s[0], inp, g, k).2,
                3 => {
                    let a = svf(&mut s[0], inp, g, 1.4).2;
                    svf(&mut s[1], a, g, k).2
                }
                // the band-passes are scaled so resonance lifts the peak by at most 14 dB
                4 => svf(&mut s[0], inp, g, k).1 * k.sqrt(),
                5 => {
                    let a = svf(&mut s[0], inp, g, k).1;
                    svf(&mut s[1], a, g, k).1 * k.powf(1.5)
                }
                6 => {
                    let (lo, _, hi) = svf(&mut s[0], inp, g, k);
                    lo + hi
                }
                7 => {
                    let (lo, bp, hi) = svf(&mut s[0], inp, g, k);
                    lo + hi + bp * (2.0 + 4.0 * res)
                }
                8 => {
                    // four one-poles with feedback around them, the input saturating
                    let a = g / (1.0 + g);
                    let fb = 3.9 * res;
                    let mut y = tanh_fast(inp - fb * lad[3]);
                    for z in lad.iter_mut() {
                        let v = (y - *z) * a;
                        y = v + *z;
                        *z = y + v;
                    }
                    y * (1.0 + 0.7 * fb)
                }
                9 | 10 => {
                    len += dlen;
                    let read = pos as f32 + COMB as f32 - len;
                    let i0 = read as usize;
                    let fr = read - i0 as f32;
                    let d = comb[ch][i0 % COMB] + (comb[ch][(i0 + 1) % COMB] - comb[ch][i0 % COMB]) * fr;
                    f.comb_lp[ch] += 0.7 * (d - f.comb_lp[ch]);
                    let fb = (0.3 + 0.68 * res) * if kind == 9 { 1.0 } else { -1.0 };
                    let y = inp + fb * f.comb_lp[ch];
                    comb[ch][pos] = y.clamp(-8.0, 8.0);
                    pos = (pos + 1) % COMB;
                    y * (1.0 - 0.5 * res)
                }
                _ => {
                    let q = 1.0 / (4.0 + 16.0 * res);
                    let mut y = 0.0;
                    for (b, gain) in [1.0f32, 0.6, 0.35].into_iter().enumerate() {
                        let gf = (PI * formants[b].min(sr * 0.45) / sr).tan();
                        y += svf(&mut s[b], inp, gf, q).1 * gain * q * 6.0;
                    }
                    y
                }
            };
            // a resonance sitting on a harmonic can ring far past full scale:
            // leave what is within it alone and round off the rest
            let over = wet.abs() - 1.0;
            let wet = if over > 0.0 { wet.signum() * (1.0 + 2.0 * tanh_fast(over * 0.5)) } else { wet };
            *x = dry + (wet - dry) * mix;
        }
        if ch == 1 {
            f.comb_pos = pos;
        }
    }
    if !(f.svf[0][0].ic1.is_finite() && f.svf[1][0].ic1.is_finite() && f.ladder[0][3].is_finite()) {
        let keep = f.g;
        *f = Filt::default();
        f.g = keep;
    }
}

/// How much a filter lets through at `hz`, for drawing its curve.
pub fn filter_response(kind: usize, cutoff: f32, res: f32, hz: f32) -> f32 {
    let x = hz / cutoff.max(1.0);
    let k = 2.0 - 1.96 * res.clamp(0.0, 1.0);
    // the magnitudes of a two-pole filter's low, band and high outputs
    let den = |k: f32| ((1.0 - x * x).powi(2) + (k * x).powi(2)).sqrt().max(1e-6);
    let lp = |k: f32| 1.0 / den(k);
    let hp = |k: f32| x * x / den(k);
    let bp = |k: f32| x / den(k);
    match kind {
        0 => lp(k),
        1 => lp(1.4) * lp(k),
        2 => hp(k),
        3 => hp(1.4) * hp(k),
        4 => bp(k) * k.sqrt(),
        5 => bp(k).powi(2) * k.powf(1.5),
        6 => (1.0 - x * x).abs() / den(k),
        7 => (((1.0 - x * x).powi(2) + ((2.0 + 4.0 * res) * x).powi(2)).sqrt()) / den(k),
        8 => {
            let one = 1.0 / (1.0 + x * x).sqrt();
            let peak = 1.0 + 3.0 * res * (-((x.ln()) * 3.0).powi(2)).exp();
            one.powi(4) * peak
        }
        9 | 10 => {
            let fb = (0.3 + 0.68 * res) * if kind == 9 { 1.0 } else { -1.0 };
            let w = TAU * x;
            (1.0 - 0.5 * res) / ((1.0 - fb * w.cos()).powi(2) + (fb * w.sin()).powi(2)).sqrt().max(0.05)
        }
        _ => {
            let fm = vowel(cutoff);
            let q = 4.0 + 16.0 * res;
            [1.0f32, 0.6, 0.35]
                .iter()
                .zip(fm)
                .map(|(g, f)| {
                    let x = hz / f;
                    g * 6.0 / q * x / ((1.0 - x * x).powi(2) + (x / q).powi(2)).sqrt().max(1e-6) / q
                })
                .sum()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dests_are_exactly_the_synth_voice_parameters() {
        for group in ["synth", "osc_a", "osc_b", "sub", "noise", "flt1", "flt2", "lfo1", "lfo2", "lfo3", "lfo4"] {
            // the section's level and pan are the engine's, like every section's
            let section = |id: &str| id == "synth.level" || id == "synth.pan";
            for d in params::defs().iter().filter(|d| d.group == group && d.modulatable && !section(&d.id)) {
                assert!(DESTS.contains(&d.id.as_str()), "{} is modulatable but not in DESTS", d.id);
            }
        }
        for d in DESTS {
            assert!(params::def(params::idx(d)).modulatable, "{d}");
        }
        assert_eq!(DESTS[D_SUB_LEVEL], "sub.level");
        assert_eq!(DESTS[D_NOISE_PAN], "noise.pan");
        assert_eq!(DESTS[D_FLT + F_STRIDE], "flt2.cutoff");
        assert_eq!(DESTS[D_LFO_RATE], "lfo1.rate");
        assert_eq!(DESTS[D_OSC + O_STRIDE + O_BLEND], "osc_b.blend");
        assert_eq!(params::MOD_SOURCES.len(), NSRC);
        assert_eq!(params::MOD_SOURCES[S_RAND], "Random");
        assert_eq!(params::MOD_SOURCES[S_MACRO], "Macro 1");
    }

    #[test]
    fn drawn_shape() {
        let s = LfoShape::from_points(&[
            ShapePoint { x: 0.0, y: 0.0, curve: 0.0 },
            ShapePoint { x: 0.5, y: 1.0, curve: 0.0 },
            ShapePoint { x: 1.0, y: 0.5, curve: 0.0 },
        ]);
        assert!((s.at(0.0) + 1.0).abs() < 1e-3);
        assert!((s.at(0.25)).abs() < 0.01);
        assert!((s.at(0.5) - 1.0).abs() < 0.01);
        assert!((s.at(1.0)).abs() < 0.01);
    }
}
