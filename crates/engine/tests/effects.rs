//! Ticket 13: the shared echo is the vendored tape echo and the master's
//! lo-fi the vendored unit, and a track can have pitch shift, tape echo and
//! lo-fi of its own.

mod common;
use lazy_core::plug::Transport;
use mjolnir_engine::effects::{Effect, EffectKind};
use mjolnir_engine::export::render;
use mjolnir_engine::loudness::LiveLoudness;
use mjolnir_engine::model::Echo;
use mjolnir_engine::space::Space;

fn lufs(samples: &[f32], sr: f32) -> f32 {
    let mut l = LiveLoudness::new(sr);
    for f in samples.chunks(2) {
        l.push(f[0], f[1]);
    }
    l.integrated()
}

/// How loud the demos were before the echo and the master's lo-fi were the
/// vendored ones (integrated LUFS, rendered at 22.05 kHz).
const BEFORE: [(&str, f32); 3] = [("shadow-walk", -15.044), ("fog", -13.055), ("signal", -15.602)];

#[test]
fn the_demos_sound_as_before_within_half_a_decibel() {
    for (name, before) in BEFORE {
        let now = lufs(&common::render_demo(name), 22050.0);
        println!("{name}: {now:.3} LUFS (was {before})");
        assert!((now - before).abs() < 0.5, "{name}: {now} LUFS, was {before}");
    }
}

/// Run the shared echo over `seconds`, the send given by `send(i)` and the
/// tempo by `bpm(i)`, and give back the left side.
fn echo(seconds: f32, send: impl Fn(usize) -> f32, bpm: impl Fn(usize) -> f64) -> Vec<f32> {
    let sr = 48000.0;
    let mut sp = Space::new(sr);
    let mut e = Echo::default();
    e.wobble = 0.0;
    e.ping = false;
    sp.echo.set(&e.effect());
    sp.echo.settle(bpm(0) as f32);
    let frames = (sr * seconds) as usize;
    let mut out = vec![0.0; frames];
    let silent = [0.0f32; 16];
    for start in (0..frames).step_by(16) {
        let mut s = [0.0f32; 16];
        for (i, v) in s.iter_mut().enumerate() {
            *v = send(start + i);
        }
        let (mut l, mut r) = ([0.0f32; 16], [0.0f32; 16]);
        sp.process(&silent, &s, &mut l, &mut r, Transport { playing: true, bpm: bpm(start) });
        out[start..start + 16].copy_from_slice(&l);
    }
    out
}

#[test]
fn the_echo_at_a_dotted_eighth_is_as_late_as_before() {
    // before: three quarters of a beat, at any tempo
    for bpm in [84.0, 120.0] {
        let out = echo(1.5, |i| if i == 0 { 1.0 } else { 0.0 }, |_| bpm);
        let first = out.iter().position(|v| v.abs() > 0.01).unwrap();
        let want = 0.75 * 60.0 / bpm * 48000.0;
        assert!((first as f64 - want).abs() < 40.0, "{bpm} bpm: the first repeat at {first}, want {want}");
    }
}

#[test]
fn the_echo_follows_a_tempo_change_while_playing_without_a_click() {
    let sr = 48000.0;
    let change = 48000;
    let tone = |i: usize| 0.3 * (std::f32::consts::TAU * 220.0 * i as f32 / sr).sin();
    let out = echo(3.0, tone, |i| if i < change { 120.0 } else { 90.0 });
    // the steepest step the echo of a 220 Hz tone can take, with room for
    // the tape bending while it slows down: a click is far steeper
    let steepest = out.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
    assert!(steepest < 0.03, "a click: a step of {steepest}");
    // and the repeats are a dotted eighth at the new tempo afterwards
    let out = echo(4.0, |i| if i == 150_000 { 1.0 } else { 0.0 }, |i| if i < change { 120.0 } else { 90.0 });
    let first = out.iter().position(|v| v.abs() > 0.01).unwrap() - 150_000;
    let want = 0.75 * 60.0 / 90.0 * 48000.0;
    assert!((first as f64 - want).abs() < 40.0, "at 90 bpm the repeat came {first} samples later, want {want}");
}

#[test]
fn a_track_with_smooth_pitch_shift_stays_in_time_with_the_others() {
    let (mut project, samples) = common::demo("shadow-walk");
    // the drums twice; the second through pitch shift (smooth, an octave up)
    let mut twin = project.tracks[0].clone();
    let first = twin.id;
    twin.id = 999;
    let mut shift = Effect::new(EffectKind::PitchShift);
    shift.set(0, 12.0);
    twin.effects = vec![shift];
    project.tracks.insert(1, twin);
    let twins: Vec<_> = project.song.clips.iter().filter(|c| c.track == first).map(|c| {
        let mut c = *c;
        c.track = 999;
        c
    }).collect();
    project.song.clips.extend(twins);
    let sr = 22050;
    let stem = |i| {
        let all = render(&project, &samples, sr, Some(i), 0.0);
        all.chunks(2).map(|f| f[0]).collect::<Vec<f32>>()
    };
    let (plain, shifted) = (stem(0), stem(1));
    let onset = |x: &[f32]| {
        let peak = x.iter().fold(0.0f32, |m, v| m.max(v.abs()));
        x.iter().position(|v| v.abs() > peak * 0.3).unwrap()
    };
    let (a, b) = (onset(&plain), onset(&shifted));
    let latency = EffectKind::PitchShift.latency(sr as f32) as i64;
    assert!(a as i64 >= latency, "the plain track was not held back ({a})");
    assert!((a as i64 - b as i64).abs() < (sr as i64 / 200), "out of time: {a} and {b}");
}
