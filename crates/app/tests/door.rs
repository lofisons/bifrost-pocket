//! The one door: actions in as JSON, the project out.

use mjolnir_app::{Action, App};
use mjolnir_engine::engine::Engine;
use serde_json::{json, Value};

fn app() -> (App, Engine) {
    let (engine, endpoints) = Engine::new(48000.0);
    (App::new(endpoints, 48000.0), engine)
}

fn send(app: &mut App, v: Value) -> Result<Value, String> {
    let action: Action = serde_json::from_value(v).expect("an action");
    app.handle(action)
}

#[test]
fn a_refused_action_leaves_no_step_of_undo() {
    let (mut app, _engine) = app();
    send(&mut app, json!({ "type": "new_project" })).unwrap();
    send(&mut app, json!({ "type": "set_bpm", "bpm": 101.0 })).unwrap();
    assert!(send(&mut app, json!({ "type": "remove_track", "track": 99 })).is_err());
    send(&mut app, json!({ "type": "undo" })).unwrap();
    let p = send(&mut app, json!({ "type": "get_project" })).unwrap();
    assert_ne!(p["bpm"], json!(101.0), "the undo took back the tempo, not the refusal");
}

#[test]
fn measure_answers_at_the_door_and_changes_nothing() {
    let (mut app, _engine) = app();
    send(&mut app, json!({ "type": "open_demo" })).unwrap();
    let before = send(&mut app, json!({ "type": "get_project" })).unwrap();
    let m = send(&mut app, json!({ "type": "measure" })).unwrap();
    assert!(m["lufs"].as_f64().unwrap() < 0.0);
    assert!(m["notes"].is_array());
    assert_eq!(m["genre"], "lofi");
    let after = send(&mut app, json!({ "type": "get_project" })).unwrap();
    assert_eq!(before["history"], after["history"], "nothing to undo");
}

#[test]
fn the_tuner_opens_hears_and_closes_at_the_door() {
    let (mut app, mut engine) = app();
    send(&mut app, json!({ "type": "open_demo" })).unwrap();
    send(&mut app, json!({ "type": "play" })).unwrap();
    let tunings = send(&mut app, json!({ "type": "tunings" })).unwrap();
    assert_eq!(tunings[0]["notes"], json!([40, 45, 50, 55, 59, 64]));
    assert!(tunings[0]["es"].as_str().unwrap().contains("guitarra"));
    send(&mut app, json!({ "type": "tuner", "on": true, "instrument": 0 })).unwrap();
    // an A string, a little sharp
    let hz = 110.0f32 * 2f32.powf(7.0 / 1200.0);
    let mut out = vec![0.0f32; 256];
    for b in 0..800 {
        let mic: Vec<f32> = (0..128).map(|i| 0.4 * (std::f32::consts::TAU * hz * (b * 128 + i) as f32 / 48000.0).sin()).collect();
        engine.input(&mic);
        engine.process(&mut out, 2);
    }
    let status = app.status();
    assert_eq!(status["playing"], false, "the tuner stopped the song");
    assert_eq!(status["tuner"]["string"], 1);
    assert!((status["tuner"]["cents"].as_f64().unwrap() - 7.0).abs() < 2.0, "{}", status["tuner"]);
    send(&mut app, json!({ "type": "tuner", "on": false })).unwrap();
    assert!(app.status().get("tuner").is_none());
}

