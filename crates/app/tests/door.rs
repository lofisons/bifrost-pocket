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
