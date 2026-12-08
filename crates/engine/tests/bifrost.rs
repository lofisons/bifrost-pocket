//! Bifrost Pocket plays what it can of a Bifrost project, and says what it can't
//! (ticket 20): recordings on audio tracks placed, offset, faded and muted;
//! loops off the bar grid; the loop region; the song's automation; the grid
//! built for a project that has none; a seventeenth track kept; the notice.

use pocket_engine::controller::Controller;
use pocket_engine::engine::Engine;
use pocket_engine::export::render;
use pocket_engine::lf;
use pocket_engine::loudness::LiveLoudness;
use pocket_engine::model::*;
use serde_json::{json, Value};

const WHEN: &str = "2026-12-08T00:00:00.000Z";
const SR: u32 = 48000;

fn fixture(name: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../../tests/fixtures/lf/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}

fn tree_of(bytes: &[u8]) -> Value {
    let file = pocket_lf::Lf::read(bytes.to_vec()).unwrap();
    serde_json::from_str(file.project().unwrap()).unwrap()
}

/// The same file with its project replaced by `tree`.
fn with_tree(bytes: &[u8], tree: &Value) -> Vec<u8> {
    let mut file = pocket_lf::Lf::read(bytes.to_vec()).unwrap();
    file.set_project(serde_json::to_string_pretty(tree).unwrap());
    file.write(&pocket_lf::Writer { app: "Bifrost", version: "0.8.0", written: WHEN }, lf::TICKS, &[])
}

fn controller() -> (Controller, Engine) {
    let (engine, ep) = Engine::new(SR as f32);
    (Controller::new(ep, SR as f32), engine)
}

/// A 16-bit PCM WAV's frames, interleaved, and its channels.
fn wav(bytes: &[u8]) -> (Vec<f32>, usize, u32) {
    let u16_at = |i: usize| u16::from_le_bytes([bytes[i], bytes[i + 1]]) as usize;
    let u32_at = |i: usize| u32::from_le_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize;
    let mut at = 12;
    let (mut channels, mut rate, mut bits) = (1, 0, 16);
    while at + 8 <= bytes.len() {
        let size = u32_at(at + 4);
        match &bytes[at..at + 4] {
            b"fmt " => {
                channels = u16_at(at + 10);
                rate = u32_at(at + 12) as u32;
                bits = u16_at(at + 22);
            }
            b"data" => {
                assert_eq!(bits, 16);
                let data = &bytes[at + 8..(at + 8 + size).min(bytes.len())];
                return (data.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect(), channels, rate);
            }
            _ => {}
        }
        at += 8 + size + (size & 1);
    }
    panic!("no data in the WAV");
}

/// Integrated loudness (LUFS) of interleaved stereo.
fn lufs(stereo: &[f32]) -> f32 {
    let mut l = LiveLoudness::new(SR as f32);
    for f in stereo.chunks_exact(2) {
        l.push(f[0], f[1]);
    }
    l.integrated()
}

/// The loudness of a window of a render, in seconds.
fn rms(stereo: &[f32], from: f32, to: f32) -> f32 {
    let (a, b) = ((from * SR as f32) as usize * 2, (to * SR as f32) as usize * 2);
    let w = &stereo[a..b.min(stereo.len())];
    (w.iter().map(|x| x * x).sum::<f32>() / w.len().max(1) as f32).sqrt()
}

// ------------------------------------------------------------ the notice

