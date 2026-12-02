//! The wavetable synth, played through the whole engine with no sound card.

use std::sync::Arc;

use valkyria_engine::json::Value;
use valkyria_engine::params;
use valkyria_engine::render::{render, Note};
use valkyria_engine::Shared;

const SR: f32 = 48000.0;

/// A program with only the synth on and the effects out of the way.
fn synth_only() -> Arc<Shared> {
    let s = Shared::new();
    for (id, v) in [("piano.on", 0.0), ("synth.on", 1.0), ("synth.fx", 0.0), ("osc_a.rand_phase", 0.0)] {
        s.set(params::idx(id), v);
    }
    s
}

fn set(s: &Shared, id: &str, v: &str) {
    s.set_id(id, &Value::Str(v.to_string())).unwrap_or_else(|e| panic!("{e}"));
}

fn note(n: u8, len: f32) -> Vec<Note> {
    vec![Note { start: 0.0, length: len, note: n, vel: 0.8 }]
}

/// The level of one frequency in a stretch of signal (Goertzel).
fn level_at(x: &[f32], hz: f32) -> f32 {
    let w = std::f64::consts::TAU * hz as f64 / SR as f64;
    let (mut re, mut im) = (0.0f64, 0.0f64);
    for (i, s) in x.iter().enumerate() {
        // a Hann window keeps a neighbour's skirt out of the reading
        let win = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / x.len() as f64).cos();
        re += *s as f64 * win * (w * i as f64).cos();
        im += *s as f64 * win * (w * i as f64).sin();
    }
    (4.0 * (re * re + im * im).sqrt() / x.len() as f64) as f32
}

fn peak(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |a, s| a.max(s.abs()))
}

#[test]
fn a4_is_440_and_at_a_sensible_level() {
    let s = synth_only();
    let (l, r) = render(&s, &note(69, 1.0), 1.0, SR, false);
    let x = &l[4800..4800 + 32768];
    let f = level_at(x, 440.0);
    assert!(f > 0.05, "fundamental {f}");
    assert!(level_at(x, 466.16) < f * 0.01 && level_at(x, 415.3) < f * 0.01);
    let p = peak(&l).max(peak(&r));
    assert!((0.1..0.5).contains(&p), "one note peaks at {p}");
}

#[test]
fn a_high_saw_does_not_alias() {
    let s = synth_only();
    s.set(params::idx("osc_a.pos"), 0.5); // the saw of Basic Shapes
    let (l, _) = render(&s, &note(108, 1.0), 1.0, SR, false);
    let x = &l[4800..4800 + 32768];
    let f0 = 4186.01;
    let fund = level_at(x, f0);
    assert!(fund > 0.02);
    // where harmonics 6 to 9 would fold back to
    for h in 6..10 {
        let alias = (SR - h as f32 * f0).abs();
        assert!(level_at(x, alias) < fund * 0.003, "harmonic {h} aliases at {alias} Hz");
    }
}

