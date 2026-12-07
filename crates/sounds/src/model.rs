//! What a sound is, as a project stores it: the specs of the instruments and
//! the kits, presets and textures they name. The rest of the project (tracks,
//! loops, the song) is `mjolnir-engine`'s.

use serde::{Deserialize, Serialize};

pub const DRUM_BASE_NOTE: u8 = 36;

pub const DRUM_PADS: usize = 16;

/// Parts of an instrument mixed on their own: drum pads or synth layers.
pub const MAX_PARTS: usize = 16;

pub type SampleId = u32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DrumKitId {
    Acoustic,
    Tr808,
    Tr909,
    LoFi,
    Modular,
    /// Sampled acoustic kit (CC0 recordings, see SAMPLES.md). Older project
    /// files call it "polvo".
    #[serde(alias = "polvo")]
    Dust,
    /// Trap drums through a dusty sampler: long 808 kick, snappy snare and
    /// clap, tight hats made for rolls.
    Trap,
    /// Sampled from lofisons' own dark tracks: sub kicks, hall snares, quiet hats.
    Shadow,
    /// Sampled from lofisons' modular sessions: tight kicks, snaps, ticks.
    Session,
    /// Sixteen slices of the pads and keys of lofisons' Shadow Ambient.
    ShadowChops,
    /// Sixteen slices of the pads and keys of lofisons' Silent Focus.
    SilentChops,
}

