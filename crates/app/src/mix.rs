//! *mix it*: one key that makes the song sound balanced for a genre.
//!
//! 1. Each track is bounced alone, without the mix's own processing (no mix
//!    chain, no sends, no pan, no pump, no master): `Bounce` keeps each
//!    track's sound as it leaves its effects.
//! 2. Its part in the mix comes from its sound, its name, or how it sounds
//!    (`measure::role_of`); the mixing engine's `auto_mix` gives each track a
//!    chain, a level and a place, and the room, the echo and the master the
//!    genre likes.
//! 3. That is translated onto Bifrost Pocket's own values (`Plan`): a track's volume,
//!    pan, room and echo sends and its **mix chain** effect; the room's size,
//!    the shared echo, the pump and the lo-fi on the master; a mix chain on
//!    the master before the lo-fi and the limiter.
//! 4. The song is bounced again with those values and the master's mix chain
//!    is fitted on Bifrost Pocket's own master (lo-fi, volume, limiter) until the
//!    song lands on the genre's loudness, under the ceiling. Beside it, the
//!    song with every mix chain held off is bounced too, and the gain that
//!    makes it as loud as the mix through the same master is kept for
//!    *compare* (`Plan::bypass_gain_db`, the project's `mix_compare_db`).
//!
//! Each bounce renders only the pieces it keeps (about half a minute of the
//! song in pieces of five seconds, each from a bar line a second or more
//! before it, so voices, tails and compressors have settled): `Keep::only`.
//!
//! `apply` writes a plan with its marks: each value written is remembered
//! beside it, and a value the person moved since (no longer equal to its
//! mark) is left alone; a locked strip is skipped. It runs off the audio
//! path: in a render worker on the web, a step at a time (`Mixing::step`), so
//! the key can say how far it is.

use std::collections::HashMap;
use std::sync::Arc;

use freya_engine::analysis::{analyze, Stats};
use freya_engine::auto::auto_mix_tracks;
use freya_engine::model::{Audio, Genre, Role, Session, Track as FreyaTrack};
use freya_engine::presets;
use lazy_core::plug::Transport;
use pocket_engine::effects::{Effect, EffectChain, EffectKind, MAX_EFFECTS};
use pocket_engine::export::{sample_ranges, Bounce, Keep};
use pocket_engine::fx::MasterBus;
use pocket_engine::instruments::SampleData;
use pocket_engine::loudness::LiveLoudness;
use pocket_engine::mix_chain as mc;
use pocket_engine::model::{MacroParam, Marks, Project, SampleId};
use serde::{Deserialize, Serialize};

use crate::measure::{role_of, CEILING_DB};

/// What the mix writes on one track.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TrackPlan {
    /// The track, by its id (it may have moved while the song was bounced).
    pub id: u32,
    /// Its part in the mix, as the mixing engine names it (`drums`, `bass`…).
    pub role: String,
    pub volume: f32,
    pub pan: f32,
    pub room: f32,
    pub echo: f32,
    /// The mix chain's values (`mix_chain::PARAMS`).
    pub chain: Vec<f32>,
}

/// What the mix writes on the master, the room and the shared echo.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MasterPlan {
    pub volume: f32,
    /// The room's size.
    pub space: f32,
    pub pump: f32,
    pub echo_time: f32,
    pub echo_sync: f32,
    pub echo_feedback: f32,
    pub echo_tone: f32,
    pub echo_wobble: f32,
    pub echo_drive: f32,
    pub tape: f32,
    pub warmth: f32,
    pub vinyl: f32,
    pub width: f32,
    /// The master's mix chain, before its lo-fi and limiter.
    pub chain: Vec<f32>,
}

/// A mix, ready to write.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Plan {
    /// The genre's id (`lofi`, `trap`…).
    pub genre: String,
    pub tracks: Vec<TrackPlan>,
    pub master: MasterPlan,
    /// How loud the song came out, and its true peak, as bounced with the mix.
    pub lufs: f32,
    pub true_peak: f32,
    pub target_lufs: f32,
    /// The gain that makes the song without its mix chains as loud as the
    /// mix, before the master's lo-fi and limiter (for *compare*), measured
    /// through Bifrost Pocket's own master.
    pub bypass_gain_db: f32,
}

