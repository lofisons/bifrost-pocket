//! The sampler plays on the audio path without asking the system for memory,
//! and takes and gives a sound as a WAV file's bytes.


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
fn run<P: Piece>(piece: &mut P, shared: &P::Shared, blocks: usize, notes: bool, base: u8) -> (usize, f32) {
    let (mut il, mut ir, mut ol, mut or) = ([0.0f32; 128], [0.0f32; 128], [0.0f32; 128], [0.0f32; 128]);
    let mut phase = 0.0f32;
    let mut peak = 0.0f32;
    WATCH.with(|w| w.set(true));
    for b in 0..blocks {
        if notes && b % 40 == 0 {
            piece.note(shared, Note::On { key: base + (b / 40 % 4) as u8, vel: 0.8 });
        }
        if notes && b % 40 == 20 {
            piece.note(shared, Note::Off { key: base + (b / 40 % 4) as u8 });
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

use muninn::{Cut, Sample};

fn tone() -> Sample {
    let l: Vec<f32> = (0..48_000).map(|i| (i as f32 * 440.0 / 48_000.0 * std::f32::consts::TAU).sin() * 0.5).collect();
    Sample::new("tone", 48_000, l.clone(), l)
}

#[test]
fn playing_never_allocates() {
    let shared = muninn::Shared::default();
    shared.set_sample(tone());
    for mode in [muninn::KEYS, muninn::ONE_SHOT, muninn::HITS] {
        shared.values.set(muninn::MODE, mode as f64);
        shared.values.set(muninn::LOOP, 1.0);
        let mut piece = muninn::Muninn::new(48_000.0, 128, &shared);
        // the first block takes the sound in; count from then on
        let _ = run(&mut piece, &shared, 1, false, 60);
        COUNT.with(|c| c.set(0));
        let (count, peak) = run(&mut piece, &shared, 2000, true, if mode == muninn::HITS { muninn::FIRST_HIT_KEY } else { 60 });
        assert!(peak > 0.01, "mode {mode} made no sound");
        assert_eq!(count, 0, "the sampler allocated on the audio path in mode {mode}");
    }
}

#[test]
fn a_sound_goes_in_and_out_as_bytes() {
    let s = tone();
    let bytes = s.wav_bytes(&Cut::whole(&s), 16);
    let back = Sample::from_bytes("back", &bytes).unwrap();
    assert_eq!(back.frames(), s.frames());
    assert!(back.is_mono());
    let worst = s.l.iter().zip(&back.l).fold(0.0f32, |m, (a, b)| m.max((a - b).abs()));
    assert!(worst < 1e-3, "{worst}");
    assert!(Sample::from_bytes("nothing", b"RIFF").is_err());
    let b24 = s.wav_bytes(&Cut::whole(&s), 24);
    assert!(b24.len() > bytes.len());
}
