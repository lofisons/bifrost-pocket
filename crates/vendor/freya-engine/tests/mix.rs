//! The helper end to end, on stems made here: a kick, a bass, two guitars,
//! a voice. Not music, but shaped like it.

use std::sync::Arc;

use freya_engine::analysis::{analyze, analyze_audio, lufs_stereo, Stats};
use freya_engine::auto::{auto_mix, fit_master};
use freya_engine::mixer::{peak_db, render, Mixer, What};
use freya_engine::model::{Audio, Genre, Role, Session, Track};

const SR: f32 = 48000.0;
const SECONDS: usize = 12;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as f32 / u32::MAX as f32 * 2.0 - 1.0
    }
}

fn kick() -> Vec<f32> {
    let n = SR as usize * SECONDS;
    let beat = (SR * 0.5) as usize;
    (0..n).map(|i| {
        let t = (i % beat) as f32 / SR;
        let f = 50.0 + 120.0 * (-t * 30.0).exp();
        (std::f32::consts::TAU * f * t).sin() * (-t * 9.0).exp() * 0.9
    }).collect()
}

fn bass() -> Vec<f32> {
    let n = SR as usize * SECONDS;
    (0..n).map(|i| {
        let t = i as f32 / SR;
        let f = if (t as usize) % 4 < 2 { 55.0 } else { 65.4 };
        let x = (std::f32::consts::TAU * f * t).sin() + 0.4 * (std::f32::consts::TAU * f * 2.0 * t).sin() + 0.2 * (std::f32::consts::TAU * f * 3.0 * t).sin();
        x * 0.2
    }).collect()
}

fn guitar(seed: u32) -> Vec<f32> {
    let n = SR as usize * SECONDS;
    let mut rng = Rng(seed);
    let mut lp = 0.0f32;
    (0..n).map(|i| {
        let t = i as f32 / SR;
        let mut x = 0.0;
        for h in 1..12 {
            x += (std::f32::consts::TAU * 110.0 * h as f32 * t + seed as f32).sin() / h as f32;
        }
        lp += (rng.next() - lp) * 0.3;
        (x * 0.5 + lp * 0.2).tanh() * 0.05
    }).collect()
}

fn voice() -> Vec<f32> {
    let n = SR as usize * SECONDS;
    let mut rng = Rng(99);
    (0..n).map(|i| {
        let t = i as f32 / SR;
        let phrase = ((t * 0.7).sin() * 3.0).clamp(0.0, 1.0);
        let mut x = 0.0;
        for h in 1..20 {
            x += (std::f32::consts::TAU * 220.0 * h as f32 * t).sin() / (h as f32).powf(1.3);
        }
        (x * 0.3 + rng.next() * 0.02) * phrase * 0.6
    }).collect()
}

fn stems() -> (Session, Vec<Arc<Audio>>, Vec<Stats>) {
    let files: Vec<(&str, Role, Vec<f32>)> = vec![
        ("kick.wav", Role::Kick, kick()),
        ("bass.wav", Role::Bass, bass()),
        ("gtr L.wav", Role::Guitar, guitar(3)),
        ("gtr R.wav", Role::Guitar, guitar(17)),
        ("vox.wav", Role::Vocal, voice()),
    ];
    let mut session = Session::default();
    let mut audio = Vec::new();
    for (name, role, data) in files {
        session.tracks.push(Track::named(name, role));
        audio.push(Arc::new(Audio::new(data, 1)));
    }
    let stats = audio.iter().map(|a| analyze_audio(a, SR)).collect();
    (session, audio, stats)
}

#[test]
fn every_genre_reaches_its_loudness_under_the_ceiling() {
    let (mut session, audio, stats) = stems();
    for genre in Genre::ALL {
        session.genre = *genre;
        let report = auto_mix(&mut session, &audio, &stats, SR);
        let target = session.master.target_lufs;
        let out = render(&session, &audio, SR, What::Mix);
        let lufs = lufs_stereo(&out, SR);
        assert!((lufs - target).abs() < 1.0, "{genre:?}: {lufs} LUFS, aimed {target}; report {}", report.mix.lufs);
        assert!(peak_db(&out) <= session.master.ceiling_db + 0.01, "{genre:?}: peak {}", peak_db(&out));
        assert!(out.iter().all(|s| s.is_finite()));
        // the report told the truth about what the bounce would be
        assert!((report.mix.lufs - lufs).abs() < 1.0, "{genre:?}");
        // what the helper decided is sane
        for t in &session.tracks {
            assert!(t.gain_db.abs() < 30.0 && t.trim_db.abs() <= 40.0, "{genre:?} {}", t.name);
        }
        let pan = |name: &str| session.tracks.iter().find(|t| t.name == name).unwrap().pan;
        assert!(pan("gtr L.wav") < -0.4 && pan("gtr R.wav") > 0.4, "{genre:?}");
        assert_eq!(pan("kick.wav"), 0.0);
        assert_eq!(pan("vox.wav"), 0.0);
    }
}

#[test]
fn the_balance_follows_the_genre() {
    let (mut session, audio, stats) = stems();
    let level = |s: &Session, i: usize| lufs_stereo(&render(s, &audio, SR, What::Stem(i)), SR);
    session.genre = Genre::Pop;
    auto_mix(&mut session, &audio, &stats, SR);
    // in pop the voice leads the guitars by a wide margin
    assert!(level(&session, 4) - level(&session, 2) > 5.0);
    session.genre = Genre::Punk;
    auto_mix(&mut session, &audio, &stats, SR);
    assert!(level(&session, 4) - level(&session, 2) < 5.0);
}