/// The genre in words, as the step of undo says it: "mix (lo-fi)".
pub fn genre_words(g: Genre) -> &'static str {
    match g {
        Genre::Lofi => "lo-fi",
        Genre::Acoustic => "acoustic",
        Genre::Metalcore => "metalcore",
        Genre::Pop => "pop",
        Genre::Trap => "trap",
        Genre::PostPunk => "post-punk",
        Genre::Punk => "punk",
        Genre::PostHardcore => "post-hardcore",
        Genre::HardRock => "hard rock",
    }
}

/// The step of undo a mix makes: "mix (lo-fi)".
pub fn step_name(genre: &str) -> String {
    format!("mix ({})", Genre::from_id(genre).map(genre_words).unwrap_or(genre))
}

// ---------------------------------------------------------------- the translation table

/// The room: the mixing engine's decay (seconds, 0.8 to 2.2 in its genres)
/// onto the room's size (the plate's decay from 0.55 to 0.95).
pub fn room_size(decay: f32) -> f32 {
    ((decay - 0.6) / 1.8).clamp(0.0, 1.0)
}

/// A track's room send: the mixing engine sends a share of the track (0 to
/// 0.35); Bifrost Pocket's room knob sends its square, times 1.6.
pub fn room_send(reverb: f32) -> f32 {
    (reverb.max(0.0) / 1.6).sqrt().clamp(0.0, 1.0)
}

/// A track's echo send: Bifrost Pocket's echo knob sends 0.9 of the track at full.
pub fn echo_send(echo: f32) -> f32 {
    (echo.max(0.0) / 0.9).clamp(0.0, 1.0)
}

/// The echo's time: the note value nearest to the mixing engine's time at
/// the song's tempo (within 15 %), or the time itself, free. Answers the
/// time in ms and the sync (an index of the tape echo's `SYNCS`, 0 free).
pub fn echo_time(ms: f32, bpm: f32) -> (f32, u8) {
    const BEATS: [f32; 8] = [0.0, 2.0, 1.5, 1.0, 0.75, 0.5, 1.0 / 3.0, 0.25];
    let beat = 60_000.0 / bpm.max(1.0);
    let best = (1..BEATS.len()).map(|i| (i, (BEATS[i] * beat - ms).abs() / ms.max(1.0))).min_by(|a, b| a.1.total_cmp(&b.1));
    match best {
        Some((i, miss)) if miss <= 0.15 => ((BEATS[i] * beat).clamp(30.0, 2000.0), i as u8),
        _ => (ms.clamp(30.0, 2000.0), 0),
    }
}

/// The pump: how far the tracks that make room for the kick step back
/// (the mixing engine's `duck`, at most 0.85 of the level in Bifrost Pocket's pump).
pub fn pump(ducks: &[f32]) -> f32 {
    if ducks.is_empty() {
        return 0.0;
    }
    (ducks.iter().sum::<f32>() / ducks.len() as f32 / 0.85).clamp(0.0, 1.0)
}

/// The master's lo-fi from the mixing engine's master: its `lofi` (wow, dust
/// and a dull top) is the tape's wobble, the vinyl and some warmth; its
/// `tape` (saturation) is warmth; its width (1 as it is) is the lo-fi's
/// width (0.5 as it is). Answers tape, warmth, vinyl, width.
pub fn lofi(tape: f32, lofi: f32, width: f32) -> (f32, f32, f32, f32) {
    let u = |v: f32| v.clamp(0.0, 1.0);
    (u(lofi * 0.8), u(tape * 0.8 + lofi * 0.3), u(lofi * 0.5), u(width / 2.0))
}

/// The shared echo's wobble and drive: a little wobble, more for a dusty
/// genre; drive from the master's tape.
pub fn echo_colour(tape: f32, lofi: f32) -> (f32, f32) {
    ((0.1 + lofi * 0.6).clamp(0.0, 1.0), (tape * 0.5).clamp(0.0, 1.0))
}

/// A volume knob's gain in dB (its square, times 1.4: `fx.rs`).
fn volume_db(v: f32) -> f32 {
    20.0 * (v * v * 1.4).max(1e-9).log10()
}

