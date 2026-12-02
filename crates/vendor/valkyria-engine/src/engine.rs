//! The instrument on the audio thread: four sections layered or split over
//! the keyboard, each going through the effects or around them.
//!
//! Nothing here allocates, locks or waits once it is built.

use std::sync::atomic::Ordering::Relaxed;
use std::sync::Arc;

use crate::fx::Fx;
use crate::library::Player;
use crate::organ::Organ;
use crate::params::{self, NUM_MODS, SECTIONS};
use crate::piano::Piano;
use crate::shared::{Ctl, Event, EventKind, Object, Shared, SCOPE};
use crate::synth::Synth;

/// The most samples a section is asked for at once; longer host blocks are
/// rendered in pieces.
pub const MAX_BLOCK: usize = 256;

const PIANO: usize = 0;
const ORGAN: usize = 1;
const SYNTH: usize = 2;
const SAMPLE: usize = 3;
const NONE: u8 = 255;

struct SectionIds {
    on: usize,
    level: usize,
    pan: usize,
    octave: usize,
    key_lo: usize,
    key_hi: usize,
    sustain: usize,
    fx: usize,
}

struct ModIds {
    src: usize,
    dst: usize,
    amt: usize,
}

pub struct Engine {
    shared: Arc<Shared>,
    sr: f32,
    /// Parameter values as stored.
    p: Vec<f32>,
    /// The same with the matrix applied to what is not per voice.
    pm: Vec<f32>,
    pub synth: Synth,
    pub piano: Piano,
    pub organ: Organ,
    sample: Option<Box<Player>>,
    fx: Fx,
    ids: [SectionIds; 4],
    mods: Vec<ModIds>,
    volume: usize,
    tune: usize,
    transpose: usize,
    bend_range: usize,
    sample_tone: usize,
    sample_width: usize,
    /// For each section and key: the note it started (after octave and
    /// transpose), so the note-off finds it even if those changed meanwhile.
    started: [[u8; 128]; 4],
    /// Released while the pedal was down.
    deferred: [[bool; 128]; 4],
    was_on: [bool; 4],
    /// Smoothed left and right gain of each section.
    gain: [[f32; 2]; 4],
    master: f32,
    pedal: bool,
    bend: f32,
    ctl: Ctl,
    pending: Vec<EventKind>,
    bus_fx: [Vec<f32>; 2],
    bus_dry: [Vec<f32>; 2],
    sec: [Vec<f32>; 2],
    scope_pos: usize,
}

impl Engine {
    pub fn new(sr: f32, shared: Arc<Shared>) -> Engine {
        shared.sample_rate.store(sr.to_bits(), Relaxed);
        shared.engines.fetch_add(1, Relaxed);
        let ids = SECTIONS.map(|s| SectionIds {
            on: params::idx(&format!("{s}.on")),
            level: params::idx(&format!("{s}.level")),
            pan: params::idx(&format!("{s}.pan")),
            octave: params::idx(&format!("{s}.octave")),
            key_lo: params::idx(&format!("{s}.key_lo")),
            key_hi: params::idx(&format!("{s}.key_hi")),
            sustain: params::idx(&format!("{s}.sustain")),
            fx: params::idx(&format!("{s}.fx")),
        });
        let mods = (1..=NUM_MODS)
            .map(|i| ModIds {
                src: params::idx(&format!("mod{i}.src")),
                dst: params::idx(&format!("mod{i}.dst")),
                amt: params::idx(&format!("mod{i}.amt")),
            })
            .collect();
        let buf = || vec![0.0f32; MAX_BLOCK];
        let mut p = vec![0.0; params::count()];
        shared.read_all(&mut p);
        Engine {
            sr,
            pm: p.clone(),
            p,
            synth: Synth::new(sr),
            piano: Piano::new(sr),
            organ: Organ::new(sr),
            sample: None,
            fx: Fx::new(sr),
            ids,
            mods,
            volume: params::idx("master.volume"),
            tune: params::idx("master.tune"),
            transpose: params::idx("master.transpose"),
            bend_range: params::idx("master.bend_range"),
            sample_tone: params::idx("sample.tone"),
            sample_width: params::idx("sample.width"),
            started: [[NONE; 128]; 4],
            deferred: [[false; 128]; 4],
            was_on: [false; 4],
            gain: [[0.0; 2]; 4],
            master: 0.0,
            pedal: false,
            bend: 0.0,
            ctl: Ctl::default(),
            pending: Vec::with_capacity(256),
            bus_fx: [buf(), buf()],
            bus_dry: [buf(), buf()],
            sec: [buf(), buf()],
            scope_pos: 0,
            shared,
        }
    }