impl DrumKitId {
    /// The kits a person can pick. Older kits (Acoustic, Boom, Club, Dust)
    /// still open in old projects but are no longer offered.
    pub const ALL: [DrumKitId; 7] = [
        DrumKitId::Shadow,
        DrumKitId::Session,
        DrumKitId::LoFi,
        DrumKitId::Trap,
        DrumKitId::Modular,
        DrumKitId::ShadowChops,
        DrumKitId::SilentChops,
    ];
    pub fn label(self) -> &'static str {
        match self {
            DrumKitId::Acoustic => "Acoustic",
            DrumKitId::Tr808 => "Boom",
            DrumKitId::Tr909 => "Club",
            DrumKitId::LoFi => "Lo-Fi",
            DrumKitId::Modular => "Modular",
            DrumKitId::Dust => "Dust (sampled)",
            DrumKitId::Trap => "Trap Lo-Fi",
            DrumKitId::Shadow => "Shadow",
            DrumKitId::Session => "Session",
            DrumKitId::ShadowChops => "Shadow chops",
            DrumKitId::SilentChops => "Silent chops",
        }
    }

    /// Where the sound browser files it.
    pub fn category(self) -> &'static str {
        match self {
            DrumKitId::ShadowChops | DrumKitId::SilentChops => "chops",
            DrumKitId::Shadow | DrumKitId::Session => "from the tracks",
            _ => "synth kits",
        }
    }

    /// Kits played from recordings; the others are synthesized.
    pub fn sampled(self) -> bool {
        matches!(
            self,
            DrumKitId::Dust | DrumKitId::Shadow | DrumKitId::Session
        )
    }

    /// Pad names for the play surface and editor.
    pub fn pad_names(self) -> [&'static str; DRUM_PADS] {
        match self {
            DrumKitId::Dust => [
                "Kick",
                "Old snare",
                "Hand",
                "Tambourine",
                "Open tambourine",
                "Tumba",
                "Conga",
                "Quinto",
                "Rim",
                "Cowbell",
                "Cymbal",
                "Ride",
                "Guiro",
                "Kick 2",
                "Soft snare",
                "Claves",
            ],
            DrumKitId::ShadowChops | DrumKitId::SilentChops => [
                "Chop 1", "Chop 2", "Chop 3", "Chop 4", "Chop 5", "Chop 6", "Chop 7", "Chop 8",
                "Chop 9", "Chop 10", "Chop 11", "Chop 12", "Chop 13", "Chop 14", "Chop 15",
                "Chop 16",
            ],
            DrumKitId::Shadow => [
                "Kick",
                "Snare",
                "Hall snare",
                "Hat",
                "Open hat",
                "Deep kick",
                "Boom",
                "Thud",
                "Rim",
                "Knock",
                "Wash",
                "Tick",
                "Shaker",
                "Kick 2",
                "Snare 2",
                "Clack",
            ],
            DrumKitId::Session => [
                "Kick", "Snare", "Snap", "Hat", "Open hat", "Low tom", "Mid tom", "Knock", "Rim",
                "Blip", "Wash", "Tick", "Shaker", "Kick 2", "Snare 2", "Boom",
            ],
            DrumKitId::Trap => [
                "Kick",
                "Snare",
                "Clap",
                "Hat",
                "Open hat",
                "Low perc",
                "Mid perc",
                "High perc",
                "Rim",
                "Snap",
                "Crash",
                "Ride",
                "Shaker",
                "808 boom",
                "Rim snare",
                "Tick",
            ],
            DrumKitId::Modular => [
                "Kick",
                "Snare",
                "Clap",
                "Tick",
                "Open tick",
                "Low bongo",
                "Mid bongo",
                "High bongo",
                "Ping",
                "Ping FM",
                "Burst",
                "Metal",
                "Shaker",
                "Sub",
                "Wood",
                "Drop",
            ],
            _ => [
                "Kick",
                "Snare",
                "Clap",
                "Closed hat",
                "Open hat",
                "Low tom",
                "Mid tom",
                "High tom",
                "Rim",
                "Cowbell",
                "Crash",
                "Ride",
                "Shaker",
                "Kick 2",
                "Snare 2",
                "Clave",
            ],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SynthPreset {
    Keys,
    Pluck,
    Bass,
    Pad,
    Lead,
    SubBass,
    Rhodes,
    FmBell,
    Mallet,
    /// Procedural felt piano (modal synthesis, no samples).
    Piano,
    /// Trap 808: a long sine boom with a punchy pitch drop, saturated so it
    /// carries on small speakers, sliding between overlapping notes.
    Bass808,
    /// One sub note sampled from lofisons' Shadow Ambient.
    ShadowSub,
    /// One sub note sampled from lofisons' Silent Focus.
    SilentSub,
    /// One bass note sampled from a lofisons modular session.
    SessionBass,
    /// A real upright piano, darkened (CC0 recordings).
    SoftPiano,
    /// A glockenspiel, rung like a music box.
    MusicBox,
    Harp,
    /// Cello, viola and violin sections, held with vibrato.
    Strings,
    /// The quiet manual of a pipe organ.
    Organ,
    Flute,
    /// A bowed double bass.
    Contrabass,
}

impl SynthPreset {
    /// Presets played from a recording of one note, with the note it holds.
    /// Presets played from several recorded notes of a real instrument.
    pub fn zoned(self) -> Option<&'static str> {
        match self {
            SynthPreset::SoftPiano => Some("inst_piano"),
            SynthPreset::MusicBox => Some("inst_musicbox"),
            SynthPreset::Harp => Some("inst_harp"),
            SynthPreset::Strings => Some("inst_strings"),
            SynthPreset::Organ => Some("inst_organ"),
            SynthPreset::Flute => Some("inst_flute"),
            SynthPreset::Contrabass => Some("inst_contrabass"),
            _ => None,
        }
    }

    /// Where the sound browser files it.
    pub fn category(self) -> &'static str {
        match self {
            SynthPreset::ShadowSub
            | SynthPreset::SilentSub
            | SynthPreset::SessionBass
            | SynthPreset::Contrabass
            | SynthPreset::Bass
            | SynthPreset::SubBass
            | SynthPreset::Bass808 => "bass",
            SynthPreset::Pad | SynthPreset::Strings | SynthPreset::Organ => "pads",
            SynthPreset::Flute | SynthPreset::Lead => "leads",
            _ => "keys",
        }
    }

    /// The octave its keys start in, where the sound sits best.
    pub fn home_octave(self) -> i32 {
        match self {
            SynthPreset::ShadowSub | SynthPreset::SilentSub | SynthPreset::SessionBass => 1,
            SynthPreset::Contrabass
            | SynthPreset::Bass
            | SynthPreset::SubBass
            | SynthPreset::Bass808 => 2,
            SynthPreset::Strings | SynthPreset::Organ => 3,
            SynthPreset::MusicBox => 5,
            _ => 4,
        }
    }

    pub fn sampled(self) -> Option<(&'static str, u8)> {
        match self {
            SynthPreset::ShadowSub => Some(("bass_shadow", 32)),
            SynthPreset::SilentSub => Some(("bass_silent", 31)),
            // its recording is gone: it plays the Shadow sub
            SynthPreset::SessionBass => Some(("bass_shadow", 32)),
            _ => None,
        }
    }

    /// The sounds a person can pick. The older synth presets still open in
    /// old projects but are no longer offered.
    pub const ALL: [SynthPreset; 10] = [
        SynthPreset::ShadowSub,
        SynthPreset::SilentSub,
        SynthPreset::Contrabass,
        SynthPreset::SoftPiano,
        SynthPreset::MusicBox,
        SynthPreset::Harp,
        SynthPreset::Strings,
        SynthPreset::Organ,
        SynthPreset::Pad,
        SynthPreset::Flute,
    ];
    pub fn label(self) -> &'static str {
        match self {
            SynthPreset::ShadowSub => "Shadow sub",
            SynthPreset::SilentSub => "Silent sub",
            SynthPreset::SessionBass => "Session bass",
            SynthPreset::SoftPiano => "Soft piano",
            SynthPreset::MusicBox => "Music box",
            SynthPreset::Harp => "Harp",
            SynthPreset::Strings => "Strings",
            SynthPreset::Organ => "Quiet organ",
            SynthPreset::Flute => "Flute",
            SynthPreset::Contrabass => "Contrabass",
            SynthPreset::Keys => "Dusty keys",
            SynthPreset::Pluck => "Soft pluck",
            SynthPreset::Bass => "Round bass",
            SynthPreset::Pad => "Tape pad",
            SynthPreset::Lead => "Soft lead",
            SynthPreset::SubBass => "Sub bass",
            SynthPreset::Rhodes => "FM electric piano",
            SynthPreset::FmBell => "FM bell",
            SynthPreset::Mallet => "Mallet / Bongo",
            SynthPreset::Piano => "Felt piano",
            SynthPreset::Bass808 => "808 bass",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum InstrumentSpec {
    /// Synthesized drum kit.
    Drums { kit: DrumKitId },
    /// Subtractive polysynth.
    Synth { preset: SynthPreset },
    /// Recorded sample played chromatically, tuned so `root` plays it as is.
    SampleMelodic { sample: SampleId, root: u8 },
    /// Recorded sample sliced into pads (start, end) in frames.
    SampleKit {
        sample: SampleId,
        slices: Vec<(u32, u32)>,
    },
    /// A recording played by the sampler: across the keys, once, one hit
    /// per pad, or as grains (`settings.mode`). `cuts` are where its hits
    /// start, in frames, found when it was made.
    Sampler {
        sample: SampleId,
        #[serde(default)]
        cuts: Vec<u32>,
        #[serde(default)]
        settings: crate::sampler::SamplerSettings,
    },
    /// Granular texture: a built-in source, or a recorded sample (`sample`
    /// takes precedence when set), sprayed into overlapping grains.
    Granular {
        texture: TextureKind,
        #[serde(default)]
        sample: Option<SampleId>,
    },
    /// A synth designed in the sound editor (or loaded from a `.yggsound`).
    CustomSynth {
        name: String,
        patch: crate::sound::SynthPatch,
    },
    /// A sound of the macro synth: one of ten engines and its knobs.
    Macro {
        name: String,
        patch: crate::macro_synth::MacroPatch,
    },
    /// A kit of designed pads, each with its name.
    CustomKit {
        name: String,
        pads: Vec<crate::sound::DrumPad>,
        names: Vec<String>,
    },
}

/// Built-in sources for the granular texture module.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextureKind {
    /// Soft pitched cloud (good for pads under chords). Old projects that
    /// used the removed "rain" texture open with the cloud instead.
    #[serde(alias = "rain")]
    Cloud,
    /// Glassy FM bell shimmer.
    Glass,
    /// Four seconds of lofisons' Shadow Ambient pads, as a cloud (G sharp minor).
    ShadowAir,
    /// Four seconds of lofisons' Silent Focus pads, as a cloud (G minor).
    SilentAir,
    /// Four seconds of a lofisons modular session, as a cloud.
    SessionAir,
    /// The voice that closes lofisons' Shadow Ambient, almost alone.
    ShadowLead,
    /// The voice that opens lofisons' Silent Focus, almost alone.
    SilentLead,
}

impl TextureKind {
    /// The textures a person can pick (Cloud, Glass and the session air
    /// still open in old projects).
    pub const ALL: [TextureKind; 4] = [
        TextureKind::ShadowAir,
        TextureKind::SilentAir,
        TextureKind::ShadowLead,
        TextureKind::SilentLead,
    ];
    pub fn label(self) -> &'static str {
        match self {
            TextureKind::Cloud => "Cloud",
            TextureKind::Glass => "Glass",
            TextureKind::ShadowAir => "Shadow air",
            TextureKind::SilentAir => "Silent air",
            TextureKind::SessionAir => "Session air",
            TextureKind::ShadowLead => "Shadow lead",
            TextureKind::SilentLead => "Silent lead",
        }
    }

    /// Where the sound browser files it.
    pub fn category(self) -> &'static str {
        match self {
            TextureKind::ShadowLead | TextureKind::SilentLead => "leads",
            _ => "pads",
        }
    }

    /// A lead answers the key at once; an air swells in.
    pub fn is_lead(self) -> bool {
        matches!(self, TextureKind::ShadowLead | TextureKind::SilentLead)
    }

    /// Textures read from a recording: its name and the note it holds (for
    /// an air, the root of its chord), so a key sounds at its own pitch.
    pub fn sampled(self) -> Option<(&'static str, u8)> {
        match self {
            TextureKind::ShadowAir => Some(("air_shadow", 56)),
            TextureKind::SilentAir => Some(("air_silent", 55)),
            // its recording is gone: it plays the Shadow air
            TextureKind::SessionAir => Some(("air_shadow", 56)),
            TextureKind::ShadowLead => Some(("lead_shadow", 58)),
            TextureKind::SilentLead => Some(("lead_silent", 58)),
            _ => None,
        }
    }
}