fn volume_at(db: f32) -> f32 {
    (10f32.powf(db / 20.0) / 1.4).sqrt()
}

const VOLUME: usize = 6;
const ROOM: usize = 4;
const ECHO: usize = 5;
/// The master's volume the mix fits the song at (the knob's own default).
const MASTER_VOLUME: f32 = 0.8;

// ---------------------------------------------------------------- writing a plan

fn same(a: f32, b: f32) -> bool {
    (a - b).abs() <= 1e-4 * b.abs().max(1.0)
}

/// Write `value` over `at` unless the person moved it since the mix last
/// wrote it; remember what was written. True when written.
fn put(at: &mut f32, key: &str, value: f32, marks: &mut Marks) -> bool {
    let ours = marks.get(key).is_none_or(|m| same(*at, *m));
    if ours {
        *at = value;
        marks.insert(key.to_string(), value);
    }
    ours
}

/// The mix chain on a list of effects (first), with its values written as
/// marked; `trim_shift` is added to its trim when the trim is written.
fn put_chain(effects: &mut Vec<Effect>, values: &[f32], marks: &mut Marks, prefix: &str) {
    let have = effects.iter().position(|e| e.kind == EffectKind::MixChain);
    let at = match have {
        Some(i) => i,
        None => {
            if effects.len() >= MAX_EFFECTS {
                return;
            }
            // a chain the person took away comes back whole
            marks.retain(|k, _| !k.starts_with(prefix));
            effects.insert(0, Effect::new(EffectKind::MixChain));
            0
        }
    };
    let e = &mut effects[at];
    for (i, v) in values.iter().enumerate().take(mc::PARAMS.len()) {
        let p = &mc::PARAMS[i];
        let v = (*v as f64).clamp(p.min, p.max) as f32;
        put(&mut e.values[i], &format!("{prefix}{i}"), v, marks);
    }
}

/// Write a plan on a project: every value as marked, a locked strip left
/// alone, the genre kept. Answers how many tracks were mixed.
pub fn apply(project: &mut Project, plan: &Plan) -> usize {
    project.mix_genre = Some(plan.genre.clone());
    project.mix_compare_db = Some(plan.bypass_gain_db);
    let mut mixed = 0;
    for tp in &plan.tracks {
        let Some(t) = project.tracks.iter_mut().find(|t| t.id == tp.id) else { continue };
        if t.mix_lock {
            continue;
        }
        mixed += 1;
        let marks = &mut t.mix_marks;
        let mut chain = tp.chain.clone();
        // a fader the person moved stays where they put it, and stays as far
        // from the mix as they moved it: the chain's trim makes up for the
        // volume the mix would have written
        let mut vol = t.macros.0[VOLUME];
        if !put(&mut vol, "volume", tp.volume, marks) {
            if let Some(mark) = marks.get("volume").copied() {
                chain[mc::TRIM as usize] += volume_db(tp.volume) - volume_db(mark);
            }
        }
        t.macros.set(MacroParam::Volume, vol);
        put(&mut t.pan, "pan", tp.pan.clamp(-1.0, 1.0), marks);
        let mut room = t.macros.0[ROOM];
        put(&mut room, "room", tp.room, marks);
        t.macros.set(MacroParam::Reverb, room);
        let mut echo = t.macros.0[ECHO];
        put(&mut echo, "echo", tp.echo, marks);
        t.macros.set(MacroParam::Delay, echo);
        put_chain(&mut t.effects, &chain, marks, "chain.");
    }
    let m = &plan.master;
    let marks = &mut project.mix_marks;
    let master = &mut project.master;
    let mut chain = m.chain.clone();
    if !put(&mut master.volume, "master.volume", m.volume, marks) {
        if let Some(mark) = marks.get("master.volume").copied() {
            let g = |v: f32| 20.0 * (v * v * 1.5).max(1e-9).log10();
            chain[mc::TRIM as usize] += g(m.volume) - g(mark);
        }
    }
    put(&mut master.space, "room.size", m.space, marks);
    put(&mut master.pump, "pump", m.pump, marks);
    put(&mut master.echo.time, "echo.time", m.echo_time, marks);
    let mut sync = master.echo.sync as f32;
    put(&mut sync, "echo.sync", m.echo_sync, marks);
    master.echo.sync = sync.round().clamp(0.0, 7.0) as u8;
    put(&mut master.echo.feedback, "echo.feedback", m.echo_feedback, marks);
    put(&mut master.echo.tone, "echo.tone", m.echo_tone, marks);
    put(&mut master.echo.wobble, "echo.wobble", m.echo_wobble, marks);
    put(&mut master.echo.drive, "echo.drive", m.echo_drive, marks);
    put(&mut master.tape, "lofi.tape", m.tape, marks);
    put(&mut master.warmth, "lofi.warmth", m.warmth, marks);
    put(&mut master.vinyl, "lofi.vinyl", m.vinyl, marks);
    put(&mut master.width, "lofi.width", m.width, marks);
    put_chain(&mut project.master_effects, &chain, marks, "master.chain.");
    mixed
}

