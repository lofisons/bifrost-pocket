//! Muninn: the simplest sampler. Load a sound, pick the part you want,
//! play it: across the keys, as a one-shot, or one hit per key.
//!
//! [`sample`] is the sound and its editing (hits, zero crossings, cutting
//! a part out); this module is the instrument a plugin wrapper runs.
//!
//! Threading: the sound is swapped in under a lock the audio thread only
//! ever *tries*, and an old sound is always freed by the thread that
//! replaced it, never by the audio thread.

pub mod sample;

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use lazy_core::dsp::Smoother;
use lazy_core::plug::{Block, Info, Meter, Note, Param, Piece, State, Values};

pub use sample::{take_name, Cut, Sample};

pub const START: u32 = 0;
pub const END: u32 = 1;
pub const MODE: u32 = 2;
pub const ROOT: u32 = 3;
pub const PITCH: u32 = 4;
pub const FINE: u32 = 5;
pub const ATTACK: u32 = 6;
pub const RELEASE: u32 = 7;
pub const LOOP: u32 = 8;
pub const REVERSE: u32 = 9;
pub const NORMALIZE: u32 = 10;
pub const VOLUME: u32 = 11;

/// Keys: the part plays at the pitch of each key. One shot: any key plays
/// it once, to the end. Hits: each key from [`FIRST_HIT_KEY`] plays one hit.
pub const MODES: &[&str] = &["Keys", "One shot", "Hits"];
pub const KEYS: usize = 0;
pub const ONE_SHOT: usize = 1;
pub const HITS: usize = 2;
/// C1, where drum pads start.
pub const FIRST_HIT_KEY: u8 = 36;

pub static PARAMS: [Param; 12] = [
    Param::amount(START, "Start", 0.0),
    Param::amount(END, "End", 1.0),
    Param::choice(MODE, "Mode", MODES, 0),
    Param::key(ROOT, "Root", 60.0),
    Param::whole(PITCH, "Pitch", "st", -24.0, 24.0, 0.0),
    Param::plain(FINE, "Fine", "ct", 0, -100.0, 100.0, 0.0),
    Param::plain(ATTACK, "Attack", "ms", 0, 0.0, 2000.0, 0.0),
    Param::plain(RELEASE, "Release", "ms", 0, 1.0, 4000.0, 60.0),
    Param::switch(LOOP, "Loop", false),
    Param::switch(REVERSE, "Reverse", false),
    Param::switch(NORMALIZE, "Normalize", false),
    Param::amount(VOLUME, "Volume", 0.8),
];

/// The most of a sound kept inside a saved project (about three minutes of
/// stereo at 48 kHz); a longer one is found again by its path.
const MAX_KEPT: usize = 18_000_000;

struct Slot {
    current: Arc<Sample>,
    /// Sounds replaced while the audio thread may still hold them.
    retired: Vec<Arc<Sample>>,
}

pub struct Shared {
    pub values: Values,
    pub meter: Meter,
    slot: Mutex<Slot>,
    generation: AtomicU64,
    /// Where the newest voice is in the sound, 0..1 (f32 bits; NaN: silent).
    playhead: AtomicU32,
}

impl Default for Shared {
    fn default() -> Self {
        Shared {
            values: Values::new(&PARAMS),
            meter: Meter::default(),
            slot: Mutex::new(Slot {
                current: Arc::new(Sample::default()),
                retired: Vec::new(),
            }),
            generation: AtomicU64::new(0),
            playhead: AtomicU32::new(f32::NAN.to_bits()),
        }
    }
}

impl Shared {
    /// Replace the sound (any thread but the audio thread).
    pub fn set_sample(&self, sample: Sample) {
        let mut slot = self.slot.lock().unwrap_or_else(|e| e.into_inner());
        // whatever nobody else holds any more can go now, on this thread
        slot.retired.retain(|s| Arc::strong_count(s) > 1);
        let old = std::mem::replace(&mut slot.current, Arc::new(sample));
        slot.retired.push(old);
        drop(slot);
        self.generation.fetch_add(1, Ordering::Release);
        self.values.bump();
    }

