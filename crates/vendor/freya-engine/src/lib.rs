//! Freya: a mixing helper. Finished tracks go in; a balanced, mastered mix
//! comes out, shaped by what each track is (its role) and by the kind of
//! music (its genre).
//!
//! - `model`: the session as data: tracks, their chains, the room, the master.
//! - `presets`: what each genre asks of each role.
//! - `analysis`: loudness, spectrum, and what stands out as a problem.
//! - `dsp`: the building blocks. `mixer`: the audio path, live and offline.
//! - `auto`: the helper itself: levels, pans and a master from a preset.
//! - `live`: the same on one signal as it arrives, for a plugin.

pub mod analysis;
pub mod auto;
pub mod dsp;
pub mod live;
pub mod mixer;
pub mod model;
pub mod presets;
pub mod wav;
