//! What the audio thread and everyone else have in common.
//!
//! Parameter values live here as atomics and are the truth: a host, the
//! window, an agent or a preset stores a value, and the audio thread reads
//! them all at the top of each block. Things that cannot be an atomic (notes
//! played on the window's keyboard, a freshly built wavetable) go through a
//! mailbox the audio thread only ever *tries* to open, so it never waits.

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex};

use crate::json::{self, Value};
use crate::params::{self, Kind, NUM_LFOS, USER_TABLES};

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum EventKind {
    NoteOn { note: u8, vel: f32 },
    NoteOff { note: u8 },
    Sustain(bool),
    /// -1..1
    PitchBend(f32),
    ModWheel(f32),
    Aftertouch(f32),
    AllNotesOff,
}

/// Something that happens `offset` samples into the block being rendered.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Event {
    pub offset: u32,
    pub kind: EventKind,
}

/// What the performance controls say right now, for every section.
#[derive(Debug, Clone, Copy)]
pub struct Ctl {
    /// Pitch bend and master tune together, in semitones.
    pub bend: f32,
    pub mod_wheel: f32,
    pub aftertouch: f32,
    /// Beats per minute, from the host or the standalone's own setting.
    pub tempo: f32,
}

impl Default for Ctl {
    fn default() -> Self {
        Ctl { bend: 0.0, mod_wheel: 0.0, aftertouch: 0.0, tempo: 120.0 }
    }
}

/// Things built off the audio thread and handed to it whole.
pub enum Object {
    Table { osc: usize, table: Arc<crate::wavetable::Wavetable> },
    LfoShape { lfo: usize, shape: Arc<crate::synth::LfoShape> },
    Sample(Box<crate::library::Player>),
    PianoBank(Arc<crate::piano::Bank>),
}

#[derive(Default)]
pub struct Inbox {
    pub events: Vec<EventKind>,
    pub objects: Vec<Object>,
    /// What the audio thread replaced, left here so that freeing it is
    /// someone else's work.
    pub trash: Vec<Object>,
}

/// One point of a drawn LFO shape: x and y in 0..1, and how the line to the
/// next point bends (-1..1, 0 = straight).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ShapePoint {
    pub x: f32,
    pub y: f32,
    pub curve: f32,
}

/// A wavetable that travels with the program: `frames` cycles of
/// `wavetable::FRAME` samples each.
#[derive(Debug, Clone, PartialEq)]
pub struct UserTable {
    pub name: String,
    pub samples: Vec<f32>,
}

/// The part of a program that is not a number.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Extras {
    pub name: String,
    pub lfo_shapes: [Vec<ShapePoint>; NUM_LFOS],
    pub user_tables: [Option<UserTable>; USER_TABLES],
}

pub const SCOPE: usize = 1024;

pub struct Shared {
    values: Vec<AtomicU32>,
    pub inbox: Mutex<Inbox>,
    pub extras: Mutex<Extras>,
    /// Goes up whenever a parameter is stored: the window and a host's
    /// controller watch it.
    pub changes: AtomicU64,
    /// Goes up whenever `extras` changes: the service thread watches it.
    pub extras_changes: AtomicU64,
    /// Goes up whenever a new `Engine` is built on this state: it starts
    /// with no tables and no recordings, and the service thread sends them.
    pub engines: AtomicU64,
    pub sample_rate: AtomicU32,
    pub tempo: AtomicU32,
    pub peak_l: AtomicU32,
    pub peak_r: AtomicU32,
    pub voices: AtomicU32,
    /// Which of the 128 keys sound, for the window's keyboard.
    pub keys: [AtomicU64; 2],
    /// The last samples of the output (mono), for the window's scope.
    pub scope: Vec<AtomicU32>,
    pub scope_pos: AtomicU32,
}

fn bits(v: f32) -> u32 {
    v.to_bits()
}

