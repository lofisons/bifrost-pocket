//! *mix it* on a small song: in each of the nine genres it lands on the
//! genre's loudness, under the ceiling; kits and the bass shelf are known
//! without asking; a locked track is untouched; it is one step of undo.
use std::collections::HashMap;

use freya_engine::model::Genre;
use freya_engine::presets;
use mjolnir_app::mix::{apply, plan};
use mjolnir_app::{Action, App};
use mjolnir_engine::effects::EffectKind;
use mjolnir_engine::engine::Engine;
use mjolnir_engine::export;
use mjolnir_engine::loudness::LiveLoudness;
use mjolnir_engine::model::Project;

const SR: u32 = 44_100;

fn song() -> Project {
    let mut p = Project::starter();
    p.normalize();
    p
}

fn loudness(p: &Project) -> (f32, f32) {
    let mix = export::render(p, &HashMap::new(), SR, None, 0.5);
    let mut l = LiveLoudness::new(SR as f32);
    for f in mix.chunks_exact(2) {
        l.push(f[0], f[1]);
    }
    (l.integrated(), l.true_peak_db())
}

#[test]
fn a_small_song_mixed_in_each_genre_lands_on_its_loudness_under_the_ceiling() {
    let p = song();
    assert!(p.song.length_bars() > 0, "the starter has a song");
    let mut report = Vec::new();
    for g in Genre::ALL {
        let mut mixed = p.clone();
        let plan = plan(&p, &HashMap::new(), SR, *g).unwrap();
        apply(&mut mixed, &plan);
        let (lufs, peak) = loudness(&mixed);
        let target = presets::master(*g).target_lufs;
        report.push(format!("{:>13}: {lufs:.2} LUFS (aiming {target}), true peak {peak:.2} dBTP; the plan said {} / {}", g.id(), plan.lufs, plan.true_peak));
        assert!((lufs - target).abs() <= 0.5, "{}", report.join("\n"));
        assert!(peak < -1.0, "{}", report.join("\n"));
    }
    println!("{}", report.join("\n"));
}

#[test]
fn a_kit_is_mixed_as_drums_and_a_bass_shelf_sound_as_bass_without_asking() {
    let mut p = song();
    // names that say nothing: the sound decides
    for t in &mut p.tracks {
        t.name = "Track".into();
    }
    let plan = plan(&p, &HashMap::new(), SR, Genre::Lofi).unwrap();
    let role = |id: u32| plan.tracks.iter().find(|t| t.id == id).map(|t| t.role.clone());
    assert_eq!(role(p.tracks[0].id).as_deref(), Some("drums"));
    assert_eq!(role(p.tracks[1].id).as_deref(), Some("bass"));
    assert_eq!(role(p.tracks[2].id).as_deref(), Some("keys"));
}

#[test]
fn mix_it_is_one_step_of_undo_named_after_the_genre_and_skips_a_locked_track() {
    let (_engine, endpoints) = Engine::new(SR as f32);
    let mut app = App::new(endpoints, SR as f32);
    app.ctrl.load(song(), HashMap::new());
    app.handle(Action::SetMixLock { track: 1, locked: true }).unwrap();
    let before = app.ctrl.project.clone();
    let v = app.handle_json(br#"{"type":"mix_it","genre":"trap"}"#).unwrap();
    assert_eq!(v["history"]["undo_name"], "mix (trap)");
    let p = &app.ctrl.project;
    assert_eq!(p.mix_genre.as_deref(), Some("trap"));
    assert_eq!(p.tracks[1], before.tracks[1], "the locked track is untouched");
    assert_ne!(p.tracks[0], before.tracks[0]);
    assert_eq!(p.tracks[0].effects[0].kind, EffectKind::MixChain);
    assert_eq!(p.master_effects[0].kind, EffectKind::MixChain);
    app.handle(Action::Undo).unwrap();
    assert_eq!(app.ctrl.project.tracks, before.tracks, "one undo takes the whole mix back");
    assert_eq!(app.ctrl.project.master, before.master);
    assert_eq!(app.ctrl.project.master_effects, before.master_effects);
    assert_eq!(app.ctrl.project.mix_genre, before.mix_genre);
}

#[test]
fn an_older_set_without_marks_or_locks_still_opens() {
    let old = r#"{"name":"old","bpm":90.0,"swing":0.0,"scale":{"root":0,"kind":"minor"},"tracks":[],"scenes":[],"master":{"volume":0.8,"vinyl":0.0,"tape":0.0,"warmth":0.0},"next_track_id":1}"#;
    let p: Project = serde_json::from_str(old).unwrap();
    assert!(p.mix_marks.is_empty() && p.mix_genre.is_none());
}
