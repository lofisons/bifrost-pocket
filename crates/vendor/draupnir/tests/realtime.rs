//! Draupnir processes on the audio path without asking the system for memory.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use lazy_core::plug::{Block, Note, Piece, Transport};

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

/// Run `blocks` blocks of a sine through `piece`, counting allocations.
fn run<P: Piece>(piece: &mut P, shared: &P::Shared, blocks: usize, notes: bool) -> (usize, f32) {
    let (mut il, mut ir, mut ol, mut or) = ([0.0f32; 128], [0.0f32; 128], [0.0f32; 128], [0.0f32; 128]);
    let mut phase = 0.0f32;
    let mut peak = 0.0f32;
    WATCH.with(|w| w.set(true));
    for b in 0..blocks {
        if notes && b % 40 == 0 {
            piece.note(shared, Note::On { key: 60 + (b / 40 % 12) as u8, vel: 0.8 });
        }
        if notes && b % 40 == 20 {
            piece.note(shared, Note::Off { key: 60 + (b / 40 % 12) as u8 });
        }
        for i in 0..128 {
            phase = (phase + 220.0 / 48_000.0).fract();
            il[i] = (phase * std::f32::consts::TAU).sin() * 0.5;
            ir[i] = il[i];
        }
        let mut block = Block { in_l: &il, in_r: &ir, out_l: &mut ol, out_r: &mut or, transport: Transport { playing: true, bpm: 120.0 } };
        piece.process(shared, &mut block);
        peak = ol.iter().chain(or.iter()).fold(peak, |m, v| m.max(v.abs()));
    }
    WATCH.with(|w| w.set(false));
    (COUNT.with(|c| c.get()), peak)
}

#[test]
fn processing_never_allocates() {
    let shared = draupnir::Shared::default();
    let mut piece = draupnir::Draupnir::new(48_000.0, 128, &shared);
    let (count, peak) = run(&mut piece, &shared, 3000, false);
    assert!(peak.is_finite());
    assert_eq!(count, 0, "draupnir allocated on the audio path");
}
