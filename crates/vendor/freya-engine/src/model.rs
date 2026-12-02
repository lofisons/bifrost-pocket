//! The session as data. Everything a person or an agent can change is here,
//! and it travels as JSON. The audio itself does not: a track remembers the
//! name of its file, and the host brings the sound.

use serde::{Deserialize, Serialize};

macro_rules! ids {
    ($(#[$m:meta])* $name:ident { $($variant:ident => $id:literal, $label:literal;)+ }) => {
        $(#[$m])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
        pub enum $name {
            $(#[serde(rename = $id)] $variant,)+
        }
        impl $name {
            pub const ALL: &'static [$name] = &[$($name::$variant,)+];
            pub fn id(self) -> &'static str {
                match self { $($name::$variant => $id,)+ }
            }
            pub fn label(self) -> &'static str {
                match self { $($name::$variant => $label,)+ }
            }
            pub fn from_id(id: &str) -> Option<$name> {
                let id = id.trim().to_ascii_lowercase().replace([' ', '-'], "_");
                Self::ALL.iter().copied().find(|v| v.id() == id || v.label().to_ascii_lowercase().replace([' ', '-'], "_") == id)
            }
        }
    };
}

ids! {
    /// The kind of music: it decides how every role is treated.
    Genre {
        Lofi => "lofi", "Lofi";
        Acoustic => "acoustic", "Acoustic cover";
        Metalcore => "metalcore", "Metalcore";
        Pop => "pop", "Pop";
        Trap => "trap", "Trap";
        PostPunk => "postpunk", "Post-punk";
        Punk => "punk", "Punk";
        PostHardcore => "posthardcore", "Post-hardcore";
        HardRock => "hardrock", "Hard rock";
    }
}

ids! {
    /// What a track is in the mix.
    Role {
        Kick => "kick", "Kick";
        Snare => "snare", "Snare";
        Toms => "toms", "Toms";
        Hats => "hats", "Hats and cymbals";
        Drums => "drums", "Drums";
        Perc => "perc", "Percussion";
        Bass => "bass", "Bass";
        Sub => "sub", "808 / sub";
        Guitar => "guitar", "Guitar";
        Lead => "lead", "Lead guitar";
        Acoustic => "acoustic", "Acoustic guitar";
        Keys => "keys", "Keys";
        Synth => "synth", "Synth / pad";
        Vocal => "vocal", "Lead vocal";
        Backing => "backing", "Backing vocals";
        Fx => "fx", "Other";
        Mix => "mix", "Full mix";
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BandKind {
    LowShelf,
    Bell,
    HighShelf,
}

/// One band of the equaliser. `db` 0 is off.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Band {
    pub kind: BandKind,
    pub hz: f32,
    pub db: f32,
    #[serde(default = "one")]
    pub q: f32,
}

fn one() -> f32 {
    1.0
}

impl Band {
    pub const fn low(hz: f32, db: f32) -> Band {
        Band { kind: BandKind::LowShelf, hz, db, q: 0.7 }
    }
    pub const fn bell(hz: f32, db: f32, q: f32) -> Band {
        Band { kind: BandKind::Bell, hz, db, q }
    }
    pub const fn high(hz: f32, db: f32) -> Band {
        Band { kind: BandKind::HighShelf, hz, db, q: 0.7 }
    }
}

/// A compressor. `ratio` 1 is off.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Comp {
    pub thresh_db: f32,
    pub ratio: f32,
    pub attack_ms: f32,
    pub release_ms: f32,
    #[serde(default)]
    pub makeup_db: f32,
}

impl Comp {
    pub const OFF: Comp = Comp { thresh_db: 0.0, ratio: 1.0, attack_ms: 10.0, release_ms: 100.0, makeup_db: 0.0 };
}

pub const BANDS: usize = 4;

/// What a track goes through before it reaches the mix, in this order:
/// cuts, equaliser, de-esser, compressor, drive, chorus, width; then the
/// fader and the pan, and from there the sends.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Chain {
    /// Low cut in Hz; 0 is off.
    pub low_cut: f32,
    /// High cut in Hz; 0 is off.
    pub high_cut: f32,
    pub eq: [Band; BANDS],
    pub comp: Comp,
    /// 0 to 1: how hard sibilance is held back.
    pub deess: f32,
    /// 0 to 1: saturation.
    pub drive: f32,
    /// 0 to 1.
    pub chorus: f32,
    /// Stereo width: 0 mono, 1 as it is, up to 2.
    pub width: f32,
    /// 0 to 1: how much goes to the room.
    pub reverb: f32,
    /// 0 to 1: how much goes to the echo.
    pub echo: f32,
    /// 0 to 1: how far it steps back when the kick hits.
    pub duck: f32,
}

