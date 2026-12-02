//! Draupnir: a tape echo. Every repeat comes back a little darker, a little
//! more worn and slightly out of tune, the way tape hands a sound back.
//!
//! The delay time moves like a tape machine's motor: turn it and the
//! repeats bend in pitch until the tape has caught up.

use lazy_core::dsp::{Smoother, Svf};
use lazy_core::plug::{Block, Info, Param, Piece, State};

pub const TIME: u32 = 0;
pub const SYNC: u32 = 1;
pub const FEEDBACK: u32 = 2;
pub const TONE: u32 = 3;
pub const WOBBLE: u32 = 4;
pub const DRIVE: u32 = 5;
pub const PING: u32 = 6;
pub const MIX: u32 = 7;

/// Free, or a note length at the host's tempo.
pub const SYNCS: &[&str] = &["Free", "1/2", "1/4.", "1/4", "1/8.", "1/8", "1/8T", "1/16"];
/// The note lengths of [`SYNCS`], in beats.
const BEATS: [f32; 8] = [0.0, 2.0, 1.5, 1.0, 0.75, 0.5, 1.0 / 3.0, 0.25];

pub const MAX_MS: f64 = 2000.0;

pub static PARAMS: [Param; 8] = [
    Param::plain(TIME, "Time", "ms", 0, 30.0, MAX_MS, 380.0),
    Param::choice(SYNC, "Sync", SYNCS, 0),
    Param::amount(FEEDBACK, "Feedback", 0.45),
    Param::amount(TONE, "Tone", 0.5),
    Param::amount(WOBBLE, "Wobble", 0.25),
    Param::amount(DRIVE, "Drive", 0.2),
    Param::switch(PING, "Ping pong", false),
    Param::amount(MIX, "Mix", 0.35),
];

lazy_core::simple_state!("draupnir", PARAMS);

struct Line {
    buf: Vec<f32>,
    low: Svf,
    high: f32,
}

impl Line {
    fn read(&self, at: usize, delay: f32) -> f32 {
        let mask = self.buf.len() - 1;
        let pos = at as f32 + self.buf.len() as f32 - delay;
        let i = pos as usize;
        let f = pos - i as f32;
        // four points: a wobbling tap read with two would dull the highs
        let p0 = self.buf[(i + mask) & mask];
        let p1 = self.buf[i & mask];
        let p2 = self.buf[(i + 1) & mask];
        let p3 = self.buf[(i + 2) & mask];
        let a = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);
        let b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
        let c = 0.5 * (p2 - p0);
        ((a * f + b) * f + c) * f + p1
    }

    /// What goes back onto the tape: darker, without rumble, and squashed.
    fn worn(&mut self, x: f32, drive: f32) -> f32 {
        let low = self.low.process(x).low;
        // a slow follower taken away: no rumble builds up in the loop
        self.high += 0.004 * (low - self.high);
        let x = low - self.high;
        let g = 1.0 + drive * 4.0;
        (x * g).tanh() / g
    }
}

pub struct Draupnir {
    sr: f32,
    lines: [Line; 2],
    at: usize,
    /// The delay in samples, catching up with the knob like a motor.
    delay: Smoother,
    wow: f32,
    flutter: f32,
    mix: Smoother,
    feedback: Smoother,
}

impl Draupnir {
    /// Put the tape at its speed for `bpm` at once (a song that starts at
    /// another tempo than the one the echo was made at does not glide).
    pub fn settle(&mut self, shared: &Shared, bpm: f64) {
        self.delay.value = self.target_delay(shared, bpm);
    }

    fn target_delay(&self, shared: &Shared, bpm: f64) -> f32 {
        let v = shared.values();
        let beats = BEATS[v.index(SYNC).min(BEATS.len() - 1)];
        let ms = if beats > 0.0 {
            (60_000.0 / bpm.clamp(20.0, 400.0) as f32 * beats).min(MAX_MS as f32)
        } else {
            v.getf(TIME)
        };
        ms * 0.001 * self.sr
    }
}

impl Piece for Draupnir {
    type Shared = Shared;
    const INFO: Info = Info {
        name: "Draupnir",
        cid: [0x44726175, 0x706E_6972, 0x5461_7065, 0x4563686F],
        instrument: false,
        categories: "Fx|Delay",
    };

