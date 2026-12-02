//! What `measure` finds, on sounds made to have each problem.
use mjolnir_app::measure::{judge, measure};
use mjolnir_engine::model::{Project, TrackKind, InstrumentSpec, SynthPreset};
use std::collections::HashMap;

const SR: u32 = 48_000;

fn project(names: &[&str]) -> Project {
    let mut p = Project::blank();
    p.tracks.clear();
    for n in names {
        p.add_track(TrackKind::Melodic, InstrumentSpec::Synth { preset: SynthPreset::ALL[0] });
        p.tracks.last_mut().unwrap().name = n.to_string();
    }
    p
}

fn tone(seconds: f32, amp: f32, phase_flip: bool, square: bool) -> Vec<f32> {
    (0..(seconds * SR as f32) as usize)
        .flat_map(|i| {
            let s = (std::f32::consts::TAU * 220.0 * i as f32 / SR as f32).sin();
            let s = if square { s.signum() } else { s } * amp;
            [s, if phase_flip { -s } else { s }]
        })
        .collect()
}

#[test]
fn clipping_out_of_phase_and_silent_tracks_each_get_their_note_in_both_languages() {
    let p = project(&["Loud", "Flip", "Ghost", "Fine"]);
    let stems = vec![(0, tone(4.0, 1.0, false, true)), (1, tone(4.0, 0.3, true, false)), (2, vec![0.0; SR as usize * 8]), (3, tone(4.0, 0.2, false, false))];
    let mix = tone(4.0, 0.3, false, false);
    let m = judge(&p, SR, &mix, &stems);
    let find = |code: &str, track: usize| m.notes.iter().find(|n| n.code == code && n.track == Some(track));
    let clip = find("clipped", 0).expect("the loud track clips");
    assert!(clip.en.contains("loud") && clip.en.contains('→') && clip.es.contains("loud") && clip.es.contains("satura"), "{clip:?}");
    let phase = find("phase", 1).expect("the flipped track cancels");
    assert!(phase.en.contains("flip") && phase.es.contains("flip"));
    let silent = find("silent", 2).expect("the ghost is silent");
    assert!(silent.es.contains("no suena"));
    assert!(m.notes.iter().all(|n| n.track != Some(3) || n.code == "rumble"), "the fine track has nothing");
    for n in &m.notes {
        assert!(!n.en.is_empty() && !n.es.is_empty() && n.en.contains('→') && n.es.contains('→'), "{n:?}");
    }
}

#[test]
fn a_song_too_quiet_for_its_genre_is_told_to_mix_again() {
    let mut p = project(&["Keys"]);
    p.mix_genre = Some("trap".into());
    let m = judge(&p, SR, &tone(6.0, 0.05, false, false), &[]);
    assert_eq!(m.genre, "trap");
    let n = m.notes.iter().find(|n| n.code == "loudness").expect("a loudness note");
    assert!(n.en.contains("too quiet for trap"), "{}", n.en);
    assert!(n.es.contains("demasiado baja para trap"));
    assert!(m.lufs < -20.0);
}

#[test]
fn the_demo_song_measures() {
    let mut p = Project::starter();
    p.normalize();
    let m = measure(&p, &HashMap::new(), 22_050);
    assert!(m.lufs > -40.0 && m.lufs < 0.0, "{}", m.lufs);
    assert!(m.true_peak <= 0.5);
}
