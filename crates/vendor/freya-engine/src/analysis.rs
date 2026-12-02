//! Listening without ears: how loud, how bright, how wide, and what stands
//! out as a problem. Numbers a person can read and an agent can act on.

use serde::Serialize;

use crate::dsp::{fft, gain_to_db, Biquad, Coefs};
use crate::model::{Audio, Genre, Role};

/// The weighting of ITU-R BS.1770: a shelf for the head, a cut for the rumble.
#[derive(Clone)]
pub struct KWeight {
    shelf: Biquad,
    cut: Biquad,
}

impl KWeight {
    pub fn new(sr: f32) -> Self {
        // the standard's two filters, as shelf and highpass at any sample rate
        let shelf = {
            let (f0, g, q) = (1681.974450955533f64, 3.999843853973347f64, 0.7071752369554196f64);
            let k = (std::f64::consts::PI * f0 / sr as f64).tan();
            let vh = 10f64.powf(g / 20.0);
            let vb = vh.powf(0.4996667741545416);
            let a0 = 1.0 + k / q + k * k;
            Coefs { b0: (vh + vb * k / q + k * k) / a0, b1: 2.0 * (k * k - vh) / a0, b2: (vh - vb * k / q + k * k) / a0, a1: 2.0 * (k * k - 1.0) / a0, a2: (1.0 - k / q + k * k) / a0 }
        };
        let cut = {
            let (f0, q) = (38.13547087602444f64, 0.5003270373238773f64);
            let k = (std::f64::consts::PI * f0 / sr as f64).tan();
            let a0 = 1.0 + k / q + k * k;
            Coefs { b0: 1.0, b1: -2.0, b2: 1.0, a1: 2.0 * (k * k - 1.0) / a0, a2: (1.0 - k / q + k * k) / a0 }
        };
        KWeight { shelf: Biquad::new(shelf), cut: Biquad::new(cut) }
    }

    #[inline]
    pub fn stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let (l, r) = self.shelf.stereo(l, r);
        self.cut.stereo(l, r)
    }
}

/// Integrated loudness, fed a frame at a time: 400 ms blocks every 100 ms,
/// gated at -70 LUFS and then 10 below what is left.
pub struct Loudness {
    k: KWeight,
    step: usize,
    acc: f64,
    n: usize,
    steps: [f64; 4],
    filled: usize,
    blocks: Vec<f32>,
}

impl Loudness {
    pub fn new(sr: f32) -> Self {
        Loudness { k: KWeight::new(sr), step: (sr * 0.1) as usize, acc: 0.0, n: 0, steps: [0.0; 4], filled: 0, blocks: Vec::new() }
    }

    #[inline]
    pub fn push(&mut self, l: f32, r: f32) {
        let (l, r) = self.k.stereo(l, r);
        self.acc += (l * l + r * r) as f64;
        self.n += 1;
        if self.n == self.step {
            self.steps.rotate_left(1);
            self.steps[3] = self.acc / self.step as f64;
            self.acc = 0.0;
            self.n = 0;
            self.filled += 1;
            if self.filled >= 4 {
                self.blocks.push((self.steps.iter().sum::<f64>() / 4.0) as f32);
            }
        }
    }

    /// Mark a cut in the material: blocks never straddle it.
    pub fn gap(&mut self) {
        self.acc = 0.0;
        self.n = 0;
        self.filled = 0;
    }

    pub fn lufs(&self) -> f32 {
        let to_lufs = |ms: f64| (-0.691 + 10.0 * ms.max(1e-12).log10()) as f32;
        let abs: Vec<f64> = self.blocks.iter().map(|b| *b as f64).filter(|b| to_lufs(*b) > -70.0).collect();
        if abs.is_empty() {
            return -120.0;
        }
        let gate = to_lufs(abs.iter().sum::<f64>() / abs.len() as f64) - 10.0;
        let kept: Vec<f64> = abs.into_iter().filter(|b| to_lufs(*b) > gate).collect();
        if kept.is_empty() {
            return -120.0;
        }
        to_lufs(kept.iter().sum::<f64>() / kept.len() as f64)
    }
}

