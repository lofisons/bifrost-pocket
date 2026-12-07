//! Ticket 12: the sampler. A recording plays across the keys (looping with
//! a crossfade), once, one hit per pad or as grains, through the vendored
//! sampler; start and end land on zero crossings; reverse and normalise do
//! what they say; a sound made before it opens in it and sounds the same.

use std::sync::Arc;

use mjolnir_engine::controller::{Controller, SampleMode};
use mjolnir_engine::engine::Engine;
use mjolnir_engine::instruments::{Instrument, SampleData, Sampler};
use mjolnir_engine::model::*;
use mjolnir_engine::sampler::{SamplerMode, SamplerSettings};
use mjolnir_engine::sampling;

const SR: f32 = 48000.0;

fn controller() -> (Controller, Engine) {
    let (engine, ep) = Engine::new(SR);
    let mut c = Controller::new(ep, SR);
    c.new_project();
    (c, engine)
}

/// A sung or played note: a fundamental and a few harmonics with a little
/// vibrato, swelling in and settling, as a microphone hears it.
fn note(freq: f32, seconds: f32, rate: u32) -> Vec<f32> {
    let n = (seconds * rate as f32) as usize;
    let mut phase = 0.0f32;
    (0..n)
        .map(|i| {
            let t = i as f32 / rate as f32;
            let f = freq * (1.0 + 0.004 * (std::f32::consts::TAU * 5.0 * t).sin());
            phase += std::f32::consts::TAU * f / rate as f32;
            let env = (t / 0.03).min(1.0) * (0.8 + 0.2 * (-t * 2.0).exp());
            0.5 * env * (phase.sin() + 0.4 * (2.0 * phase).sin() + 0.2 * (3.0 * phase).sin())
        })
        .collect()
}

/// A drum break: eight hits a quaver apart at 120 bpm (kick, hat, snare,
/// hat, kick, kick, snare, hat), each with its own body and level.
fn break_beat(rate: u32) -> (Vec<f32>, usize) {
    let sr = rate as f32;
    let mut x = vec![0.0f32; (sr * 2.2) as usize];
    let mut noise = 12345u32;
    let mut rnd = move || {
        noise = noise.wrapping_mul(1664525).wrapping_add(1013904223);
        (noise >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0
    };
    let pattern = ['k', 'h', 's', 'h', 'k', 'k', 's', 'h'];
    for (i, hit) in pattern.iter().enumerate() {
        let at = ((0.05 + i as f32 * 0.25) * sr) as usize;
        for j in 0..(0.2 * sr) as usize {
            let t = j as f32 / sr;
            let v = match hit {
                'k' => 0.9 * (-t * 18.0).exp() * (std::f32::consts::TAU * (55.0 + 90.0 * (-t * 30.0).exp()) * t).sin(),
                's' => 0.6 * (-t * 25.0).exp() * (0.6 * rnd() + 0.4 * (std::f32::consts::TAU * 190.0 * t).sin()),
                _ => 0.3 * (-t * 60.0).exp() * rnd(),
            };
            x[at + j] += v;
        }
    }
    (x, pattern.len())
}

fn render(inst: &mut Instrument, notes: &[(usize, u8, usize)], total: usize) -> Vec<f32> {
    // (at, pitch, length) in frames
    let mut out = vec![0.0f32; total];
    let mut at = 0;
    while at < total {
        let end = (at + 64).min(total);
        for &(start, pitch, len) in notes {
            if start >= at && start < end {
                inst.note_on(pitch, 0.9);
            }
            if start + len >= at && start + len < end {
                inst.note_off(pitch);
            }
        }
        inst.render(&mut out[at..end]);
        at = end;
    }
    out
}

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}

/// How far `b` is from `a`, in dB of `a`'s energy.
fn residual_db(a: &[f32], b: &[f32]) -> f32 {
    let diff: f32 = a.iter().zip(b).map(|(x, y)| (x - y) * (x - y)).sum();
    let energy: f32 = a.iter().map(|x| x * x).sum();
    10.0 * (diff / energy).log10()
}

fn settings(c: &Controller, track: usize) -> SamplerSettings {
    match &c.project.tracks[track].instrument {
        InstrumentSpec::Sampler { settings, .. } => *settings,
        other => panic!("not a sampler sound: {other:?}"),
    }
}