impl Shared {
    pub fn new() -> Arc<Shared> {
        let values = params::defs().iter().map(|d| AtomicU32::new(bits(d.default))).collect();
        Arc::new(Shared {
            values,
            inbox: Mutex::new(Inbox {
                events: Vec::with_capacity(256),
                objects: Vec::with_capacity(16),
                trash: Vec::with_capacity(16),
            }),
            extras: Mutex::new(Extras { name: "Init".to_string(), ..Default::default() }),
            changes: AtomicU64::new(1),
            extras_changes: AtomicU64::new(1),
            engines: AtomicU64::new(0),
            sample_rate: AtomicU32::new(bits(48000.0)),
            tempo: AtomicU32::new(bits(120.0)),
            peak_l: AtomicU32::new(0),
            peak_r: AtomicU32::new(0),
            voices: AtomicU32::new(0),
            keys: [AtomicU64::new(0), AtomicU64::new(0)],
            scope: (0..SCOPE).map(|_| AtomicU32::new(0)).collect(),
            scope_pos: AtomicU32::new(0),
        })
    }

    pub fn get(&self, i: usize) -> f32 {
        f32::from_bits(self.values[i].load(Relaxed))
    }

    /// Store a value in the parameter's own units; it is clamped.
    pub fn set(&self, i: usize, v: f32) {
        self.values[i].store(bits(params::def(i).clamp(v)), Relaxed);
        self.changes.fetch_add(1, Relaxed);
    }

    pub fn get_norm(&self, i: usize) -> f32 {
        params::def(i).norm(self.get(i))
    }

    pub fn set_norm(&self, i: usize, n: f32) {
        self.set(i, params::def(i).denorm(n));
    }

    pub fn get_id(&self, id: &str) -> Option<f32> {
        params::index(id).map(|i| self.get(i))
    }

    /// Set by id; the value may be a number or what a person would read
    /// ("Low 24", "on", "440 Hz").
    pub fn set_id(&self, id: &str, v: &Value) -> Result<(), String> {
        let i = params::index(id).ok_or_else(|| format!("no parameter \"{id}\""))?;
        let d = params::def(i);
        let value = match v {
            Value::Num(n) => *n as f32,
            Value::Bool(b) => *b as u8 as f32,
            Value::Str(s) => d.parse(s).ok_or_else(|| match &d.kind {
                Kind::Enum(o) => format!("\"{id}\" is one of: {}", o.join(", ")),
                _ => format!("\"{id}\" cannot read \"{s}\""),
            })?,
            _ => return Err(format!("\"{id}\" needs a number or a name")),
        };
        self.set(i, value);
        Ok(())
    }

    pub fn reset_params(&self) {
        for (i, d) in params::defs().iter().enumerate() {
            self.values[i].store(bits(d.default), Relaxed);
        }
        self.changes.fetch_add(1, Relaxed);
    }

    /// Copy every value out (the audio thread's first act in a block).
    pub fn read_all(&self, into: &mut [f32]) {
        for (v, a) in into.iter_mut().zip(&self.values) {
            *v = f32::from_bits(a.load(Relaxed));
        }
    }

    pub fn sr(&self) -> f32 {
        f32::from_bits(self.sample_rate.load(Relaxed))
    }

    pub fn set_tempo(&self, bpm: f32) {
        self.tempo.store(bits(bpm.clamp(20.0, 400.0)), Relaxed);
    }

    /// A note or a pedal from somewhere that is not the audio thread.
    pub fn push_event(&self, e: EventKind) {
        let mut inbox = self.inbox.lock().unwrap();
        if inbox.events.len() < inbox.events.capacity() {
            inbox.events.push(e);
        }
    }

    /// Hand the audio thread something built for it; frees what it left.
    pub fn send(&self, o: Object) {
        // drained, not taken: the trash keeps its room for the audio thread
        let trash: Vec<Object> = {
            let mut inbox = self.inbox.lock().unwrap();
            inbox.objects.push(o);
            inbox.trash.drain(..).collect()
        };
        drop(trash);
    }

    pub fn edit_extras(&self, f: impl FnOnce(&mut Extras)) {
        f(&mut self.extras.lock().unwrap());
        self.extras_changes.fetch_add(1, Relaxed);
        self.changes.fetch_add(1, Relaxed);
    }

    pub fn name(&self) -> String {
        self.extras.lock().unwrap().name.clone()
    }

    pub fn key_down(&self, note: u8) -> bool {
        self.keys[(note >> 6) as usize & 1].load(Relaxed) >> (note & 63) & 1 == 1
    }

    // ------------------------------------------------------------ state

