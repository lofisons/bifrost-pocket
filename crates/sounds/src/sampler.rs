//! The sampler: a recording played across the keys from a root (looping
//! with a crossfade while a key is held), once to its end, or one hit per
//! pad. It reads, finds hits, snaps to zero crossings and cuts parts with the
//! vendored sampler (`muninn`); this is its voice for Bifrost Pocket's mono tracks,
//! with Bifrost Pocket's envelope, so a sound made before it plays as it did.
//!
//! Grains are the granular player (`crate::granular`), built from the same
//! recording and settings.
//!
//! Real-time: nothing here allocates once built. A change of settings
//! arrives whole (`Player::set`); the hits are fixed when the sound is made.

use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::dsp::Adsr;
use crate::instruments::SampleData;
use crate::model::{DRUM_BASE_NOTE, DRUM_PADS, MAX_PARTS};

pub use muninn::sample::{read, Cut, Sample};

/// How the recording is played.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SamplerMode {
    /// Across the keys from the root; held, it loops if told to.
    #[default]
    Keys,
    /// Any key plays the part once, to its end, as it is.
    OneShot,
    /// Each pad plays one hit found in the sound, from pad 1.
    Hits,
    /// The granular player, through the recording.
    Grains,
}

impl SamplerMode {
    pub const ALL: [SamplerMode; 4] = [SamplerMode::Keys, SamplerMode::OneShot, SamplerMode::Hits, SamplerMode::Grains];
}

/// Everything a sampler sound is, but its recording and its hits. Places
/// are in frames of the recording; times in ms; pitch in semitones, fine in
/// cents; volume 0..1 (0.8 plays the recording at its own level).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct SamplerSettings {
    pub mode: SamplerMode,
    pub start: u32,
    /// Where the part ends; 0 is the end of the recording.
    pub end: u32,
    /// Start, end and the loop's point land on a zero crossing.
    pub snap: bool,
    /// The key that plays the recording at its own pitch.
    pub root: u8,
    /// Keys mode: a held key loops, crossfaded at the seam.
    #[serde(rename = "loop")]
    pub looped: bool,
    /// Where the loop goes back to; 0 is the start.
    pub loop_start: u32,
    pub pitch: f32,
    pub fine: f32,
    pub attack: f32,
    pub release: f32,
    pub reverse: bool,
    pub normalise: bool,
    pub volume: f32,
}

impl Default for SamplerSettings {
    fn default() -> Self {
        SamplerSettings {
            mode: SamplerMode::Keys,
            start: 0,
            end: 0,
            snap: true,
            root: 60,
            looped: false,
            loop_start: 0,
            pitch: 0.0,
            fine: 0.0,
            attack: 2.0,
            release: 60.0,
            reverse: false,
            normalise: false,
            volume: 0.8,
        }
    }
}

/// The ranges of the knobs (the vendored sampler's).
pub const PITCH: (f32, f32) = (-24.0, 24.0);
pub const FINE: (f32, f32) = (-100.0, 100.0);
pub const ATTACK: (f32, f32) = (0.0, 2000.0);
pub const RELEASE: (f32, f32) = (1.0, 4000.0);

/// The shortest part, in frames.
const MIN_PART: usize = 16;
/// How far a zero crossing is looked for, in seconds each way.
const SNAP_REACH: f32 = 0.02;

impl SamplerSettings {
    /// Every value inside its range.
    pub fn clamped(mut self) -> Self {
        let fix = |v: f32, (lo, hi): (f32, f32), d: f32| if v.is_finite() { v.clamp(lo, hi) } else { d };
        self.pitch = fix(self.pitch, PITCH, 0.0).round();
        self.fine = fix(self.fine, FINE, 0.0);
        self.attack = fix(self.attack, ATTACK, 2.0);
        self.release = fix(self.release, RELEASE, 60.0);
        self.volume = fix(self.volume, (0.0, 1.0), 0.8);
        self.root = self.root.min(127);
        self
    }

    /// The part that plays, in frames of a recording `len` long: never
    /// empty, never inverted.
    pub fn region(&self, len: usize) -> (usize, usize) {
        if len == 0 {
            return (0, 0);
        }
        let end = if self.end == 0 { len } else { (self.end as usize).min(len) };
        let (a, b) = (self.start as usize, end);
        let (a, b) = (a.min(b), a.max(b));
        let lo = a.min(len.saturating_sub(1));
        let hi = b.clamp((lo + MIN_PART).min(len), len);
        (lo, hi)
    }

    /// Where the loop goes back to, inside the part.
    pub fn loop_from(&self, lo: usize, hi: usize) -> usize {
        if self.loop_start == 0 {
            lo
        } else {
            (self.loop_start as usize).clamp(lo, hi.saturating_sub(MIN_PART).max(lo))
        }
    }
}