/// The loudness of interleaved stereo.
pub fn lufs_stereo(samples: &[f32], sr: f32) -> f32 {
    let mut m = Loudness::new(sr);
    for f in samples.chunks_exact(2) {
        m.push(f[0], f[1]);
    }
    m.lufs()
}

pub const BAND_EDGES: [f32; 7] = [20.0, 60.0, 250.0, 500.0, 2000.0, 6000.0, 20000.0];
pub const BAND_NAMES: [&str; 6] = ["sub", "bass", "low_mid", "mid", "presence", "air"];
pub const BAND_RANGES: [&str; 6] = ["20–60 Hz", "60–250 Hz", "250–500 Hz", "500 Hz–2 kHz", "2–6 kHz", "6–20 kHz"];
pub const CURVE_POINTS: usize = 32;

/// The centre of each point of the drawn spectrum, from 25 Hz to 20 kHz.
pub fn curve_hz(i: usize) -> f32 {
    25.0 * (20000.0f32 / 25.0).powf(i as f32 / (CURVE_POINTS - 1) as f32)
}

#[derive(Clone, Debug, Serialize)]
pub struct Stats {
    pub seconds: f32,
    pub stereo: bool,
    pub lufs: f32,
    pub peak_db: f32,
    pub rms_db: f32,
    /// Peak over average: high for drums, low for a distorted guitar.
    pub crest_db: f32,
    /// How high the loud moments usually reach (the 95th percentile of 50 ms peaks).
    pub body_db: f32,
    /// Share of the energy in each band, in dB below the whole.
    pub bands: [f32; 6],
    /// The spectrum for drawing, in dB, at `curve_hz` points.
    pub curve: Vec<f32>,
    pub centroid_hz: f32,
    /// 0 mono to 1 all difference between the sides.
    pub width: f32,
    /// 1 the sides agree, 0 unrelated, below 0 they cancel in mono.
    pub correlation: f32,
    /// Silence before the sound starts and after it ends, in seconds.
    pub lead_silence: f32,
    pub tail_silence: f32,
    /// Samples at full scale: the file was clipped before it got here.
    pub clipped: usize,
}

