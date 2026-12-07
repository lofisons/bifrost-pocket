//! How loud the song is and what to fix: the song and each track bounced on
//! their own, measured by the mixing engine's analysis, and its notes said in
//! English and Spanish as "what was found → what to try", naming the track.
//! It renders, so it runs off the audio path: in a render worker on the web
//! (`mj_render` with `what = -2`), or at the door in a native host.

use std::collections::HashMap;
use std::sync::Arc;

use freya_engine::analysis::{analyze, mix_notes, role_from_name, role_from_sound, track_notes, Stats, BAND_NAMES};
use freya_engine::model::{Genre, Role};
use freya_engine::presets;
use mjolnir_engine::export;
use mjolnir_engine::instruments::SampleData;
use mjolnir_engine::loudness::LiveLoudness;
use mjolnir_engine::model::{InstrumentSpec, Project, SampleId, TrackKind};
use serde::Serialize;

/// The master's ceiling: no mix may pass it.
pub const CEILING_DB: f32 = -1.0;

#[derive(Debug, Serialize)]
pub struct Note {
    pub code: &'static str,
    /// The track it is about, by index; none for the whole song.
    pub track: Option<usize>,
    pub en: String,
    pub es: String,
}

#[derive(Debug, Serialize)]
pub struct Measure {
    /// Integrated loudness of the song, LUFS.
    pub lufs: f32,
    /// Its true peak, dBTP.
    pub true_peak: f32,
    pub genre: &'static str,
    /// The genre's loudness.
    pub target_lufs: f32,
    pub notes: Vec<Note>,
}

/// The genre a project is mixed for: its own, or lo-fi.
pub fn genre_of(project: &Project) -> Genre {
    project.mix_genre.as_deref().and_then(Genre::from_id).unwrap_or(Genre::Lofi)
}

/// The shelf a track's sound comes from (`bass`, `keys`, `pads`, `leads`),
/// when it comes from one.
pub fn shelf_of(spec: &InstrumentSpec) -> Option<&'static str> {
    match spec {
        InstrumentSpec::Synth { preset } => Some(preset.category()),
        InstrumentSpec::Granular { texture, sample: None } => Some(texture.category()),
        InstrumentSpec::Macro { name, .. } => mjolnir_engine::macro_synth::PRESETS.iter().find(|p| p.label == name).map(|p| p.category),
        _ => None,
    }
}

/// Whether a track plays a kit (or hits): the mix takes it as drums.
pub fn is_kit(project: &Project, track: usize) -> bool {
    let t = &project.tracks[track];
    t.kind == TrackKind::Drums || matches!(t.instrument, InstrumentSpec::Drums { .. } | InstrumentSpec::SampleKit { .. } | InstrumentSpec::CustomKit { .. }) || matches!(&t.instrument, InstrumentSpec::Sampler { settings, .. } if settings.mode == mjolnir_engine::sampler::SamplerMode::Hits)
}

/// What a track is in the mix: from its sound first (a kit is drums; the
/// shelf says bass, keys, pads, leads), then its name (English and Spanish),
/// then how it sounds.
pub fn role_of(project: &Project, track: usize, stats: Option<&Stats>) -> Role {
    let t = &project.tracks[track];
    if is_kit(project, track) {
        return Role::Drums;
    }
    let shelf = match shelf_of(&t.instrument) {
        Some("bass") => Some(Role::Bass),
        Some("keys") => Some(Role::Keys),
        Some("pads") => Some(Role::Synth),
        Some("leads") => Some(Role::Lead),
        _ => None,
    };
    shelf.or_else(|| role_from_name(&t.name)).or_else(|| role_from_name(&t.instrument.label())).unwrap_or_else(|| stats.map(role_from_sound).unwrap_or(Role::Synth))
}

fn genre_es(g: Genre) -> &'static str {
    match g {
        Genre::Lofi => "lo-fi",
        Genre::Acoustic => "acústico",
        Genre::Metalcore => "metalcore",
        Genre::Pop => "pop",
        Genre::Trap => "trap",
        Genre::PostPunk => "post-punk",
        Genre::Punk => "punk",
        Genre::PostHardcore => "post-hardcore",
        Genre::HardRock => "hard rock",
    }
}

fn band_words(b: usize) -> (&'static str, &'static str) {
    match BAND_NAMES[b] {
        "sub" => ("the sub (20–60 Hz)", "el sub (20–60 Hz)"),
        "bass" => ("the bass (60–250 Hz)", "los graves (60–250 Hz)"),
        "low_mid" => ("the low mids (250–500 Hz)", "los medios graves (250–500 Hz)"),
        "mid" => ("the mids (500 Hz–2 kHz)", "los medios (500 Hz–2 kHz)"),
        "presence" => ("the presence (2–6 kHz)", "la presencia (2–6 kHz)"),
        _ => ("the air (6–20 kHz)", "el aire (6–20 kHz)"),
    }
}

