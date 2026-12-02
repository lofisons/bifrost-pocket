//! Valkyria's sound.
//!
//! Four sections share one keyboard, the way a stage keyboard lays them out:
//! a piano, an organ, a wavetable synth and Mjolnir's sounds. Each can be
//! layered or given a zone of the keys, and sent through one rack of effects.
//! Every knob is a parameter in `params`; `shared` holds their values for the
//! audio thread, a host, the window and an agent alike.

// signal code reads better with indices and with every input named
#![allow(clippy::needless_range_loop, clippy::too_many_arguments)]

pub mod engine;
pub mod fx;
pub mod json;
pub mod library;
pub mod organ;
pub mod params;
pub mod piano;
pub mod preset;
pub mod render;
pub mod service;
pub mod shared;
pub mod synth;
pub mod wavetable;

pub use engine::Engine;
pub use service::Service;
pub use shared::{Ctl, Event, EventKind, Shared};
