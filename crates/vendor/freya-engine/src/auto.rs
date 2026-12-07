//! The helper itself. Given tracks that already sound finished, it sets
//! what a mix engineer sets first: a working level for each, the chain its
//! role asks for in this genre, where it sits from left to right, how loud
//! it is against the others, and a master that reaches the genre's loudness.

use std::sync::Arc;

use serde::Serialize;

use crate::analysis::{analyze, mix_notes, side_from_name, track_notes, Loudness, Note, Stats};
use crate::dsp::gain_to_db;
use crate::mixer::{render_ranges, sample_ranges, MasterChain, Strip};
use crate::model::{Audio, Role, Session, Track};
use crate::presets::{self, RolePreset};

/// The level every track is brought to before its chain, in LUFS.
pub const WORKING_LUFS: f32 = -23.0;

#[derive(Clone, Debug, Serialize)]
pub struct Report {
    /// The finished mix, measured on a sample of the song.
    pub mix: Stats,
    /// How much the limiter holds back at its busiest, in dB.
    pub limiting_db: f32,
    /// The gain that makes the untouched files as loud as the mix, to compare fairly.
    pub bypass_gain_db: f32,
    pub notes: Vec<Note>,
}

fn round1(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

/// Fit a preset's chain to one track's sound.
fn fit_track(t: &mut Track, p: &RolePreset, s: &Stats) {
    t.chain = p.chain.clone();
    // a working level, and never so hot that the file's peaks clip on the way in
    t.trim_db = if s.lufs < -70.0 { 0.0 } else { round1((WORKING_LUFS - s.lufs).min(-1.0 - s.peak_db).clamp(-40.0, 40.0)) };
    if t.chain.comp.ratio > 1.0 {
        t.chain.comp.thresh_db = round1(s.body_db + t.trim_db - p.depth);
        // give back about half of what the compressor takes at its busiest
        t.chain.comp.makeup_db = round1(p.depth * (1.0 - 1.0 / t.chain.comp.ratio) * 0.4);
    }
    if t.role == Role::Mix {
        t.pan = 0.0;
    }
}

/// How loud a track is after its chain, before the fader.
fn chain_lufs(t: &Track, a: &Audio, sr: f32) -> f32 {
    let mut strip = Strip::new(sr);
    strip.set(t.trim_db, &t.chain);
    let mut loud = Loudness::new(sr);
    // a third of a minute of it is enough to know
    let frames = a.frames();
    let piece = (5.0 * sr) as usize;
    let ranges: Vec<(usize, usize)> = if frames <= piece * 4 { vec![(0, frames)] } else { (0..4).map(|i| (i * frames / 4 + (frames / 4 - piece) / 2, i * frames / 4 + (frames / 4 - piece) / 2 + piece)).collect() };
    // the loudest pieces say more than evenly spaced ones for a track that plays now and then:
    // the gate in the loudness measure drops the quiet ones by itself
    for (from, to) in ranges {
        loud.gap();
        for i in from..to {
            let (l, r) = a.frame(i);
            let (l, r) = strip.process(l, r);
            loud.push(l, r);
        }
    }
    loud.lufs()
}

/// Where each track sits from left to right.
fn place(session: &mut Session, stats: &[Stats], changed: &[bool]) {
    let genre = session.genre;
    for role in Role::ALL {
        let of_role: Vec<usize> = (0..session.tracks.len()).filter(|i| session.tracks[*i].role == *role).collect();
        if of_role.is_empty() {
            continue;
        }
        let p = presets::role_preset(genre, *role);
        // a name that says left or right is believed; the rest are spread evenly around the centre
        let free: Vec<usize> = of_role.iter().copied().filter(|i| side_from_name(&session.tracks[*i].name).is_none()).collect();
        for (k, i) in of_role.iter().enumerate() {
            if !changed[*i] {
                continue;
            }
            let t = &mut session.tracks[*i];
            let wide = p.spread.max(if of_role.len() > 1 { 0.3 } else { 0.0 });
            t.pan = if let Some(side) = side_from_name(&t.name) {
                side * wide.max(0.5)
            } else if of_role.len() == 1 {
                // a stereo file already has its own picture
                if stats[*i].stereo && stats[*i].width > 0.02 { 0.0 } else { p.pan }
            } else if free.len() == 1 {
                0.0
            } else {
                let n = free.len();
                let at = free.iter().position(|f| f == i).unwrap_or(k);
                // -1, 1, then inwards: the first two get the sides
                let slot = [-1.0, 1.0, -0.5, 0.5, -0.75, 0.75, -0.25, 0.25][at % 8];
                if n == 3 && at == 2 { 0.0 } else { slot * p.spread }
            };
            t.pan = (t.pan * 100.0).round() / 100.0;
        }
    }
}

/// Apply the session's genre to every track that is not locked, then fit
/// the master. `stats` are the files' own measures, one per track.
pub fn auto_mix(session: &mut Session, audio: &[Arc<Audio>], stats: &[Stats], sr: f32) -> Report {
    auto_mix_tracks(session, audio, stats, sr);
    fit_master(session, audio, stats, sr)
}

/// `auto_mix` without fitting the master: each track's chain, level and
/// place, the room and the echo, and the genre's master as it is (for a
/// host that fits the master on its own).
pub fn auto_mix_tracks(session: &mut Session, audio: &[Arc<Audio>], stats: &[Stats], sr: f32) {
    let genre = session.genre;
    let changed: Vec<bool> = session.tracks.iter().map(|t| !t.locked).collect();
    // how many tracks share each role: two guitars each a little lower than one would be
    let count = |role: Role, s: &Session| s.tracks.iter().filter(|t| t.role == role && !t.mute).count().max(1) as f32;
    for i in 0..session.tracks.len() {
        if !changed[i] {
            continue;
        }
        let p = presets::role_preset(genre, session.tracks[i].role);
        fit_track(&mut session.tracks[i], &p, &stats[i]);
    }
    place(session, stats, &changed);
    for i in 0..session.tracks.len() {
        if !changed[i] || stats[i].lufs < -70.0 {
            continue;
        }
        let role = session.tracks[i].role;
        let p = presets::role_preset(genre, role);
        let after = chain_lufs(&session.tracks[i], &audio[i], sr);
        let share = 10.0 * count(role, session).log10() * 0.7;
        session.tracks[i].gain_db = if after < -70.0 { 0.0 } else { round1((WORKING_LUFS + p.level - share - after).clamp(-30.0, 24.0)) };
    }
    session.space = presets::space(genre);
    let was = session.master.clone();
    session.master = presets::master(genre);
    session.master.on = was.on;
    session.master.fade_in = was.fade_in;
    session.master.fade_out = was.fade_out;
}

/// Set the master's gain (and its compressor's threshold) so the song
/// reaches the master's target loudness, and measure the result.
pub fn fit_master(session: &mut Session, audio: &[Arc<Audio>], stats: &[Stats], sr: f32) -> Report {
    let length = audio.iter().zip(&session.tracks).map(|(a, t)| (t.offset.max(0.0) * sr) as usize + a.frames()).max().unwrap_or(0);
    let ranges = sample_ranges(length, sr);
    // the mix before the master, once; the master is then tried on it as often as needed
    let mut bare = session.clone();
    bare.master.on = false;
    let pre = render_ranges(&bare, audio, sr, &ranges, false);
    let pre_stats = analyze(&pre, 2, sr);
    let mut notes = Vec::new();
    for (i, t) in session.tracks.iter().enumerate() {
        notes.extend(track_notes(i, &t.name, t.role, &stats[i]));
    }
    if pre_stats.lufs < -70.0 {
        notes.extend(mix_notes(session.genre, session.master.target_lufs, session.master.ceiling_db, &pre_stats));
        return Report { mix: pre_stats, limiting_db: 0.0, bypass_gain_db: 0.0, notes };
    }
    let target = session.master.target_lufs;
    let mut gain = (target - pre_stats.lufs).clamp(-24.0, 36.0);
    let mut out = vec![0.0f32; pre.len()];
    let mut limiting = 0.0f32;
    let mut master = session.master.clone();
    for pass in 0..5 {
        master.gain_db = gain;
        if master.comp.ratio > 1.0 {
            // the glue works on the loud moments only: a few dB at most
            // (its detector follows the average, not the peaks: so it is set against the loudness)
            master.comp.thresh_db = round1((pre_stats.lufs + gain - 2.0).min(0.0));
            master.comp.makeup_db = 0.0;
        }
        let mut chain = MasterChain::new(sr);
        chain.set(&master);
        let mut loud = Loudness::new(sr);
        limiting = 0.0;
        for (o, f) in out.chunks_exact_mut(2).zip(pre.chunks_exact(2)) {
            let (l, r) = chain.process(f[0], f[1]);
            o[0] = l;
            o[1] = r;
            loud.push(l, r);
            limiting = limiting.min(chain.limiter_reduction_db());
        }
        let miss = target - loud.lufs();
        if miss.abs() < 0.15 || pass == 4 {
            break;
        }
        // the limiter gives back less than it is pushed: overshoot a little, never wildly
        gain = (gain + miss * 1.15).clamp(-24.0, 36.0);
    }
    session.master.gain_db = round1(master.gain_db);
    session.master.comp = master.comp;
    let mix = analyze(&out, 2, sr);
    // the untouched files, summed: how much gain makes them as loud as the mix
    let raw = render_ranges(&bare, audio, sr, &ranges, true);
    let mut raw_loud = Loudness::new(sr);
    let mut raw_peak = 0.0f32;
    for f in raw.chunks_exact(2) {
        raw_loud.push(f[0], f[1]);
        raw_peak = raw_peak.max(f[0].abs().max(f[1].abs()));
    }
    let raw_lufs = raw_loud.lufs();
    // as loud as the mix, but never into the limiter: the comparison should not flatter the raw files
    let bypass_gain_db = if raw_lufs < -70.0 { 0.0 } else { round1((mix.lufs - raw_lufs).min(session.master.ceiling_db - gain_to_db(raw_peak))) };
    if limiting < -7.0 {
        notes.push(Note { code: "limiting", track: None, text: format!("the limiter holds back up to {:.0} dB to reach {target} LUFS → the mix may sound flat: lower the target loudness, or tame the loudest drum hits", -limiting) });
    }
    notes.extend(mix_notes(session.genre, target, session.master.ceiling_db, &mix));
    Report { mix, limiting_db: round1(limiting), bypass_gain_db, notes }
}