/// The hits' parts inside `lo..hi`: from the start to the first hit after
/// it, from each hit to the next, the last to the end. A part before the
/// first hit shorter than `lead` frames is a hit's own beginning, not a pad
/// of its own. Allocates nothing.
pub fn hit_parts(cuts: &[u32], lo: usize, hi: usize, lead: usize) -> impl Iterator<Item = (usize, usize)> + '_ {
    let inside = move |c: &&u32| (**c as usize) > lo && (**c as usize) < hi;
    let first = cuts.iter().find(inside).map(|c| *c as usize);
    let skip = usize::from(first.is_some_and(|f| f - lo < lead));
    let starts = std::iter::once(lo).chain(cuts.iter().filter(inside).map(|c| *c as usize));
    let ends = cuts.iter().filter(inside).map(|c| *c as usize).chain(std::iter::once(hi));
    starts.zip(ends).skip(skip)
}

/// The shortest part before the first hit that is a pad of its own (30 ms).
pub fn lead(rate: u32) -> usize {
    rate as usize * 3 / 100
}

/// Where the hits start in a recording, in frames (the vendored detection:
/// a fast envelope against a slow one, walked back to a zero crossing).
pub fn find_hits(sample: &Sample) -> Vec<u32> {
    sample.hits.iter().map(|h| *h as u32).collect()
}

/// A mono recording as the vendored sampler's sound (both sides the same).
pub fn to_sample(name: &str, data: &SampleData) -> Sample {
    Sample::new(name, data.sample_rate, data.frames.clone(), data.frames.clone())
}

/// `frame` moved to the nearest zero crossing. When that is where the handle
/// already was (`from`), the next crossing the way it moved, so a small step
/// is never swallowed.
pub fn snap(sample: &Sample, frame: u32, from: u32) -> u32 {
    let reach = (sample.rate as f32 * SNAP_REACH) as usize;
    let n = sample.frames();
    if n < 2 {
        return frame;
    }
    let at = sample.snap(frame as usize, reach);
    if at as u32 != from || frame == from {
        return at as u32;
    }
    // look on past it, the way the handle moved
    let mut k = frame as usize;
    for _ in 0..reach {
        k = if frame > from { k + 1 } else { k.saturating_sub(1) };
        if k == 0 || k + 1 >= n {
            break;
        }
        let (a, b) = (sample.l[k], sample.l[k + 1]);
        if a == 0.0 || (a < 0.0) != (b < 0.0) {
            return (k + usize::from(a != 0.0)) as u32;
        }
    }
    frame
}

/// The loudest sample of the part, for normalise.
pub fn part_peak(data: &SampleData, settings: &SamplerSettings) -> f32 {
    let (lo, hi) = settings.region(data.frames.len());
    data.frames[lo..hi].iter().fold(0.0f32, |m, v| m.max(v.abs()))
}

/// The part as the vendored sampler cuts it: reversed and normalised as it
/// plays, faded in over its attack and out over two milliseconds.
pub fn part_cut(settings: &SamplerSettings, rate: u32, lo: usize, hi: usize) -> Cut {
    let ms = |m: f32| (m * 0.001 * rate as f32) as usize;
    Cut {
        start: lo,
        end: hi,
        fade_in: ms(settings.attack).min((hi - lo) / 2),
        fade_out: ms(2.0).min((hi - lo) / 2),
        normalize: settings.normalise,
        reverse: settings.reverse,
        semitones: 0.0,
    }
}

const VOICES: usize = 16;
/// A pad past the hits plays one again: the same, a fifth up, a fourth
/// down, an octave up (as sliced recordings always did).
const SHIFTS: [f64; 4] = [0.0, 7.0, -5.0, 12.0];

#[derive(Clone)]
struct Voice {
    on: bool,
    pitch: u8,
    pad: usize,
    /// One shot and hits play to the end whatever the key does.
    held: bool,
    looped: bool,
    reverse: bool,
    pos: f64,
    step: f64,
    lo: f64,
    hi: f64,
    /// Forward: where the loop goes back to; reversed, the loop's far end.
    span: f64,
    level: f32,
    env: Adsr,
    born: u64,
}

/// The sampler's voice for a track.
pub struct Player {
    sample: Arc<SampleData>,
    cuts: Vec<u32>,
    settings: SamplerSettings,
    /// What normalise lifts the part by.
    boost: f32,
    voices: [Voice; VOICES],
    clock: u64,
    sr: f32,
    pub(crate) parts: [f32; MAX_PARTS],
}

