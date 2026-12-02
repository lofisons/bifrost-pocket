//! The work that must not happen on the audio thread: building a wavetable
//! when an oscillator's table changes, decoding the piano, loading one of
//! Mjolnir's sounds, rendering a drawn LFO shape. It watches the parameters
//! and hands what it builds to the audio thread through `Shared`.

use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use crate::library::Player;
use crate::params::{self, NUM_LFOS};
use crate::piano::Bank;
use crate::shared::{Object, Shared};
use crate::synth::LfoShape;
use crate::wavetable::{self, Wavetable};

pub struct Service {
    shared: Arc<Shared>,
    table_ids: [usize; 2],
    sound_id: usize,
    on_ids: [usize; 2],
    /// What the audio thread has, so it is only sent again when it changes.
    tables: [Option<usize>; 2],
    sound: Option<(usize, u32)>,
    extras_seen: u64,
    engine_seen: u64,
    /// Kept here so the recordings outlive any engine and are decoded once.
    bank: Option<Arc<Bank>>,
    bank_sent: bool,
}

impl Service {
    pub fn new(shared: Arc<Shared>) -> Service {
        Service {
            shared,
            table_ids: [params::idx("osc_a.table"), params::idx("osc_b.table")],
            sound_id: params::idx("sample.sound"),
            on_ids: [params::idx("piano.on"), params::idx("sample.on")],
            tables: [None, None],
            sound: None,
            extras_seen: 0,
            engine_seen: 0,
            bank: None,
            bank_sent: false,
        }
    }

    /// Build whatever the parameters now ask for. Returns whether anything
    /// was sent. Call it often from one thread, or once before rendering
    /// offline.
    pub fn tick(&mut self) -> bool {
        let s = self.shared.clone();
        let mut did = false;
        let engine = s.engines.load(Relaxed);
        if engine != self.engine_seen {
            // a new engine has nothing: send it all again
            self.engine_seen = engine;
            self.tables = [None, None];
            self.sound = None;
            self.extras_seen = 0;
            self.bank_sent = false;
        }
        let extras = s.extras_changes.load(Relaxed);
        let extras_changed = extras != self.extras_seen;
        self.extras_seen = extras;
        if extras_changed {
            let shapes: Vec<LfoShape> = {
                let x = s.extras.lock().unwrap();
                x.lfo_shapes.iter().map(|p| LfoShape::from_points(p)).collect()
            };
            for (lfo, shape) in shapes.into_iter().enumerate().take(NUM_LFOS) {
                s.send(Object::LfoShape { lfo, shape: Arc::new(shape) });
            }
            did = true;
        }
        for osc in 0..2 {
            let want = s.get(self.table_ids[osc]) as usize;
            let user = want.checked_sub(wavetable::builtin_count());
            if self.tables[osc] == Some(want) && !(extras_changed && user.is_some()) {
                continue;
            }
            let table: Arc<Wavetable> = match user {
                None => wavetable::builtin(want),
                Some(slot) => {
                    let t = s.extras.lock().unwrap().user_tables.get(slot).cloned().flatten();
                    match t {
                        Some(t) => Arc::new(Wavetable::from_user(&t)),
                        // an empty slot plays the first table rather than nothing
                        None => wavetable::builtin(0),
                    }
                }
            };
            s.send(Object::Table { osc, table });
            self.tables[osc] = Some(want);
            did = true;
        }
        if s.get(self.on_ids[0]) >= 0.5 && !self.bank_sent {
            let bank = self.bank.get_or_insert_with(crate::piano::load_bank).clone();
            s.send(Object::PianoBank(bank));
            self.bank_sent = true;
            did = true;
        }
        if s.get(self.on_ids[1]) >= 0.5 {
            let want = (s.get(self.sound_id) as usize, s.sample_rate.load(Relaxed));
            if self.sound != Some(want) {
                s.send(Object::Sample(Box::new(Player::build(want.0, f32::from_bits(want.1)))));
                self.sound = Some(want);
                did = true;
            }
        }
        did
    }

    /// Run on a thread of its own until the handle is dropped. Not in a
    /// browser, which has no threads here: the host calls `tick` instead.
    pub fn spawn(shared: Arc<Shared>) -> ServiceThread {
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        let handle = std::thread::Builder::new()
            .name("valkyria-service".to_string())
            .spawn(move || {
                let mut service = Service::new(shared);
                while !flag.load(Relaxed) {
                    service.tick();
                    std::thread::park_timeout(Duration::from_millis(15));
                }
            })
            .ok();
        ServiceThread { stop, handle }
    }
}

pub struct ServiceThread {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl Drop for ServiceThread {
    fn drop(&mut self) {
        self.stop.store(true, Relaxed);
        if let Some(h) = self.handle.take() {
            h.thread().unpark();
            let _ = h.join();
        }
    }
}