#[test]
fn a_recorded_note_held_in_keys_mode_loops_with_no_click_at_the_seam() {
    let (mut c, _e) = controller();
    let (id, root) = c.add_recording(&note(220.0, 1.5, 32000), 32000).unwrap();
    assert_eq!(root, Some(57), "the note the recording holds is its root");
    let t = c.add_sample_track(id, SampleMode::Keys).unwrap();
    let len = c.samples()[&id].frames.len() as u32;
    // a loop of no whole number of cycles, from a little in to near the end
    let s = SamplerSettings { looped: true, loop_start: len / 3 + 77, end: len - len / 10, ..settings(&c, t) };
    let s = c.set_sampler(t, s, false).unwrap();
    let spec = c.project.tracks[t].instrument.clone();
    let mut inst = Instrument::build(&spec, Some(c.samples()[&id].clone()), SR);
    // held for four seconds: more than twice the part
    let y = render(&mut inst, &[(0, 57, 4 * 48000)], 4 * 48000);
    assert!(rms(&y[3 * 48000..]) > 0.1, "still sounding long after the part's end");
    // a seam would show as a jump far larger than the note's own steps
    let natural = y[2000..20000].windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
    let worst = y[20000..].windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
    assert!(worst < natural * 1.3, "a click at the seam: a step of {worst}, the note's own {natural}");
    assert!(s.loop_start > s.start, "{s:?}");
}

#[test]
fn a_known_drum_break_in_hits_mode_gives_a_pad_per_hit() {
    let (mut c, _e) = controller();
    let (x, hits) = break_beat(32000);
    let (id, _) = c.add_recording(&x, 32000).unwrap();
    let t = c.add_sample_track(id, SampleMode::Hits).unwrap();
    assert_eq!(c.project.tracks[t].kind, TrackKind::Drums);
    let pads = c.pad_layout(t).unwrap();
    let found = pads.iter().filter(|p| !p.label.contains("again")).count();
    assert_eq!(found, hits, "{:?}", pads.iter().map(|p| &p.label).collect::<Vec<_>>());
    assert_eq!(pads[0].label, "Hit 1");
    // each pad plays its own hit: the kick's pad is loud and low, a hat's quiet
    let spec = c.project.tracks[t].instrument.clone();
    let mut inst = Instrument::build(&spec, Some(c.samples()[&id].clone()), SR);
    let kick = render(&mut inst, &[(0, DRUM_BASE_NOTE, 100)], 9600);
    let mut inst = Instrument::build(&spec, Some(c.samples()[&id].clone()), SR);
    let hat = render(&mut inst, &[(0, DRUM_BASE_NOTE + 1, 100)], 9600);
    assert!(rms(&kick) > rms(&hat) * 2.0, "kick {} hat {}", rms(&kick), rms(&hat));
    // one file per hit
    assert_eq!(c.sampler_hits(t).unwrap().len(), hits);
}

#[test]
fn start_and_end_land_on_zero_crossings_unless_placed_freely() {
    let (mut c, _e) = controller();
    let (id, _) = c.add_recording(&note(180.0, 1.0, 32000), 32000).unwrap();
    let t = c.add_sample_track(id, SampleMode::OneShot).unwrap();
    let x = c.samples()[&id].frames.clone();
    let crossing = |i: u32| {
        let i = i as usize;
        // the frame starts a crossing, or is the one after it
        (i + 1 < x.len() && (x[i] == 0.0 || (x[i] < 0.0) != (x[i + 1] < 0.0)))
            || (i > 0 && (x[i - 1] < 0.0) != (x[i] < 0.0))
    };
    let s = SamplerSettings { start: 4013, end: 20011, ..settings(&c, t) };
    let kept = c.set_sampler(t, s, false).unwrap();
    assert!(crossing(kept.start) && kept.start != 4013, "start {}", kept.start);
    assert!(crossing(kept.end), "end {}", kept.end);
    assert!(kept.start.abs_diff(4013) < 640, "the nearest crossing, not a far one");
    // a step smaller than a cycle still moves it, to the next crossing that way
    let next = c.set_sampler(t, SamplerSettings { start: kept.start + 3, ..kept }, false).unwrap();
    assert!(next.start > kept.start && crossing(next.start), "{} after {}", next.start, kept.start);
    // shift: free; the switch off: free
    let free = c.set_sampler(t, SamplerSettings { start: 4013, ..kept }, true).unwrap();
    assert_eq!(free.start, 4013);
    let off = c.set_sampler(t, SamplerSettings { start: 5001, snap: false, ..kept }, false).unwrap();
    assert_eq!(off.start, 5001);
    // the part kept as a file is that part
    let wav = c.sampler_part(t).unwrap();
    let back = sampling::from_wav_bytes(&wav).unwrap();
    assert_eq!(back.frames.len(), (off.end - off.start) as usize);
}

