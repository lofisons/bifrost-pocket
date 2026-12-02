//! The audio thread must never ask the system for memory: this counts.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

use valkyria_engine::json::Value;
use valkyria_engine::params;
use valkyria_engine::{Engine, Event, EventKind, Service, Shared};

struct Counting;
static COUNT: AtomicUsize = AtomicUsize::new(0);
thread_local! { static WATCH: Cell<bool> = const { Cell::new(false) }; }

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if WATCH.try_with(|w| w.get()).unwrap_or(false) {
            COUNT.fetch_add(1, Relaxed);
        }
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        if WATCH.try_with(|w| w.get()).unwrap_or(false) {
            COUNT.fetch_add(1, Relaxed);
        }
        System.dealloc(p, l)
    }
}

#[global_allocator]
static A: Counting = Counting;

#[test]
fn the_audio_thread_never_allocates_or_frees() {
    let s = Shared::new();
    let set = |id: &str, v: &str| s.set_id(id, &Value::Str(v.to_string())).unwrap();
    for sec in params::SECTIONS {
        s.set(params::idx(&format!("{sec}.on")), 1.0);
    }
    for fx in ["drive", "tremolo", "flanger", "phaser", "chorus", "delay", "comp", "eq", "reverb"] {
        s.set(params::idx(&format!("fx.{fx}.on")), 1.0);
    }
    s.set(params::idx("osc_b.on"), 1.0);
    s.set(params::idx("osc_a.unison"), 5.0);
    s.set(params::idx("sub.on"), 1.0);
    s.set(params::idx("noise.on"), 1.0);
    s.set(params::idx("flt2.on"), 1.0);
    set("mod1.src", "LFO 1");
    set("mod1.dst", "Filter 1 Cutoff");
    s.set(params::idx("mod1.amt"), 0.4);
    set("mod2.src", "Macro 1");
    set("mod2.dst", "Reverb Mix");
    s.set(params::idx("mod2.amt"), 0.4);

    let mut engine = Engine::new(48000.0, s.clone());
    let mut service = Service::new(s.clone());
    service.tick();
    let (mut l, mut r) = (vec![0.0f32; 512], vec![0.0f32; 512]);
    engine.process(&[], &mut l, &mut r);

    let mut total = 0;
    for round in 0..400u32 {
        // between blocks, other threads change things and build things
        if round % 40 == 7 {
            s.set(params::idx("osc_a.table"), (round / 40 % 6) as f32);
            s.set(params::idx("sample.sound"), (round / 40 % 5) as f32);
            s.edit_extras(|x| x.lfo_shapes[0].clear());
            service.tick();
        }
        if round % 13 == 0 {
            s.push_event(EventKind::NoteOn { note: 40 + (round % 30) as u8, vel: 0.7 });
        }
        let events = [
            Event { offset: 3, kind: EventKind::NoteOn { note: 48 + (round % 24) as u8, vel: 0.8 } },
            Event { offset: 200, kind: EventKind::NoteOff { note: 48 + ((round + 20) % 24) as u8 } },
            Event { offset: 300, kind: EventKind::Sustain(round % 50 < 25) },
            Event { offset: 400, kind: EventKind::PitchBend((round % 9) as f32 / 9.0 - 0.5) },
        ];
        let before = COUNT.load(Relaxed);
        WATCH.with(|w| w.set(true));
        engine.process(&events, &mut l, &mut r);
        WATCH.with(|w| w.set(false));
        total += COUNT.load(Relaxed) - before;
        assert!(l.iter().chain(&r).all(|x| x.is_finite()), "round {round}");
    }
    assert_eq!(total, 0, "the audio thread allocated or freed {total} times");
}