#[test]
fn a_fixture_using_only_what_pocket_plays_bounces_within_one_and_a_half_lu_of_bifrosts_preview() {
    let bytes = fixture("plays.lf");
    let file = pocket_lf::Lf::read(bytes.clone()).unwrap();
    let preview = file.entry(pocket_lf::PREVIEW).expect("the fixture holds Bifrost's preview");
    let (theirs, channels, rate) = wav(preview);
    assert_eq!((channels, rate), (2, SR), "Bifrost's preview is 48 kHz stereo");
    let opened = lf::open(bytes).unwrap();
    assert!(opened.kept.notice.is_none(), "it uses only what Bifrost Pocket plays: {:?}", opened.kept.notice);
    let mut ours = render(&opened.project, &opened.samples, SR, None, 1.0);
    // as long as the preview, its last half second faded as Bifrost's is
    ours.resize(theirs.len(), 0.0);
    let keep = ours.len();
    let fade = (SR as usize / 2).min(keep / 4);
    for i in 0..fade {
        let g = i as f32 / fade as f32;
        ours[keep - 2 - i * 2] *= g;
        ours[keep - 1 - i * 2] *= g;
    }
    let (a, b) = (lufs(&ours), lufs(&theirs));
    println!("Bifrost Pocket {a:.2} LUFS, Bifrost {b:.2} LUFS");
    assert!((a - b).abs() <= 1.5, "Bifrost Pocket {a:.2} LUFS against Bifrost's preview {b:.2} LUFS");
}

#[test]
fn a_plugin_takes_a_stretched_recording_and_an_unknown_effect_are_four_lines_played_around_and_kept() {
    let bytes = fixture("unplayed.lf");
    let (mut c, _e) = controller();
    let notice = c.open_bytes(bytes.clone()).unwrap().expect("a notice");
    let said: Vec<(&str, &str)> = notice.things.iter().map(|t| (t.what.as_str(), t.on.as_str())).collect();
    assert_eq!(said, vec![("effect", "Kit"), ("plugin", "Lead"), ("takes", "Comped"), ("stretched", "Vox")], "{}", notice.text());
    let text = notice.text();
    assert_eq!(text.lines().count(), 6, "a head, four lines and where they are:\n{text}");
    assert!(text.ends_with("they are still in the file → open it in Bifrost to hear them"), "{text}");
    // the rest plays: the kit, and Vox's plain recording; the plugin's track and the takes are silent
    let p = &c.project;
    let lead = p.tracks.iter().find(|t| t.name == "Lead").unwrap();
    assert_eq!(lead.silent.as_deref(), Some("plugin"));
    assert_eq!(p.tracks.iter().find(|t| t.name == "Comped").unwrap().silent.as_deref(), Some("takes"));
    let vox = p.tracks.iter().position(|t| t.name == "Vox").unwrap();
    let clips: Vec<_> = p.song.audio.iter().filter(|a| a.track == p.tracks[vox].id).collect();
    assert_eq!(clips.len(), 2);
    assert!(clips[0].silent.is_none() && clips[0].pcm.0.is_some(), "the plain recording plays");
    assert_eq!(clips[1].silent.as_deref(), Some("stretched"));
    let all = render(p, c.samples(), SR, None, 0.5);
    assert!(rms(&all, 0.0, 4.0) > 1e-3, "the kit and the recording play");
    let li = p.tracks.iter().position(|t| t.name == "Lead").unwrap();
    let lead_alone = render(p, c.samples(), SR, Some(li), 0.0);
    assert!(lead_alone.iter().all(|x| x.abs() < 1e-6), "the plugin's track is silent");
    let vox_alone = render(p, c.samples(), SR, Some(vox), 0.0);
    let beat = 60.0 / p.bpm;
    assert!(rms(&vox_alone, 0.2 * beat, 3.0 * beat) > 1e-3, "the plain recording plays");
    assert!(rms(&vox_alone, 9.0 * beat, 13.0 * beat) < 1e-4, "the stretched one does not");
    // saved, all four are there as they were
    let before = tree_of(&bytes);
    let after = tree_of(&c.save_lf(WHEN));
    assert_eq!(after, before, "opened and saved, the project is as it was");
    // and after an edit too
    c.set_bpm(c.project.bpm + 2.0);
    let edited = tree_of(&c.save_lf(WHEN));
    for (i, t) in before["tracks"].as_array().unwrap().iter().enumerate() {
        for k in ["sound", "effects", "comp", "patterns"] {
            assert_eq!(edited["tracks"][i].get(k), t.get(k), "{} {k}", t["name"]);
        }
    }
    assert_eq!(edited["clips"], before["clips"]);
}