    pub fn sample(&self) -> Arc<Sample> {
        self.slot
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .current
            .clone()
    }

    pub fn playhead(&self) -> Option<f32> {
        let p = f32::from_bits(self.playhead.load(Ordering::Relaxed));
        (!p.is_nan()).then_some(p)
    }

    /// The part chosen, in frames of `sample`: never empty, never inverted.
    pub fn region(&self, sample: &Sample) -> (usize, usize) {
        region(&self.values, sample)
    }
}

fn region(v: &Values, sample: &Sample) -> (usize, usize) {
    let n = sample.frames();
    let (a, b) = (v.get(START), v.get(END));
    let (a, b) = (a.min(b), a.max(b));
    let lo = ((a * n as f64) as usize).min(n.saturating_sub(1));
    let hi = ((b * n as f64).ceil() as usize).clamp((lo + 16).min(n), n);
    (lo, hi)
}

/// The hits inside a part, as `(start, end)` stretches. A part with no hit
/// in it is one stretch.
pub fn hit_regions(
    sample: &Sample,
    lo: usize,
    hi: usize,
) -> impl Iterator<Item = (usize, usize)> + '_ {
    let inside = move |h: &&usize| **h > lo && **h < hi;
    let starts = std::iter::once(lo).chain(sample.hits.iter().filter(inside).copied());
    let ends = sample
        .hits
        .iter()
        .filter(inside)
        .copied()
        .chain(std::iter::once(hi));
    starts.zip(ends)
}

impl State for Shared {
    fn values(&self) -> &Values {
        &self.values
    }

    fn save(&self) -> Vec<u8> {
        let mut text = String::from("muninn 1\n");
        self.values.save(&mut text);
        let s = self.sample();
        if !s.is_empty() {
            text.push_str(&format!("name {}\n", s.name.replace('\n', " ")));
            if let Some(p) = &s.path {
                text.push_str(&format!("path {}\n", p.display()));
            }
        }
        let channels = if s.is_mono() { 1 } else { 2 };
        let keep = !s.is_empty() && s.frames() * channels <= MAX_KEPT;
        if keep {
            text.push_str(&format!("sound {} {} {}\n", s.rate, channels, s.frames()));
        }
        let mut bytes = text.into_bytes();
        if keep {
            let put = |bytes: &mut Vec<u8>, v: f32| {
                let q = (v.clamp(-1.0, 1.0) * 32767.0).round() as i16;
                bytes.extend_from_slice(&q.to_le_bytes());
            };
            for i in 0..s.frames() {
                put(&mut bytes, s.l[i]);
                if channels == 2 {
                    put(&mut bytes, s.r[i]);
                }
            }
        }
        bytes
    }

    fn load(&self, bytes: &[u8]) -> bool {
        let mut rest = bytes;
        let mut line = || {
            let end = rest.iter().position(|b| *b == b'\n')?;
            let l = std::str::from_utf8(&rest[..end]).ok()?;
            rest = &rest[end + 1..];
            Some(l)
        };
        if line() != Some("muninn 1") {
            return false;
        }
        let (mut name, mut path, mut sound) = (String::new(), None, None);
        while let Some(l) = line() {
            if let Some(n) = l.strip_prefix("name ") {
                name = n.to_string();
            } else if let Some(p) = l.strip_prefix("path ") {
                path = Some(PathBuf::from(p));
            } else if let Some(s) = l.strip_prefix("sound ") {
                let mut it = s.split(' ').map(|x| x.parse::<usize>().ok());
                if let (Some(Some(rate)), Some(Some(ch)), Some(Some(frames))) =
                    (it.next(), it.next(), it.next())
                {
                    sound = Some((rate, ch, frames));
                }
                break; // the samples follow
            } else {
                self.values.load_line(l);
            }
        }
        let data = rest;
        let mut sample = None;
        if let Some((rate, ch, frames)) = sound {
            if !(1..=2).contains(&ch) || data.len() < frames * ch * 2 || rate == 0 {
                return false;
            }
            let get =
                |i: usize| i16::from_le_bytes([data[2 * i], data[2 * i + 1]]) as f32 / 32767.0;
            let l: Vec<f32> = (0..frames).map(|f| get(f * ch)).collect();
            let r: Vec<f32> = if ch == 2 {
                (0..frames).map(|f| get(f * ch + 1)).collect()
            } else {
                l.clone()
            };
            let mut s = Sample::new(&name, rate as u32, l, r);
            s.path = path.clone();
            sample = Some(s);
        } else if let Some(_p) = &path {
            // too long to keep inside the project: look where it was (a
            // native host; in a browser the host gives the bytes again)
            #[cfg(not(target_arch = "wasm32"))]
            {
                sample = Sample::open(_p).ok();
            }
        }
        self.set_sample(sample.unwrap_or_default());
        true
    }