impl Player {
    /// Built off the audio path: the recording, its hits and settings.
    pub fn new(sample: Arc<SampleData>, cuts: Vec<u32>, settings: SamplerSettings, sr: f32) -> Player {
        let settings = settings.clamped();
        let peak = part_peak(&sample, &settings);
        let env = Adsr::new(settings.attack * 0.001, 0.1, 1.0, settings.release * 0.001, sr);
        let voice = Voice {
            on: false,
            pitch: 0,
            pad: 0,
            held: false,
            looped: false,
            reverse: false,
            pos: 0.0,
            step: 1.0,
            lo: 0.0,
            hi: 0.0,
            span: 0.0,
            level: 0.0,
            env,
            born: 0,
        };
        let mut p = Player {
            sample,
            cuts,
            settings,
            boost: 1.0,
            voices: std::array::from_fn(|_| voice.clone()),
            clock: 0,
            sr,
            parts: [1.0; MAX_PARTS],
        };
        p.set(settings, peak);
        p
    }

    pub fn settings(&self) -> &SamplerSettings {
        &self.settings
    }

    /// New settings, and the part's loudest sample (for normalise): from the
    /// next note, and the envelope's times at once.
    pub fn set(&mut self, settings: SamplerSettings, peak: f32) {
        let s = settings.clamped();
        self.settings = s;
        self.boost = if s.normalise && peak > 1e-4 { 0.98 / peak } else { 1.0 };
        for v in self.voices.iter_mut() {
            v.env.set(s.attack * 0.001, 0.1, 1.0, s.release * 0.001, self.sr);
        }
    }

    /// The pads the hits make inside the part.
    pub fn hit_count(&self) -> usize {
        let (lo, hi) = self.settings.region(self.sample.frames.len());
        hit_parts(&self.cuts, lo, hi, lead(self.sample.sample_rate)).count()
    }

    pub fn is_kit(&self) -> bool {
        self.settings.mode == SamplerMode::Hits
    }

    pub fn note_on(&mut self, pitch: u8, velocity: f32) {
        let s = self.settings;
        let len = self.sample.frames.len();
        if len < 2 {
            return;
        }
        let (mut lo, mut hi) = s.region(len);
        let mut semis = s.pitch as f64 + s.fine as f64 / 100.0;
        let mut pad = 0;
        match s.mode {
            SamplerMode::Keys | SamplerMode::Grains => semis += pitch as f64 - s.root as f64,
            SamplerMode::OneShot => {}
            SamplerMode::Hits => {
                pad = (pitch as i32 - DRUM_BASE_NOTE as i32).rem_euclid(DRUM_PADS as i32) as usize;
                let count = hit_parts(&self.cuts, lo, hi, lead(self.sample.sample_rate)).count();
                if count == 0 {
                    return;
                }
                let Some(part) = hit_parts(&self.cuts, lo, hi, lead(self.sample.sample_rate)).nth(pad % count) else {
                    return;
                };
                (lo, hi) = part;
                semis += SHIFTS[(pad / count) % SHIFTS.len()];
            }
        }
        let keys = s.mode == SamplerMode::Keys;
        if keys {
            // the same key again: the old one lets go under the new
            for v in self.voices.iter_mut().filter(|v| v.on && v.pitch == pitch) {
                v.env.gate_off();
            }
        }
        let slot = self
            .voices
            .iter()
            .position(|v| !v.on)
            .or_else(|| (0..VOICES).min_by_key(|&i| (!self.voices[i].env.is_releasing(), self.voices[i].born)))
            .unwrap_or(0);
        let looped = keys && s.looped;
        let from = s.loop_from(lo, hi) as f64;
        let (lo, hi) = (lo as f64, hi as f64);
        self.clock += 1;
        let v = &mut self.voices[slot];
        v.on = true;
        v.pitch = pitch;
        v.pad = pad;
        v.held = !keys;
        v.looped = looped;
        v.reverse = s.reverse;
        v.pos = if s.reverse { hi - 1.0 } else { lo };
        v.step = (semis / 12.0).exp2() * self.sample.sample_rate as f64 / self.sr as f64;
        v.lo = lo;
        v.hi = hi;
        // the loop's length, the same at either end
        v.span = (hi - from).max(1.0);
        v.level = velocity.clamp(0.0, 1.0);
        v.born = self.clock;
        v.env.kill();
        v.env.gate_on();
    }

    pub fn note_off(&mut self, pitch: u8) {
        for v in self.voices.iter_mut().filter(|v| v.on && v.pitch == pitch && !v.held) {
            v.env.gate_off();
        }
    }

    pub fn all_notes_off(&mut self) {
        for v in self.voices.iter_mut() {
            v.env.gate_off();
            v.held = false;
        }
    }

