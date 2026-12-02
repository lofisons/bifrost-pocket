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