fn round1(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

/// Measure interleaved audio (1 or 2 channels).
pub fn analyze(data: &[f32], channels: usize, sr: f32) -> Stats {
    let ch = channels.clamp(1, 2);
    let frames = data.len() / ch;
    let at = |i: usize| -> (f32, f32) {
        if ch == 1 {
            (data[i], data[i])
        } else {
            (data[i * 2], data[i * 2 + 1])
        }
    };
    let mut loud = Loudness::new(sr);
    let (mut peak, mut sum, mut mid, mut side, mut lr, mut ll, mut rr) = (0.0f32, 0.0f64, 0.0f64, 0.0f64, 0.0f64, 0.0f64, 0.0f64);
    let mut clipped = 0usize;
    let win = ((sr * 0.05) as usize).max(1);
    let mut wins: Vec<f32> = Vec::with_capacity(frames / win + 1);
    let mut wpeak = 0.0f32;
    let (mut first, mut last) = (None, 0usize);
    for i in 0..frames {
        let (l, r) = at(i);
        loud.push(l, r);
        let a = l.abs().max(r.abs());
        peak = peak.max(a);
        wpeak = wpeak.max(a);
        if a >= 0.999 {
            clipped += 1;
        }
        if a > 0.001 {
            first.get_or_insert(i);
            last = i;
        }
        sum += ((l * l + r * r) * 0.5) as f64;
        let (m, s) = ((l + r) * 0.5, (l - r) * 0.5);
        mid += (m * m) as f64;
        side += (s * s) as f64;
        lr += (l * r) as f64;
        ll += (l * l) as f64;
        rr += (r * r) as f64;
        if (i + 1) % win == 0 {
            wins.push(wpeak);
            wpeak = 0.0;
        }
    }
    let rms = (sum / frames.max(1) as f64).sqrt() as f32;
    let mut loud_wins: Vec<f32> = wins.iter().copied().filter(|w| *w > 0.001).collect();
    loud_wins.sort_by(|a, b| a.total_cmp(b));
    let body = loud_wins.get((loud_wins.len() as f32 * 0.95) as usize).or(loud_wins.last()).copied().unwrap_or(peak);

    // the spectrum: up to 96 windows spread over the sound, silence skipped
    const N: usize = 4096;
    let mut power = vec![0.0f64; N / 2];
    if frames >= N {
        let hann: Vec<f32> = (0..N).map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / N as f32).cos()).collect();
        let count = ((frames - N) / (N / 2) + 1).min(96);
        let hop = if count > 1 { (frames - N) / (count - 1) } else { 0 };
        let (mut re, mut im) = (vec![0.0f32; N], vec![0.0f32; N]);
        for w in 0..count {
            let start = w * hop;
            let mut energy = 0.0f32;
            for i in 0..N {
                let (l, r) = at(start + i);
                re[i] = (l + r) * 0.5 * hann[i];
                im[i] = 0.0;
                energy += re[i] * re[i];
            }
            if energy < 1e-7 * N as f32 {
                continue;
            }
            fft(&mut re, &mut im);
            for i in 0..N / 2 {
                power[i] += (re[i] * re[i] + im[i] * im[i]) as f64;
            }
        }
    }
    let hz = |bin: usize| bin as f32 * sr / N as f32;
    let total: f64 = power.iter().enumerate().filter(|(i, _)| hz(*i) >= 20.0).map(|(_, p)| *p).sum::<f64>().max(1e-20);
    let mut bands = [-90.0f32; 6];
    for b in 0..6 {
        let p: f64 = power.iter().enumerate().filter(|(i, _)| hz(*i) >= BAND_EDGES[b] && hz(*i) < BAND_EDGES[b + 1]).map(|(_, p)| *p).sum();
        bands[b] = round1((10.0 * (p / total).max(1e-9).log10()) as f32);
    }
    let centroid = (power.iter().enumerate().map(|(i, p)| hz(i) as f64 * p).sum::<f64>() / power.iter().sum::<f64>().max(1e-20)) as f32;
    let ratio = (20000.0f32 / 25.0).powf(0.5 / (CURVE_POINTS - 1) as f32);
    let curve = (0..CURVE_POINTS)
        .map(|k| {
            let (lo, hi) = (curve_hz(k) / ratio, curve_hz(k) * ratio);
            let p: f64 = power.iter().enumerate().filter(|(i, _)| hz(*i) >= lo && hz(*i) < hi).map(|(_, p)| *p).sum();
            round1((10.0 * (p / total).max(1e-9).log10()) as f32)
        })
        .collect();
    Stats {
        seconds: frames as f32 / sr,
        stereo: ch == 2,
        lufs: round1(loud.lufs()),
        peak_db: round1(gain_to_db(peak)),
        rms_db: round1(gain_to_db(rms)),
        crest_db: round1(gain_to_db(peak) - gain_to_db(rms)),
        body_db: round1(gain_to_db(body)),
        bands,
        curve,
        centroid_hz: centroid.round(),
        width: ((side / (mid + side).max(1e-20)) as f32 * 100.0).round() / 100.0,
        correlation: if ch == 1 { 1.0 } else { ((lr / (ll * rr).sqrt().max(1e-20)) as f32 * 100.0).round() / 100.0 },
        lead_silence: round1(first.unwrap_or(frames) as f32 / sr),
        tail_silence: round1(frames.saturating_sub(last + 1) as f32 / sr),
        clipped,
    }
}

pub fn analyze_audio(a: &Audio, sr: f32) -> Stats {
    analyze(&a.data, a.channels, sr)
}