#[test]
fn the_notice_is_not_shown_for_a_project_that_needs_none() {
    for name in ["empty.lf", "example.lf", "plays.lf", "unknown.lf"] {
        let opened = lf::open(fixture(name)).unwrap();
        assert!(opened.kept.notice.is_none(), "{name}: {:?}", opened.kept.notice);
    }
    // one that does says each thing once
    let opened = lf::open(fixture("plugins-buses-automation.lf")).unwrap();
    let n = opened.kept.notice.unwrap();
    let said: Vec<(&str, &str)> = n.things.iter().map(|t| (t.what.as_str(), t.on.as_str())).collect();
    assert_eq!(said, vec![("plugin", "Lead"), ("sidechain", "Lead"), ("bus", "Drums bus")], "{}", n.text());
}

// ------------------------------------------------------------ recordings

/// A project file with one audio track playing a recording: 200 Hz for its
/// first second, 600 Hz after, at 60 beats a minute (a beat is a second).
fn one_recording(clip: Value) -> Vec<u8> {
    let rate = 48000usize;
    let mut frames = vec![0i16; rate * 10];
    for (i, f) in frames.iter_mut().enumerate() {
        let hz = if i < rate { 200.0 } else { 600.0 };
        *f = ((i as f32 / rate as f32 * hz * std::f32::consts::TAU).sin() * 12000.0) as i16;
    }
    let mut w = Vec::new();
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + frames.len() as u32 * 2).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&(rate as u32).to_le_bytes());
    w.extend_from_slice(&(rate as u32 * 2).to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(frames.len() as u32 * 2).to_le_bytes());
    for f in frames {
        w.extend_from_slice(&f.to_le_bytes());
    }
    let mut clip = clip;
    clip["id"] = "c1".into();
    clip["trackId"] = "t1".into();
    clip["audio"] = "r1".into();
    let project = json!({
        "id": "a1", "name": "One recording", "ticks": 48, "bpm": 60, "beats": 4, "unit": 4,
        "key": { "root": 9, "scale": "minor" }, "swing": 0, "metronome": false, "master": 80,
        "loop": null, "markers": [], "instructions": "", "inherit": true,
        "tracks": [{ "id": "t1", "name": "Vox", "kind": "audio", "hue": 200, "mute": false, "solo": false,
            "mix": { "level": 65, "pan": 50, "tone": 100, "drive": 0, "space": 0 },
            "sound": { "name": "audio", "wave": "sine", "tune": 0, "decay": 0.5 }, "patterns": [] }],
        "clips": [clip], "recordings": { "r1": { "name": "Voice", "seconds": 10, "peaks": [] } },
        "chats": [{ "id": "ch1", "name": "Chat 1", "made": 0, "messages": [] }]
    });
    let mut file = pocket_lf::Lf::default();
    file.set_project(serde_json::to_string_pretty(&project).unwrap());
    file.set_audio("r1", w);
    file.write(&pocket_lf::Writer { app: "Bifrost", version: "0.8.0", written: WHEN }, lf::TICKS, &["recordings"])
}

/// Crossings of zero a second over a window of one channel.
fn pitch(stereo: &[f32], from: f32, to: f32) -> f32 {
    let (a, b) = ((from * SR as f32) as usize, (to * SR as f32) as usize);
    let left: Vec<f32> = stereo[a * 2..b * 2].iter().step_by(2).copied().collect();
    let crossings = left.windows(2).filter(|w| (w[0] < 0.0) != (w[1] < 0.0)).count();
    crossings as f32 / 2.0 / (to - from)
}

