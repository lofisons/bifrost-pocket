//! The spec's budget, as a load: a kit playing sixteenths and eight tracks of
//! the instrument, each holding a four-note chord, at 48 kHz in blocks of 128
//! (an AudioWorklet's). Each program's own reverb is off, as it is while a
//! track sends to the shared room.
//!
//! Natively: `cargo run --release -p mjolnir-bench --example bench`.
//! As WebAssembly: `node scripts/bench-wasm.mjs` (builds it, then times
//! `bench_block` from Node; a page can do the same in a worklet).

use std::sync::Arc;

use mjolnir_sounds::instruments::Instrument;
use mjolnir_sounds::model::{DrumKitId, InstrumentSpec};
use valkyria_engine::{params, preset, Engine, Event, EventKind, Service, Shared};

pub const SR: f32 = 48_000.0;
pub const BLOCK: usize = 128;
/// The programs the eight tracks play: one of each kind of section.
pub const PROGRAMS: [&str; 8] = ["Soft Felt", "Warm Pad", "Deep Sub", "Super Saw", "Jazz Organ", "Tine Tremolo", "Glass Pluck", "Night Strings"];

pub struct Load {
    tracks: Vec<(Engine, Service, Arc<Shared>)>,
    kit: Instrument,
    mono: Vec<f32>,
    l: Vec<f32>,
    r: Vec<f32>,
    out: Vec<f32>,
    block: u64,
}

impl Load {
    pub fn new(tracks: usize, sr: f32) -> Load {
        let mut list = Vec::new();
        let chords: [[u8; 4]; 4] = [[57, 60, 64, 67], [45, 52, 57, 60], [33, 40, 45, 48], [69, 72, 76, 79]];
        for (i, name) in PROGRAMS.iter().cycle().take(tracks).enumerate() {
            let s = Shared::new();
            preset::load(&s, name).expect("a factory program");
            s.set(params::idx("fx.reverb.on"), 0.0);
            let mut e = Engine::new(sr, s.clone());
            let mut service = Service::new(s.clone());
            service.tick();
            let on: Vec<Event> = chords[i % 4].iter().map(|n| Event { offset: 0, kind: EventKind::NoteOn { note: *n, vel: 0.8 } }).collect();
            let (mut l, mut r) = (vec![0.0f32; BLOCK], vec![0.0f32; BLOCK]);
            e.process(&on, &mut l, &mut r);
            service.tick();
            list.push((e, service, s));
        }
        let kit = Instrument::build(&InstrumentSpec::Drums { kit: DrumKitId::Shadow }, None, sr);
        Load { tracks: list, kit, mono: vec![0.0; BLOCK], l: vec![0.0; BLOCK], r: vec![0.0; BLOCK], out: vec![0.0; BLOCK * 2], block: 0 }
    }

    /// One block of the whole song; the services are ticked as the control side would.
    pub fn block(&mut self) -> f32 {
        self.out.fill(0.0);
        let sixteenth = (SR * 60.0 / 90.0 / 4.0) as u64 / BLOCK as u64;
        if self.block % sixteenth.max(1) == 0 {
            let step = self.block / sixteenth.max(1);
            self.kit.note_on(if step % 4 == 0 { 36 } else { 42 }, 0.8);
        }
        self.mono.fill(0.0);
        self.kit.render(&mut self.mono);
        for (i, x) in self.mono.iter().enumerate() {
            self.out[2 * i] += x;
            self.out[2 * i + 1] += x;
        }
        for (e, service, _) in self.tracks.iter_mut() {
            self.l.fill(0.0);
            self.r.fill(0.0);
            e.process(&[], &mut self.l, &mut self.r);
            for i in 0..BLOCK {
                self.out[2 * i] += self.l[i];
                self.out[2 * i + 1] += self.r[i];
            }
            if self.block % 32 == 0 {
                service.tick();
            }
        }
        self.block += 1;
        self.out.iter().fold(0.0f32, |a, x| a.max(x.abs()))
    }
}

// ---- the WebAssembly door: Node or a page times these

static mut LOAD: Option<Load> = None;

#[no_mangle]
pub extern "C" fn bench_setup(tracks: u32) {
    unsafe { *std::ptr::addr_of_mut!(LOAD) = Some(Load::new(tracks as usize, SR)) };
}

#[no_mangle]
pub extern "C" fn bench_block(blocks: u32) -> f32 {
    let load = unsafe { (*std::ptr::addr_of_mut!(LOAD)).as_mut().expect("bench_setup first") };
    let mut peak = 0.0f32;
    for _ in 0..blocks {
        peak = peak.max(load.block());
    }
    peak
}
