//! Bifrost Pocket's sound makers and their data, on their own so that an instrument
//! can play them without depending on the sequencer, and the sequencer can
//! play that instrument.

pub mod dsp;
pub mod granular;
pub mod instruments;
pub mod library;
pub mod macro_synth;
pub mod model;
pub mod piano;
pub mod sampler;
pub mod sampling;
pub mod sound;