#[test]
fn a_recording_with_a_fade_and_an_offset_plays_as_placed() {
    // at beat 4, one beat into the recording, coming in over a beat and going out over one
    let opened = lf::open(one_recording(json!({ "start": 4, "length": 4, "offset": 1, "fadeIn": 1, "fadeOut": 1, "gain": 100 }))).unwrap();
    assert!(opened.kept.notice.is_none(), "{:?}", opened.kept.notice);
    let p = &opened.project;
    assert_eq!(p.tracks[0].kind, TrackKind::Audio);
    let out = render(p, &opened.samples, SR, None, 1.0);
    let full = rms(&out, 5.2, 6.8);
    assert!(full > 0.02, "it plays: {full}");
    assert!(rms(&out, 0.0, 3.95) < 1e-4, "nothing before its place");
    assert!(rms(&out, 8.05, 8.9) < full * 0.01, "nothing after its end");
    // the fades: half way in, about half as loud; just before the end, hardly
    let rising = rms(&out, 4.45, 4.55);
    assert!((rising / full - 0.5).abs() < 0.12, "half way through its fade in: {}", rising / full);
    let falling = rms(&out, 7.45, 7.55);
    assert!((falling / full - 0.5).abs() < 0.12, "half way through its fade out: {}", falling / full);
    // the offset: a beat into the recording is where it is 600 Hz
    let hz = pitch(&out, 5.0, 7.0);
    assert!((hz - 600.0).abs() < 10.0, "the recording from a second in: {hz} Hz");
    // without the offset it starts at 200 Hz
    let plain = lf::open(one_recording(json!({ "start": 4, "length": 4 }))).unwrap();
    let out = render(&plain.project, &plain.samples, SR, None, 1.0);
    let hz = pitch(&out, 4.1, 4.9);
    assert!((hz - 200.0).abs() < 10.0, "from its start: {hz} Hz");
    // gain and muting
    let half = lf::open(one_recording(json!({ "start": 4, "length": 4, "offset": 1, "fadeIn": 1, "fadeOut": 1, "gain": 50 }))).unwrap();
    let quiet = rms(&render(&half.project, &half.samples, SR, None, 1.0), 5.2, 6.8);
    assert!((quiet / full - 0.5).abs() < 0.05, "at half its gain: {}", quiet / full);
    let muted = lf::open(one_recording(json!({ "start": 4, "length": 4, "muted": true }))).unwrap();
    assert!(render(&muted.project, &muted.samples, SR, None, 1.0).iter().all(|x| x.abs() < 1e-4), "a muted clip is silent");
}

#[test]
fn recordings_past_what_a_phone_plays_are_left_silent_and_named() {
    let bytes = one_recording(json!({ "start": 0, "length": 4 }));
    // ten seconds of recordings, and a device that plays five
    let opened = lf::open_with(bytes.clone(), 5.0).unwrap();
    assert_eq!(opened.project.song.audio[0].silent.as_deref(), Some("long"));
    let n = opened.kept.notice.unwrap();
    assert_eq!(n.things[0].what, "long");
    assert_eq!(n.things[0].on, "Voice");
    assert!(lf::open_with(bytes, lf::PHONE).unwrap().kept.notice.is_none());
}

#[test]
fn audio_tracks_and_their_clips_come_back_unchanged() {
    for name in ["recordings.lf", "plays.lf", "unplayed.lf"] {
        let bytes = fixture(name);
        let (mut c, _e) = controller();
        c.open_bytes(bytes.clone()).unwrap();
        assert!(c.project.tracks.iter().any(|t| t.kind == TrackKind::Audio), "{name}");
        assert_eq!(tree_of(&c.save_lf(WHEN)), tree_of(&bytes), "{name}");
    }
}

// ------------------------------------------------------------ loops off the grid, the loop, automation

#[test]
fn a_loop_at_a_fraction_of_a_bar_and_partway_into_itself_plays_there() {
    let opened = lf::open(fixture("plays.lf")).unwrap();
    let p = &opened.project;
    let keys = p.tracks.iter().find(|t| t.name == "Keys").unwrap();
    let clip = p.song.clips.iter().find(|c| c.track == keys.id).unwrap();
    // two beats in for twenty-two, two beats into its loop
    assert_eq!(clip.fine, Some(Fine { start: 2 * PPQ, length: 22 * PPQ, offset: 2 * PPQ }));
    assert_eq!((clip.start, clip.bars), (0, 6), "the bars it touches");
    let ki = p.tracks.iter().position(|t| t.id == keys.id).unwrap();
    let alone = render(p, &opened.samples, SR, Some(ki), 0.0);
    let beat = 60.0 / p.bpm;
    assert!(rms(&alone, 0.0, 1.9 * beat) < 1e-4, "nothing before its place");
    // its loop's chord starts at the loop's start: two beats before the clip,
    // so the clip starts halfway into the held chord, which does not sound
    // until the loop comes round (eight beats on)
    assert!(rms(&alone, 2.0 * beat, 5.5 * beat) < 1e-4, "it starts partway into its loop");
    assert!(rms(&alone, 6.0 * beat, 9.0 * beat) > 1e-3, "and the loop comes round where it should");
}

