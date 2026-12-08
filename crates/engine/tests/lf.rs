//! The model takes the `.lf` shape (ticket 19): a project is saved as a
//! project file and opened from one, older sets open as they did and sound
//! the same, and whatever Bifrost Pocket does not understand in a file goes back
//! untouched.

mod common;

use std::collections::HashMap;
use std::sync::Arc;

use pocket_engine::controller::{Controller, SampleMode};
use pocket_engine::effects::{EffectKind, FxTarget};
use pocket_engine::engine::Engine;
use pocket_engine::export::render;
use pocket_engine::instruments::SampleData;
use pocket_engine::lf;
use pocket_engine::model::*;
use pocket_engine::theory::{ChordKind, Scale, ScaleKind};
use serde_json::{json, Value};

const WHEN: &str = "2026-12-07T00:00:00.000Z";
const SR: f32 = 48000.0;

type Samples = HashMap<SampleId, Arc<SampleData>>;

fn hash(samples: &[f32]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for s in samples {
        for b in s.to_bits().to_le_bytes() {
            h ^= b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    }
    h
}

fn controller() -> (Controller, Engine) {
    let (engine, ep) = Engine::new(SR);
    let mut c = Controller::new(ep, SR);
    c.new_project();
    (c, engine)
}

/// A project saved, as its file's bytes.
fn save(project: &Project, samples: &Samples) -> Vec<u8> {
    let mut kept = lf::Kept::default();
    let mut p = project.clone();
    lf::assign_ids(&mut p, &kept);
    lf::write(&p, samples, &mut kept, WHEN)
}

fn tree_of(bytes: &[u8]) -> Value {
    let file = pocket_lf::Lf::read(bytes.to_vec()).unwrap();
    serde_json::from_str(file.project().unwrap()).unwrap()
}

/// The same file with its project replaced by `tree`.
fn with_tree(bytes: &[u8], tree: &Value) -> Vec<u8> {
    let mut file = pocket_lf::Lf::read(bytes.to_vec()).unwrap();
    file.set_project(serde_json::to_string_pretty(tree).unwrap());
    file.write(&pocket_lf::Writer { app: "Test", version: "1", written: WHEN }, lf::TICKS, &[])
}

/// The project with its file ids taken out (they are given on the first save).
fn without_ids(mut p: Project) -> Project {
    p.id.clear();
    for t in &mut p.tracks {
        t.uid.clear();
        for pat in t.slots.iter_mut().flatten() {
            pat.id.clear();
        }
    }
    p
}

/// The two projects are the same; when not, where they differ.
#[track_caller]
fn same(a: &Project, b: &Project, what: &str) {
    if a != b {
        let (x, y) = (serde_json::to_value(a).unwrap(), serde_json::to_value(b).unwrap());
        let mut diff = vec![];
        differences(&x, &y, "", &mut diff);
        let shown: Vec<String> = diff.iter().take(12).map(|d| format!("{d}: {} → {}", at(&x, d), at(&y, d))).collect();
        panic!("{what}: {} differences: {shown:#?}", diff.len());
    }
}

fn at(v: &Value, path: &str) -> String {
    let mut v = v;
    for k in path.split('.').filter(|k| !k.is_empty()) {
        v = match v {
            Value::Array(a) => k.parse::<usize>().ok().and_then(|i| a.get(i)).unwrap_or(&Value::Null),
            _ => v.get(k).unwrap_or(&Value::Null),
        };
    }
    let s = v.to_string();
    if s.len() > 160 { format!("{}…", &s[..160]) } else { s }
}

// ------------------------------------------------------------------ the demos

const DEMOS: [(&str, u64); 3] = [("shadow-walk", 0xc88c3e0d9d91d318), ("fog", 0x43b24baf2122a553), ("signal", 0xc1a479af47d4ed26)];

#[test]
fn each_demo_converted_renders_the_same_as_before() {
    for (name, before) in DEMOS {
        let old = std::fs::read(format!("{}/../../ui/public/demos/{name}.mjolnir", env!("CARGO_MANIFEST_DIR"))).unwrap();
        // the old set opens as 0.4.0 opened it (and as the demos test renders it)
        let opened = lf::open(old).unwrap();
        let (p0, s0) = common::demo(name);
        assert_eq!(hash(&render(&opened.project, &opened.samples, 22050, None, 0.5)), before, "{name}: the old set");
        // converted, and opened again from its project file
        let bytes = save(&opened.project, &opened.samples);
        let again = lf::open(bytes).unwrap();
        same(&without_ids(again.project.clone()), &without_ids(opened.project.clone()), &format!("{name}: the project"));
        assert_eq!(hash(&render(&again.project, &again.samples, 22050, None, 0.5)), before, "{name}: converted");
        assert_eq!(hash(&render(&p0, &s0, 22050, None, 0.5)), before);
    }
}

#[test]
fn the_shipped_demos_are_the_old_ones_converted() {
    for (name, before) in DEMOS {
        let path = format!("{}/../../ui/public/demos/{name}.lf", env!("CARGO_MANIFEST_DIR"));
        let bytes = std::fs::read(&path).unwrap_or_else(|_| panic!("{path}: run `cargo run -p pocket-engine --example demos`"));
        let shipped = lf::open(bytes).unwrap();
        assert_eq!(hash(&render(&shipped.project, &shipped.samples, 22050, None, 0.5)), before, "{name}");
        let (old, _) = common::demo(name);
        let mut old = old;
        lf::migrate_old(&mut old);
        same(&without_ids(shipped.project), &without_ids(old), &format!("{name}"));
    }
}

// ------------------------------------------------- a project with everything

fn tone(freq: f32, seconds: f32, rate: u32) -> Vec<f32> {
    let n = (seconds * rate as f32) as usize;
    (0..n).map(|i| 0.5 * (std::f32::consts::TAU * freq * i as f32 / rate as f32).sin() * (1.0 - i as f32 / n as f32)).collect()
}

/// Every feature 0.4.0 saves: drums, synths, the custom sounds, the sampler
/// in each mode, effects and mix chains, the room and the echo, marks, locks,
/// compare gain, automation, the song, scenes, a meter, a key.
fn everything() -> (Controller, Engine) {
    let (mut c, e) = controller();
    c.project.name = "Everything — ü".into();
    c.project.bpm = 87.5;
    c.project.swing = 0.37;
    c.project.scale = Scale { root: 9, kind: ScaleKind::Dorian };
    c.project.meter = Meter { beats: 6, unit: 8 };
    c.add_track(TrackKind::Drums, InstrumentSpec::Drums { kit: DrumKitId::Tr909 }).unwrap();
    c.add_track(TrackKind::Melodic, InstrumentSpec::Synth { preset: SynthPreset::Pad }).unwrap();
    c.add_track(TrackKind::Melodic, InstrumentSpec::CustomSynth { name: "Mine".into(), patch: Default::default() }).unwrap();
    c.add_track(TrackKind::Melodic, InstrumentSpec::Macro { name: "Grit".into(), patch: Default::default() }).unwrap();
    c.add_track(TrackKind::Melodic, InstrumentSpec::Granular { texture: TextureKind::Glass, sample: None }).unwrap();
    let (keys, _) = c.add_recording(&tone(220.0, 0.8, 32000), 32000).unwrap();
    c.add_sample_track(keys, SampleMode::Keys).unwrap();
    let mut hits = tone(110.0, 0.2, 44100);
    hits.extend(tone(330.0, 0.2, 44100));
    hits.extend(tone(660.0, 0.3, 44100));
    let (kit, _) = c.add_recording(&hits, 44100).unwrap();
    c.add_sample_track(kit, SampleMode::Hits).unwrap();
    c.add_sample_track(keys, SampleMode::OneShot).unwrap();
    for (t, kind) in [(0, EffectKind::LoFi), (1, EffectKind::TapeEcho), (2, EffectKind::PitchShift), (3, EffectKind::MixChain), (1, EffectKind::MixChain)] {
        c.add_effect(FxTarget::Track(t), kind).unwrap();
    }
    c.set_effect(FxTarget::Track(1), 0, Some((1, 0.71)), Some(false)).unwrap();
    c.add_effect(FxTarget::Master, EffectKind::MixChain).unwrap();
    c.add_effect(FxTarget::Master, EffectKind::PitchShift).unwrap();
    let bar = c.project.bar_ticks();
    let p = &mut c.project;
    p.master = Master { volume: 0.73, vinyl: 0.2, tape: 0.31, warmth: 0.4, space: 0.55, pump: 0.25, crush: 0.1, age: 0.6, width: 0.7, echo: Echo { time: 420.0, sync: 2, feedback: 0.5, tone: 0.3, wobble: 0.4, drive: 0.25, ping: false } };
    p.mix_genre = Some("trap".into());
    p.mix_marks.insert("master".into(), 0.66);
    p.mix_marks.insert("room".into(), 0.4);
    p.mix_compare_db = Some(-3.25);
    p.song.looping = true;
    p.song.fade_in = 2;
    p.song.fade_out = 3;
    for (i, t) in p.tracks.iter_mut().enumerate() {
        t.pan = -0.5 + i as f32 * 0.13;
        t.mute = i == 4;
        t.solo = i == 2;
        t.humanize = 0.12 * i as f32;
        t.octave = 2 + (i as i32 % 3);
        t.macros.set(MacroParam::Volume, 0.4 + 0.05 * i as f32);
        t.macros.set(MacroParam::Cutoff, 0.3 + 0.07 * i as f32);
        t.macros.set(MacroParam::Resonance, 0.2);
        t.macros.set(MacroParam::Drive, 0.1 * i as f32);
        t.macros.set(MacroParam::Saturation, 0.05);
        t.macros.set(MacroParam::Reverb, 0.33);
        t.macros.set(MacroParam::Delay, 0.21 + 0.01 * i as f32);
        t.mix_lock = i == 1;
        t.mix_marks.insert("volume".into(), t.macros.get(MacroParam::Volume));
        t.mix_marks.insert("chain.3".into(), 0.5);
        if i == 1 {
            t.chord_mode = Some(ChordKind::Seventh);
            t.scale = Some(Scale { root: 2, kind: ScaleKind::Minor });
        }
        if i == 0 {
            t.parts = vec![0.8, 0.5, 0.9, 0.3];
        }
        let drums = t.kind == TrackKind::Drums;
        for slot in [0usize, 2, 5] {
            let mut pat = Pattern::new(format!("loop {slot}"), if slot == 2 { 2 } else { 1 });
            let len = pat.length_ticks(bar);
            for k in 0..(5 + slot as u32) {
                let start = (k * 37 + slot as u32 * 11) % len;
                let pitch = if drums { DRUM_BASE_NOTE + (k % 9) as u8 } else { 48 + (k * 5 % 24) as u8 };
                pat.notes.push(Note { start, length: 13 + k * 7, pitch, velocity: 0.31 + 0.07 * k as f32, chance: if k == 2 { 50 } else { 100 }, repeat: if k == 3 { 3 } else { 1 } });
            }
            pat.notes.sort_by_key(|n| (n.start, n.pitch));
            if slot == 0 {
                pat.lane_mut(MacroParam::Cutoff).set_points(vec![AutoPoint { tick: 0, value: 0.2 }, AutoPoint { tick: len / 2, value: 0.9 }]);
                pat.lane_mut(MacroParam::Volume).set_points(vec![AutoPoint { tick: 24, value: 0.6 }]);
            }
            t.slots[slot] = Some(pat);
        }
    }
    p.scenes = vec![
        Scene { name: "intro".into(), slots: p.tracks.iter().map(|_| Some(0)).collect(), chords: Some(Chords { mode: "minor".into(), bars: vec!["i".into(), "bVI".into(), "bIII".into(), "bVII".into()] }) },
        Scene { name: "drop".into(), slots: p.tracks.iter().enumerate().map(|(i, _)| if i % 2 == 0 { Some(2) } else { None }).collect(), chords: None },
    ];
    p.song.clips = vec![];
    for t in 0..p.tracks.len() as u32 {
        p.song.clips.push(SongClip { track: t + 1, slot: 0, start: 0, bars: 2, ..Default::default() });
        p.song.clips.push(SongClip { track: t + 1, slot: 2, start: 4, bars: 4, ..Default::default() });
    }
    p.song.clips.push(SongClip { track: 1, slot: 5, start: 9, bars: 1, ..Default::default() });
    p.song.sort();
    (c, e)
}

#[test]
fn a_project_with_every_feature_goes_round_unchanged() {
    let (mut c, _e) = everything();
    let first = c.save_lf(WHEN);
    let opened = lf::open(first.clone()).unwrap();
    same(&opened.project, &c.project, "opened as it was saved");
    assert_eq!(opened.samples.len(), 2);
    for (id, s) in c.samples() {
        let o = &opened.samples[id];
        assert_eq!(o.sample_rate, s.sample_rate);
        assert_eq!(o.frames.len(), s.frames.len());
    }
    // the same render
    let (a, b) = (render(&c.project, c.samples(), 22050, None, 0.5), render(&opened.project, &opened.samples, 22050, None, 0.5));
    assert_eq!(a.len(), b.len());
    let diff = a.iter().zip(&b).map(|(x, y)| (x - y).abs()).fold(0.0f32, f32::max);
    assert!(diff < 1e-3, "renders differ by {diff}");
    // saved again with no change: the same project, byte for byte
    let (mut c2, _e2) = controller();
    c2.open_bytes(first.clone()).unwrap();
    let second = c2.save_lf(WHEN);
    assert_eq!(tree_of(&first), tree_of(&second));
    let text = |b: Vec<u8>| pocket_lf::Lf::read(b).unwrap().project().unwrap().to_string();
    let (a, b) = (text(first), text(second));
    if a != b {
        let at = a.bytes().zip(b.bytes()).position(|(x, y)| x != y).unwrap_or(a.len().min(b.len()));
        panic!("not the same text at {at}: {:?} / {:?}", &a[at.saturating_sub(200)..(at + 100).min(a.len())], &b[at.saturating_sub(200)..(at + 100).min(b.len())]);
    }
}

#[test]
fn every_demo_and_every_feature_survive_many_rounds() {
    // property: open(save(x)) == x, and save is a fixed point after the first
    let mut projects: Vec<(String, Project, Samples)> = DEMOS
        .iter()
        .map(|(n, _)| {
            let (mut p, s) = common::demo(n);
            lf::migrate_old(&mut p);
            (n.to_string(), p, s)
        })
        .collect();
    let (c, _e) = everything();
    projects.push(("everything".into(), c.project.clone(), c.samples().clone()));
    for (name, project, samples) in projects {
        let mut bytes = save(&project, &samples);
        let mut last = lf::open(bytes.clone()).unwrap();
        same(&without_ids(last.project.clone()), &without_ids(project.clone()), &format!("{name}: first round"));
        for round in 0..3 {
            let mut kept = last.kept;
            let again = lf::write(&last.project, &last.samples, &mut kept, WHEN);
            assert_eq!(tree_of(&again), tree_of(&bytes), "{name}: round {round}");
            bytes = again;
            last = lf::open(bytes.clone()).unwrap();
            same(&without_ids(last.project.clone()), &without_ids(project.clone()), &format!("{name}: round {round}"));
        }
    }
}

// --------------------------------------------------------- what is not ours

#[test]
fn unknown_fields_at_every_level_survive_open_and_save() {
    let (mut c, _e) = everything();
    let bytes = c.save_lf(WHEN);
    let mut tree = tree_of(&bytes);
    let x = |w: &str| json!({ "by": "someone else", "where": w, "n": [1, 2.5, null] });
    tree["zProject"] = x("project");
    tree["tracks"][0]["zTrack"] = x("track");
    tree["tracks"][0]["patterns"][0]["zPattern"] = x("pattern");
    tree["tracks"][0]["patterns"][0]["lanes"][0]["zLane"] = x("lane");
    tree["tracks"][0]["patterns"][0]["lanes"][0]["notes"][0]["zNote"] = x("note");
    tree["tracks"][1]["patterns"][1]["lanes"][0]["notes"][0]["zNote"] = x("note 2");
    tree["clips"][0]["zClip"] = x("clip");
    let rec = tree["recordings"].as_object().unwrap().keys().next().unwrap().clone();
    tree["recordings"][&rec]["zRecording"] = x("recording");
    tree["tracks"][5]["sound"]["zSound"] = x("sound");
    tree["tracks"][1]["mix"]["zMix"] = x("mix");
    tree["tracks"][0]["effects"][0]["zEffect"] = x("effect");
    let theirs = with_tree(&bytes, &tree);

    // opened, changed (tempo, a note, a level, a new loop) and saved
    let (mut o, _e2) = controller();
    o.open_bytes(theirs).unwrap();
    o.project.bpm = 90.0;
    o.project.tracks[0].slots[0].as_mut().unwrap().notes[1].velocity = 0.5;
    o.project.tracks[1].macros.set(MacroParam::Volume, 0.9);
    o.project.tracks[2].slots[9] = Some(Pattern::new("new", 1));
    let out = tree_of(&o.save_lf(WHEN));
    let find = |v: &Value, w: &str| -> usize {
        let mut n = 0;
        fn walk(v: &Value, w: &str, n: &mut usize) {
            match v {
                Value::Object(o) => {
                    if o.get("where").and_then(Value::as_str) == Some(w) && o.get("by").is_some() {
                        *n += 1;
                    }
                    o.values().for_each(|v| walk(v, w, n));
                }
                Value::Array(a) => a.iter().for_each(|v| walk(v, w, n)),
                _ => {}
            }
        }
        walk(v, w, &mut n);
        n
    };
    for w in ["project", "track", "pattern", "lane", "note", "note 2", "clip", "recording", "sound", "mix", "effect"] {
        assert_eq!(find(&out, w), 1, "{w}");
    }
    // in place
    assert_eq!(out["zProject"]["where"], "project");
    assert_eq!(out["tracks"][0]["zTrack"]["where"], "track");
    assert_eq!(out["tracks"][0]["patterns"][0]["zPattern"]["where"], "pattern");
    assert_eq!(out["tracks"][0]["patterns"][0]["lanes"][0]["zLane"]["where"], "lane");
    assert_eq!(out["clips"][0]["zClip"]["where"], "clip");
    assert_eq!(out["recordings"][&rec]["zRecording"]["where"], "recording");
    assert_eq!(out["bpm"].as_f64(), Some(90.0));
}

// ------------------------------------------------------- Bifrost's own files

/// The fields Bifrost Pocket owns in a project file: those lf/1 has no place for,
/// written as extra fields (`plans/mjolnir-0.5.0/lf-mapping.md`), each a path
/// in `project.json` with `*` for any index. They are the only fields a
/// Bifrost file may gain or lose by being opened and saved in Bifrost Pocket with no
/// change; in practice none does (every fixture comes back the same).
const OWNED: [&str; 26] = [
    "scenes",
    "pump",
    "fadeIn",
    "fadeOut",
    "volume",
    "nextTrack",
    "mixGenre",
    "mixMarks",
    "compareGain",
    "key.mode",
    "tracks.*.key",
    "tracks.*.octave",
    "tracks.*.chords",
    "tracks.*.humanize",
    "tracks.*.parts",
    "tracks.*.mixLock",
    "tracks.*.mixed",
    "tracks.*.mix.resonance",
    "tracks.*.mix.saturation",
    "tracks.*.mix.filter",
    "tracks.*.patterns.*.slot",
    "tracks.*.patterns.*.automation",
    "tracks.*.patterns.*.lanes.*.pad",
    "tracks.*.patterns.*.lanes.*.notes.*.fine",
    "clips.*.slot",
    "tracks.*.sound.patch",
];

fn fixtures() -> Vec<(String, Vec<u8>)> {
    let dir = format!("{}/../../tests/fixtures/lf", env!("CARGO_MANIFEST_DIR"));
    let mut out: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "lf"))
        .map(|p| (p.file_name().unwrap().to_string_lossy().into_owned(), std::fs::read(&p).unwrap()))
        .collect();
    out.sort();
    out
}

