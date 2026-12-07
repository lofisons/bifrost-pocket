//! *compare* (ticket 16): held, the song plays without every mix chain at the
//! gain the mix kept for it, as loud as the mix and under the ceiling; let go,
//! the mix comes back without a click; nothing in the project changes and
//! nothing is added to undo.
use std::collections::HashMap;

use freya_engine::model::Genre;
use mjolnir_app::mix::{apply, plan};
use mjolnir_app::{Action, App};
use mjolnir_engine::engine::Engine;
use mjolnir_engine::export::Bounce;
use mjolnir_engine::loudness::LiveLoudness;
use mjolnir_engine::model::Project;

const SR: u32 = 44_100;

fn mixed(genre: Genre) -> Project {
    let mut p = Project::starter();
    p.normalize();
    let plan = plan(&p, &HashMap::new(), SR, genre).unwrap();
    apply(&mut p, &plan);
    p
}

/// The whole song, compared from `from` to `to` (seconds), or not at all.
fn bounce(p: &Project, compare: Option<(f32, f32)>) -> Vec<f32> {
    let mut b = Bounce::new(p, &HashMap::new(), SR, None, 0.5, None);
    let gain = p.mix_compare_db.unwrap_or(0.0);
    let at = |s: f32| (s * SR as f32) as usize;
    match compare {
        None => while !b.step(1 << 20) {},
        Some((from, to)) => {
            b.step(at(from));
            b.compare(true, gain);
            b.step(at(to) - at(from));
            b.compare(false, gain);
            while !b.step(1 << 20) {}
        }
    }
    b.out
}

fn loudness(mix: &[f32]) -> (f32, f32) {
    let mut l = LiveLoudness::new(SR as f32);
    for f in mix.chunks_exact(2) {
        l.push(f[0], f[1]);
    }
    (l.integrated(), l.true_peak_db())
}

#[test]
fn held_the_song_is_as_loud_as_the_mix_and_under_the_ceiling() {
    let mut report = Vec::new();
    for g in [Genre::Lofi, Genre::Acoustic, Genre::Trap] {
        let p = mixed(g);
        let gain = p.mix_compare_db.expect("the mix keeps compare's gain");
        let (mix, _) = loudness(&bounce(&p, None));
        // compared the whole way through
        let (held, peak) = loudness(&bounce(&p, Some((0.0, 1000.0))));
        report.push(format!("{:>9}: mix {mix:.2} LUFS, compared {held:.2} LUFS at {gain:+.1} dB, true peak {peak:.2} dBTP", g.id()));
        assert!((held - mix).abs() <= 0.5, "{}", report.join("\n"));
        assert!(peak < -1.0, "{}", report.join("\n"));
    }
    println!("{}", report.join("\n"));
}

#[test]
fn compare_changes_what_is_heard_and_letting_go_brings_the_mix_back_without_a_click() {
    let p = mixed(Genre::Trap);
    let plain = bounce(&p, None);
    let (from, to) = (6.0, 12.0);
    let compared = bounce(&p, Some((from, to)));
    let at = |s: f32| 2 * (s * SR as f32) as usize;
    // while held it is another sound; before, the same
    assert_eq!(&plain[..at(from - 0.1)], &compared[..at(from - 0.1)]);
    let differs = plain[at(from + 0.5)..at(to)].iter().zip(&compared[at(from + 0.5)..at(to)]).filter(|(a, b)| (*a - *b).abs() > 1e-3).count();
    assert!(differs > at(1.0), "compare is heard: {differs} samples differ");
    // the steepest step around each switch is no steeper than the music's own
    let step = |s: &[f32]| s.chunks_exact(2).collect::<Vec<_>>().windows(2).map(|w| (w[1][0] - w[0][0]).abs().max((w[1][1] - w[0][1]).abs())).fold(0.0f32, f32::max);
    let music = step(&plain);
    for edge in [from, to] {
        let around = &compared[at(edge - 0.05)..at(edge + 0.05)];
        assert!(step(around) <= music, "at {edge} s: a step of {} where the music's steepest is {music}", step(around));
    }
    // and after letting go (and the 20 ms ease), the mix is back: as loud
    let (after, _) = loudness(&compared[at(to + 1.0)..]);
    let (same, _) = loudness(&plain[at(to + 1.0)..]);
    assert!((after - same).abs() < 0.2, "{after} vs {same}");
}

#[test]
fn comparing_changes_nothing_in_the_project_and_adds_nothing_to_undo() {
    let (_engine, endpoints) = Engine::new(SR as f32);
    let mut app = App::new(endpoints, SR as f32);
    app.ctrl.load(mixed(Genre::Pop), HashMap::new());
    app.handle(Action::SetMixLock { track: 0, locked: true }).unwrap();
    let before = app.ctrl.project.clone();
    let undo = app.ctrl.undo_name().map(str::to_owned);
    let on = app.handle_json(br#"{"type":"compare","on":true}"#).unwrap();
    assert!(on.is_null(), "a live action: no project in the answer");
    app.handle_json(br#"{"type":"compare","on":false}"#).unwrap();
    assert_eq!(app.ctrl.project, before);
    assert_eq!(app.ctrl.undo_name().map(str::to_owned), undo, "nothing was added to undo");
    app.handle(Action::Undo).unwrap();
    assert!(!app.ctrl.project.tracks[0].mix_lock, "the one undo there is takes the lock back");
}

#[test]
fn a_set_from_before_compare_opens_without_its_gain_and_keeps_it_once_mixed() {
    let old = r#"{"name":"old","bpm":90.0,"swing":0.0,"scale":{"root":0,"kind":"minor"},"tracks":[],"scenes":[],"master":{"volume":0.8,"vinyl":0.0,"tape":0.0,"warmth":0.0},"next_track_id":1,"mix_genre":"lofi"}"#;
    let p: Project = serde_json::from_str(old).unwrap();
    assert_eq!(p.mix_compare_db, None);
    let m = mixed(Genre::Lofi);
    let text = serde_json::to_string(&m).unwrap();
    let back: Project = serde_json::from_str(&text).unwrap();
    assert_eq!(back.mix_compare_db, m.mix_compare_db);
    assert!(text.contains("mix_compare_db"));
}