// ---------------------------------------------------------------- making a plan

/// The song as the first bounce plays it: each track without its mix chain
/// and its sends, the master without its effects and pump.
fn dry(project: &Project) -> Project {
    let mut p = project.clone();
    for t in &mut p.tracks {
        t.effects.retain(|e| e.kind != EffectKind::MixChain);
        t.macros.0[ROOM] = 0.0;
        t.macros.0[ECHO] = 0.0;
    }
    p.master_effects.clear();
    p.master.pump = 0.0;
    p
}

/// What the mixing engine says, translated: the plan before the master's
/// loudness is fitted.
fn plan_from(project: &Project, genre: Genre, stems: &[Vec<f32>], sr: f32) -> Plan {
    let n = project.tracks.len();
    let stats: Vec<Stats> = stems.iter().map(|s| analyze(s, 2, sr)).collect();
    let audio: Vec<Arc<Audio>> = stems.iter().map(|s| Arc::new(Audio::new(s.clone(), 2))).collect();
    let roles: Vec<Role> = (0..n).map(|i| role_of(project, i, Some(&stats[i]))).collect();
    let mut session = Session { genre, ..Session::default() };
    session.tracks = (0..n)
        .map(|i| {
            let t = &project.tracks[i];
            FreyaTrack { name: t.name.to_lowercase(), role: roles[i], mute: t.mute, locked: t.mix_lock, ..FreyaTrack::default() }
        })
        .collect();
    // the master is fitted on Bifrost Pocket's own (`fit`), not on the mixing engine's
    auto_mix_tracks(&mut session, &audio, &stats, sr);
    let mut tracks = Vec::new();
    let mut ducks = Vec::new();
    for i in 0..n {
        let t = &project.tracks[i];
        let f = &session.tracks[i];
        if t.mix_lock || stats[i].lufs < -70.0 {
            continue;
        }
        // the volume before the chain moves by the mix's level; the chain's
        // trim brings the rest, and its compressor follows the volume
        let before = volume_db(t.macros.0[VOLUME]);
        let volume = volume_at(before + f.gain_db).clamp(0.05, 1.0);
        let mut chain = f.chain.clone();
        chain.comp.thresh_db += f.gain_db;
        let trim = f.trim_db + f.gain_db - (volume_db(volume) - before);
        if !crate::measure::is_kit(project, i) {
            ducks.push(f.chain.duck);
        }
        tracks.push(TrackPlan {
            id: t.id,
            role: roles[i].id().to_string(),
            volume,
            pan: f.pan,
            room: room_send(f.chain.reverb),
            echo: echo_send(f.chain.echo),
            chain: mc::values_of(trim, &chain).to_vec(),
        });
    }
    let space = presets::space(genre);
    let fm = presets::master(genre);
    let (echo_time, echo_sync) = echo_time(space.echo_ms, project.bpm);
    let (wobble, drive) = echo_colour(fm.tape, fm.lofi);
    let (tape, warmth, vinyl, width) = lofi(fm.tape, fm.lofi, fm.width);
    let mut master_chain = freya_engine::model::Chain { eq: fm.eq, comp: session.master.comp, ..Default::default() };
    master_chain.comp.makeup_db = 0.0;
    let master = MasterPlan {
        volume: MASTER_VOLUME,
        space: room_size(space.decay),
        pump: pump(&ducks),
        echo_time,
        echo_sync: echo_sync as f32,
        echo_feedback: space.echo_feedback.clamp(0.0, 1.0),
        echo_tone: space.echo_tone.clamp(0.0, 1.0),
        echo_wobble: wobble,
        echo_drive: drive,
        tape,
        warmth,
        vinyl,
        width,
        chain: mc::values_of(session.master.gain_db, &master_chain).to_vec(),
    };
    Plan { genre: genre.id().to_string(), tracks, master, lufs: 0.0, true_peak: 0.0, target_lufs: fm.target_lufs, bypass_gain_db: 0.0 }
}