#[test]
fn reverse_plays_from_the_end_and_normalise_lifts_the_part_to_full() {
    let rate = 32000;
    // a ramp up: quiet at the start, louder at the end, a 400 Hz tone
    let n = rate as usize;
    let ramp: Vec<f32> = (0..n).map(|i| 0.25 * (i as f32 / n as f32) * (std::f32::consts::TAU * 400.0 * i as f32 / rate as f32).sin()).collect();
    let data = Arc::new(SampleData { frames: ramp, sample_rate: rate });
    let one_shot = SamplerSettings { mode: SamplerMode::OneShot, attack: 0.0, ..SamplerSettings::default() };
    let play = |s: SamplerSettings| {
        let spec = InstrumentSpec::Sampler { sample: 1, cuts: vec![], settings: s };
        let mut inst = Instrument::build(&spec, Some(data.clone()), SR);
        render(&mut inst, &[(0, 60, 100)], 48000)
    };
    let forward = play(one_shot);
    let back = play(SamplerSettings { reverse: true, ..one_shot });
    assert!(rms(&forward[38000..46000]) > rms(&forward[2000..10000]) * 3.0, "forward grows");
    assert!(rms(&back[2000..10000]) > rms(&back[38000..46000]) * 3.0, "reversed, it starts loud");
    let peak = |y: &[f32]| y.iter().fold(0.0f32, |m, v| m.max(v.abs()));
    // velocity 0.9: the part's loudest sample reaches 0.98 of full at full velocity
    let full = play(SamplerSettings { normalise: true, ..one_shot });
    assert!((peak(&full) / 0.9 - 0.98).abs() < 0.02, "normalised peak {}", peak(&full));
    assert!(peak(&forward) < 0.3);
    // the first half alone is quieter still, and normalise lifts that part
    let half = play(SamplerSettings { normalise: true, end: (n / 2) as u32, ..one_shot });
    assert!((peak(&half) / 0.9 - 0.98).abs() < 0.03, "half's peak {}", peak(&half));
}