    /// The whole program as JSON. `full` writes every parameter (a plugin's
    /// state); otherwise only those away from their default (a preset).
    pub fn state(&self, full: bool) -> Value {
        let mut p = Value::obj();
        for (i, d) in params::defs().iter().enumerate() {
            let v = self.get(i);
            if !full && v == d.default {
                continue;
            }
            let shown: Value = match &d.kind {
                Kind::Enum(_) => d.format(v).into(),
                Kind::Bool => (v >= 0.5).into(),
                _ => v.into(),
            };
            p.set(&d.id, shown);
        }
        let x = self.extras.lock().unwrap();
        let mut out = Value::obj().with("valkyria", 1).with("name", x.name.as_str()).with("params", p);
        let mut shapes = Value::obj();
        for (i, s) in x.lfo_shapes.iter().enumerate() {
            if !s.is_empty() {
                let pts = s
                    .iter()
                    .map(|p| Value::Arr(vec![p.x.into(), p.y.into(), p.curve.into()]))
                    .collect::<Vec<_>>();
                shapes.set(&(i + 1).to_string(), pts);
            }
        }
        if shapes.as_obj().is_some_and(|o| !o.is_empty()) {
            out.set("lfo_shapes", shapes);
        }
        let mut tables = Value::obj();
        for (i, t) in x.user_tables.iter().enumerate() {
            if let Some(t) = t {
                let mut bytes = Vec::with_capacity(t.samples.len() * 2);
                for s in &t.samples {
                    bytes.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
                }
                tables.set(
                    &(i + 1).to_string(),
                    Value::obj().with("name", t.name.as_str()).with("pcm16", json::base64_encode(&bytes)),
                );
            }
        }
        if tables.as_obj().is_some_and(|o| !o.is_empty()) {
            out.set("tables", tables);
        }
        out
    }

    /// Replace the program with one read from JSON. Parameters it does not
    /// mention go to their defaults; ids it mentions that no longer exist are
    /// skipped. Returns what was skipped.
    pub fn load_state(&self, v: &Value) -> Result<Vec<String>, String> {
        let ps = v.get("params").and_then(|p| p.as_obj()).ok_or("not a Valkyria program: no \"params\"")?;
        let mut skipped = Vec::new();
        self.reset_params();
        for (id, val) in ps {
            if let Err(e) = self.set_id(id, val) {
                skipped.push(e);
            }
        }
        let mut x = Extras {
            name: v.get("name").and_then(|n| n.as_str()).unwrap_or("Untitled").to_string(),
            ..Default::default()
        };
        if let Some(shapes) = v.get("lfo_shapes").and_then(|s| s.as_obj()) {
            for (k, pts) in shapes {
                let Some(i) = k.parse::<usize>().ok().filter(|i| (1..=NUM_LFOS).contains(i)) else { continue };
                x.lfo_shapes[i - 1] = pts
                    .as_arr()
                    .unwrap_or(&[])
                    .iter()
                    .filter_map(|p| {
                        let a = p.as_arr()?;
                        Some(ShapePoint {
                            x: (a.first()?.as_f64()? as f32).clamp(0.0, 1.0),
                            y: (a.get(1)?.as_f64()? as f32).clamp(0.0, 1.0),
                            curve: a.get(2).and_then(|c| c.as_f64()).unwrap_or(0.0).clamp(-1.0, 1.0) as f32,
                        })
                    })
                    .take(64)
                    .collect();
            }
        }
        if let Some(tables) = v.get("tables").and_then(|s| s.as_obj()) {
            for (k, t) in tables {
                let Some(i) = k.parse::<usize>().ok().filter(|i| (1..=USER_TABLES).contains(i)) else { continue };
                let Some(bytes) = t.get("pcm16").and_then(|d| d.as_str()).and_then(json::base64_decode) else { continue };
                let samples: Vec<f32> = bytes
                    .chunks_exact(2)
                    .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32767.0)
                    .collect();
                if samples.len() >= crate::wavetable::FRAME {
                    x.user_tables[i - 1] = Some(UserTable {
                        name: t.get("name").and_then(|n| n.as_str()).unwrap_or("User").to_string(),
                        samples,
                    });
                }
            }
        }
        self.edit_extras(|e| *e = x);
        Ok(skipped)
    }

    pub fn state_json(&self, full: bool) -> String {
        self.state(full).to_pretty()
    }

    pub fn load_state_json(&self, text: &str) -> Result<Vec<String>, String> {
        self.load_state(&json::parse(text)?)
    }
}
