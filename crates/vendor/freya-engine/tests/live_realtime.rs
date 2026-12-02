//! The live channel on an audio thread: once it is made, playing it and
//! turning its knobs never asks the system for memory.

use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use freya_engine::live::{Channel, Settings};
use freya_engine::model::{Genre, Role};

struct Counting;
static WATCH: AtomicBool = AtomicBool::new(false);
static COUNT: AtomicUsize = AtomicUsize::new(0);

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        if WATCH.load(Ordering::Relaxed) {
            COUNT.fetch_add(1, Ordering::Relaxed);
        }
        System.alloc(layout)
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout)
    }
}

#[global_allocator]
static ALLOC: Counting = Counting;

#[test]
fn playing_and_changing_everything_never_allocates() {
    let sr = 44100.0;
    let mut c = Channel::new(sr, Settings::default());
    let mut l = vec![0.0f32; 512];
    let mut r = vec![0.0f32; 512];
    let mut seed = 1u32;
    WATCH.store(true, Ordering::Relaxed);
    let mut block = 0usize;
    for g in Genre::ALL {
        for role in Role::ALL {
            for step in 0..12 {
                for (a, b) in l.iter_mut().zip(r.iter_mut()) {
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    *a = ((seed >> 8) as f32 / (1 << 24) as f32 - 0.5) * 0.6;
                    *b = *a * 0.5;
                }
                c.set(Settings { genre: *g, role: *role, amount: step as f32 / 11.0, space: 1.0 - step as f32 / 11.0, input_db: step as f32 - 6.0, output_db: 3.0 - step as f32 });
                if block.is_multiple_of(40) {
                    c.relearn();
                }
                c.set_bypass(block.is_multiple_of(7));
                c.process(&mut l, &mut r);
                block += 1;
                assert!(l.iter().chain(&r).all(|s| s.is_finite() && s.abs() < 20.0), "{g:?} {role:?}");
            }
        }
    }
    WATCH.store(false, Ordering::Relaxed);
    assert_eq!(COUNT.load(Ordering::Relaxed), 0, "the audio path asked for memory");
}