impl InstrumentSpec {
    /// The recording the sound plays, when it plays one.
    pub fn sample(&self) -> Option<SampleId> {
        match self {
            InstrumentSpec::SampleMelodic { sample, .. }
            | InstrumentSpec::SampleKit { sample, .. }
            | InstrumentSpec::Sampler { sample, .. }
            | InstrumentSpec::Granular { sample: Some(sample), .. } => Some(*sample),
            _ => None,
        }
    }

    /// A sound of the sampler's from before it: a melodic recording plays in
    /// keys mode from its root, a sliced one in hits mode with its slices,
    /// with the envelope and level they always had. Others are kept.
    pub fn into_sampler(self) -> InstrumentSpec {
        use crate::sampler::{SamplerMode, SamplerSettings};
        let old = SamplerSettings { snap: false, attack: 2.0, release: 80.0, volume: 0.8, ..SamplerSettings::default() };
        match self {
            InstrumentSpec::SampleMelodic { sample, root } => InstrumentSpec::Sampler {
                sample,
                cuts: Vec::new(),
                settings: SamplerSettings { mode: SamplerMode::Keys, root, ..old },
            },
            InstrumentSpec::SampleKit { sample, slices } => InstrumentSpec::Sampler {
                sample,
                cuts: slices.iter().map(|s| s.0).collect(),
                settings: SamplerSettings {
                    mode: SamplerMode::Hits,
                    start: slices.first().map_or(0, |s| s.0),
                    end: slices.last().map_or(0, |s| s.1),
                    ..old
                },
            },
            other => other,
        }
    }

    pub fn label(&self) -> String {
        match self {
            InstrumentSpec::Drums { kit } => format!("Kit {}", kit.label()),
            InstrumentSpec::Synth { preset } => preset.label().to_string(),
            InstrumentSpec::SampleMelodic { sample, .. } => format!("Sample #{sample}"),
            InstrumentSpec::SampleKit { sample, .. } => format!("Kit sample #{sample}"),
            InstrumentSpec::Sampler { sample, .. } => format!("Sampler #{sample}"),
            InstrumentSpec::Granular {
                sample: Some(id), ..
            } => format!("Granular #{id}"),
            InstrumentSpec::Granular { texture, .. } => texture.label().to_string(),
            InstrumentSpec::CustomSynth { name, .. }
            | InstrumentSpec::CustomKit { name, .. }
            | InstrumentSpec::Macro { name, .. } => name.clone(),
        }
    }
}