#[test]
fn the_loop_region_plays_round() {
    let bytes = fixture("example.lf");
    let mut tree = tree_of(&bytes);
    tree["loop"] = json!({ "start": 1, "end": 3 });
    let (mut c, mut e) = controller();
    c.open_bytes(with_tree(&bytes, &tree)).unwrap();
    assert_eq!(c.project.song.region, Some((1.0, 3.0)));
    assert!(c.project.song.looping);
    c.set_song_mode(true);
    c.seek(1);
    c.play();
    let bar = c.project.bar_ticks() as f64;
    let mut out = vec![0.0f32; 2 * 512];
    let mut wrapped = false;
    let mut last = 0.0;
    // five bars of playing, at 92 beats a minute
    for _ in 0..(5.0 * 4.0 * 60.0 / 92.0 * SR as f64 / 512.0) as usize {
        e.process(&mut out, 2);
        let tick = c.status().tick;
        assert!(tick >= bar - 1.0 && tick < 3.0 * bar + 1024.0, "within the loop: bar {}", tick / bar);
        wrapped |= tick < last;
        last = tick;
    }
    assert!(wrapped, "it went round");
    // saved untouched
    assert_eq!(tree_of(&c.save_lf(WHEN))["loop"], json!({ "start": 1, "end": 3 }));
}

#[test]
fn the_songs_automation_moves_a_tracks_level() {
    let opened = lf::open(fixture("plays.lf")).unwrap();
    let p = &opened.project;
    assert_eq!(p.song.moving.len(), 1);
    let ki = p.tracks.iter().position(|t| t.name == "Keys").unwrap();
    let moving = render(p, &opened.samples, SR, Some(ki), 0.0);
    let mut still = p.clone();
    still.song.moving.clear();
    let flat = render(&still, &opened.samples, SR, Some(ki), 0.0);
    let beat = 60.0 / p.bpm;
    // its level goes from 30 to 75 over 24 beats: at its chord on beat 8, 45, quieter than its own 60
    let (early, still_early) = (rms(&moving, 8.0 * beat, 11.0 * beat), rms(&flat, 8.0 * beat, 11.0 * beat));
    assert!(early < still_early * 0.85 && early > still_early * 0.5, "quieter early: {early} against {still_early}");
    // held at 90 from beat 12: louder than 60 on the chord at beat 16
    let mut up = p.clone();
    up.song.moving[0].points = vec![(12.0, 90.0)];
    let louder = render(&up, &opened.samples, SR, Some(ki), 0.0);
    assert!(rms(&louder, 16.0 * beat, 19.0 * beat) > rms(&flat, 16.0 * beat, 19.0 * beat) * 1.2, "louder late");
}

#[test]
fn a_lane_soloed_plays_alone_and_a_muted_one_not_at_all() {
    let bytes = fixture("example.lf");
    let mut tree = tree_of(&bytes);
    tree["tracks"][0]["patterns"][0]["lanes"][1]["solo"] = json!(true);
    let opened = lf::open(with_tree(&bytes, &tree)).unwrap();
    let notes = &opened.project.tracks[0].slots[0].as_ref().unwrap().notes;
    assert!(!notes.is_empty() && notes.iter().all(|n| n.pitch == notes[0].pitch), "only the soloed lane: {notes:?}");
    let mut c_tree = tree_of(&bytes);
    c_tree["tracks"][0]["patterns"][0]["lanes"][0]["mute"] = json!(true);
    let opened = lf::open(with_tree(&bytes, &c_tree)).unwrap();
    assert_eq!(opened.project.tracks[0].slots[0].as_ref().unwrap().notes.len(), 10, "the kick's two notes are not played");
    let (mut c, _e) = controller();
    c.open_bytes(with_tree(&bytes, &c_tree)).unwrap();
    assert_eq!(tree_of(&c.save_lf(WHEN)), c_tree, "and kept");
}

