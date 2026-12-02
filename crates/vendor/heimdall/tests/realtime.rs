//! The tuner listens on the audio path: pushing the input and reading the
//! pitch never ask the system for memory.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use heimdall::{tunings, Tuner};

struct Counting;
thread_local! {
    static WATCH: Cell<bool> = const { Cell::new(false) };
    static COUNT: Cell<usize> = const { Cell::new(0) };
}
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if WATCH.try_with(|w| w.get()).unwrap_or(false) {
            let _ = COUNT.try_with(|c| c.set(c.get() + 1));
        }
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        if WATCH.try_with(|w| w.get()).unwrap_or(false) {
            let _ = COUNT.try_with(|c| c.set(c.get() + 1));
        }
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static A: Counting = Counting;

#[test]
fn listening_never_allocates() {
    let _ = tunings();
    let mut t = Tuner::new(48_000.0);
    let mut block = [0.0f32; 128];
    let mut phase = 0.0f32;
    let mut heard = 0;
    WATCH.with(|w| w.set(true));
    for _ in 0..2000 {
        for x in block.iter_mut() {
            phase = (phase + 110.0 / 48_000.0).fract();
            *x = (phase * std::f32::consts::TAU).sin() * 0.5;
        }
        t.push(&block);
        if t.reading().is_some() {
            heard += 1;
        }
    }
    WATCH.with(|w| w.set(false));
    assert!(heard > 0);
    assert_eq!(COUNT.with(|c| c.get()), 0, "the tuner allocated on the audio path");
}
