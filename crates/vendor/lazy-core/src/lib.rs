//! Shared building blocks for the pieces: small allocation-free DSP, the
//! lo-fi master bus, seeded randomness, and WAV / Standard MIDI File writers.
//!
//! No dependencies beyond `std`, and no I/O except writing the files you
//! ask for.

pub mod dsp;
pub mod fft;
pub mod master;
pub mod plug;
pub mod rand;
pub mod smf;
pub mod wav;