    pub fn sample_rate(&self) -> f32 {
        self.sr
    }

    /// Render `l.len()` samples. `events` are in order of `offset`.
    pub fn process(&mut self, events: &[Event], l: &mut [f32], r: &mut [f32]) {
        let total = l.len().min(r.len());
        let _fast = NoDenormals::new();
        self.shared.read_all(&mut self.p);
        self.ctl.tempo = f32::from_bits(self.shared.tempo.load(Relaxed));
        self.open_mailbox();
        let mut pending = std::mem::take(&mut self.pending);
        for e in pending.drain(..) {
            self.event(e);
        }
        self.pending = pending;

        let mut pos = 0;
        let mut next = 0;
        while pos < total {
            while next < events.len() && events[next].offset as usize <= pos {
                self.event(events[next].kind);
                next += 1;
            }
            let until = events.get(next).map_or(total, |e| (e.offset as usize).min(total));
            let end = until.min(pos + MAX_BLOCK).max(pos + 1);
            self.render(&mut l[pos..end], &mut r[pos..end]);
            pos = end;
        }
        // events at or after the end of the block still count
        for e in &events[next..] {
            self.event(e.kind);
        }

        let (mut pl, mut pr) = (0.0f32, 0.0f32);
        for i in 0..total {
            pl = pl.max(l[i].abs());
            pr = pr.max(r[i].abs());
        }
        let s = &self.shared;
        s.peak_l.store(pl.max(f32::from_bits(s.peak_l.load(Relaxed)) * 0.92).to_bits(), Relaxed);
        s.peak_r.store(pr.max(f32::from_bits(s.peak_r.load(Relaxed)) * 0.92).to_bits(), Relaxed);
        s.voices.store(self.synth.voice_count() as u32, Relaxed);
        for i in 0..total {
            s.scope[self.scope_pos].store(((l[i] + r[i]) * 0.5).to_bits(), Relaxed);
            self.scope_pos = (self.scope_pos + 1) % SCOPE;
        }
        s.scope_pos.store(self.scope_pos as u32, Relaxed);
    }

    /// Take what other threads left, if the mailbox is free right now.
    fn open_mailbox(&mut self) {
        let shared = self.shared.clone();
        let Ok(mut inbox) = shared.inbox.try_lock() else { return };
        let inbox = &mut *inbox;
        self.pending.append(&mut inbox.events);
        // keep room in the trash for everything this may replace
        if inbox.trash.len() + inbox.objects.len() > inbox.trash.capacity() {
            return;
        }
        for o in inbox.objects.drain(..) {
            let old = match o {
                Object::Table { osc, table } => self.synth.set_table(osc, table).map(|table| Object::Table { osc, table }),
                Object::LfoShape { lfo, shape } => {
                    self.synth.set_lfo_shape(lfo, shape).map(|shape| Object::LfoShape { lfo, shape })
                }
                Object::Sample(player) => {
                    self.started[SAMPLE] = [NONE; 128];
                    self.sample.replace(player).map(Object::Sample)
                }
                Object::PianoBank(bank) => self.piano.set_bank(bank).map(Object::PianoBank),
            };
            if let Some(old) = old {
                inbox.trash.push(old);
            }
        }
    }

    fn event(&mut self, e: EventKind) {
        match e {
            EventKind::NoteOn { note, vel } if vel > 0.0 => self.note_on(note & 127, vel.min(1.0)),
            EventKind::NoteOn { note, .. } | EventKind::NoteOff { note } => self.note_off(note & 127),
            EventKind::Sustain(down) => {
                self.pedal = down;
                if self.p[self.ids[PIANO].sustain] >= 0.5 || !down {
                    self.piano.sustain(down);
                }
                if !down {
                    for s in [ORGAN, SYNTH, SAMPLE] {
                        for k in 0..128 {
                            if std::mem::take(&mut self.deferred[s][k]) {
                                self.release(s, k);
                            }
                        }
                    }
                }
            }
            EventKind::PitchBend(v) => self.bend = v.clamp(-1.0, 1.0),
            EventKind::ModWheel(v) => self.ctl.mod_wheel = v.clamp(0.0, 1.0),
            EventKind::Aftertouch(v) => self.ctl.aftertouch = v.clamp(0.0, 1.0),
            EventKind::AllNotesOff => {
                self.pedal = false;
                self.piano.sustain(false);
                for s in 0..4 {
                    self.silence(s);
                }
            }
        }
    }