#[test]
fn old_sets_with_a_melodic_and_a_sliced_recording_open_in_it_and_sound_the_same() {
    let (mut c, _e) = controller();
    let (melodic, _) = c.add_recording(&note(196.0, 1.2, 32000), 32000).unwrap();
    let (x, _) = break_beat(32000);
    let (sliced, _) = c.add_recording(&x, 32000).unwrap();
    let (melodic_data, sliced_data) = (c.samples()[&melodic].clone(), c.samples()[&sliced].clone());
    let slices = sampling::slice_onsets(&sliced_data);
    assert!(slices.len() >= 6, "{slices:?}");
    let old_melodic = InstrumentSpec::SampleMelodic { sample: melodic, root: 55 };
    let old_kit = InstrumentSpec::SampleKit { sample: sliced, slices: slices.clone() };

    // a set saved before the sampler: its sounds are the old ones
    let keys = c.add_track(TrackKind::Melodic, old_melodic.clone()).unwrap();
    let kit = c.add_track(TrackKind::Drums, old_kit.clone()).unwrap();
    let json = old_set(&c);
    assert!(json.contains("\"sample_melodic\"") && json.contains("\"sample_kit\""));
    let (mut opened, _e2) = controller();
    opened.open_json(&json).unwrap();
    let spec = |c: &Controller, t: usize| c.project.tracks[t].instrument.clone();
    assert!(matches!(spec(&opened, keys), InstrumentSpec::Sampler { settings: SamplerSettings { mode: SamplerMode::Keys, root: 55, .. }, .. }));
    assert!(matches!(spec(&opened, kit), InstrumentSpec::Sampler { settings: SamplerSettings { mode: SamplerMode::Hits, .. }, .. }));
    assert_eq!(opened.pad_layout(kit).unwrap().iter().filter(|p| !p.label.contains("again")).count(), slices.len());

    // a phrase on each, through the player they had and the sampler
    let tune = [(0, 55, 20000), (24000, 62, 12000), (40000, 67, 30000), (76000, 50, 40000)];
    let mut before = Instrument::Sampler(Sampler::melodic(melodic_data.clone(), 55, SR));
    let mut now = Instrument::build(&spec(&opened, keys), Some(opened.samples()[&melodic].clone()), SR);
    let (a, b) = (render(&mut before, &tune, 130000), render(&mut now, &tune, 130000));
    let (r, level) = (residual_db(&a, &b), 20.0 * (rms(&b) / rms(&a)).log10());
    println!("melodic: residual {r:.1} dB, level {level:+.3} dB");
    assert!(r < -30.0 && level.abs() < 0.1, "melodic: residual {r} dB, level {level} dB");

    // every pad, and two past the slices (played again, shifted)
    let beat: Vec<(usize, u8, usize)> = (0..slices.len() + 2).map(|i| (i * 9000, DRUM_BASE_NOTE + i as u8, 50)).collect();
    let mut before = Instrument::Sampler(Sampler::kit(sliced_data.clone(), slices.clone(), SR));
    let mut now = Instrument::build(&spec(&opened, kit), Some(opened.samples()[&sliced].clone()), SR);
    let total = beat.len() * 9000 + 24000;
    let (a, b) = (render(&mut before, &beat, total), render(&mut now, &beat, total));
    let (r, level) = (residual_db(&a, &b), 20.0 * (rms(&b) / rms(&a)).log10());
    println!("sliced: residual {r:.1} dB, level {level:+.3} dB");
    assert!(r < -30.0 && level.abs() < 0.1, "sliced: residual {r} dB, level {level} dB");

    // and saved again, it is a sampler sound with its recording
    let again = opened.save_lf("2026-12-07T00:00:00.000Z");
    let back = mjolnir_engine::lf::read(again).unwrap();
    assert!(matches!(back.project.tracks[kit].instrument, InstrumentSpec::Sampler { .. }));
    let tree = back.kept.tree.unwrap();
    let sounds: Vec<&str> = tree["tracks"].as_array().unwrap().iter().filter_map(|t| t["sound"]["engine"].as_str()).collect();
    assert_eq!(sounds.iter().filter(|e| **e == "sampler").count(), 2, "{sounds:?}");
    assert_eq!(back.samples.len(), 2);
}

/// The text a set was saved as before 0.5.0: the project and its recordings as base64 WAV.
fn old_set(c: &Controller) -> String {
    use base64::Engine as _;
    let b64 = base64::engine::general_purpose::STANDARD;
    let samples = c.samples().iter().map(|(id, s)| (*id, b64.encode(sampling::to_wav_bytes(s)))).collect();
    serde_json::to_string(&mjolnir_engine::controller::ProjectFile { format: "yggdrasil/1".into(), project: c.project.clone(), samples }).unwrap()
}

#[test]
fn every_mode_plays_and_grains_are_the_granular_player() {
    let (mut c, _e) = controller();
    let (id, _) = c.add_recording(&note(262.0, 1.0, 32000), 32000).unwrap();
    let t = c.add_sample_track(id, SampleMode::Keys).unwrap();
    for mode in SamplerMode::ALL {
        let s = c.set_sampler(t, SamplerSettings { mode, ..settings(&c, t) }, false).unwrap();
        assert_eq!(s.mode, mode);
        let spec = c.project.tracks[t].instrument.clone();
        let mut inst = Instrument::build(&spec, Some(c.samples()[&id].clone()), SR);
        assert_eq!(matches!(inst, Instrument::Granular(_)), mode == SamplerMode::Grains, "{mode:?}");
        let y = render(&mut inst, &[(0, if mode == SamplerMode::Hits { DRUM_BASE_NOTE } else { 60 }, 24000)], 48000);
        assert!(rms(&y) > 0.01, "{mode:?} is silent");
    }
    // the hits were found when hits were first asked for
    assert!(matches!(&c.project.tracks[t].instrument, InstrumentSpec::Sampler { cuts, .. } if !cuts.is_empty()));
}