#[test]
fn undo_names_what_it_takes_back() {
    let (mut app, _engine) = app();
    send(&mut app, json!({ "type": "new_project" })).unwrap();
    let p = app.handle_json(br#"{ "type": "set_bpm", "bpm": 101 }"#).unwrap();
    assert_eq!(p["history"]["undo_name"], "set_bpm");
    let p = app.handle_json(br#"{ "type": "undo" }"#).unwrap();
    assert_eq!(p["history"]["redo_name"], "set_bpm");
    assert!(p["history"]["undo_name"].is_null());
    // a gesture opens one step and names it; what it sends after is inside it
    app.handle_json(br#"{ "type": "checkpoint", "name": "move_clip" }"#).unwrap();
    let p = app.handle_json(br#"{ "type": "set_bpm", "bpm": 99 }"#).unwrap();
    assert_eq!(p["history"]["undo_name"], "move_clip");
}

#[test]
fn adding_moving_bypassing_and_removing_an_effect_are_each_a_step_of_undo_while_playing() {
    let (mut app, mut engine) = app();
    send(&mut app, json!({ "type": "open_demo" })).unwrap();
    send(&mut app, json!({ "type": "play" })).unwrap();
    let mut buf = vec![0.0f32; 512];
    let mut run = |e: &mut Engine| {
        for _ in 0..8 {
            e.process(&mut buf, 2);
        }
    };
    let fx = |p: &Value| p["tracks"][1]["effects"].as_array().map(|a| a.iter().map(|e| (e["kind"].as_str().unwrap().to_owned(), e["on"].as_bool().unwrap())).collect::<Vec<_>>()).unwrap_or_default();
    let names = |v: &[(&str, bool)]| v.iter().map(|(k, on)| (k.to_string(), *on)).collect::<Vec<_>>();

    for kind in ["pitch_shift", "tape_echo", "lo_fi"] {
        send(&mut app, json!({ "type": "add_effect", "track": 1, "kind": kind })).unwrap();
        run(&mut engine);
    }
    assert!(send(&mut app, json!({ "type": "add_effect", "track": 1, "kind": "lo_fi" })).is_err(), "three at most");
    let p = send(&mut app, json!({ "type": "move_effect", "track": 1, "from": 2, "to": 0 })).unwrap();
    assert_eq!(fx(&p), names(&[("lo_fi", true), ("pitch_shift", true), ("tape_echo", true)]));
    run(&mut engine);
    // a knob turned is live (the interface opens the step), bypass is a step
    assert!(send(&mut app, json!({ "type": "set_effect", "track": 1, "index": 1, "param": 0, "value": 7 })).unwrap().is_null());
    let p = send(&mut app, json!({ "type": "set_effect", "track": 1, "index": 2, "on": false })).unwrap();
    assert_eq!(fx(&p)[2], ("tape_echo".into(), false));
    assert_eq!(p["tracks"][1]["effects"][1]["values"][0], json!(7.0));
    run(&mut engine);
    let p = send(&mut app, json!({ "type": "remove_effect", "track": 1, "index": 0 })).unwrap();
    assert_eq!(fx(&p), names(&[("pitch_shift", true), ("tape_echo", false)]));
    run(&mut engine);

    let undo = |app: &mut App| send(app, json!({ "type": "undo" })).unwrap();
    assert_eq!(fx(&undo(&mut app)), names(&[("lo_fi", true), ("pitch_shift", true), ("tape_echo", false)]), "removed");
    assert_eq!(fx(&undo(&mut app)), names(&[("lo_fi", true), ("pitch_shift", true), ("tape_echo", true)]), "bypassed");
    assert_eq!(fx(&undo(&mut app)), names(&[("pitch_shift", true), ("tape_echo", true), ("lo_fi", true)]), "moved");
    assert_eq!(fx(&undo(&mut app)), names(&[("pitch_shift", true), ("tape_echo", true)]), "added");
    run(&mut engine);
    assert!(engine.song_tick() > 0.0, "still playing");

    // the master's own
    let p = send(&mut app, json!({ "type": "add_effect", "kind": "tape_echo" })).unwrap();
    assert_eq!(p["master_effects"][0]["kind"], "tape_echo");
    let info = send(&mut app, json!({ "type": "info" })).unwrap();
    assert_eq!(info["catalog"]["effects"].as_array().map(|a| a.len()), Some(4), "the three to add and the mix chain: {info}");
}

#[test]
fn a_loop_of_chords_kept_in_a_section_keeps_its_chords_in_the_project_in_the_same_step() {
    let (mut app, _engine) = app();
    send(&mut app, json!({ "type": "new_project" })).unwrap();
    let notes = json!([{ "start": 0, "length": 96, "pitch": 57, "velocity": 0.8 }]);
    let chords = json!({ "mode": "major", "bars": ["I", "V", "vi", "IV"] });
    let p = send(&mut app, json!({ "type": "write_loop", "track": 1, "slot": 1, "bars": 4, "notes": notes, "section": 1, "chords": chords })).unwrap();
    assert_eq!(p["scenes"][1]["chords"], chords);
    assert!(p["scenes"][0].get("chords").is_none(), "only that section");
    // saved and opened again: the section still says them
    let saved = send(&mut app, json!({ "type": "save_project" })).unwrap();
    let opened = send(&mut app, json!({ "type": "open_project", "lf": saved["lf"] })).unwrap();
    let opened = if opened.get("project").is_some() { opened["project"].clone() } else { opened };
    assert_eq!(opened["scenes"][1]["chords"], chords, "kept in the file");
    // one undo takes back the loop and the chords
    send(&mut app, json!({ "type": "write_loop", "track": 1, "slot": 2, "bars": 4, "notes": [], "section": 2, "chords": { "mode": "minor", "bars": ["i"] } })).unwrap();
    let p = send(&mut app, json!({ "type": "undo" })).unwrap();
    let p = if p.get("project").is_some() { p["project"].clone() } else { p };
    assert!(p["scenes"][2].get("chords").is_none());
    assert!(p["tracks"][1]["slots"][2].is_null());
    assert_eq!(p["scenes"][1]["chords"], chords);
}