    fn meter(&self) -> Option<&Meter> {
        Some(&self.meter)
    }
}

const VOICES: usize = 16;

#[derive(Clone, Copy, Default)]
struct Voice {
    on: bool,
    key: u8,
    /// A one-shot plays to its end whatever the key does.
    held_to_end: bool,
    releasing: bool,
    looped: bool,
    reverse: bool,
    pos: f64,
    step: f64,
    lo: f64,
    hi: f64,
    level: f32,
    env: f32,
    born: u64,
}

pub struct Muninn {
    sr: f32,
    sample: Arc<Sample>,
    seen: u64,
    voices: [Voice; VOICES],
    clock: u64,
    volume: Smoother,
}

impl Muninn {
    /// Take the new sound, if there is one and the lock is free.
    fn refresh(&mut self, shared: &Shared) {
        let generation = shared.generation.load(Ordering::Acquire);
        if generation == self.seen {
            return;
        }
        if let Ok(slot) = shared.slot.try_lock() {
            // the old one stays alive in `retired`: nothing is freed here
            self.sample = slot.current.clone();
            self.seen = generation;
            for v in &mut self.voices {
                v.on = false;
            }
        }
    }

    fn start(&mut self, shared: &Shared, key: u8, vel: f32) {
        let s = &self.sample;
        if s.is_empty() {
            return;
        }
        let v = &shared.values;
        let (mut lo, mut hi) = region(v, s);
        let mode = v.index(MODE);
        let mut semis = v.get(PITCH) + v.get(FINE) / 100.0;
        match mode {
            KEYS => semis += key as f64 - v.get(ROOT),
            HITS => {
                let Some(index) = key.checked_sub(FIRST_HIT_KEY) else {
                    return;
                };
                let Some(hit) = hit_regions(s, lo, hi).nth(index as usize) else {
                    return;
                };
                (lo, hi) = hit;
            }
            _ => {}
        }
        let reverse = v.on(REVERSE);
        // the same key again: let the old one fade under the new
        for old in self.voices.iter_mut().filter(|o| o.on && o.key == key) {
            old.releasing = true;
            old.held_to_end = false;
        }
        let slot = self
            .voices
            .iter()
            .position(|o| !o.on)
            .or_else(|| {
                (0..VOICES).min_by_key(|&i| (!self.voices[i].releasing, self.voices[i].born))
            })
            .unwrap_or(0);
        self.clock += 1;
        self.voices[slot] = Voice {
            on: true,
            key,
            held_to_end: mode != KEYS,
            releasing: false,
            looped: mode == KEYS && v.on(LOOP),
            reverse,
            pos: if reverse { hi as f64 - 1.0 } else { lo as f64 },
            step: (semis / 12.0).exp2() * s.rate as f64 / self.sr as f64,
            lo: lo as f64,
            hi: hi as f64,
            level: vel.clamp(0.0, 1.0).sqrt(),
            env: 0.0,
            born: self.clock,
        };
    }
}

impl Piece for Muninn {
    type Shared = Shared;
    const INFO: Info = Info {
        name: "Muninn",
        cid: [0x4D756E69, 0x6E6E_5361, 0x6D70_6C65, 0x724C4601],
        instrument: true,
        categories: "Instrument|Sampler",
    };