// ------------------------------------------------------------ the grid, and the tracks past sixteen

#[test]
fn a_project_with_no_scenes_opens_with_a_grid_from_its_markers_or_its_patterns() {
    // markers: a row per section, each track's loop that plays first in it
    let opened = lf::open(fixture("example.lf")).unwrap();
    let p = &opened.project;
    let names: Vec<&str> = p.scenes.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, vec!["start", "drop"]);
    assert_eq!(p.scenes[0].slots, vec![Some(0), Some(0)]);
    assert_eq!(p.scenes[1].slots, vec![Some(0), Some(0)]);
    // no markers: the n-th pattern of each track in row n
    let bytes = fixture("example.lf");
    let mut tree = tree_of(&bytes);
    tree["markers"] = json!([]);
    let second = json!({ "id": "p2", "name": "B", "beats": 4, "lanes": [] });
    tree["tracks"][0]["patterns"].as_array_mut().unwrap().push(second);
    let p = lf::open(with_tree(&bytes, &tree)).unwrap().project;
    assert_eq!(p.scenes.len(), 2);
    assert_eq!(p.scenes[0].slots, vec![Some(0), Some(0)]);
    assert_eq!(p.scenes[1].slots, vec![Some(1), Some(1)]);
    // a marker where the song changes loops
    let mut tree = tree_of(&bytes);
    tree["tracks"][0]["patterns"].as_array_mut().unwrap().push(json!({ "id": "p2", "name": "B", "beats": 4, "lanes": [] }));
    tree["clips"] = json!([
        { "id": "c1", "trackId": "t1", "start": 0, "length": 16, "pattern": "p1" },
        { "id": "c2", "trackId": "t1", "start": 16, "length": 16, "pattern": "p2" },
        { "id": "c3", "trackId": "t3", "start": 20, "length": 12, "pattern": "p3" }
    ]);
    let p = lf::open(with_tree(&bytes, &tree)).unwrap().project;
    assert_eq!(p.scenes[0].slots, vec![Some(0), Some(1)], "before the drop: the kit's first loop; no keys, an empty slot of the row's own");
    assert!(p.tracks[1].slots[1].is_none());
    assert_eq!(p.scenes[1].slots, vec![Some(1), Some(0)], "the drop: the kit's second loop and the keys");
    // a loop through two sections is in both rows
    let p = lf::open(fixture("plays.lf")).unwrap().project;
    let names: Vec<&str> = p.scenes.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, vec!["intro", "drop"]);
    assert_eq!(p.scenes[0].slots[..2], [Some(0), Some(0)]);
    assert_eq!(p.scenes[1].slots[..2], [Some(0), Some(0)]);
}

#[test]
fn a_seventeenth_track_is_listed_greyed_and_kept() {
    let bytes = fixture("example.lf");
    let mut tree = tree_of(&bytes);
    let kit = tree["tracks"][0].clone();
    let tracks = tree["tracks"].as_array_mut().unwrap();
    for n in 0..15 {
        let mut t = kit.clone();
        t["id"] = format!("x{n}").into();
        t["name"] = format!("Kit {}", n + 2).into();
        tracks.push(t);
    }
    assert_eq!(tracks.len(), 17);
    let seventeenth = tracks[16].clone();
    let bytes = with_tree(&bytes, &tree);
    let (mut c, _e) = controller();
    let notice = c.open_bytes(bytes).unwrap().expect("a notice");
    assert_eq!(c.project.tracks.len(), MAX_TRACKS);
    assert_eq!(c.project.unplayed, vec![Unplayed { name: "Kit 16".into(), hue: Some(24.0), why: "tracks".into() }]);
    assert_eq!(notice.things, vec![lf::Thing { what: "tracks".into(), on: "Kit 16".into() }]);
    let saved = tree_of(&c.save_lf(WHEN));
    assert_eq!(saved["tracks"].as_array().unwrap().len(), 17);
    assert_eq!(saved["tracks"][16], seventeenth, "kept as it was, where it was");
}