    fn params() -> &'static [Param] {
        &PARAMS
    }

    fn new(sample_rate: f32, _max_block: usize, shared: &Shared) -> Draupnir {
        let len = ((MAX_MS as f32 * 0.001 + 0.05) * sample_rate) as usize;
        let line = || Line {
            buf: vec![0.0; len.next_power_of_two()],
            low: Svf::default(),
            high: 0.0,
        };
        let mut d = Draupnir {
            sr: sample_rate,
            lines: [line(), line()],
            at: 0,
            delay: Smoother::new(0.0, 0.12, sample_rate),
            wow: 0.0,
            flutter: 0.0,
            mix: Smoother::new(shared.values().getf(MIX), 0.02, sample_rate),
            feedback: Smoother::new(shared.values().getf(FEEDBACK), 0.02, sample_rate),
        };
        d.delay.value = d.target_delay(shared, 120.0);
        d
    }

    fn reset(&mut self) {
        for l in &mut self.lines {
            l.buf.fill(0.0);
            l.low.reset();
            l.high = 0.0;
        }
    }

    fn tail(sample_rate: f32) -> u32 {
        (sample_rate * 12.0) as u32
    }

    fn process(&mut self, shared: &Shared, block: &mut Block) {
        let v = shared.values();
        let target = self.target_delay(shared, block.transport.bpm);
        let wobble = v.getf(WOBBLE);
        let drive = v.getf(DRIVE);
        let ping = v.on(PING);
        let (mix_to, fb_to) = (v.getf(MIX), v.getf(FEEDBACK));
        let cutoff = 700.0 * (14_000.0f32 / 700.0).powf(v.getf(TONE));
        for l in &mut self.lines {
            l.low.set(cutoff.min(self.sr * 0.45), 0.6, self.sr);
        }
        let mask = self.lines[0].buf.len() - 1;
        let tau = std::f32::consts::TAU;
        for i in 0..block.out_l.len() {
            let mix = self.mix.next(mix_to);
            let fb = self.feedback.next(fb_to);
            self.wow = (self.wow + 0.47 / self.sr).fract();
            self.flutter = (self.flutter + 5.9 / self.sr).fract();
            let drift = wobble
                * self.sr
                * (0.0016 * (tau * self.wow).sin() + 0.00012 * (tau * self.flutter).sin());
            let delay = (self.delay.next(target) + drift).clamp(2.0, (mask - 4) as f32);
            let (xl, xr) = (block.in_l[i], block.in_r[i]);
            let yl = self.lines[0].read(self.at, delay);
            let yr = self.lines[1].read(self.at, delay);
            let (bl, br) = (
                self.lines[0].worn(yl, drive) * fb,
                self.lines[1].worn(yr, drive) * fb,
            );
            // ping pong: the sound goes in on the left and each repeat
            // crosses to the other side
            let (wl, wr) = if ping {
                ((xl + xr) * 0.5 + br, bl)
            } else {
                (xl + bl, xr + br)
            };
            self.lines[0].buf[self.at] = wl;
            self.lines[1].buf[self.at] = wr;
            self.at = (self.at + 1) & mask;
            block.out_l[i] = xl + (yl - xl) * mix;
            block.out_r[i] = xr + (yr - xr) * mix;
        }
        shared.0.meter.feed(block.out_l, block.out_r);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lazy_core::plug::{render, Transport};

    const SR: f32 = 48000.0;

    fn run(set: &[(u32, f64)], seconds: f32) -> (Vec<f32>, Vec<f32>) {
        let shared = Shared::default();
        shared.values().set(WOBBLE, 0.0);
        for &(id, v) in set {
            shared.values().set(id, v);
        }
        let mut d = Draupnir::new(SR, 512, &shared);
        let frames = (SR * seconds) as usize;
        // one click on the left
        let mut x = vec![0.0; frames];
        x[0] = 1.0;
        let silence = vec![0.0; frames];
        let (mut l, mut r) = (vec![0.0; frames], vec![0.0; frames]);
        render(&mut d, &shared, Some((&x, &silence)), &mut l, &mut r, 256);
        (l, r)
    }

    fn peak_near(x: &[f32], at: usize) -> f32 {
        x[at.saturating_sub(40)..(at + 40).min(x.len())]
            .iter()
            .fold(0.0, |m, v| m.max(v.abs()))
    }

    #[test]
    fn repeats_land_on_time_and_fade() {
        let (l, _) = run(&[(TIME, 250.0), (MIX, 1.0), (FEEDBACK, 0.5)], 1.2);
        let step = (0.25 * SR) as usize;
        let (a, b, c) = (
            peak_near(&l, step),
            peak_near(&l, 2 * step),
            peak_near(&l, 3 * step),
        );
        assert!(a > 0.2, "first repeat {a}");
        assert!(b < a && c < b && c > 0.0, "{a} {b} {c}");
        // nothing between the repeats
        assert!(peak_near(&l, step + step / 2) < 0.02);
    }

    #[test]
    fn ping_pong_crosses_sides() {
        let (l, r) = run(&[(TIME, 200.0), (MIX, 1.0), (PING, 1.0)], 1.0);
        let step = (0.2 * SR) as usize;
        assert!(peak_near(&l, step) > 0.1 && peak_near(&r, step) < 0.01);
        assert!(peak_near(&r, 2 * step) > 0.02 && peak_near(&l, 2 * step) < 0.01);
    }

    #[test]
    fn sync_follows_the_tempo() {
        let shared = Shared::default();
        for (id, v) in [(SYNC, 3.0), (MIX, 1.0), (WOBBLE, 0.0)] {
            shared.values().set(id, v);
        }
        let mut d = Draupnir::new(SR, 512, &shared);
        let frames = SR as usize * 2;
        let mut x = vec![0.0; frames];
        // let the motor settle on the tempo before the click
        let click = SR as usize;
        x[click] = 1.0;
        let (mut l, mut r) = (vec![0.0; frames], vec![0.0; frames]);
        for at in (0..frames).step_by(256) {
            d.process(
                &shared,
                &mut Block {
                    in_l: &x[at..at + 256],
                    in_r: &x[at..at + 256],
                    out_l: &mut l[at..at + 256],
                    out_r: &mut r[at..at + 256],
                    transport: Transport {
                        playing: true,
                        bpm: 100.0,
                    },
                },
            );
        }
        // a quarter note at 100 bpm is 600 ms
        assert!(peak_near(&l, click + (0.6 * SR) as usize) > 0.2);
    }

    #[test]
    fn full_feedback_never_runs_away() {
        let (l, r) = run(&[(FEEDBACK, 1.0), (DRIVE, 1.0), (TIME, 60.0)], 6.0);
        assert!(l.iter().chain(&r).all(|v| v.is_finite() && v.abs() < 2.0));
    }

    #[test]
    fn state_round_trips() {
        let a = Shared::default();
        a.values().set(TIME, 512.0);
        a.values().set(PING, 1.0);
        let b = Shared::default();
        assert!(b.load(&a.save()));
        assert_eq!(b.values().get(TIME), 512.0);
        assert!(b.values().on(PING));
    }
}
