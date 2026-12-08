//! Mjolnir for the browser: the engine and the app behind a plain C interface,
//! so an AudioWorklet can run it with no generated glue.
//!
//! Text crosses as UTF-8 bytes. The caller writes its request into memory from
//! `mj_alloc`, and reads the answer at `mj_result_ptr` for the length returned.
//! Everything runs on the worklet's one thread.

use std::cell::UnsafeCell;

use mjolnir_app::App;
use mjolnir_engine::controller::Controller;
use mjolnir_engine::engine::Engine;
use mjolnir_engine::export;
use serde_json::{json, Value};

/// The most frames one `mj_process` call renders (a worklet block is 128).
const MAX_FRAMES: usize = 1024;

struct State {
    engine: Engine,
    app: App,
    out: Vec<f32>,
    /// The microphone's last block, for the tuner.
    mic: Vec<f32>,
    result: Vec<u8>,
    /// A mix in progress (a worker's instance): `mj_mix_begin`, `mj_mix_step`.
    mixing: Option<mjolnir_app::mix::Mixing>,
    /// A bounce for the export sheet in progress (a worker's instance):
    /// `mj_export_begin`, `mj_export_step`, `mj_export_result`.
    exporting: Option<export::Bounce>,
    /// The last bounce taken: how many dB it was lowered not to clip, and
    /// the mix itself, for the project's preview.
    lowered: f32,
    last_mix: Vec<f32>,
}

struct Slot(UnsafeCell<Option<State>>);
// One thread only: a worklet (or a worker) owns its own instance of the module.
unsafe impl Sync for Slot {}
static STATE: Slot = Slot(UnsafeCell::new(None));

fn state() -> &'static mut State {
    // SAFETY: single-threaded, and no call re-enters another.
    unsafe { (*STATE.0.get()).as_mut().expect("mj_init was not called") }
}

fn answer(bytes: Vec<u8>) -> usize {
    let s = state();
    s.result = bytes;
    s.result.len()
}

fn input<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    // SAFETY: the caller wrote `len` bytes at a pointer from `mj_alloc`.
    unsafe { std::slice::from_raw_parts(ptr, len) }
}

#[no_mangle]
pub extern "C" fn mj_init(sample_rate: f32) {
    let (engine, endpoints) = Engine::new(sample_rate);
    let app = App::new(endpoints, sample_rate);
    // SAFETY: single-threaded.
    unsafe {
        *STATE.0.get() = Some(State {
            engine,
            app,
            out: vec![0.0; MAX_FRAMES * 2],
            mic: vec![0.0; MAX_FRAMES],
            result: Vec::new(),
            mixing: None,
            exporting: None,
            lowered: 0.0,
            last_mix: Vec::new(),
        });
    }
}

#[no_mangle]
pub extern "C" fn mj_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `ptr` must come from `mj_alloc(len)` and not be used again.
#[no_mangle]
pub unsafe extern "C" fn mj_free(ptr: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(ptr, 0, len.max(1)))
}

#[no_mangle]
pub extern "C" fn mj_result_ptr() -> *const u8 {
    state().result.as_ptr()
}

/// Run one action (JSON). The answer is `{"ok": …}` or `{"err": "…"}`.
///
/// # Safety
/// `ptr` must point at `len` bytes written into memory from `mj_alloc`.
#[no_mangle]
pub unsafe extern "C" fn mj_dispatch(ptr: *const u8, len: usize) -> usize {
    let reply = match state().app.handle_json(input(ptr, len)) {
        Ok(v) => json!({ "ok": v }),
        Err(e) => json!({ "err": e }),
    };
    answer(serde_json::to_vec(&reply).unwrap_or_default())
}

/// Transport, meters and automated values, as JSON.
#[no_mangle]
pub extern "C" fn mj_status() -> usize {
    let v: Value = state().app.status();
    answer(serde_json::to_vec(&v).unwrap_or_default())
}

/// Where the worklet writes the microphone's block (mono, up to the largest block).
#[no_mangle]
pub extern "C" fn mj_input_ptr() -> *mut f32 {
    state().mic.as_mut_ptr()
}