    /// Add `out.len()` samples into `out`.
    pub fn render(&mut self, out: &mut [f32]) {
        let frames = &self.sample.frames[..];
        let rate = self.sample.sample_rate as f64;
        let vol = self.settings.volume;
        let gain = vol * vol * 1.5625 * self.boost;
        let tail = (0.002 * rate).max(1.0);
        let kit = self.settings.mode == SamplerMode::Hits;
        for v in self.voices.iter_mut().filter(|v| v.on) {
            let part = if kit { self.parts[v.pad] } else { 1.0 };
            // a seam crossfades over about 8 ms, never reaching before the recording
            let before = if v.reverse { frames.len() as f64 - v.hi } else { v.hi - v.span };
            let cross = (0.008 * rate).min(v.span / 4.0).min(before).max(0.0);
            for o in out.iter_mut() {
                // how far the end is, the way this voice runs
                let left = if v.reverse { v.pos - v.lo } else { v.hi - 1.0 - v.pos };
                let mut x = read(frames, v.pos);
                let mut g = v.level * gain * part;
                if v.looped {
                    if left < cross {
                        // blend into what comes just before the loop's point
                        let t = (1.0 - left / cross) as f32;
                        let other = if v.reverse { v.pos + v.span } else { v.pos - v.span };
                        x += (read(frames, other) - x) * t;
                    }
                } else {
                    g *= (left / tail).clamp(0.0, 1.0) as f32;
                }
                let e = v.env.next();
                *o += x * e * g;
                if !v.env.is_active() {
                    v.on = false;
                    break;
                }
                v.pos += if v.reverse { -v.step } else { v.step };
                let past = if v.reverse { v.pos < v.lo } else { v.pos > v.hi - 1.0 };
                if past {
                    if v.looped {
                        v.pos += if v.reverse { v.span } else { -v.span };
                    } else {
                        v.on = false;
                        v.env.kill();
                        break;
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: u32 = 48000;

    fn data(frames: Vec<f32>) -> Arc<SampleData> {
        Arc::new(SampleData { frames, sample_rate: SR })
    }

    fn sine(freq: f32, seconds: f32, level: f32) -> Vec<f32> {
        (0..(SR as f32 * seconds) as usize)
            .map(|i| level * (std::f32::consts::TAU * freq * i as f32 / SR as f32).sin())
            .collect()
    }

    fn play(p: &mut Player, pitch: u8, hold: usize, total: usize) -> Vec<f32> {
        let mut y = vec![0.0; total];
        p.note_on(pitch, 1.0);
        for c in y[..hold].chunks_mut(256) {
            p.render(c);
        }
        p.note_off(pitch);
        for c in y[hold..].chunks_mut(256) {
            p.render(c);
        }
        y
    }

    #[test]
    fn the_region_is_never_empty_or_inverted() {
        let s = SamplerSettings { start: 900, end: 100, ..Default::default() };
        assert_eq!(s.region(1000), (100, 900));
        let s = SamplerSettings { start: 2000, ..Default::default() };
        assert_eq!(s.region(1000), (999, 1000));
        assert_eq!(SamplerSettings::default().region(1000), (0, 1000), "0 is the end");
        assert_eq!(SamplerSettings { start: 10, end: 12, ..Default::default() }.region(1000), (10, 26));
    }

    #[test]
    fn hit_parts_run_from_the_start_to_the_end() {
        let cuts = [0, 100, 300, 700];
        let p: Vec<_> = hit_parts(&cuts, 0, 1000, 10).collect();
        assert_eq!(p, vec![(0, 100), (100, 300), (300, 700), (700, 1000)]);
        let p: Vec<_> = hit_parts(&cuts, 150, 500, 10).collect();
        assert_eq!(p, vec![(150, 300), (300, 500)]);
        // a sliver before the first hit is not a pad: pad 1 starts at the hit
        let p: Vec<_> = hit_parts(&[5, 400], 0, 1000, 10).collect();
        assert_eq!(p, vec![(5, 400), (400, 1000)]);
    }

    #[test]
    fn a_pad_past_the_hits_plays_one_again_shifted() {
        let mut x = vec![0.0; 9600];
        x[..4800].copy_from_slice(&sine(300.0, 0.1, 0.5));
        x[4800..].copy_from_slice(&sine(600.0, 0.1, 0.5));
        let s = SamplerSettings { mode: SamplerMode::Hits, ..Default::default() };
        let mut p = Player::new(data(x), vec![0, 4800], s, SR as f32);
        assert_eq!(p.hit_count(), 2);
        let ups = |y: &[f32]| y.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count();
        let a = play(&mut p, DRUM_BASE_NOTE, 10, 4000);
        let c = play(&mut p, DRUM_BASE_NOTE + 2, 10, 4000);
        // pad 3 of two hits: the first, a fifth up
        let ratio = ups(&c[..3000]) as f32 / ups(&a[..3000]) as f32;
        assert!((ratio - 1.5).abs() < 0.05, "{ratio}");
    }
}