/// The song's loudness and true peak through the master as `project` has
/// it: `pre` is the mix before the master's effects, `input_db` a gain
/// before them (compare's), and the master's mix chain (at `chain_at`) has
/// its trim at `gain` and its threshold at `thresh`.
fn through_master(project: &Project, pre: &[f32], sr: f32, input_db: f32, chain_at: Option<usize>, gain: f32, thresh: f32) -> (f32, f32) {
    let mut effects = project.master_effects.clone();
    if let Some(i) = chain_at {
        effects[i].values[mc::TRIM as usize] = gain.clamp(-40.0, 40.0);
        effects[i].values[mc::THRESHOLD as usize] = thresh;
    }
    let chunk = pocket_engine::engine::CHUNK;
    let mut fx = EffectChain::new(&effects, sr, chunk, project.bpm);
    let mut bus = MasterBus::new(sr);
    bus.set(project.master);
    let mut loud = LiveLoudness::new(sr);
    let transport = Transport { playing: true, bpm: project.bpm as f64 };
    let input = 10f32.powf(input_db / 20.0);
    let (mut l, mut r) = ([0.0f32; 64], [0.0f32; 64]);
    for block in pre.chunks(chunk * 2) {
        let n = block.len() / 2;
        for i in 0..n {
            l[i] = block[i * 2] * input;
            r[i] = block[i * 2 + 1] * input;
        }
        fx.process(&mut l[..n], &mut r[..n], transport);
        bus.colour(&mut l[..n], &mut r[..n]);
        for i in 0..n {
            let (a, b) = bus.end(l[i], r[i]);
            loud.push(a, b);
        }
    }
    (loud.integrated(), loud.true_peak_db())
}

/// The loudness of `pre`, as it is.
fn loudness_of(pre: &[f32], sr: f32) -> f32 {
    let mut loud = LiveLoudness::new(sr);
    for f in pre.chunks_exact(2) {
        loud.push(f[0], f[1]);
    }
    loud.integrated()
}

/// Find the gain that brings `measure(gain)` to `target` (within 0.1 LU):
/// from `guess`, then along the line through the last two tries (the
/// limiter gives back less than it is pushed). Answers the gain and what it
/// measured.
fn aim(target: f32, guess: f32, lo: f32, hi: f32, mut measure: impl FnMut(f32) -> (f32, f32)) -> (f32, (f32, f32)) {
    let mut gain = guess.clamp(lo, hi);
    let mut got = measure(gain);
    let mut last: Option<(f32, f32)> = None;
    for _ in 0..7 {
        let miss = target - got.0;
        if miss.abs() < 0.1 {
            break;
        }
        // how much louder a dB more makes it: 1 until two tries say otherwise
        let slope = match last {
            Some((g, l)) if (gain - g).abs() > 0.01 => ((got.0 - l) / (gain - g)).clamp(0.2, 1.5),
            _ => 1.0,
        };
        let next = (gain + miss / slope).clamp(lo, hi);
        if (next - gain).abs() < 0.005 {
            break;
        }
        last = Some((gain, got.0));
        gain = next;
        got = measure(gain);
    }
    (gain, got)
}

