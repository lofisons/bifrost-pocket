//! Bifrost Pocket's engine: project model, music theory, DSP, instruments, real-time
//! sequencer and the control-side `Controller` used by the app.

#[cfg(feature = "audio-io")]
pub mod audio_io;
pub mod capture;
pub mod controller;
pub mod effects;
pub mod engine;
pub mod export;
pub mod fx;
pub mod grooves;
pub mod lf;
pub mod midi;
pub mod mix_chain;
pub mod model;
pub mod session;
pub mod space;
pub mod theory;
pub mod loudness;
pub mod tuner;

// The sound makers live in `pocket-sounds`; their old paths still work.
pub use pocket_sounds::{dsp, granular, instruments, library, macro_synth, piano, sampler, sampling, sound};