/// The paths where `a` and `b` differ (a field added, removed or changed).
fn differences(a: &Value, b: &Value, at: &str, out: &mut Vec<String>) {
    let join = |k: &str| if at.is_empty() { k.to_string() } else { format!("{at}.{k}") };
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => {
            for k in x.keys().chain(y.keys().filter(|k| !x.contains_key(*k))) {
                match (x.get(k), y.get(k)) {
                    (Some(p), Some(q)) => differences(p, q, &join(k), out),
                    _ => out.push(join(k)),
                }
            }
        }
        (Value::Array(x), Value::Array(y)) if x.len() == y.len() => {
            for (i, (p, q)) in x.iter().zip(y).enumerate() {
                differences(p, q, &join(&i.to_string()), out)
            }
        }
        _ if a == b => {}
        _ => out.push(at.to_string()),
    }
}

fn owned(path: &str) -> bool {
    let parts: Vec<&str> = path.split('.').collect();
    OWNED.iter().any(|o| {
        let want: Vec<&str> = o.split('.').collect();
        // the field itself or anything inside it
        want.len() <= parts.len() && want.iter().zip(&parts).all(|(w, p)| *w == "*" || w == p)
    })
}

#[test]
fn every_bifrost_fixture_opens_and_saves_differing_only_in_fields_pocket_owns() {
    let all = fixtures();
    assert!(all.len() >= 5);
    for (name, bytes) in all {
        let before = tree_of(&bytes);
        let (mut c, _e) = controller();
        let notice = c.open_bytes(bytes.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
        println!("{name}: {notice:?}");
        let saved = c.save_lf(WHEN);
        let after = tree_of(&saved);
        assert_eq!(after, before, "{name}: opened and saved with no change, it is the same project");
        let mut diff = vec![];
        differences(&before, &after, "", &mut diff);
        println!("{name}: {diff:?}");
        let theirs: Vec<_> = diff.iter().filter(|p| !owned(p)).collect();
        assert!(theirs.is_empty(), "{name}: Bifrost Pocket changed {theirs:?}");
        // edited in Bifrost Pocket, only what was edited changes
        if !c.project.tracks.is_empty() {
            c.project.bpm += 1.0;
            c.project.tracks[0].macros.set(MacroParam::Volume, 0.5);
            let edited = tree_of(&c.save_lf(WHEN));
            let mut diff = vec![];
            differences(&after, &edited, "", &mut diff);
            let i = before["tracks"].as_array().unwrap().iter().position(|t| t["id"].as_str() == Some(c.project.tracks[0].uid.as_str())).unwrap();
            let level = format!("tracks.{i}.mix.level");
            assert!(diff.iter().all(|p| p == "bpm" || *p == level || owned(p)), "{name}: an edit changed {diff:?}");
            assert!(diff.contains(&"bpm".to_string()) && diff.contains(&level), "{name}: {diff:?}");
        }
        // every other entry of the file is as it was
        let (a, b) = (pocket_lf::Lf::read(bytes).unwrap(), pocket_lf::Lf::read(saved).unwrap());
        for n in a.names().filter(|n| *n != pocket_lf::PROJECT && *n != pocket_lf::MANIFEST && *n != pocket_lf::SUMMARY) {
            assert!(a.entry(n) == b.entry(n), "{name}: {n}");
        }
    }
}

// ------------------------------------------------------ Bifrost's own reader

/// A project saved by Bifrost Pocket passes Bifrost's reader (`lib/bifrost/lf.ts`
/// and its `migrate`), run with node from a checkout of Bifrost named by
/// `BIFROST` (or `../bifrost` beside this repository). Skipped when there is none.
#[test]
fn a_project_saved_by_pocket_passes_bifrosts_reader() {
    let root = std::env::var("BIFROST").unwrap_or_else(|_| format!("{}/../../../bifrost", env!("CARGO_MANIFEST_DIR")));
    let lib = std::path::Path::new(&root).join("lib/bifrost");
    if !lib.join("lf.ts").exists() {
        println!("skipped: no Bifrost checkout with lib/bifrost/lf.ts at {root}");
        return;
    }
    let dir = std::env::temp_dir().join(format!("pocket-bifrost-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let (mut c, _e) = everything();
    let mut files = vec![("everything.lf".to_string(), c.save_lf(WHEN))];
    for (name, _) in DEMOS {
        let (mut d, _e) = controller();
        d.open_bytes(std::fs::read(format!("{}/../../ui/public/demos/{name}.mjolnir", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        files.push((format!("{name}.lf"), d.save_lf(WHEN)));
    }
    // Bifrost's own projects (audio tracks, loops off the grid, takes), through Bifrost Pocket and edited
    for name in ["plays.lf", "unplayed.lf", "recordings.lf"] {
        let (mut d, _e) = controller();
        d.open_bytes(std::fs::read(format!("{}/../../tests/fixtures/lf/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        d.set_bpm(d.project.bpm + 1.0);
        if let Some(i) = d.project.song.clips.iter().position(|c| c.fine.is_some()) {
            let t = d.project.tracks.iter().position(|t| t.id == d.project.song.clips[i].track).unwrap();
            d.edit_clip(i, t, 3, 2).unwrap();
        }
        files.push((format!("bifrost-{name}"), d.save_lf(WHEN)));
    }
    for (n, b) in &files {
        std::fs::write(dir.join(n), b).unwrap();
    }
    let script = format!("{}/tests/bifrost-reader.mjs", env!("CARGO_MANIFEST_DIR"));
    let out = std::process::Command::new("node").arg(&script).arg(&lib).arg(&dir).output().expect("node");
    let said = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    println!("{said}");
    let _ = std::fs::remove_dir_all(&dir);
    assert!(out.status.success(), "Bifrost's reader refused: {said}");
    assert_eq!(said.matches("read ").count(), files.len(), "{said}");
}

// ------------------------------------------------------------- calibration

#[test]
fn levels_tones_and_the_master_mean_the_same_loudness_on_both_sides() {
    // a track's level: Bifrost Pocket's volume² · 1.4 is Bifrost's (level/100)² · 1.4
    for (v, l) in [(0.0, 0.0), (0.65, 65.0), (0.8, 80.0), (1.0, 100.0)] {
        assert!((lf::level_of(v) - l).abs() < 1e-4, "{v}");
        assert!((lf::volume_of(l) - v).abs() < 1e-6, "{l}");
    }
    // the master: Bifrost Pocket's volume² · 1.5 is Bifrost's (master/100)²
    for (v, m) in [(0.8f32, 97.98), (0.0, 0.0), (0.653, 79.97)] {
        assert!((lf::master_of(v) - m).abs() < 0.01, "{v}: {}", lf::master_of(v));
        assert!((lf::master_volume_of(m) - v).abs() < 1e-3, "{m}");
    }
    let gain_mj = |v: f32| v * v * 1.5;
    let gain_bf = |m: f64| (m / 100.0).powi(2);
    for v in [0.2f32, 0.5, 0.8, 1.0] {
        assert!((gain_mj(v) as f64 - gain_bf(lf::master_of(v))).abs() < 1e-5);
    }
    // the tone: Bifrost's 200 · 2^(tone/100 · 6.6) Hz, Bifrost Pocket's cutoff the same frequency
    for tone in [0.0, 25.0, 50.0, 100.0] {
        let hz = 200.0 * 2f64.powf(tone / 100.0 * 6.6);
        let cutoff = lf::cutoff_of(tone);
        let back = pocket_engine::fx::cutoff_hz(cutoff) as f64;
        assert!(((back / hz).log2()).abs() < 0.02 || tone == 100.0 && cutoff == 1.0, "tone {tone}: {back} Hz, want {hz}");
        assert!((lf::tone_of(cutoff) - tone).abs() < 0.05, "tone {tone}");
    }
    assert_eq!(lf::cutoff_of(100.0), 1.0);
}

// ------------------------------------------------------- the older shapes

fn old_text(format: &str, project: &Project, samples: &Samples) -> String {
    use base64::Engine as _;
    let b64 = base64::engine::general_purpose::STANDARD;
    let samples = samples.iter().map(|(id, s)| (*id, b64.encode(pocket_engine::sampling::to_wav_bytes(s)))).collect();
    serde_json::to_string(&pocket_engine::controller::ProjectFile { format: format.into(), project: project.clone(), samples }).unwrap()
}

#[test]
fn each_older_shape_opens_and_becomes_a_project_file() {
    let (c, _e) = everything();
    for format in ["mjolnir/1", "yggdrasil/1", "tinydaw/1"] {
        let text = old_text(format, &c.project, c.samples());
        let opened = lf::open(text.into_bytes()).unwrap();
        same(&without_ids(opened.project.clone()), &without_ids(c.project.clone()), &format!("{format}"));
        let again = lf::open(save(&opened.project, &opened.samples)).unwrap();
        same(&without_ids(again.project), &without_ids(c.project.clone()), &format!("{format}: as a project file"));
    }
    // an old set with fields it did not have yet: no pan, solo, meter, hue,
    // effects, master echo; the old "rain" texture
    let mut v: Value = serde_json::from_str(&old_text("yggdrasil/1", &c.project, c.samples())).unwrap();
    for t in v["project"]["tracks"].as_array_mut().unwrap() {
        let t = t.as_object_mut().unwrap();
        for k in ["pan", "solo", "humanize", "parts", "hue", "effects", "mix_lock", "mix_marks"] {
            t.remove(k);
        }
    }
    let grain = c.project.tracks.iter().position(|t| matches!(t.instrument, InstrumentSpec::Granular { .. })).unwrap();
    v["project"]["tracks"][grain]["instrument"] = json!({ "type": "granular", "texture": "rain" });
    let p = v["project"].as_object_mut().unwrap();
    for k in ["meter", "master_effects", "mix_genre", "mix_marks", "mix_compare_db"] {
        p.remove(k);
    }
    p["master"].as_object_mut().unwrap().remove("echo");
    let opened = lf::open(serde_json::to_vec(&v).unwrap()).unwrap();
    let p = &opened.project;
    assert_eq!(p.meter, Meter::default());
    assert!(p.tracks.iter().all(|t| t.hue.is_some()), "every track is drawn in a band");
    assert_eq!(p.tracks[0].hue, Some(lf::old_hue(p.tracks[0].id)));
    assert!(matches!(p.tracks[grain].instrument, InstrumentSpec::Granular { texture: TextureKind::Cloud, .. }));
    let back = lf::open(save(p, &opened.samples)).unwrap();
    same(&without_ids(back.project), &without_ids(p.clone()), "old shape, saved");
}

#[test]
fn a_project_file_newer_than_pocket_says_so_once_and_opens() {
    let (mut c, _e) = everything();
    let bytes = c.save_lf(WHEN);
    let mut tree = tree_of(&bytes);
    tree["tracks"][0]["effects"].as_array_mut().unwrap().push(json!({ "id": "x1", "kind": "plugin", "name": "Space Thing", "on": true }));
    let opened = lf::open(with_tree(&bytes, &tree)).unwrap();
    let notice = opened.kept.notice.clone().unwrap().text();
    assert!(notice.contains("Bifrost"), "{notice}");
    let out = tree_of(&{
        let mut kept = opened.kept;
        lf::write(&opened.project, &opened.samples, &mut kept, WHEN)
    });
    assert!(out["tracks"][0]["effects"].as_array().unwrap().iter().any(|e| e["name"] == "Space Thing"));
}