/// Fit the master's mix chain so that the song reaches the genre's loudness
/// through Bifrost Pocket's own master; `pre` is the mix before the master's
/// effects. Then compare's gain: what makes `bare` (the song with every mix
/// chain held off, before the master's effects) as loud as the mix through
/// the same master without its mix chain.
fn fit(project: &Project, plan: &mut Plan, pre: &[f32], bare: &[f32], sr: f32) {
    let mut p = project.clone();
    // fitted at the volume the mix writes: a master volume the person moved stays as far from it
    p.master.volume = plan.master.volume;
    let at = p.master_effects.iter().position(|e| e.kind == EffectKind::MixChain);
    let pre_lufs = loudness_of(pre, sr);
    let round = |v: f32| (v * 10.0).round() / 10.0;
    let mix = if pre_lufs < -70.0 || at.is_none() {
        through_master(&p, pre, sr, 0.0, None, 0.0, 0.0)
    } else {
        let comp = plan.master.chain[mc::RATIO as usize] > 1.0;
        let thresh_at = |gain: f32| if comp { round((pre_lufs + gain - 2.0).min(0.0)) } else { 0.0 };
        let (gain, got) = aim(plan.target_lufs, plan.target_lufs - pre_lufs, -30.0, 36.0, |g| through_master(&p, pre, sr, 0.0, at, g, thresh_at(g)));
        plan.master.chain[mc::TRIM as usize] = (gain * 100.0).round() / 100.0;
        plan.master.chain[mc::THRESHOLD as usize] = thresh_at(gain);
        got
    };
    plan.lufs = round(mix.0);
    plan.true_peak = round(mix.1);
    // compare: the master's mix chain held off too
    let bare_lufs = loudness_of(bare, sr);
    plan.bypass_gain_db = if bare_lufs < -70.0 || mix.0 < -70.0 {
        0.0
    } else {
        for e in p.master_effects.iter_mut().filter(|e| e.kind == EffectKind::MixChain) {
            e.on = false;
        }
        let (gain, _) = aim(mix.0, mix.0 - bare_lufs, -30.0, 36.0, |g| through_master(&p, bare, sr, g, None, 0.0, 0.0));
        (gain * 100.0).round() / 100.0
    };
}

/// The song as compare plays it: every mix chain held off.
fn held_off(project: &Project) -> Project {
    let mut p = project.clone();
    for e in p.tracks.iter_mut().flat_map(|t| t.effects.iter_mut()).chain(p.master_effects.iter_mut()) {
        if e.kind == EffectKind::MixChain {
            e.on = false;
        }
    }
    p
}

enum Stage {
    /// Each track bounced alone (in one pass: the tracks' own taps).
    Tracks(Box<Bounce>),
    /// The song bounced again with the plan written, to fit the master, and
    /// beside it as compare plays it.
    Song(Box<Bounce>, Box<Bounce>, Box<Plan>),
    Done(Box<Plan>),
}

/// A mix in progress, done a step at a time (`step`) so that whoever runs it
/// can say how far it is and stay responsive.
pub struct Mixing {
    project: Project,
    samples: HashMap<SampleId, Arc<SampleData>>,
    sr: u32,
    genre: Genre,
    ranges: Vec<(usize, usize)>,
    stage: Stage,
}

/// How much of the work the first bounce is, the second (two songs) the rest.
const FIRST: f32 = 0.4;

impl Mixing {
    pub fn new(project: &Project, samples: &HashMap<SampleId, Arc<SampleData>>, sr: u32, genre: Genre) -> Result<Mixing, String> {
        if project.tracks.is_empty() || project.song_ticks() <= 0.0 {
            return Err("nothing to mix → put loops on the song first".into());
        }
        let ranges = sample_ranges(pocket_engine::export::song_frames(project, sr, 0.5), sr as f32);
        let first = Bounce::new(&dry(project), samples, sr, None, 0.5, Some(Keep { tracks: true, ranges: ranges.clone(), only: true }));
        Ok(Mixing { project: project.clone(), samples: samples.clone(), sr, genre, ranges, stage: Stage::Tracks(Box::new(first)) })
    }