impl Default for Chain {
    fn default() -> Self {
        Chain {
            low_cut: 0.0,
            high_cut: 0.0,
            eq: [Band::low(100.0, 0.0), Band::bell(400.0, 0.0, 1.0), Band::bell(3000.0, 0.0, 1.0), Band::high(8000.0, 0.0)],
            comp: Comp::OFF,
            deess: 0.0,
            drive: 0.0,
            chorus: 0.0,
            width: 1.0,
            reverb: 0.0,
            echo: 0.0,
            duck: 0.0,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Track {
    pub name: String,
    /// The file the sound came from, for a host that can open it again.
    pub file: String,
    pub role: Role,
    pub mute: bool,
    pub solo: bool,
    /// Brings the file to a working level before the chain. Set by the helper.
    pub trim_db: f32,
    /// The fader.
    pub gain_db: f32,
    /// -1 left, 0 centre, 1 right.
    pub pan: f32,
    /// Where the track starts in the song, in seconds.
    pub offset: f32,
    /// Seconds of fade at the track's start and end.
    pub fade_in: f32,
    pub fade_out: f32,
    pub chain: Chain,
    /// Whether the helper may still change this track when a preset is applied.
    pub locked: bool,
}

impl Default for Track {
    fn default() -> Self {
        Track { name: String::new(), file: String::new(), role: Role::Fx, mute: false, solo: false, trim_db: 0.0, gain_db: 0.0, pan: 0.0, offset: 0.0, fade_in: 0.0, fade_out: 0.0, chain: Chain::default(), locked: false }
    }
}

/// The room and the echo every track sends to.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Space {
    /// Seconds for the room to fall silent.
    pub decay: f32,
    /// 0 bright to 1 dark.
    pub damp: f32,
    pub predelay_ms: f32,
    pub echo_ms: f32,
    pub echo_feedback: f32,
    /// 0 dark to 1 clear.
    pub echo_tone: f32,
}

impl Default for Space {
    fn default() -> Self {
        Space { decay: 1.6, damp: 0.4, predelay_ms: 15.0, echo_ms: 320.0, echo_feedback: 0.3, echo_tone: 0.4 }
    }
}

/// The last thing the mix goes through.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Master {
    pub on: bool,
    /// Gain into the chain. The helper sets it to reach `target_lufs`.
    pub gain_db: f32,
    pub eq: [Band; BANDS],
    /// The glue compressor.
    pub comp: Comp,
    /// 0 to 1: tape saturation.
    pub tape: f32,
    /// 0 to 1: wow, dust and a dull top.
    pub lofi: f32,
    pub width: f32,
    /// Below this the mix is mono, in Hz; 0 is off.
    pub mono_below: f32,
    /// Nothing leaves above this, in dB.
    pub ceiling_db: f32,
    /// How loud the helper aims the whole song, in LUFS.
    pub target_lufs: f32,
    pub fade_in: f32,
    pub fade_out: f32,
}

impl Default for Master {
    fn default() -> Self {
        Master {
            on: true,
            gain_db: 0.0,
            eq: [Band::low(90.0, 0.0), Band::bell(300.0, 0.0, 0.8), Band::bell(3500.0, 0.0, 0.8), Band::high(10000.0, 0.0)],
            comp: Comp::OFF,
            tape: 0.0,
            lofi: 0.0,
            width: 1.0,
            mono_below: 0.0,
            ceiling_db: -1.0,
            target_lufs: -14.0,
            fade_in: 0.0,
            fade_out: 0.0,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Session {
    pub name: String,
    pub genre: Genre,
    pub tracks: Vec<Track>,
    pub space: Space,
    pub master: Master,
}

impl Default for Session {
    fn default() -> Self {
        Session { name: String::new(), genre: Genre::Pop, tracks: Vec::new(), space: Space::default(), master: Master::default() }
    }
}

/// The sound of one track: mono or stereo, interleaved.
pub struct Audio {
    pub channels: usize,
    pub data: Vec<f32>,
}

impl Audio {
    /// Takes interleaved samples; anything beyond two channels is folded
    /// down, and a stereo file whose sides are the same is kept as mono.
    pub fn new(mut data: Vec<f32>, channels: usize) -> Audio {
        let channels = channels.max(1);
        for s in &mut data {
            if !s.is_finite() {
                *s = 0.0;
            }
        }
        if channels > 2 {
            let frames = data.len() / channels;
            let mut out = Vec::with_capacity(frames * 2);
            for f in data.chunks_exact(channels) {
                let rest: f32 = f[2..].iter().sum::<f32>() * 0.5;
                out.push(f[0] + rest);
                out.push(f[1] + rest);
            }
            return Audio::new(out, 2);
        }
        if channels == 2 {
            data.truncate(data.len() / 2 * 2);
            if data.chunks_exact(2).all(|f| (f[0] - f[1]).abs() < 1e-5) {
                let mono = data.chunks_exact(2).map(|f| f[0]).collect();
                return Audio { channels: 1, data: mono };
            }
        }
        Audio { channels, data }
    }

    pub fn frames(&self) -> usize {
        self.data.len() / self.channels
    }

    #[inline]
    pub fn frame(&self, i: usize) -> (f32, f32) {
        if self.channels == 1 {
            let s = self.data[i];
            (s, s)
        } else {
            (self.data[i * 2], self.data[i * 2 + 1])
        }
    }
}