/// The microphone's block of `frames`, written at `mj_input_ptr`: the tuner hears it.
#[no_mangle]
pub extern "C" fn mj_input(frames: usize) {
    let s = state();
    let n = frames.min(MAX_FRAMES);
    s.engine.input(&s.mic[..n]);
}

/// Render `frames` of interleaved stereo; read them at the returned pointer.
#[no_mangle]
pub extern "C" fn mj_process(frames: usize) -> *const f32 {
    let s = state();
    let n = frames.min(MAX_FRAMES);
    s.engine.process(&mut s.out[..n * 2], 2);
    s.out.as_ptr()
}

/// Bounce a project file (`.lf` bytes, or an older set's text) offline. `what`: 0 the mix as WAV, -1 the
/// MIDI file, -2 the measure of the song and its tracks (JSON), n the stem of track n-1 as WAV. Returns 0 when there is nothing.
/// Meant for a worker's own instance: it blocks until the song is rendered.
///
/// # Safety
/// `ptr` must point at `len` bytes written into memory from `mj_alloc`.
#[no_mangle]
pub unsafe extern "C" fn mj_render(
    ptr: *const u8,
    len: usize,
    sample_rate: u32,
    what: i32,
) -> usize {
    let bytes = input(ptr, len).to_vec();
    let (_engine, endpoints) = Engine::new(sample_rate as f32);
    let mut ctrl = Controller::new(endpoints, sample_rate as f32);
    if ctrl.open_bytes(bytes).is_err() || ctrl.project.song_ticks() <= 0.0 {
        return answer(Vec::new());
    }
    let bytes = match what {
        // what to fix: the song and each track bounced and measured, as JSON
        -2 => {
            let m = mjolnir_app::measure::measure(&ctrl.project, ctrl.samples(), sample_rate);
            serde_json::to_vec(&m).unwrap_or_default()
        }
        -1 => export::to_midi(&ctrl.project),
        0 => {
            let mix = export::render(&ctrl.project, ctrl.samples(), sample_rate, None, 2.0);
            export::wav_bytes(&mix, sample_rate).unwrap_or_default()
        }
        n => {
            let track = (n - 1) as usize;
            if track >= ctrl.project.tracks.len()
                || (export::flatten_track(&ctrl.project, track).is_empty()
                    && !ctrl.project.song.audio.iter().any(|c| c.track == ctrl.project.tracks[track].id))
            {
                Vec::new()
            } else {
                let stem =
                    export::render(&ctrl.project, ctrl.samples(), sample_rate, Some(track), 2.0);
                export::wav_bytes(&stem, sample_rate).unwrap_or_default()
            }
        }
    };
    answer(bytes)
}

/// Start a bounce for the export sheet, to be taken a piece at a time: `what`
/// 0 the mix, n the stem of track n-1. Answers 1 when it started, 0 when
/// there is nothing to bounce. Meant for a worker's own instance.
///
/// # Safety
/// `ptr` must point at `len` bytes written into memory from `mj_alloc`.
#[no_mangle]
pub unsafe extern "C" fn mj_export_begin(ptr: *const u8, len: usize, sample_rate: u32, what: i32) -> i32 {
    let bytes = input(ptr, len).to_vec();
    let (_engine, endpoints) = Engine::new(sample_rate as f32);
    let mut ctrl = Controller::new(endpoints, sample_rate as f32);
    let s = state();
    s.exporting = None;
    if ctrl.open_bytes(bytes).is_err() || ctrl.project.song_ticks() <= 0.0 || what < 0 {
        return 0;
    }
    let solo = if what == 0 { None } else { Some((what - 1) as usize) };
    if let Some(track) = solo {
        if track >= ctrl.project.tracks.len()
            || (export::flatten_track(&ctrl.project, track).is_empty() && !ctrl.project.song.audio.iter().any(|c| c.track == ctrl.project.tracks[track].id))
        {
            return 0;
        }
    }
    s.exporting = Some(export::Bounce::new(&ctrl.project, ctrl.samples(), sample_rate, solo, 2.0, None));
    1
}