#[test]
fn a_locked_track_is_left_alone() {
    let (mut session, audio, stats) = stems();
    session.tracks[1].locked = true;
    session.tracks[1].gain_db = -3.3;
    session.tracks[1].pan = 0.4;
    session.genre = Genre::Metalcore;
    auto_mix(&mut session, &audio, &stats, SR);
    assert_eq!((session.tracks[1].gain_db, session.tracks[1].pan), (-3.3, 0.4));
    assert_eq!(session.tracks[1].chain, Default::default());
}

#[test]
fn fades_pans_and_mutes_are_heard() {
    let (mut session, audio, stats) = stems();
    session.genre = Genre::HardRock;
    auto_mix(&mut session, &audio, &stats, SR);
    // only the voice, hard left, fading in and out
    for (i, t) in session.tracks.iter_mut().enumerate() {
        t.mute = i != 4;
    }
    session.tracks[4].pan = -1.0;
    session.tracks[4].chain.reverb = 0.0;
    session.tracks[4].chain.echo = 0.0;
    session.tracks[4].chain.width = 1.0;
    session.master.on = false;
    let out = render(&session, &audio, SR, What::Mix);
    let side = |ch: usize, from: f32, to: f32| out.chunks_exact(2).skip((from * SR) as usize).take(((to - from) * SR) as usize).fold(0.0f32, |a, f| a.max(f[ch].abs()));
    assert!(side(0, 2.0, 10.0) > 0.01 && side(1, 2.0, 10.0) < 1e-4, "left {} right {}", side(0, 2.0, 10.0), side(1, 2.0, 10.0));
    session.tracks[4].fade_in = 3.0;
    session.master.fade_out = 3.0;
    session.master.on = true;
    let faded = render(&session, &audio, SR, What::Mix);
    let at = |x: &[f32], from: f32, to: f32| x.chunks_exact(2).skip((from * SR) as usize).take(((to - from) * SR) as usize).fold(0.0f32, |a, f| a.max(f[0].abs()));
    assert!(at(&faded, 0.0, 0.3) < at(&faded, 4.0, 8.0) * 0.1, "fade in");
    assert!(at(&faded, 11.7, 12.0) < at(&faded, 4.0, 8.0) * 0.1, "fade out");
    // everything muted: silence, and the helper says so instead of failing
    for t in &mut session.tracks {
        t.mute = true;
    }
    let report = fit_master(&mut session, &audio, &stats, SR);
    assert!(report.notes.iter().any(|n| n.code == "silent"));
}

#[test]
fn live_playing_matches_the_bounce_and_stops_at_the_end() {
    let (mut session, audio, stats) = stems();
    session.genre = Genre::Trap;
    auto_mix(&mut session, &audio, &stats, SR);
    let bounced = render(&session, &audio, SR, What::Mix);
    let mut m = Mixer::new(SR);
    m.set_session(&session, &audio);
    m.playing = true;
    let mut live = vec![0.0f32; (SECONDS + 1) * SR as usize * 2];
    // odd block sizes, as a host may ask
    for chunk in live.chunks_mut(2 * 441) {
        m.process(chunk);
    }
    assert!(!m.playing, "it stops by itself");
    let lat = m.latency() * 2;
    let worst = bounced.iter().take(SR as usize * 2 * 10).zip(&live[lat..]).fold(0.0f32, |a, (p, q)| a.max((p - q).abs()));
    assert!(worst < 1e-5, "live and bounce differ by {worst}");
    // the comparison switch plays the files untouched
    m.seek(0);
    m.playing = true;
    m.bypass = true;
    let mut raw = vec![0.0f32; SR as usize * 2];
    m.process(&mut raw);
    assert!(analyze(&raw, 2, SR).lufs > -60.0);
}

#[test]
fn the_compressors_work_on_the_loud_moments() {
    let (mut session, audio, stats) = stems();
    for genre in Genre::ALL {
        session.genre = *genre;
        auto_mix(&mut session, &audio, &stats, SR);
        let mut m = Mixer::new(SR);
        m.set_session(&session, &audio);
        m.playing = true;
        let mut glue = 0.0f32;
        let mut tracks = vec![0.0f32; audio.len()];
        let mut block = vec![0.0f32; 512];
        for _ in 0..(SR as usize * 8 / 256) {
            m.process(&mut block);
            glue = glue.min(m.master_reduction_db().0);
            for (i, t) in tracks.iter_mut().enumerate() {
                *t = t.min(m.track_meter(i).reduction_db);
            }
        }
        println!("{genre:?}: glue {glue:.1}, tracks {tracks:.1?}");
        assert!(glue < -0.5 && glue > -8.0, "{genre:?}: glue at its busiest {glue} dB (threshold {})", session.master.comp.thresh_db);
        // the kick and the voice have a compressor in every genre, and it should be doing something
        for i in [0, 4] {
            assert!(tracks[i] < -1.0 && tracks[i] > -18.0, "{genre:?} {}: {} dB", session.tracks[i].name, tracks[i]);
        }
    }
}