/// What a file is, going by its name. Words in English and Spanish.
pub fn role_from_name(name: &str) -> Option<Role> {
    let lower = name.to_lowercase();
    let stem = lower.rsplit_once('.').map(|(a, _)| a).unwrap_or(&lower);
    let words: Vec<&str> = stem.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    // a word matches whole, or as the start of a word followed by digits ("gtr2")
    let has = |keys: &[&str]| words.iter().any(|w| keys.iter().any(|k| w == k || (w.starts_with(k) && w[k.len()..].chars().all(|c| c.is_ascii_digit()))));
    let within = |keys: &[&str]| keys.iter().any(|k| stem.contains(k));
    const TABLE: &[(Role, &[&str], &[&str])] = &[
        (Role::Backing, &["bv", "bvs", "bgv", "bgvs", "coros", "coro", "choir", "adlib", "adlibs", "gang", "dobles", "doubles", "harmony", "harmonies", "armonia", "armonias"], &["backing", "background"]),
        (Role::Vocal, &["vox", "voc", "vocal", "vocals", "voz", "voces", "voice", "lead vox", "scream", "screams", "gutural", "singer", "rap", "verse", "hook"], &["leadvox", "vocal"]),
        (Role::Sub, &["808", "808s", "sub", "subbass"], &[]),
        (Role::Kick, &["kick", "kik", "bd", "bombo", "kck"], &["kick", "bassdrum", "bass drum"]),
        (Role::Snare, &["snare", "sn", "snr", "tarola", "caja", "redoblante", "clap", "claps", "rim", "rimshot"], &["snare"]),
        (Role::Toms, &["tom", "toms", "floor", "rack"], &[]),
        (Role::Hats, &["hat", "hats", "hh", "hihat", "hihats", "oh", "ohs", "overhead", "overheads", "cymbal", "cymbals", "platillos", "platos", "ride", "crash", "china"], &["hi-hat", "hi hat", "overhead"]),
        (Role::Perc, &["perc", "percs", "percussion", "percusion", "shaker", "tamb", "tambourine", "conga", "congas", "bongo", "bongos", "cajon", "pandero"], &[]),
        (Role::Drums, &["drums", "drum", "drm", "kit", "bateria", "bata", "beat", "break", "room", "rooms", "loop"], &["drum", "bateria", "batería"]),
        (Role::Bass, &["bass", "bajo", "bs", "bassdi", "di bass"], &["bass", "bajo"]),
        (Role::Acoustic, &["acoustic", "acustica", "acustico", "ac", "acgtr", "nylon", "ukulele", "uke", "criolla"], &["acoust", "acust", "acúst"]),
        (Role::Lead, &["lead", "solo", "leads", "requinto", "melody gtr"], &["leadgtr", "lead gtr", "lead guitar", "gtr lead", "guitar solo", "solo"]),
        (Role::Guitar, &["gtr", "gtrs", "guitar", "guitars", "guitarra", "guitarras", "guit", "rhythm", "ritmica", "riff", "eg", "egtr"], &["guitar", "gtr"]),
        (Role::Keys, &["keys", "key", "piano", "pno", "rhodes", "organ", "organo", "teclado", "teclados", "wurli", "ep", "clav"], &["piano", "keys"]),
        (Role::Synth, &["synth", "synths", "pad", "pads", "arp", "pluck", "strings", "cuerdas", "sinte", "sintes", "sample", "melody", "melodia", "bells", "brass"], &["synth"]),
        (Role::Fx, &["fx", "sfx", "riser", "impact", "noise", "ambience", "amb", "foley", "vinyl", "efectos"], &[]),
        (Role::Mix, &["mix", "master", "mixdown", "bounce", "song", "full", "instrumental", "final", "cancion", "tema", "demo"], &["mixdown"]),
    ];
    // a lead vocal named "lead vox" is a vocal, not a lead guitar: vocals are asked first
    TABLE.iter().find(|(_, words, parts)| has(words) || within(parts)).map(|(r, _, _)| *r)
}

/// Which side a name asks for: -1 left, 1 right.
pub fn side_from_name(name: &str) -> Option<f32> {
    let lower = name.to_lowercase();
    let stem = lower.rsplit_once('.').map(|(a, _)| a).unwrap_or(&lower);
    let words: Vec<&str> = stem.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    if words.iter().any(|w| matches!(*w, "l" | "left" | "izq" | "izquierda")) {
        Some(-1.0)
    } else if words.iter().any(|w| matches!(*w, "r" | "right" | "der" | "derecha")) {
        Some(1.0)
    } else {
        None
    }
}