    /// Do about `seconds` of bouncing (or the reckoning between); answers how
    /// far the whole mix is, 0 to 1 (1: `plan` is ready).
    pub fn step(&mut self, seconds: f32) -> f32 {
        let frames = (seconds * self.sr as f32) as usize;
        let sr = self.sr as f32;
        match &mut self.stage {
            Stage::Tracks(b) => {
                if b.step(frames) {
                    let stems = b.kept().tracks;
                    let plan = plan_from(&self.project, self.genre, &stems, sr);
                    let mut song = self.project.clone();
                    apply(&mut song, &plan);
                    let keep = Keep { tracks: false, ranges: self.ranges.clone(), only: true };
                    let second = Bounce::new(&song, &self.samples, self.sr, None, 0.5, Some(keep.clone()));
                    let bare = Bounce::new(&held_off(&song), &self.samples, self.sr, None, 0.5, Some(keep));
                    self.project = song;
                    self.stage = Stage::Song(Box::new(second), Box::new(bare), Box::new(plan));
                    return FIRST;
                }
                FIRST * b.progress()
            }
            Stage::Song(b, bare, plan) => {
                // the two side by side, half the step each
                let one = b.step(frames / 2);
                let two = bare.step(frames / 2);
                if one && two {
                    let pre = b.kept().master;
                    let held = bare.kept().master;
                    let mut plan = plan.clone();
                    fit(&self.project, &mut plan, &pre, &held, sr);
                    self.stage = Stage::Done(plan);
                    return 1.0;
                }
                FIRST + (1.0 - FIRST) * 0.95 * (b.progress() + bare.progress()) / 2.0
            }
            Stage::Done(_) => 1.0,
        }
    }

    /// The plan, once `step` answered 1.
    pub fn plan(&self) -> Option<&Plan> {
        match &self.stage {
            Stage::Done(p) => Some(p),
            _ => None,
        }
    }
}

/// Mix a project at once (a native host, the tests): the plan, not yet written.
pub fn plan(project: &Project, samples: &HashMap<SampleId, Arc<SampleData>>, sr: u32, genre: Genre) -> Result<Plan, String> {
    let mut m = Mixing::new(project, samples, sr, genre)?;
    while m.step(3600.0) < 1.0 {}
    m.plan().cloned().ok_or_else(|| "the mix did not finish".into())
}

/// The ceiling the mix keeps under.
pub const CEILING: f32 = CEILING_DB;

#[cfg(test)]
mod tests {
    use super::*;
    use pocket_engine::model::{InstrumentSpec, SynthPreset, TrackKind};

    fn project() -> Project {
        let mut p = Project::blank();
        p.tracks.truncate(2);
        p.add_track(TrackKind::Melodic, InstrumentSpec::Synth { preset: SynthPreset::SoftPiano });
        p
    }

    fn a_plan(p: &Project, volume: f32) -> Plan {
        let chain = mc::values_of(-3.0, &presets::role_preset(Genre::Lofi, Role::Keys).chain).to_vec();
        Plan {
            genre: "lofi".into(),
            tracks: p.tracks.iter().map(|t| TrackPlan { id: t.id, role: "keys".into(), volume, pan: 0.25, room: 0.3, echo: 0.1, chain: chain.clone() }).collect(),
            master: MasterPlan { volume: 0.8, space: 0.6, pump: 0.4, echo_time: 400.0, echo_sync: 4.0, echo_feedback: 0.3, echo_tone: 0.4, echo_wobble: 0.2, echo_drive: 0.1, tape: 0.3, warmth: 0.4, vinyl: 0.2, width: 0.5, chain: chain.clone() },
            lufs: -16.0,
            true_peak: -2.0,
            target_lufs: -16.0,
            bypass_gain_db: 0.0,
        }
    }

    #[test]
    fn a_fader_the_person_moved_is_kept_by_the_next_mix_and_the_others_are_replaced() {
        let mut p = project();
        { let plan = a_plan(&p, 0.6); apply(&mut p, &plan) };
        assert!(p.tracks.iter().all(|t| same(t.macros.0[VOLUME], 0.6) && same(t.pan, 0.25)));
        assert!(p.tracks.iter().all(|t| t.effects[0].kind == EffectKind::MixChain));
        // the person moves the second track's fader, and the first's pan
        p.tracks[1].macros.set(MacroParam::Volume, 0.9);
        p.tracks[0].pan = -0.5;
        let trim_before = p.tracks[1].effects[0].values[mc::TRIM as usize];
        { let plan = a_plan(&p, 0.5); apply(&mut p, &plan) };
        assert!(same(p.tracks[0].macros.0[VOLUME], 0.5), "a fader nobody moved is the mix's");
        assert!(same(p.tracks[1].macros.0[VOLUME], 0.9), "the moved fader stays");
        assert!(same(p.tracks[2].macros.0[VOLUME], 0.5));
        assert!(same(p.tracks[0].pan, -0.5), "the moved pan stays");
        assert!(same(p.tracks[1].pan, 0.25));
        // the kept fader stays as far from the mix as it was moved: its chain makes up for the volume the mix lowered
        let made_up = p.tracks[1].effects[0].values[mc::TRIM as usize] - trim_before;
        assert!((made_up - (volume_db(0.5) - volume_db(0.6))).abs() < 1e-3, "{made_up}");
        // and once the person puts it back where the mix had it, it is the mix's again
        p.tracks[1].macros.set(MacroParam::Volume, 0.6);
        { let plan = a_plan(&p, 0.4); apply(&mut p, &plan) };
        assert!(same(p.tracks[1].macros.0[VOLUME], 0.4));
    }