#[test]
fn every_table_warp_and_filter_is_finite_and_sounds() {
    let s = synth_only();
    let tables = match &params::def(params::idx("osc_a.table")).kind {
        params::Kind::Enum(o) => o.len(),
        _ => unreachable!(),
    };
    for t in 0..tables {
        s.set(params::idx("osc_a.table"), t as f32);
        s.set(params::idx("osc_a.pos"), 0.37);
        let (l, r) = render(&s, &note(48, 0.2), 0.3, SR, false);
        assert!(l.iter().chain(&r).all(|x| x.is_finite()), "table {t}");
        assert!(peak(&l) > 0.02, "table {t} is silent");
    }
    s.set(params::idx("osc_a.table"), 0.0);
    s.set(params::idx("osc_b.on"), 1.0);
    s.set(params::idx("osc_a.unison"), 7.0);
    for w in 0..params::WARPS.len() {
        for amt in [0.0, 0.5, 1.0] {
            s.set(params::idx("osc_a.warp"), w as f32);
            s.set(params::idx("osc_a.warp_amt"), amt);
            let (l, r) = render(&s, &note(40, 0.2), 0.3, SR, false);
            assert!(l.iter().chain(&r).all(|x| x.is_finite() && x.abs() < 4.0), "warp {w} at {amt}");
            assert!(peak(&l) > 0.01, "warp {} at {amt} is silent", params::WARPS[w]);
        }
    }
    s.set(params::idx("osc_a.warp"), 0.0);
    s.set(params::idx("flt2.on"), 1.0);
    for routing in 0..2 {
        s.set(params::idx("flt.routing"), routing as f32);
        for k in 0..params::FILTER_TYPES.len() {
            for (cut, res, drive) in [(20.0, 1.0, 1.0), (800.0, 0.5, 0.0), (20000.0, 1.0, 0.5), (300.0, 0.0, 1.0)] {
                for f in ["flt1", "flt2"] {
                    s.set(params::idx(&format!("{f}.type")), k as f32);
                    s.set(params::idx(&format!("{f}.cutoff")), cut);
                    s.set(params::idx(&format!("{f}.res")), res);
                    s.set(params::idx(&format!("{f}.drive")), drive);
                }
                let (l, r) = render(&s, &note(52, 0.3), 0.5, SR, false);
                let p = peak(&l).max(peak(&r));
                assert!(l.iter().chain(&r).all(|x| x.is_finite()) && p < 6.0, "{} at {cut} Hz res {res}: {p}", params::FILTER_TYPES[k]);
            }
        }
    }
}

#[test]
fn low_pass_darkens() {
    let s = synth_only();
    s.set(params::idx("osc_a.pos"), 0.5);
    let bright = render(&s, &note(45, 0.5), 0.5, SR, false).0;
    s.set(params::idx("flt1.cutoff"), 400.0);
    let dark = render(&s, &note(45, 0.5), 0.5, SR, false).0;
    let (b, d) = (&bright[4800..4800 + 16384], &dark[4800..4800 + 16384]);
    assert!(level_at(d, 110.0) > level_at(b, 110.0) * 0.7);
    assert!(level_at(d, 3300.0) < level_at(b, 3300.0) * 0.05);
}

#[test]
fn the_voice_ends_after_its_release() {
    let s = synth_only();
    s.set(params::idx("env1.release"), 0.2);
    let (l, _) = render(&s, &note(60, 0.3), 1.0, SR, false);
    assert!(peak(&l[..14400]) > 0.05);
    assert_eq!(peak(&l[(0.6 * SR) as usize..]), 0.0, "sound after the release");
}

#[test]
fn the_matrix_moves_things() {
    let s = synth_only();
    s.set(params::idx("osc_a.pos"), 0.5);
    s.set(params::idx("flt1.cutoff"), 200.0);
    let closed = render(&s, &note(45, 0.5), 0.5, SR, false).0;
    // an envelope opens the filter
    set(&s, "mod1.src", "Env 2");
    set(&s, "mod1.dst", "Filter 1 Cutoff");
    s.set(params::idx("mod1.amt"), 0.6);
    s.set(params::idx("env2.sustain"), 1.0);
    let open = render(&s, &note(45, 0.5), 0.5, SR, false).0;
    let (c, o) = (&closed[9600..9600 + 8192], &open[9600..9600 + 8192]);
    assert!(level_at(o, 2200.0) > level_at(c, 2200.0) * 5.0);

    // an LFO on pitch is vibrato: the fundamental smears
    let s = synth_only();
    let steady = render(&s, &note(69, 1.0), 1.0, SR, false).0;
    set(&s, "mod1.src", "LFO 1");
    set(&s, "mod1.dst", "Pitch");
    s.set(params::idx("mod1.amt"), 0.05);
    s.set(params::idx("lfo1.rate"), 6.0);
    let wobbly = render(&s, &note(69, 1.0), 1.0, SR, false).0;
    let (a, b) = (&steady[4800..4800 + 32768], &wobbly[4800..4800 + 32768]);
    assert!(level_at(b, 440.0) < level_at(a, 440.0) * 0.9);

    // a macro on something that is not a voice's own: the master volume
    let s = synth_only();
    let before = peak(&render(&s, &note(60, 0.3), 0.3, SR, false).0);
    set(&s, "mod1.src", "Macro 1");
    set(&s, "mod1.dst", "Volume");
    s.set(params::idx("mod1.amt"), -1.0);
    s.set(params::idx("macro.1"), 1.0);
    let after = peak(&render(&s, &note(60, 0.3), 0.3, SR, false).0);
    assert!(after < before * 0.05, "{before} -> {after}");
}