/// What a track is, going by its sound, when its name says nothing.
pub fn role_from_sound(s: &Stats) -> Role {
    if s.bands[0] > -6.0 || (s.centroid_hz < 180.0 && s.crest_db < 16.0) {
        if s.crest_db > 18.0 {
            Role::Kick
        } else {
            Role::Bass
        }
    } else if s.centroid_hz > 6000.0 && s.crest_db > 14.0 {
        Role::Hats
    } else {
        Role::Fx
    }
}

/// How the energy of a finished mix usually spreads over the bands in a
/// genre, in dB below the whole. Rough marks, not rules.
pub fn balance(genre: Genre) -> [f32; 6] {
    match genre {
        Genre::Lofi => [-12.0, -3.5, -8.0, -8.0, -17.0, -28.0],
        Genre::Acoustic => [-22.0, -6.0, -7.0, -5.5, -11.0, -18.0],
        Genre::Metalcore => [-13.0, -5.0, -9.5, -6.5, -9.5, -16.0],
        Genre::Pop => [-11.0, -4.0, -10.0, -8.0, -12.5, -18.0],
        Genre::Trap => [-6.5, -4.0, -12.0, -10.0, -14.0, -19.0],
        Genre::PostPunk => [-15.0, -4.5, -8.5, -6.5, -12.0, -19.0],
        Genre::Punk => [-15.0, -5.0, -9.0, -6.0, -10.0, -17.0],
        Genre::PostHardcore => [-13.5, -5.0, -9.5, -6.5, -10.0, -16.5],
        Genre::HardRock => [-14.0, -4.5, -8.5, -6.5, -11.0, -18.0],
    }
}

/// Something worth a look. `code` is for a screen to translate; `text` says
/// what was found and what to try.
#[derive(Clone, Debug, Serialize)]
pub struct Note {
    pub code: &'static str,
    /// The track it is about; none for the whole mix.
    pub track: Option<usize>,
    pub text: String,
}

/// What stands out in one track's file.
pub fn track_notes(index: usize, name: &str, role: Role, s: &Stats) -> Vec<Note> {
    let mut out = Vec::new();
    let mut note = |code, text: String| out.push(Note { code, track: Some(index), text });
    if s.lufs < -70.0 {
        note("silent", format!("{name} is silent → check the file"));
        return out;
    }
    if s.clipped > 20 {
        note("clipped", format!("{name} was clipped before it got here ({} samples at full scale) → export it again with more headroom if you can", s.clipped));
    }
    if s.stereo && s.correlation < -0.2 {
        note("phase", format!("{name}: its two sides cancel each other in mono (correlation {}) → flip one side, or narrow its width", s.correlation));
    }
    if matches!(role, Role::Kick | Role::Bass | Role::Sub) && s.width > 0.15 {
        note("wide_low", format!("{name} carries the low end and is wide → it is narrowed to mono so the bottom stays solid"));
    }
    if !matches!(role, Role::Kick | Role::Bass | Role::Sub | Role::Drums | Role::Mix | Role::Toms) && s.bands[0] > -8.0 {
        note("rumble", format!("{name} has a lot below 60 Hz for what it is → raise its low cut"));
    }
    out
}