    fn note_on(&mut self, key: u8, vel: f32) {
        let k = key as usize;
        self.shared.keys[k >> 6].fetch_or(1 << (k & 63), Relaxed);
        let transpose = self.p[self.transpose] as i32;
        for s in 0..4 {
            let id = &self.ids[s];
            if self.p[id.on] < 0.5 || (key as f32) < self.p[id.key_lo] || (key as f32) > self.p[id.key_hi] {
                continue;
            }
            let note = key as i32 + transpose + 12 * self.p[id.octave] as i32;
            if !(0..=127).contains(&note) {
                continue;
            }
            let note = note as u8;
            // the same key again before its release: let the old note go
            if self.started[s][k] != NONE && self.started[s][k] != note {
                self.release(s, k);
            }
            self.deferred[s][k] = false;
            self.started[s][k] = note;
            match s {
                PIANO => self.piano.note_on(note, vel),
                ORGAN => self.organ.note_on(note, vel),
                SYNTH => self.synth.note_on(note, vel),
                _ => {
                    if let Some(p) = &mut self.sample {
                        p.note_on(note, vel)
                    }
                }
            }
        }
    }

    fn note_off(&mut self, key: u8) {
        let k = key as usize;
        self.shared.keys[k >> 6].fetch_and(!(1 << (k & 63)), Relaxed);
        for s in 0..4 {
            if self.started[s][k] == NONE {
                continue;
            }
            // the piano holds its own notes under the pedal
            if s != PIANO && self.pedal && self.p[self.ids[s].sustain] >= 0.5 {
                self.deferred[s][k] = true;
            } else {
                self.release(s, k);
            }
        }
    }

    fn release(&mut self, s: usize, k: usize) {
        let note = std::mem::replace(&mut self.started[s][k], NONE);
        if note == NONE {
            return;
        }
        match s {
            PIANO => self.piano.note_off(note),
            ORGAN => self.organ.note_off(note),
            SYNTH => self.synth.note_off(note),
            _ => {
                if let Some(p) = &mut self.sample {
                    p.note_off(note)
                }
            }
        }
    }

    fn silence(&mut self, s: usize) {
        self.started[s] = [NONE; 128];
        self.deferred[s] = [false; 128];
        match s {
            PIANO => self.piano.all_off(),
            ORGAN => self.organ.all_off(),
            SYNTH => self.synth.all_off(),
            _ => {
                if let Some(p) = &mut self.sample {
                    p.all_off()
                }
            }
        }
    }

    /// The matrix, for destinations that are not a synth voice's own: they
    /// follow the newest voice (or the resting values when none sounds).
    fn global_mods(&mut self) {
        self.pm.copy_from_slice(&self.p);
        let src = self.synth.sources(&self.p, &self.ctl);
        let dests = params::mod_dests();
        let mut touched = [usize::MAX; NUM_MODS];
        let mut n = 0;
        for m in &self.mods {
            let (s, d, a) = (self.p[m.src] as usize, self.p[m.dst] as usize, self.p[m.amt]);
            if s == 0 || d == 0 || d > dests.len() || a == 0.0 {
                continue;
            }
            let dst = dests[d - 1];
            if self.synth.handles(dst) {
                continue;
            }
            let def = params::def(dst);
            if !touched[..n].contains(&dst) {
                touched[n] = dst;
                n += 1;
                // work in 0..1 from here; turned back to units below
                self.pm[dst] = def.norm(self.p[dst]);
            }
            self.pm[dst] += a * src[s.min(src.len() - 1)];
        }
        for &dst in &touched[..n] {
            self.pm[dst] = params::def(dst).denorm(self.pm[dst]);
        }
    }