    fn params() -> &'static [Param] {
        &PARAMS
    }

    fn new(sample_rate: f32, _max_block: usize, shared: &Shared) -> Muninn {
        Muninn {
            sr: sample_rate,
            sample: shared.sample(),
            seen: shared.generation.load(Ordering::Acquire),
            voices: [Voice::default(); VOICES],
            clock: 0,
            volume: Smoother::new(shared.values.getf(VOLUME), 0.02, sample_rate),
        }
    }

    fn reset(&mut self) {
        for v in &mut self.voices {
            v.on = false;
        }
    }

    fn tail(sample_rate: f32) -> u32 {
        (sample_rate * 4.0) as u32
    }

    fn note(&mut self, shared: &Shared, note: Note) {
        self.refresh(shared);
        match note {
            Note::On { key, vel } => self.start(shared, key, vel),
            Note::Off { key } => {
                for v in &mut self.voices {
                    if v.on && v.key == key && !v.held_to_end {
                        v.releasing = true;
                    }
                }
            }
        }
    }

    fn process(&mut self, shared: &Shared, block: &mut Block) {
        self.refresh(shared);
        block.out_l.fill(0.0);
        block.out_r.fill(0.0);
        let v = &shared.values;
        let s = &*self.sample;
        // at least a millisecond in, two at the end: no clicks
        let attack = 1.0 / ((v.getf(ATTACK) * 0.001).max(0.001) * self.sr);
        let release = 1.0 / ((v.getf(RELEASE) * 0.001).max(0.001) * self.sr);
        let tail = (0.002 * s.rate as f64).max(1.0);
        let boost = if v.on(NORMALIZE) && s.peak > 1e-4 {
            0.98 / s.peak
        } else {
            1.0
        };
        let frames = block.out_l.len();
        let mut newest: Option<(u64, f64)> = None;
        for voice in self.voices.iter_mut().filter(|o| o.on) {
            let len = voice.hi - voice.lo;
            let cross = (0.008 * s.rate as f64).min(len / 4.0).max(1.0);
            for i in 0..frames {
                // how far the end of the part is, the way this voice runs
                let left = if voice.reverse {
                    voice.pos - voice.lo
                } else {
                    voice.hi - 1.0 - voice.pos
                };
                let (mut l, mut r) = (sample::read(&s.l, voice.pos), sample::read(&s.r, voice.pos));
                let mut gain = voice.level * voice.env;
                if voice.looped {
                    if left < cross {
                        // blend into what comes just before the loop point
                        let t = (1.0 - left / cross) as f32;
                        let other = if voice.reverse {
                            voice.pos + len
                        } else {
                            voice.pos - len
                        };
                        l += (sample::read(&s.l, other) - l) * t;
                        r += (sample::read(&s.r, other) - r) * t;
                    }
                } else {
                    gain *= (left / tail).clamp(0.0, 1.0) as f32;
                }
                block.out_l[i] += l * gain;
                block.out_r[i] += r * gain;

                if voice.releasing {
                    voice.env -= release;
                    if voice.env <= 0.0 {
                        voice.on = false;
                        break;
                    }
                } else {
                    voice.env = (voice.env + attack).min(1.0);
                }
                voice.pos += if voice.reverse {
                    -voice.step
                } else {
                    voice.step
                };
                let out = if voice.reverse {
                    voice.pos < voice.lo
                } else {
                    voice.pos > voice.hi - 1.0
                };
                if out {
                    if voice.looped {
                        voice.pos += if voice.reverse { len } else { -len };
                    } else {
                        voice.on = false;
                        break;
                    }
                }
            }
            if voice.on && newest.map_or(true, |(born, _)| voice.born > born) {
                newest = Some((voice.born, voice.pos));
            }
        }
        let volume_to = v.getf(VOLUME);
        for i in 0..frames {
            let vol = self.volume.next(volume_to);
            let g = vol * vol * 1.5625 * boost;
            block.out_l[i] *= g;
            block.out_r[i] *= g;
        }
        let head = match newest {
            Some((_, pos)) if !s.is_empty() => (pos / s.frames() as f64) as f32,
            _ => f32::NAN,
        };
        shared.playhead.store(head.to_bits(), Ordering::Relaxed);
        shared.meter.feed(block.out_l, block.out_r);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lazy_core::plug::render;

    const SR: f32 = 48000.0;

    fn tone(freq: f32, seconds: f32) -> Sample {
        let x: Vec<f32> = (0..(SR * seconds) as usize)
            .map(|i| 0.5 * (std::f32::consts::TAU * freq * i as f32 / SR).sin())
            .collect();
        Sample::new("tone", SR as u32, x.clone(), x)
    }

    fn freq_of(x: &[f32]) -> f32 {
        let ups = x.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count();
        ups as f32 * SR / x.len() as f32
    }

    fn play(shared: &Shared, key: u8, hold: usize, frames: usize) -> Vec<f32> {
        let mut m = Muninn::new(SR, 512, shared);
        let (mut l, mut r) = (vec![0.0; frames], vec![0.0; frames]);
        m.note(shared, Note::On { key, vel: 1.0 });
        let hold = hold.min(frames);
        render(&mut m, shared, None, &mut l[..hold], &mut r[..hold], 256);
        m.note(shared, Note::Off { key });
        render(&mut m, shared, None, &mut l[hold..], &mut r[hold..], 256);
        l
    }

    #[test]
    fn keys_play_the_sound_at_their_pitch() {
        let shared = Shared::default();
        shared.set_sample(tone(440.0, 1.0));
        let y = play(&shared, 60, 12000, 12000);
        assert!((freq_of(&y[1000..]) - 440.0).abs() < 6.0);
        let y = play(&shared, 72, 12000, 12000);
        assert!((freq_of(&y[1000..]) - 880.0).abs() < 8.0);
        shared.values.set(PITCH, -12.0);
        let y = play(&shared, 60, 12000, 12000);
        assert!((freq_of(&y[1000..]) - 220.0).abs() < 6.0);
    }

    #[test]
    fn release_fades_and_a_one_shot_plays_to_its_end() {
        let shared = Shared::default();
        shared.set_sample(tone(440.0, 1.0));
        shared.values.set(RELEASE, 10.0);
        let y = play(&shared, 60, 4800, 24000);
        assert!(y[4000].abs() + y[4001].abs() + y[4010].abs() > 0.05);
        assert!(y[4800 + 960..].iter().all(|v| v.abs() < 1e-4));

        shared.values.set(MODE, ONE_SHOT as f64);
        let y = play(&shared, 30, 4800, 60000);
        // still going long after the key went up, at the sound's own pitch
        assert!((freq_of(&y[20000..40000]) - 440.0).abs() < 6.0);
        // and silent once the sound is over
        assert!(y[48100..].iter().all(|v| v.abs() < 1e-4));
    }

    #[test]
    fn a_loop_goes_round_without_a_click() {
        let shared = Shared::default();
        shared.set_sample(tone(300.0, 1.0));
        shared.values.set(LOOP, 1.0);
        shared.values.set(START, 0.2);
        // not a whole number of cycles: the join would click without care
        shared.values.set(END, 0.2567);
        let y = play(&shared, 60, 48000, 48000);
        assert!(y[40000..].iter().any(|v| v.abs() > 0.2), "still sounding");
        let jump = y[2000..]
            .windows(2)
            .map(|w| (w[1] - w[0]).abs())
            .fold(0.0f32, f32::max);
        // a clean 300 Hz sine at this level steps by 0.03 a sample at most
        assert!(jump < 0.08, "a jump of {jump}");
    }

    #[test]
    fn each_key_plays_one_hit() {
        let n = SR as usize;
        let mut x = vec![0.0f32; n];
        for (k, freq) in [(0.1, 200.0), (0.5, 1000.0)] {
            let at = (k * SR) as usize;
            for i in 0..9600 {
                let t = i as f32 / SR;
                x[at + i] = 0.8 * (-t * 14.0).exp() * (std::f32::consts::TAU * freq * t).sin();
            }
        }
        let shared = Shared::default();
        shared.set_sample(Sample::new("two", SR as u32, x.clone(), x));
        shared.values.set(MODE, HITS as f64);
        let sample = shared.sample();
        // the silence before the first hit, then the two hits
        let parts: Vec<_> = hit_regions(&sample, 0, n).collect();
        assert_eq!(parts.len(), 3, "{parts:?}");
        let low = play(&shared, FIRST_HIT_KEY + 1, 100, 9600);
        let high = play(&shared, FIRST_HIT_KEY + 2, 100, 9600);
        assert!((freq_of(&low[..4800]) - 200.0).abs() < 30.0);
        assert!((freq_of(&high[..4800]) - 1000.0).abs() < 60.0);
        // no such hit: nothing
        assert!(play(&shared, FIRST_HIT_KEY + 9, 100, 2000)
            .iter()
            .all(|v| *v == 0.0));
    }

    #[test]
    fn reverse_and_normalize() {
        let n = 9600;
        let ramp: Vec<f32> = (0..n).map(|i| 0.25 * i as f32 / n as f32).collect();
        let shared = Shared::default();
        shared.set_sample(Sample::new("ramp", SR as u32, ramp.clone(), ramp));
        shared.values.set(MODE, ONE_SHOT as f64);
        shared.values.set(REVERSE, 1.0);
        let y = play(&shared, 60, n, n);
        assert!(y[200] > y[n - 200] * 4.0, "starts at the loud end");
        let quiet = y[200];
        shared.values.set(NORMALIZE, 1.0);
        let y = play(&shared, 60, n, n);
        assert!(y[200] > quiet * 3.0);
    }

    #[test]
    fn a_project_keeps_the_sound() {
        let a = Shared::default();
        let mut s = tone(440.0, 0.25);
        s.r.iter_mut().for_each(|v| *v *= 0.5);
        a.set_sample(Sample::new("left heavy", 44100, s.l.clone(), s.r.clone()));
        a.values.set(START, 0.25);
        a.values.set(MODE, HITS as f64);
        let bytes = a.save();
        let b = Shared::default();
        assert!(b.load(&bytes));
        assert_eq!(b.values.get(START), 0.25);
        assert_eq!(b.values.index(MODE), HITS);
        let got = b.sample();
        assert_eq!((got.name.as_str(), got.rate), ("left heavy", 44100));
        assert_eq!(got.frames(), s.frames());
        assert!(got.l.iter().zip(&s.l).all(|(x, y)| (x - y).abs() < 1e-4));
        assert!(got.r.iter().zip(&s.r).all(|(x, y)| (x - y).abs() < 1e-4));
        // a state cut short is refused, not half loaded
        assert!(!Shared::default().load(&bytes[..bytes.len() - 10]));
        assert!(!Shared::default().load(b"loki 1\n"));
        // nothing loaded: nothing kept
        let empty = Shared::default();
        let c = Shared::default();
        c.set_sample(tone(100.0, 0.1));
        assert!(c.load(&empty.save()));
        assert!(c.sample().is_empty());
    }

    #[test]
    fn swapping_the_sound_while_playing_is_safe() {
        let shared = Shared::default();
        shared.set_sample(tone(440.0, 1.0));
        let mut m = Muninn::new(SR, 512, &shared);
        m.note(&shared, Note::On { key: 60, vel: 1.0 });
        let (mut l, mut r) = (vec![0.0; 512], vec![0.0; 512]);
        render(&mut m, &shared, None, &mut l, &mut r, 256);
        shared.set_sample(tone(100.0, 0.01));
        render(&mut m, &shared, None, &mut l, &mut r, 256);
        assert!(l.iter().all(|v| *v == 0.0), "the old voices stop");
        shared.set_sample(Sample::default());
        m.note(&shared, Note::On { key: 60, vel: 1.0 });
        render(&mut m, &shared, None, &mut l, &mut r, 256);
        assert!(l.iter().all(|v| *v == 0.0));
    }
}
