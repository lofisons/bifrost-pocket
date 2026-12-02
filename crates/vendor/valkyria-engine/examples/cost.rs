//! What the sound costs: nanoseconds per sample of a few heavy programs.
//!
//!   cargo run --release -p valkyria-engine --example cost

use std::time::Instant;

use valkyria_engine::json::Value;
use valkyria_engine::{params, Engine, Event, EventKind, Service, Shared};

fn measure(name: &str, setup: &[(&str, &str)], notes: &[u8]) {
    let s = Shared::new();
    s.set(params::idx("piano.on"), 0.0);
    for (id, v) in setup {
        s.set_id(id, &Value::Str(v.to_string())).unwrap();
    }
    let sr = 48000.0;
    let mut e = Engine::new(sr, s.clone());
    let mut service = Service::new(s.clone());
    service.tick();
    let (mut l, mut r) = (vec![0.0f32; 256], vec![0.0f32; 256]);
    let on: Vec<Event> = notes.iter().map(|n| Event { offset: 0, kind: EventKind::NoteOn { note: *n, vel: 0.8 } }).collect();
    e.process(&on, &mut l, &mut r);
    service.tick();
    let blocks = 2000;
    let t = Instant::now();
    let mut peak = 0.0f32;
    for _ in 0..blocks {
        e.process(&[], &mut l, &mut r);
        peak = l.iter().fold(peak, |a, x| a.max(x.abs()));
    }
    let ns = t.elapsed().as_nanos() as f64 / (blocks * 256) as f64;
    // one sample lasts 20833 ns at 48 kHz
    println!("{name:<44} {ns:>8.0} ns/sample  {:>5.1} % of one core   peak {peak:.2}", ns / 20833.0 * 100.0);
}

fn main() {
    let chord = [36, 43, 48, 52, 55, 60, 64, 67];
    measure("synth: 1 osc, 8 notes", &[("synth.on", "on")], &chord);
    measure(
        "synth: 2 osc x 7 unison, 2 filters, 8 notes",
        &[("synth.on", "on"), ("osc_b.on", "on"), ("osc_a.unison", "7"), ("osc_b.unison", "7"), ("flt2.on", "on"), ("sub.on", "on")],
        &chord,
    );
    measure(
        "synth: 2 osc x 16 unison FM, 8 notes",
        &[("synth.on", "on"), ("osc_b.on", "on"), ("osc_a.unison", "16"), ("osc_b.unison", "16"), ("osc_a.warp", "FM"), ("osc_a.warp_amt", "0.5")],
        &chord,
    );
    measure("piano: 8 notes", &[("piano.on", "on")], &chord);
    measure("organ: 8 notes", &[("organ.on", "on")], &chord);
    measure("sample: 8 notes", &[("sample.on", "on")], &chord);
    measure(
        "all four sections, every effect, 8 notes",
        &[
            ("piano.on", "on"), ("organ.on", "on"), ("synth.on", "on"), ("sample.on", "on"), ("fx.drive.on", "on"),
            ("fx.tremolo.on", "on"), ("fx.flanger.on", "on"), ("fx.phaser.on", "on"), ("fx.chorus.on", "on"),
            ("fx.delay.on", "on"), ("fx.comp.on", "on"), ("fx.eq.on", "on"), ("fx.reverb.on", "on"),
        ],
        &chord,
    );
}