    fn render(&mut self, l: &mut [f32], r: &mut [f32]) {
        let n = l.len();
        self.ctl.bend = self.bend * self.p[self.bend_range] + self.p[self.tune] / 100.0;
        self.global_mods();
        for b in self.bus_fx.iter_mut().chain(self.bus_dry.iter_mut()) {
            b[..n].fill(0.0);
        }
        let mut any_fx = false;
        for s in 0..4 {
            let on = self.pm[self.ids[s].on] >= 0.5;
            if self.was_on[s] && !on {
                self.silence(s);
            }
            self.was_on[s] = on;
            let id = &self.ids[s];
            let active = match s {
                PIANO => self.piano.active(),
                ORGAN => self.organ.active(),
                SYNTH => self.synth.active(),
                _ => self.sample.as_ref().is_some_and(|p| p.active()),
            };
            if !active {
                continue;
            }
            let [sl, sr] = &mut self.sec;
            let (sl, sr) = (&mut sl[..n], &mut sr[..n]);
            sl.fill(0.0);
            sr.fill(0.0);
            match s {
                PIANO => self.piano.process(&self.pm, &self.ctl, sl, sr),
                ORGAN => self.organ.process(&self.pm, &self.ctl, sl, sr),
                SYNTH => self.synth.process(&self.pm, &self.ctl, sl, sr),
                _ => {
                    if let Some(p) = &mut self.sample {
                        p.process(self.pm[self.sample_tone], self.pm[self.sample_width], sl, sr)
                    }
                }
            }
            // level is a fader: quiet at the bottom, +0 dB at three quarters
            let level = self.pm[id.level].clamp(0.0, 1.0);
            let level = level * level / (0.75 * 0.75);
            let pan = self.pm[id.pan].clamp(-1.0, 1.0);
            let target = [level * (1.0 - pan).min(1.0), level * (1.0 + pan).min(1.0)];
            let to_fx = self.pm[id.fx] >= 0.5;
            any_fx |= to_fx;
            let [bl, br] = if to_fx { &mut self.bus_fx } else { &mut self.bus_dry };
            let g = &mut self.gain[s];
            let step = [(target[0] - g[0]) / n as f32, (target[1] - g[1]) / n as f32];
            for i in 0..n {
                g[0] += step[0];
                g[1] += step[1];
                bl[i] += sl[i] * g[0];
                br[i] += sr[i] * g[1];
            }
        }
        // the effects always run: their tails outlive the notes
        let _ = any_fx;
        let [fl, fr] = &mut self.bus_fx;
        self.fx.process(&self.pm, &self.ctl, &mut fl[..n], &mut fr[..n]);
        let volume = self.pm[self.volume].clamp(0.0, 1.0);
        let target = volume * volume / (0.8 * 0.8);
        let step = (target - self.master) / n as f32;
        for i in 0..n {
            self.master += step;
            l[i] = ceiling((self.bus_fx[0][i] + self.bus_dry[0][i]) * self.master);
            r[i] = ceiling((self.bus_fx[1][i] + self.bus_dry[1][i]) * self.master);
        }
    }
}

/// The last thing before the output: untouched below -2 dB, rounded off
/// above it, never past full scale. A stack of sections can add up to more
/// than a converter takes, and this fails softer than it does.
#[inline]
fn ceiling(x: f32) -> f32 {
    const KNEE: f32 = 0.8;
    let over = x.abs() - KNEE;
    if over <= 0.0 {
        x
    } else {
        let t = (over / (1.0 - KNEE)).min(8.0);
        // a tanh by its rational approximation
        let t = t.min(3.0);
        x.signum() * (KNEE + (1.0 - KNEE) * t * (27.0 + t * t) / (27.0 + 9.0 * t * t))
    }
}

/// While this lives, numbers too small to matter are zero. Without it a
/// reverb tail or a filter fading to silence makes the processor crawl.
struct NoDenormals {
    #[allow(dead_code)]
    saved: u64,
}

impl NoDenormals {
    #[inline]
    fn new() -> NoDenormals {
        #[cfg(target_arch = "x86_64")]
        // Safety: reads and writes only the floating-point control register.
        unsafe {
            let mut csr: u32 = 0;
            std::arch::asm!("stmxcsr [{p}]", p = in(reg) &mut csr, options(nostack));
            // flush-to-zero and denormals-are-zero
            let fast: u32 = csr | 0x8040;
            std::arch::asm!("ldmxcsr [{p}]", p = in(reg) &fast, options(nostack, readonly));
            NoDenormals { saved: csr as u64 }
        }
        #[cfg(target_arch = "aarch64")]
        // Safety: reads and writes only the floating-point control register.
        unsafe {
            let fpcr: u64;
            std::arch::asm!("mrs {r}, fpcr", r = out(reg) fpcr, options(nomem, nostack));
            std::arch::asm!("msr fpcr, {r}", r = in(reg) fpcr | (1 << 24), options(nomem, nostack));
            NoDenormals { saved: fpcr }
        }
        #[cfg(not(any(target_arch = "x86_64", target_arch = "aarch64")))]
        NoDenormals { saved: 0 }
    }
}

impl Drop for NoDenormals {
    #[inline]
    fn drop(&mut self) {
        #[cfg(target_arch = "x86_64")]
        // Safety: restores the control register read in `new`.
        unsafe {
            let csr = self.saved as u32;
            std::arch::asm!("ldmxcsr [{p}]", p = in(reg) &csr, options(nostack, readonly));
        }
        #[cfg(target_arch = "aarch64")]
        // Safety: restores the control register read in `new`.
        unsafe {
            std::arch::asm!("msr fpcr, {r}", r = in(reg) self.saved, options(nomem, nostack));
        }
    }
}
