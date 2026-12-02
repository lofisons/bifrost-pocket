//! What each program costs alone, holding a four-note chord, and what its
//! effects add: to find what to give up first if the budget is missed.
use std::time::Instant;
use valkyria_engine::{params, preset, Engine, Event, EventKind, Service, Shared};

fn cost(name: &str, fx_off: bool) -> f64 {
    let s = Shared::new();
    preset::load(&s, name).unwrap();
    s.set(params::idx("fx.reverb.on"), 0.0);
    if fx_off {
        for fx in ["drive", "tremolo", "flanger", "phaser", "chorus", "delay", "comp", "eq", "reverb"] {
            s.set(params::idx(&format!("fx.{fx}.on")), 0.0);
        }
    }
    let mut e = Engine::new(48000.0, s.clone());
    let mut sv = Service::new(s.clone());
    sv.tick();
    let (mut l, mut r) = (vec![0.0f32; 128], vec![0.0f32; 128]);
    let on: Vec<Event> = [57u8, 60, 64, 67].iter().map(|n| Event { offset: 0, kind: EventKind::NoteOn { note: *n, vel: 0.8 } }).collect();
    e.process(&on, &mut l, &mut r);
    sv.tick();
    for _ in 0..100 {
        e.process(&[], &mut l, &mut r);
    }
    let t = Instant::now();
    for _ in 0..2000 {
        e.process(&[], &mut l, &mut r);
    }
    t.elapsed().as_secs_f64() / 2000.0 / (128.0 / 48000.0) * 100.0
}

fn main() {
    for p in valkyria_engine::preset::factory() {
        let s = Shared::new();
        preset::load(&s, &p.name).unwrap();
        let on: Vec<&str> = ["drive", "tremolo", "flanger", "phaser", "chorus", "delay", "comp", "eq", "reverb"]
            .into_iter()
            .filter(|fx| s.get(params::idx(&format!("fx.{fx}.on"))) >= 0.5)
            .collect();
        println!("{:<20} {:>5.2} %   without effects {:>5.2} %   {:?}", p.name, cost(&p.name, false), cost(&p.name, true), on);
    }
}