/// Bounce `seconds` more of the export begun; answers how far it is, in
/// thousandths (1000 when it is done).
#[no_mangle]
pub extern "C" fn mj_export_step(seconds: f32, sample_rate: u32) -> i32 {
    let Some(b) = state().exporting.as_mut() else { return 1000 };
    let done = b.step((seconds * sample_rate as f32) as usize);
    if done {
        1000
    } else {
        ((b.progress() * 1000.0) as i32).min(999)
    }
}

/// The export's WAV, of `bits` (16 or 24), lowered as a whole if it would
/// clip (`mj_export_lowered` says by how much); read it at `mj_result_ptr`.
/// With `keep`, the mix is kept for `mj_export_preview`.
#[no_mangle]
pub extern "C" fn mj_export_result(sample_rate: u32, bits: u32, keep: i32) -> usize {
    let s = state();
    let Some(b) = s.exporting.take() else { return answer(Vec::new()) };
    let mut out = b.out;
    s.lowered = export::fit_under_ceiling(&mut out);
    let wav = export::wav_bytes_in(&out, sample_rate, bits as u16, 2).unwrap_or_default();
    s.last_mix = if keep != 0 { out } else { Vec::new() };
    answer(wav)
}

/// By how many dB the last export was lowered so as not to clip (0 when it was not).
#[no_mangle]
pub extern "C" fn mj_export_lowered() -> f32 {
    state().lowered
}

/// The project's `preview.wav` from the last mix kept (`mj_export_result` with `keep`).
#[no_mangle]
pub extern "C" fn mj_export_preview(sample_rate: u32) -> usize {
    let s = state();
    let wav = if s.last_mix.is_empty() { Vec::new() } else { export::preview_wav(&s.last_mix, sample_rate) };
    answer(wav)
}

/// Start mixing a project file (`.lf` bytes, or an older set's text) for its genre (`mix_genre`, lo-fi
/// when it has none), offline: then call `mj_mix_step` until it answers
/// 1000. Answers 1 when it started; when there is nothing to mix, minus the
/// length of the reason, at `mj_result_ptr`. Meant for a worker's own instance.
///
/// # Safety
/// `ptr` must point at `len` bytes written into memory from `mj_alloc`.
#[no_mangle]
pub unsafe extern "C" fn mj_mix_begin(ptr: *const u8, len: usize, sample_rate: u32) -> i32 {
    let bytes = input(ptr, len).to_vec();
    let (_engine, endpoints) = Engine::new(sample_rate as f32);
    let mut ctrl = Controller::new(endpoints, sample_rate as f32);
    if let Err(e) = ctrl.open_bytes(bytes) {
        return -(answer(e.into_bytes()).max(1) as i32);
    }
    let genre = mjolnir_app::measure::genre_of(&ctrl.project);
    match mjolnir_app::mix::Mixing::new(&ctrl.project, ctrl.samples(), sample_rate, genre) {
        Ok(m) => {
            state().mixing = Some(m);
            1
        }
        Err(e) => -(answer(e.into_bytes()).max(1) as i32),
    }
}

/// Mix on for about `seconds` of the song; answers how far the mix is, in
/// thousandths (1000: the plan is ready, as JSON, at `mj_result_ptr` for the
/// length `mj_mix_result` answers).
#[no_mangle]
pub extern "C" fn mj_mix_step(seconds: f32) -> i32 {
    let s = state();
    let Some(m) = s.mixing.as_mut() else { return 1000 };
    (m.step(seconds) * 1000.0).round() as i32
}

/// The finished plan as JSON (its length; read it at `mj_result_ptr`).
#[no_mangle]
pub extern "C" fn mj_mix_result() -> usize {
    let s = state();
    let bytes = s.mixing.as_ref().and_then(|m| m.plan()).and_then(|p| serde_json::to_vec(p).ok()).unwrap_or_default();
    s.mixing = None;
    answer(bytes)
}