/// What stands out in the finished mix, against what the genre asks.
pub fn mix_notes(genre: Genre, target_lufs: f32, ceiling_db: f32, s: &Stats) -> Vec<Note> {
    let mut out = Vec::new();
    let mut note = |code, text: String| out.push(Note { code, track: None, text });
    if s.lufs < -70.0 {
        note("silent", "the mix is silent → add tracks, or check mutes".into());
        return out;
    }
    if (s.lufs - target_lufs).abs() > 1.5 {
        let dir = if s.lufs < target_lufs { "quieter" } else { "louder" };
        note("loudness", format!("the mix is {dir} than aimed ({} LUFS, aiming {target_lufs}) → set the master again, or change the target", s.lufs));
    }
    if s.peak_db > ceiling_db + 0.2 {
        note("over", format!("the mix peaks at {} dB, above the ceiling of {ceiling_db} → turn the master on", s.peak_db));
    }
    if s.crest_db < 6.0 {
        note("crushed", format!("the mix has little movement left (peaks {} dB over its average) → lower the master gain or the target loudness", s.crest_db));
    }
    if s.correlation < 0.1 {
        note("mono", format!("the mix loses a lot in mono (correlation {}) → narrow the widest tracks", s.correlation));
    }
    let want = balance(genre);
    for b in 0..6 {
        let d = s.bands[b] - want[b];
        if d.abs() >= 5.0 {
            let (word, verb) = if d > 0.0 { ("heavier", "cut") } else { ("lighter", "lift") };
            note("balance", format!("{} ({}) is {:.0} dB {word} than usual for {} → {verb} it on the tracks that live there, or on the master", BAND_NAMES[b].replace('_', " "), BAND_RANGES[b], d.abs(), genre.label().to_lowercase()));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_scale_tone_reads_as_the_standard_says() {
        // the standard's own check: a 997 Hz sine at full scale on one side reads -3.01,
        // so on both sides it reads 0
        let sr = 48000.0;
        let x: Vec<f32> = (0..48000 * 5).flat_map(|i| {
            let s = (std::f32::consts::TAU * 997.0 * i as f32 / sr).sin();
            [s, s]
        }).collect();
        let l = lufs_stereo(&x, sr);
        assert!(l.abs() < 0.15, "lufs {l}");
        let one: Vec<f32> = x.chunks_exact(2).flat_map(|f| [f[0], 0.0]).collect();
        assert!((lufs_stereo(&one, sr) + 3.01).abs() < 0.15);
        // and 20 dB down reads 20 lower, at another sample rate too
        let y: Vec<f32> = (0..44100 * 5).flat_map(|i| {
            let s = 0.1 * (std::f32::consts::TAU * 997.0 * i as f32 / 44100.0).sin();
            [s, s]
        }).collect();
        assert!((lufs_stereo(&y, 44100.0) - (l - 20.0)).abs() < 0.2);
    }

    #[test]
    fn names_tell_roles() {
        for (name, role) in [
            ("01 Kick In.wav", Role::Kick),
            ("bombo.wav", Role::Kick),
            ("Snare_top.wav", Role::Snare),
            ("OH L.wav", Role::Hats),
            ("Bajo DI.wav", Role::Bass),
            ("808.wav", Role::Sub),
            ("GTR L.wav", Role::Guitar),
            ("gtr2.wav", Role::Guitar),
            ("Guitarra ritmica der.wav", Role::Guitar),
            ("Lead Vox.wav", Role::Vocal),
            ("voz principal.mp3", Role::Vocal),
            ("coros 2.wav", Role::Backing),
            ("backing vocals.wav", Role::Backing),
            ("Lead Guitar.wav", Role::Lead),
            ("acustica.wav", Role::Acoustic),
            ("Piano.wav", Role::Keys),
            ("pad.wav", Role::Synth),
            ("bateria.wav", Role::Drums),
            ("my song final.wav", Role::Mix),
        ] {
            assert_eq!(role_from_name(name), Some(role), "{name}");
        }
        assert_eq!(role_from_name("take 7.wav"), None);
        assert_eq!(side_from_name("GTR L.wav"), Some(-1.0));
        assert_eq!(side_from_name("guitarra der.wav"), Some(1.0));
        assert_eq!(side_from_name("lead.wav"), None);
    }

    #[test]
    fn stats_see_level_tone_and_width() {
        let sr = 48000.0;
        let n = 48000 * 2;
        // a low tone on the left only
        let x: Vec<f32> = (0..n).flat_map(|i| [0.5 * (std::f32::consts::TAU * 100.0 * i as f32 / sr).sin(), 0.0]).collect();
        let s = analyze(&x, 2, sr);
        assert!((s.peak_db + 6.0).abs() < 0.2);
        assert!(s.bands[1] > -1.0, "bands {:?}", s.bands);
        assert!((s.width - 0.5).abs() < 0.05);
        assert!(s.centroid_hz < 200.0);
        // out of phase sides
        let y: Vec<f32> = (0..n).flat_map(|i| {
            let v = 0.5 * (std::f32::consts::TAU * 1000.0 * i as f32 / sr).sin();
            [v, -v]
        }).collect();
        let s = analyze(&y, 2, sr);
        assert!(s.correlation < -0.9);
        assert!(track_notes(0, "x", Role::Guitar, &s).iter().any(|n| n.code == "phase"));
    }
}