#[test]
fn mono_plays_one_note_and_glides() {
    let s = synth_only();
    set(&s, "synth.mode", "Legato");
    s.set(params::idx("synth.glide"), 0.2);
    let notes = [
        Note { start: 0.0, length: 1.0, note: 57, vel: 0.8 },
        Note { start: 0.3, length: 0.7, note: 69, vel: 0.8 },
    ];
    let (l, _) = render(&s, &notes, 1.0, SR, false);
    // during the glide neither pitch is settled; afterwards only the new one
    let late = &l[(0.7 * SR) as usize..(0.7 * SR) as usize + 8192];
    assert!(level_at(late, 440.0) > 0.05);
    assert!(level_at(late, 220.0) < 0.01, "the old note still sounds: not mono");
    let mid = &l[(0.34 * SR) as usize..(0.34 * SR) as usize + 2048];
    assert!(level_at(mid, 440.0) < 0.05, "no glide");
}

#[test]
fn polyphony_is_bounded_and_stealing_does_not_explode() {
    let s = synth_only();
    s.set(params::idx("synth.voices"), 4.0);
    s.set(params::idx("env1.release"), 3.0);
    let notes: Vec<Note> = (0..64).map(|i| Note { start: i as f32 * 0.02, length: 0.05, note: 36 + (i % 48) as u8, vel: 1.0 }).collect();
    let (l, r) = render(&s, &notes, 2.0, SR, false);
    let p = peak(&l).max(peak(&r));
    assert!(l.iter().chain(&r).all(|x| x.is_finite()) && p < 2.5, "{p}");
}

#[test]
fn state_round_trips() {
    let s = synth_only();
    set(&s, "osc_a.table", "Vowels");
    set(&s, "flt1.type", "Ladder");
    s.set(params::idx("flt1.cutoff"), 1234.0);
    set(&s, "mod3.dst", "Osc B Position");
    s.edit_extras(|x| {
        x.name = "Test".to_string();
        x.lfo_shapes[1] = vec![valkyria_engine::shared::ShapePoint { x: 0.2, y: 0.9, curve: -0.5 }];
        x.user_tables[0] = Some(valkyria_engine::wavetable::from_harmonics("mine", &[vec![1.0, 0.5]], 1).unwrap());
    });
    for full in [true, false] {
        let text = s.state_json(full);
        let t = Shared::new();
        let skipped = t.load_state_json(&text).unwrap();
        assert!(skipped.is_empty(), "{skipped:?}");
        for i in 0..params::count() {
            assert!((s.get(i) - t.get(i)).abs() < 1e-3 * s.get(i).abs().max(1.0), "{}", params::def(i).id);
        }
        let (a, b) = (s.extras.lock().unwrap().clone(), t.extras.lock().unwrap().clone());
        assert_eq!(a.name, b.name);
        assert_eq!(a.lfo_shapes, b.lfo_shapes);
        assert_eq!(a.user_tables[0].as_ref().unwrap().samples.len(), b.user_tables[0].as_ref().unwrap().samples.len());
    }
    assert!(Shared::new().load_state_json("{\"params\": {\"nope\": 1, \"flt1.type\": \"Wrong\"}}").unwrap().len() == 2);
}
