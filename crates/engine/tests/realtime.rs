//! Real-time safety: the audio callback (`Engine::process`) must never
//! allocate or free memory, whatever the user does in the meantime. A
//! counting global allocator records every (de)allocation made while the
//! audio "thread" (here: a flag) is inside `process`.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use mjolnir_engine::controller::Controller;
use mjolnir_engine::engine::Engine;
use mjolnir_engine::model::*;

struct Counting;

// Per-thread, so tests running in parallel cannot disturb each other.
thread_local! {
    static IN_AUDIO: Cell<bool> = const { Cell::new(false) };
    static AUDIO_ALLOCS: Cell<usize> = const { Cell::new(0) };
}

fn record() {
    if IN_AUDIO.try_with(|f| f.get()).unwrap_or(false) {
        let _ = AUDIO_ALLOCS.try_with(|c| c.set(c.get() + 1));
    }
}

fn allocs() -> usize {
    AUDIO_ALLOCS.with(|c| c.get())
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        record();
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        record();
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        record();
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static GLOBAL: Counting = Counting;

fn audio(engine: &mut Engine, buf: &mut [f32], blocks: usize) {
    for _ in 0..blocks {
        IN_AUDIO.with(|f| f.set(true));
        engine.process(buf, 2);
        IN_AUDIO.with(|f| f.set(false));
    }
}

#[test]
fn audio_callback_never_allocates() {
    let (mut engine, ep) = Engine::new(48000.0);
    let mut c = Controller::new(ep, 48000.0);
    let mut buf = vec![0.0f32; 2 * 256];

    // session: launch, play, pads, live notes on every instrument type
    c.launch_scene(1).unwrap();
    c.play();
    audio(&mut engine, &mut buf, 50);
    for t in 0..c.project.tracks.len() {
        for pad in 0..8 {
            c.pad_on(t, pad, 0.9).unwrap();
            audio(&mut engine, &mut buf, 2);
            c.pad_off(t, pad).unwrap();
        }
    }
    // swap every instrument (old ones must leave through the garbage queue)
    for preset in SynthPreset::ALL {
        c.swap_instrument(2, InstrumentSpec::Synth { preset })
            .unwrap();
        c.pad_on(2, 0, 1.0).unwrap();
        audio(&mut engine, &mut buf, 20);
    }
    for kit in DrumKitId::ALL {
        c.swap_instrument(0, InstrumentSpec::Drums { kit }).unwrap();
        audio(&mut engine, &mut buf, 20);
    }
    for texture in TextureKind::ALL {
        c.swap_instrument(
            3,
            InstrumentSpec::Granular {
                texture,
                sample: None,
            },
        )
        .unwrap();
        c.pad_on(3, 0, 1.0).unwrap();
        audio(&mut engine, &mut buf, 40);
    }
    // edit patterns while they play, macros, automation, mixer, master
    c.toggle_step(0, 1, 3, DRUM_BASE_NOTE + 2, 1.0).unwrap();
    c.set_pattern_bars(0, 1, 2).unwrap();
    c.set_macro(1, MacroParam::Cutoff, 0.3).unwrap();
    c.set_automation(
        1,
        1,
        MacroParam::Cutoff,
        vec![
            AutoPoint {
                tick: 0,
                value: 0.1,
            },
            AutoPoint {
                tick: 300,
                value: 0.9,
            },
        ],
    )
    .unwrap();
    c.set_pan(1, -0.5).unwrap();
    c.set_solo(2, true).unwrap();
    c.set_master(Master {
        volume: 0.7,
        vinyl: 0.5,
        tape: 0.5,
        warmth: 0.5,
        ..Master::default()
    });
    c.set_humanize(0, 1.0).unwrap();
    audio(&mut engine, &mut buf, 200);
    // tracks come and go, undo/redo
    c.checkpoint();
    c.add_track(
        TrackKind::Melodic,
        InstrumentSpec::Synth {
            preset: SynthPreset::Pad,
        },
    )
    .unwrap();
    audio(&mut engine, &mut buf, 20);
    c.undo().unwrap();
    audio(&mut engine, &mut buf, 20);
    c.redo().unwrap();
    c.remove_track(4).unwrap();
    audio(&mut engine, &mut buf, 20);
    // song mode, seeking, fades, end of song
    c.set_song_fades(1, 1);
    c.set_song_mode(true);
    c.seek(10);
    audio(&mut engine, &mut buf, 400);
    c.set_song_looping(false);
    audio(&mut engine, &mut buf, 2000);
    c.stop();
    audio(&mut engine, &mut buf, 20);
    c.poll();
    // Pre-roll and its transition to playback must also stay allocation-free.
    c.count_in_bars = 1;
    c.record_notes = true;
    c.play();
    audio(&mut engine, &mut buf, 600);
    c.stop();
    audio(&mut engine, &mut buf, 1);

    assert_eq!(allocs(), 0, "the audio callback allocated or freed memory");
}

#[test]
fn the_counter_catches_allocations() {
    // sanity check of the harness itself
    IN_AUDIO.with(|f| f.set(true));
    let v: Vec<u64> = std::hint::black_box(vec![1, 2, 3]);
    drop(v);
    IN_AUDIO.with(|f| f.set(false));
    assert_eq!(allocs(), 2, "one allocation and one free");
}

#[test]
fn listening_with_the_tuner_and_its_tone_never_allocates() {
    let (mut engine, ep) = Engine::new(48000.0);
    let mut c = Controller::new(ep, 48000.0);
    c.set_tuner(mjolnir_engine::tuner::TunerSettings { on: true, tone: true, ..Default::default() });
    let mut buf = vec![0.0f32; 256];
    let mic: Vec<f32> = (0..128).map(|i| (i as f32 * 0.05).sin() * 0.4).collect();
    // the first blocks take the command
    audio(&mut engine, &mut buf, 4);
    let before = allocs();
    for _ in 0..1000 {
        IN_AUDIO.with(|f| f.set(true));
        engine.input(&mic);
        engine.process(&mut buf, 2);
        IN_AUDIO.with(|f| f.set(false));
    }
    assert_eq!(allocs() - before, 0, "the tuner allocated on the audio path");
}

#[test]
fn effects_added_moved_bypassed_and_removed_while_playing_never_allocate() {
    use mjolnir_engine::effects::{EffectKind, FxTarget};
    let (mut engine, ep) = Engine::new(48000.0);
    let mut c = Controller::new(ep, 48000.0);
    c.open_demo();
    let mut buf = vec![0.0f32; 256];
    c.play();
    audio(&mut engine, &mut buf, 20);
    let before = allocs();
    for kind in EffectKind::ALL {
        c.add_effect(FxTarget::Track(1), kind).unwrap();
        audio(&mut engine, &mut buf, 30);
    }
    c.add_effect(FxTarget::Master, EffectKind::TapeEcho).unwrap();
    c.add_effect(FxTarget::Master, EffectKind::LoFi).unwrap();
    audio(&mut engine, &mut buf, 30);
    c.set_effect(FxTarget::Track(1), 0, Some((2, 0.0)), None).unwrap(); // smooth
    c.set_effect(FxTarget::Track(1), 0, Some((0, 7.0)), None).unwrap();
    c.set_effect(FxTarget::Track(1), 1, Some((1, 5.0)), Some(false)).unwrap();
    audio(&mut engine, &mut buf, 30);
    c.set_bpm(70.0);
    audio(&mut engine, &mut buf, 30);
    c.move_effect(FxTarget::Track(1), 2, 0).unwrap();
    c.move_effect(FxTarget::Master, 0, 1).unwrap();
    audio(&mut engine, &mut buf, 30);
    c.remove_effect(FxTarget::Track(1), 1).unwrap();
    c.remove_effect(FxTarget::Master, 0).unwrap();
    audio(&mut engine, &mut buf, 30);
    // a whole chain replaced (undo)
    c.checkpoint();
    c.add_effect(FxTarget::Track(2), EffectKind::PitchShift).unwrap();
    audio(&mut engine, &mut buf, 30);
    c.undo().unwrap();
    audio(&mut engine, &mut buf, 30);
    c.poll();
    assert_eq!(allocs() - before, 0, "an effect allocated or freed on the audio path");
}

#[test]
fn the_sampler_in_every_mode_never_allocates() {
    use mjolnir_engine::controller::SampleMode;
    use mjolnir_engine::sampler::{SamplerMode, SamplerSettings};
    let (mut engine, ep) = Engine::new(48000.0);
    let mut c = Controller::new(ep, 48000.0);
    c.open_demo();
    let mut buf = vec![0.0f32; 256];
    // a recording: a note, then two hits
    let mut raw: Vec<f32> = (0..32000).map(|i| 0.5 * (i as f32 * 0.04).sin()).collect();
    for at in [12000usize, 22000] {
        for j in 0..3000 {
            raw[at + j] += 0.9 * (-(j as f32) / 400.0).exp() * (j as f32 * 0.3).sin();
        }
    }
    let (id, _) = c.add_recording(&raw, 32000).unwrap();
    let t = c.add_sample_track(id, SampleMode::Keys).unwrap();
    c.play();
    audio(&mut engine, &mut buf, 20);
    let before = allocs();
    let settings = |c: &Controller| match &c.project.tracks[t].instrument {
        InstrumentSpec::Sampler { settings, .. } => *settings,
        _ => unreachable!(),
    };
    // keys, looping, while notes sound and the knobs turn
    let s = SamplerSettings { looped: true, loop_start: 8000, ..settings(&c) };
    c.set_sampler(t, s, false).unwrap();
    c.note_on(t, 60, 1.0).unwrap();
    c.note_on(t, 67, 0.8).unwrap();
    audio(&mut engine, &mut buf, 200);
    for (i, s) in [
        SamplerSettings { start: 1200, ..s },
        SamplerSettings { end: 30000, ..s },
        SamplerSettings { reverse: true, ..s },
        SamplerSettings { normalise: true, pitch: 7.0, fine: -20.0, ..s },
        SamplerSettings { attack: 300.0, release: 900.0, volume: 0.5, ..s },
    ]
    .into_iter()
    .enumerate()
    {
        c.set_sampler(t, s, i % 2 == 0).unwrap();
        audio(&mut engine, &mut buf, 30);
    }
    c.note_off(t, 60).unwrap();
    c.note_off(t, 67).unwrap();
    audio(&mut engine, &mut buf, 100);
    // every mode: one shot, hits (found now), grains and back
    for mode in [SamplerMode::OneShot, SamplerMode::Hits, SamplerMode::Grains, SamplerMode::Keys] {
        c.set_sampler(t, SamplerSettings { mode, ..settings(&c) }, false).unwrap();
        audio(&mut engine, &mut buf, 10);
        for pad in 0..6 {
            c.pad_on(t, pad, 0.9).unwrap();
            audio(&mut engine, &mut buf, 8);
            c.pad_off(t, pad).unwrap();
        }
        audio(&mut engine, &mut buf, 60);
    }
    // undo puts the sound back while it plays
    c.checkpoint();
    c.set_sampler(t, SamplerSettings { mode: SamplerMode::Hits, ..settings(&c) }, false).unwrap();
    audio(&mut engine, &mut buf, 30);
    c.undo().unwrap();
    audio(&mut engine, &mut buf, 30);
    c.poll();
    assert_eq!(allocs() - before, 0, "the sampler allocated or freed on the audio path");
}

#[test]
fn a_bifrost_project_with_recordings_automation_and_a_loop_never_allocates() {
    let (mut engine, ep) = Engine::new(48000.0);
    let mut c = Controller::new(ep, 48000.0);
    let bytes = std::fs::read(format!("{}/../../tests/fixtures/lf/plays.lf", env!("CARGO_MANIFEST_DIR"))).unwrap();
    c.open_bytes(bytes).unwrap();
    assert!(!c.project.song.audio.is_empty() && !c.project.song.moving.is_empty());
    c.set_song_mode(true);
    c.set_song_looping(true);
    let mut buf = vec![0.0f32; 256];
    c.play();
    audio(&mut engine, &mut buf, 20);
    let before = allocs();
    // the whole song, its recordings coming in and going out, round its loop, the song replaced meanwhile
    for i in 0..60 {
        audio(&mut engine, &mut buf, 150);
        if i % 20 == 10 {
            c.set_song_looping(i % 40 == 10);
        }
        c.poll();
    }
    c.seek(1);
    audio(&mut engine, &mut buf, 400);
    c.stop();
    audio(&mut engine, &mut buf, 20);
    c.poll();
    assert_eq!(allocs() - before, 0, "a recording, the song's automation or its loop allocated or freed on the audio path");
}