/// Say one of the mixing engine's notes in both languages, with the track's name.
fn say(code: &'static str, track: Option<usize>, name: &str, genre: Genre, target: f32, s: &Stats, band: Option<usize>) -> Note {
    let g = genre.label().to_lowercase();
    let (en, es) = match (code, track.is_some()) {
        ("silent", true) => (format!("{name} is silent → check its loops, its mute and its level"), format!("{name} no suena → revisa sus loops, su silencio y su nivel")),
        ("clipped", true) => (format!("{name} clips ({} samples at full scale) → lower it", s.clipped), format!("{name} satura ({} muestras al máximo) → bájalo", s.clipped)),
        ("phase", true) => (format!("{name}'s two sides cancel in mono → narrow it"), format!("los dos lados de {name} se anulan en mono → estréchalo")),
        ("wide_low", true) => (format!("{name} carries the low end and is wide → keep it in the middle"), format!("{name} lleva los graves y es ancho → déjalo en el centro")),
        ("rumble", true) => (format!("{name} has a lot below 60 Hz → mix it, and its chain cuts the lowest end"), format!("{name} tiene mucho por debajo de 60 Hz → mézclalo, y su cadena corta lo más grave")),
        ("silent", false) => ("the song is silent → add loops to the timeline, or check the mutes".into(), "la canción no suena → pon loops en el timeline, o revisa los silencios".into()),
        ("loudness", false) if s.lufs < target => (format!("too quiet for {g} ({:.1} LUFS, aiming {target:.0}) → mix it again", s.lufs), format!("demasiado baja para {} ({:.1} LUFS, se busca {target:.0}) → mézclala otra vez", genre_es(genre), s.lufs)),
        ("loudness", false) => (format!("too loud for {g} ({:.1} LUFS, aiming {target:.0}) → mix it again, or lower the master", s.lufs), format!("demasiado fuerte para {} ({:.1} LUFS, se busca {target:.0}) → mézclala otra vez, o baja el master", genre_es(genre), s.lufs)),
        ("over", false) => (format!("the song peaks at {:.1} dB, over the ceiling of {CEILING_DB:.0} → lower the master", s.peak_db), format!("la canción llega a {:.1} dB, por encima del techo de {CEILING_DB:.0} → baja el master", s.peak_db)),
        ("crushed", false) => (format!("the song has little movement left (peaks {:.1} dB over its average) → lower the master", s.crest_db), format!("a la canción le queda poco movimiento (picos {:.1} dB sobre su media) → baja el master", s.crest_db)),
        ("mono", false) => ("the song loses a lot in mono → narrow the widest tracks".into(), "la canción pierde mucho en mono → estrecha las pistas más anchas".into()),
        ("balance", false) => {
            let b = band.unwrap_or(0);
            let (en, es) = band_words(b);
            let d = s.bands[b] - presets_balance(genre)[b];
            if d > 0.0 {
                (format!("{en} is {:.0} dB heavier than usual for {g} → turn down the tracks that live there", d.abs()), format!("{es} pesa {:.0} dB más de lo normal en {} → baja las pistas que viven ahí", d.abs(), genre_es(genre)))
            } else {
                (format!("{en} is {:.0} dB lighter than usual for {g} → turn up the tracks that live there", d.abs()), format!("{es} pesa {:.0} dB menos de lo normal en {} → sube las pistas que viven ahí", d.abs(), genre_es(genre)))
            }
        }
        _ => (code.to_string(), code.to_string()),
    };
    Note { code, track, en, es }
}

fn presets_balance(g: Genre) -> [f32; 6] {
    freya_engine::analysis::balance(g)
}

/// Bounce the song and every track that plays in it, measure, and say what to fix.
pub fn measure(project: &Project, samples: &HashMap<SampleId, Arc<SampleData>>, sr: u32) -> Measure {
    let mix = export::render(project, samples, sr, None, 0.5);
    let stems: Vec<(usize, Vec<f32>)> = (0..project.tracks.len())
        .filter(|&t| !project.tracks[t].mute && !export::flatten_track(project, t).is_empty())
        .map(|t| (t, export::render(project, samples, sr, Some(t), 0.5)))
        .collect();
    judge(project, sr, &mix, &stems)
}

/// Measure a bounce of the song and of its tracks (interleaved stereo), and say what to fix.
pub fn judge(project: &Project, sr: u32, mix: &[f32], stems: &[(usize, Vec<f32>)]) -> Measure {
    let genre = genre_of(project);
    let target = presets::master(genre).target_lufs;
    let mut live = LiveLoudness::new(sr as f32);
    for f in mix.chunks_exact(2) {
        live.push(f[0], f[1]);
    }
    let stats = analyze(mix, 2, sr as f32);
    let mut notes = Vec::new();
    for (t, stem) in stems {
        let s = analyze(stem, 2, sr as f32);
        let name = project.tracks[*t].name.to_lowercase();
        let role = role_of(project, *t, Some(&s));
        for n in track_notes(*t, &name, role, &s) {
            notes.push(say(n.code, Some(*t), &name, genre, target, &s, None));
        }
    }
    let want = presets_balance(genre);
    let mut bands = (0..6).filter(|&b| (stats.bands[b] - want[b]).abs() >= 5.0);
    for n in mix_notes(genre, target, CEILING_DB, &stats) {
        let band = if n.code == "balance" { bands.next() } else { None };
        notes.push(say(n.code, None, "", genre, target, &stats, band));
    }
    Measure { lufs: (live.integrated() * 10.0).round() / 10.0, true_peak: (live.true_peak_db() * 10.0).round() / 10.0, genre: genre.id(), target_lufs: target, notes }
}