    #[test]
    fn a_locked_strip_is_skipped_and_the_genre_is_kept() {
        let mut p = project();
        p.tracks[1].mix_lock = true;
        let before = p.tracks[1].clone();
        let mixed = { let plan = a_plan(&p, 0.6); apply(&mut p, &plan) };
        assert_eq!(mixed, 2);
        assert_eq!(p.tracks[1], before);
        assert_eq!(p.mix_genre.as_deref(), Some("lofi"));
        assert!(same(p.master.pump, 0.4));
        assert_eq!(p.master_effects[0].kind, EffectKind::MixChain);
    }

    #[test]
    fn a_mix_chain_the_person_removed_comes_back_and_a_moved_value_of_it_stays() {
        let mut p = project();
        { let plan = a_plan(&p, 0.6); apply(&mut p, &plan) };
        p.tracks[0].effects[0].values[mc::LOW_DB as usize] = 6.0;
        p.tracks[2].effects.clear();
        { let plan = a_plan(&p, 0.6); apply(&mut p, &plan) };
        assert_eq!(p.tracks[0].effects[0].values[mc::LOW_DB as usize], 6.0);
        assert_eq!(p.tracks[2].effects.len(), 1);
        assert_eq!(p.tracks[2].effects[0].kind, EffectKind::MixChain);
    }

    #[test]
    fn the_translation_table_keeps_each_number_in_its_range_and_its_order() {
        let mut sizes = Vec::new();
        for g in Genre::ALL {
            let s = presets::space(*g);
            let m = presets::master(*g);
            sizes.push((s.decay, room_size(s.decay)));
            let (tape, warmth, vinyl, width) = lofi(m.tape, m.lofi, m.width);
            for v in [tape, warmth, vinyl, width, room_size(s.decay), s.echo_feedback, s.echo_tone] {
                assert!((0.0..=1.0).contains(&v), "{g:?}");
            }
            assert!((width - 0.5).abs() < 0.06, "the lo-fi's width is as it is, give or take");
            // a dusty genre is dustier than a clean one
            if *g == Genre::Lofi {
                assert!(tape > 0.3 && vinyl > 0.2 && warmth > 0.4);
            } else {
                assert_eq!((tape, vinyl), (0.0, 0.0), "{g:?} has no dust");
            }
            for r in Role::ALL {
                let c = presets::role_preset(*g, *r).chain;
                assert!((0.0..=1.0).contains(&room_send(c.reverb)) && (0.0..=1.0).contains(&echo_send(c.echo)));
            }
        }
        // a longer room is a larger room
        sizes.sort_by(|a, b| a.0.total_cmp(&b.0));
        assert!(sizes.windows(2).all(|w| w[0].1 <= w[1].1));
        // the echo lands on a note value at the tempo when one is near
        assert_eq!(echo_time(375.0, 120.0), (375.0, 4));
        assert_eq!(echo_time(250.0, 120.0), (250.0, 5));
        assert_eq!(echo_time(900.0, 60.0), (1000.0, 3));
        assert_eq!(echo_time(120.0, 60.0).1, 0, "nothing near: free");
        assert!(pump(&[]) == 0.0 && pump(&[0.85, 0.85]) == 1.0);
        assert_eq!(step_name("lofi"), "mix (lo-fi)");
        assert_eq!(step_name("posthardcore"), "mix (post-hardcore)");
    }
}
