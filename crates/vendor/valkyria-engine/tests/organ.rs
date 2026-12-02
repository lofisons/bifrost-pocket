//! The organ section, heard from outside: pitch, drawbars, foldback,
//! percussion, polyphony, the four models, the rotary, silence, clicks.

use std::time::Instant;
use valkyria_engine::organ::Organ;
use valkyria_engine::{params, Ctl};

fn defaults() -> Vec<f32> {
    params::defs().iter().map(|d| d.default).collect()
}

fn set(p: &mut [f32], id: &str, v: f32) {
    p[params::idx(id)] = v;
}

fn drawbars(p: &mut [f32], reg: &str) {
    for (i, c) in reg.chars().enumerate() {
        set(p, &format!("organ.db{}", i + 1), c.to_digit(10).unwrap() as f32);
    }
}

/// Nothing between the generator and the output: what a spectrum wants.
fn clean() -> Vec<f32> {
    let mut p = defaults();
    set(&mut p, "organ.rotary", 0.0);
    set(&mut p, "organ.vibrato", 0.0);
    set(&mut p, "organ.leak", 0.0);
    set(&mut p, "organ.click", 0.0);
    set(&mut p, "organ.perc", 0.0);
    p
}

fn render_bent(o: &mut Organ, p: &[f32], bend: f32, n: usize, block: usize) -> (Vec<f32>, Vec<f32>) {
    let ctl = Ctl { bend, ..Ctl::default() };
    let (mut l, mut r) = (vec![0.0f32; n], vec![0.0f32; n]);
    let mut pos = 0;
    while pos < n {
        let end = (pos + block).min(n);
        o.process(p, &ctl, &mut l[pos..end], &mut r[pos..end]);
        pos = end;
    }
    (l, r)
}

fn render(o: &mut Organ, p: &[f32], n: usize, block: usize) -> (Vec<f32>, Vec<f32>) {
    render_bent(o, p, 0.0, n, block)
}

/// A one-bin DFT under a Hann window: the amplitude of a sine at `hz`.
fn amp(x: &[f32], sr: f32, hz: f32) -> f32 {
    let n = x.len() as f64;
    let w = std::f64::consts::TAU * hz as f64 / sr as f64;
    let (mut re, mut im) = (0.0f64, 0.0f64);
    for (i, v) in x.iter().enumerate() {
        let hann = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / n).cos();
        re += *v as f64 * hann * (w * i as f64).cos();
        im += *v as f64 * hann * (w * i as f64).sin();
    }
    (4.0 * (re * re + im * im).sqrt() / n) as f32
}

/// The frequency between `lo` and `hi` where the spectrum peaks.
fn loudest(x: &[f32], sr: f32, lo: f32, hi: f32, step: f32) -> (f32, f32) {
    let mut best = (lo, 0.0);
    let mut f = lo;
    while f <= hi {
        let a = amp(x, sr, f);
        if a > best.1 {
            best = (f, a);
        }
        f += step;
    }
    best
}

fn peak(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |m, v| m.max(v.abs()))
}

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}

fn finite(x: &[f32]) -> bool {
    x.iter().all(|v| v.is_finite())
}

fn db(x: f32) -> f32 {
    20.0 * x.max(1e-12).log10()
}

/// The sharpest corner in a signal: a click is one.
fn roughest(x: &[f32]) -> f32 {
    x.windows(3).fold(0.0f32, |m, w| m.max((w[2] - 2.0 * w[1] + w[0]).abs()))
}

const SEMIS: [i32; 9] = [-12, 7, 0, 12, 19, 24, 28, 31, 36];

fn et(note: f32) -> f32 {
    440.0 * 2f32.powf((note - 69.0) / 12.0)
}

#[test]
fn a4_on_the_8_foot_drawbar_is_440_hz() {
    for sr in [44100.0, 48000.0, 96000.0] {
        let mut p = clean();
        drawbars(&mut p, "008000000");
        let mut o = Organ::new(sr);
        o.note_on(69, 0.8);
        let n = (sr * 1.2) as usize;
        let (l, r) = render(&mut o, &p, n, 256);
        assert_eq!(l, r, "the bypassed organ is mono");
        let x = &l[(sr * 0.2) as usize..];
        let (f, a) = loudest(x, sr, 436.0, 444.0, 0.1);
        assert!((f - 440.0).abs() < 0.15, "A4 is {f} Hz at {sr}");
        assert!((a - 0.1).abs() < 0.02, "one drawbar of one key is {a}");
        // and by counting: 440 upward crossings a second
        let ups = x.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count() as f32;
        let hz = ups / (x.len() as f32 / sr);
        assert!((hz - 440.0).abs() < 1.5, "{hz} crossings a second");
    }
}

#[test]
fn bend_moves_the_pitch() {
    let mut p = clean();
    for model in 0..4 {
        set(&mut p, "organ.model", model as f32);
        // V has its 8' on the second drawbar
        drawbars(&mut p, if model == 1 { "080000000" } else { "008000000" });
        let mut o = Organ::new(48000.0);
        o.note_on(69, 0.8);
        let (l, _) = render_bent(&mut o, &p, 12.0, 48000, 64);
        let (f, a) = loudest(&l[9600..], 48000.0, 860.0, 900.0, 0.5);
        assert!((f - 880.0).abs() < 2.0 && a > 0.02, "model {model}: {f} Hz, {a}");
    }
}

#[test]
fn each_drawbar_adds_its_own_harmonic() {
    let sr = 48000.0;
    let note = 60;
    let want: Vec<f32> = SEMIS.iter().map(|s| et((note + s) as f32)).collect();
    for b in 0..9 {
        let mut p = clean();
        let mut reg = ['0'; 9];
        reg[b] = '8';
        drawbars(&mut p, &reg.iter().collect::<String>());
        let mut o = Organ::new(sr);
        o.note_on(note as u8, 0.8);
        let (l, _) = render(&mut o, &p, 36000, 256);
        let x = &l[12000..];
        // the gears are within a cent or so of equal temperament
        let (f, a) = loudest(x, sr, want[b] * 0.99, want[b] * 1.01, want[b] * 0.0005);
        assert!((f / want[b] - 1.0).abs() < 0.002, "drawbar {b}: {f} Hz, not {}", want[b]);
        assert!(a > 0.06 && a < 0.12, "drawbar {b} at 8 is {a}");
        for (other, hz) in want.iter().enumerate() {
            if other != b {
                let leak = amp(x, sr, *hz);
                assert!(leak < 0.002, "drawbar {b} also sounds drawbar {other}: {leak}");
            }
        }
    }
    // about 3 dB a step
    let mut last = 0.0;
    for step in 1..=8 {
        let mut p = clean();
        drawbars(&mut p, "000000000");
        set(&mut p, "organ.db3", step as f32);
        let mut o = Organ::new(sr);
        o.note_on(60, 0.8);
        let (l, _) = render(&mut o, &p, 24000, 256);
        let a = amp(&l[12000..], sr, want[2]);
        if step > 1 {
            let up = db(a) - db(last);
            assert!((up - 3.0).abs() < 0.4, "step {step} is {up} dB");
        }
        last = a;
    }
}

#[test]
fn the_manual_folds_back_at_both_ends() {
    let sr = 48000.0;
    // top C, 1': there is no wheel three octaves up, it plays the C below
    let mut p = clean();
    drawbars(&mut p, "000000008");
    let mut o = Organ::new(sr);
    o.note_on(96, 0.8);
    let (l, _) = render(&mut o, &p, 24000, 256);
    let x = &l[8000..];
    let (f, a) = loudest(x, sr, 4150.0, 4230.0, 1.0);
    assert!(a > 0.03 && (f - 4189.0).abs() < 4.0, "folded 1' is {f} Hz at {a}");
    assert!(amp(x, sr, et(132.0)) < 0.001 && amp(x, sr, et(120.0)) < 0.001);
    // bottom C, 16': the manual has no wire to the lowest wheels
    drawbars(&mut p, "800000000");
    let mut o = Organ::new(sr);
    o.note_on(36, 0.8);
    let (l, _) = render(&mut o, &p, 48000, 256);
    let x = &l[12000..];
    assert!(amp(x, sr, et(36.0)) > 0.06, "the 16' of bottom C sounds at 8' pitch");
    assert!(amp(x, sr, et(24.0)) < 0.001);
    // an octave higher it is a real 16'
    let mut o = Organ::new(sr);
    o.note_on(48, 0.8);
    let (l, _) = render(&mut o, &p, 48000, 256);
    assert!(amp(&l[12000..], sr, et(36.0)) > 0.06);
}

#[test]
fn percussion_decays_and_triggers_once() {
    let sr = 48000.0;
    let mut p = clean();
    drawbars(&mut p, "000000000");
    set(&mut p, "organ.perc", 1.0);
    let second = |note: f32| et(note + 12.0);
    let win = (sr * 0.05) as usize;

    // it decays, fast or slow
    let mut tails = [0.0; 2];
    for (i, fast) in [1.0, 0.0].into_iter().enumerate() {
        set(&mut p, "organ.perc_fast", fast);
        let mut o = Organ::new(sr);
        o.note_on(60, 0.8);
        let (l, _) = render(&mut o, &p, 48000, 256);
        let start = amp(&l[240..240 + win], sr, second(60.0));
        tails[i] = amp(&l[14400..14400 + win], sr, second(60.0));
        assert!(start > 0.08, "percussion starts at {start}");
        assert!(tails[i] < start * 0.5);
        assert!(peak(&l[43000..]) < 0.01, "and is gone after a second, the key still down");
        assert!(o.active());
    }
    assert!(tails[0] < tails[1] * 0.2, "fast {} slow {}", tails[0], tails[1]);
    set(&mut p, "organ.perc_fast", 1.0);

    // a second key under a held one gets what is left, which is nothing
    let mut o = Organ::new(sr);
    o.note_on(60, 0.8);
    render(&mut o, &p, 24000, 256);
    o.note_on(64, 0.8);
    let (l, _) = render(&mut o, &p, 4800, 256);
    let legato = amp(&l[240..240 + win], sr, second(64.0));
    // all keys up: it re-arms
    o.note_off(60);
    o.note_off(64);
    render(&mut o, &p, 9600, 256);
    o.note_on(64, 0.8);
    let (l, _) = render(&mut o, &p, 4800, 256);
    let fresh = amp(&l[240..240 + win], sr, second(64.0));
    assert!(fresh > 0.08 && legato < fresh * 0.02, "legato {legato}, detached {fresh}");

    // third harmonic, and soft
    set(&mut p, "organ.perc", 2.0);
    let mut o = Organ::new(sr);
    o.note_on(60, 0.8);
    let (l, _) = render(&mut o, &p, 4800, 256);
    let third = amp(&l[240..240 + win], sr, et(79.0));
    assert!(third > 0.08 && amp(&l[240..240 + win], sr, second(60.0)) < 0.01);
    set(&mut p, "organ.perc_soft", 1.0);
    let mut o = Organ::new(sr);
    o.note_on(60, 0.8);
    let (l, _) = render(&mut o, &p, 4800, 256);
    let soft = amp(&l[240..240 + win], sr, et(79.0));
    assert!(soft < third * 0.7 && soft > third * 0.3, "soft {soft}, normal {third}");

    // it takes the 1' busbar, and normal percussion pulls the drawbars down
    let level = |perc: f32, soft: f32, hz: f32| {
        let mut p = clean();
        drawbars(&mut p, "008000008");
        set(&mut p, "organ.perc", perc);
        set(&mut p, "organ.perc_soft", soft);
        let mut o = Organ::new(sr);
        o.note_on(60, 0.8);
        let (l, _) = render(&mut o, &p, 72000, 256);
        amp(&l[60000..], sr, hz)
    };
    assert!(level(0.0, 0.0, et(96.0)) > 0.05);
    assert!(level(1.0, 0.0, et(96.0)) < 0.001, "the 1' drawbar is silent under percussion");
    let (plain, normal, soft) = (level(0.0, 0.0, et(60.0)), level(1.0, 0.0, et(60.0)), level(1.0, 1.0, et(60.0)));
    assert!((db(normal) - db(plain) + 3.0).abs() < 0.8, "{plain} -> {normal}");
    // (a little louder: one busbar less loads the output)
    assert!((db(soft) - db(plain)).abs() < 0.6);
}

#[test]
fn sixty_one_keys_cost_what_one_does() {
    let sr = 48000.0;
    let mut p = defaults();
    drawbars(&mut p, "888888888");
    let n = 96000;
    let mut cost = [f64::MAX; 2];
    for (i, keys) in [1usize, 61].into_iter().enumerate() {
        for _ in 0..3 {
            let mut o = Organ::new(sr);
            for k in 0..keys {
                o.note_on(36 + k as u8, 0.8);
            }
            let t = Instant::now();
            let (l, r) = render(&mut o, &p, n, 256);
            cost[i] = cost[i].min(t.elapsed().as_nanos() as f64 / n as f64);
            assert!(finite(&l) && finite(&r));
            assert!(peak(&l) > 0.01 && peak(&l) < 1.5, "{keys} keys peak at {}", peak(&l));
        }
    }
    println!("tonewheel + rotary: {:.0} ns/sample for 1 key, {:.0} for 61", cost[0], cost[1]);
    set(&mut p, "organ.rotary", 0.0);
    let mut o = Organ::new(sr);
    o.note_on(60, 0.8);
    let t = Instant::now();
    render(&mut o, &p, n, 256);
    println!("tonewheel alone: {:.0} ns/sample", t.elapsed().as_nanos() as f64 / n as f64);
    set(&mut p, "organ.rotary", 2.0);
    assert!(cost[1] < cost[0] * 2.0 + 50.0, "61 keys cost {} against {}", cost[1], cost[0]);

    for model in 0..4 {
        set(&mut p, "organ.model", model as f32);
        let mut line = format!("model {model}:");
        for keys in [1usize, 6, 61] {
            let mut o = Organ::new(sr);
            for k in 0..keys {
                o.note_on(36 + (k * 61 / keys) as u8, 0.8);
            }
            let t = Instant::now();
            let (l, _) = render(&mut o, &p, 48000, 256);
            assert!(finite(&l));
            line += &format!(" {keys} keys {:.0} ns/sample,", t.elapsed().as_nanos() as f64 / 48000.0);
        }
        println!("{line}");
    }
}

#[test]
fn levels() {
    let sr = 48000.0;
    for model in 0..4 {
        let mut p = defaults();
        set(&mut p, "organ.model", model as f32);
        set(&mut p, "organ.rotary", 0.0);
        let mut o = Organ::new(sr);
        o.note_on(60, 0.8);
        let (l, _) = render(&mut o, &p, 48000, 256);
        let single = db(peak(&l[24000..]));
        // both hands, every drawbar out
        drawbars(&mut p, "888888888");
        let mut o = Organ::new(sr);
        for k in [36, 43, 48, 52, 55, 60, 64, 67, 72, 76] {
            o.note_on(k, 0.8);
        }
        let (l, _) = render(&mut o, &p, 96000, 256);
        let chord = db(peak(&l));
        // and through the cabinet
        let mut q = defaults();
        set(&mut q, "organ.model", model as f32);
        let mut o = Organ::new(sr);
        o.note_on(60, 0.8);
        let (l, r) = render(&mut o, &q, 96000, 256);
        let cab = db(peak(&l[24000..]).max(peak(&r[24000..])));
        println!("model {model}: single key {single:.1} dBFS, ten keys all out {chord:.1} dBFS, rotary {cab:.1} dBFS");
        assert!((single + 12.0).abs() < 2.0, "model {model}: a single key peaks at {single} dBFS");
        assert!(chord < 0.0, "model {model}: a full chord peaks at {chord} dBFS");
        // (peaks: the horn swings past the microphone)
        assert!((cab + 11.0).abs() < 4.0, "model {model}: through the rotary {cab} dBFS");
    }
}

#[test]
fn every_model_and_every_rotary_mode_sounds() {
    let sr = 48000.0;
    for model in 0..4 {
        for rotary in 0..4 {
            for vib in [0, 3, 6] {
                let mut p = defaults();
                set(&mut p, "organ.model", model as f32);
                set(&mut p, "organ.rotary", rotary as f32);
                set(&mut p, "organ.vibrato", vib as f32);
                set(&mut p, "organ.perc", 1.0);
                let mut o = Organ::new(sr);
                assert!(!o.active());
                for k in [48, 55, 64] {
                    o.note_on(k, 0.7);
                }
                assert!(o.active());
                let (l, r) = render(&mut o, &p, 48000, 256);
                assert!(finite(&l) && finite(&r));
                let (a, b) = (rms(&l[4800..]), rms(&r[4800..]));
                assert!(a > 0.02 && b > 0.02, "model {model} rotary {rotary}: {a} {b}");
                assert!(peak(&l) < 1.0 && peak(&r) < 1.0);
                let apart = rms(&l.iter().zip(&r).map(|(l, r)| l - r).collect::<Vec<_>>());
                if rotary == 0 {
                    assert!(apart == 0.0);
                } else {
                    assert!(apart > 0.1 * a, "model {model} rotary {rotary} is mono: {apart}");
                }
            }
        }
    }
}

#[test]
fn the_rotary_turns_and_takes_its_time() {
    let sr = 48000.0;
    let mut p = defaults();
    set(&mut p, "organ.vibrato", 0.0);
    set(&mut p, "organ.rotary_drive", 0.0);
    // The loudness of the left channel, a whole number of cycles at a time:
    // how deep it wobbles, and how many times a second.
    let wobble = |x: &[f32], chunk: usize| {
        let env: Vec<f32> = x.chunks_exact(chunk).map(rms).collect();
        let mean = env.iter().sum::<f32>() / env.len() as f32;
        let flat: Vec<f32> = env.iter().map(|e| e / mean - 1.0).collect();
        let (hz, _) = loudest(&flat, sr / chunk as f32, 0.3, 12.0, 0.05);
        (rms(&flat), hz)
    };
    // C6 is all horn (ten cycles are 459 samples), G3 all drum (two are 490)
    let (horn, drum) = ((84, "008000000", 459), (55, "008000000", 490));

    for (note, reg, chunk) in [horn, drum] {
        drawbars(&mut p, reg);
        set(&mut p, "organ.rotary", 1.0);
        let mut o = Organ::new(sr);
        o.note_on(note, 0.8);
        let (l, r) = render(&mut o, &p, 96000, 256);
        let (stopped, _) = wobble(&l[9600..], chunk);
        assert!(stopped < 0.01, "a stopped rotor does not wobble: {stopped}");
        // but the cabinet is still there: not the bypassed signal
        assert!(l != r);
    }

    drawbars(&mut p, horn.1);
    set(&mut p, "organ.rotary", 2.0);
    let mut o = Organ::new(sr);
    o.note_on(horn.0, 0.8);
    let (l, _) = render(&mut o, &p, 480000, 256);
    let (deep, hz) = wobble(&l[9600..], horn.2);
    assert!(deep > 0.1 && (hz - 0.8).abs() < 0.1, "slow horn: {deep} deep, {hz} Hz");
    // to fast: the horn is there after a second
    set(&mut p, "organ.rotary", 3.0);
    render(&mut o, &p, 48000, 256);
    let (l, _) = render(&mut o, &p, 96000, 256);
    let (_, hz) = wobble(&l, horn.2);
    assert!((hz - 6.75).abs() < 0.4, "fast horn a second after the switch: {hz} Hz");

    // the drum is not: it takes several
    drawbars(&mut p, drum.1);
    set(&mut p, "organ.rotary", 2.0);
    let mut o = Organ::new(sr);
    o.note_on(drum.0, 0.8);
    let (l, _) = render(&mut o, &p, 480000, 256);
    let (deep, hz) = wobble(&l[9600..], drum.2);
    assert!(deep > 0.03 && (hz - 0.7).abs() < 0.1, "slow drum: {deep} deep, {hz} Hz");
    set(&mut p, "organ.rotary", 3.0);
    render(&mut o, &p, 48000, 256);
    let (l, _) = render(&mut o, &p, 96000, 256);
    let (_, early) = wobble(&l, drum.2);
    render(&mut o, &p, 240000, 256);
    let (l, _) = render(&mut o, &p, 96000, 256);
    let (_, late) = wobble(&l, drum.2);
    assert!(early > 1.5 && early < 5.2, "the drum a second after the switch: {early} Hz");
    assert!((late - 5.9).abs() < 0.3, "the drum at speed: {late} Hz");

    // and both coast to a stop
    set(&mut p, "organ.rotary", 1.0);
    render(&mut o, &p, 480000, 256);
    let (l, _) = render(&mut o, &p, 96000, 256);
    assert!(wobble(&l, drum.2).0 < 0.01);
}

#[test]
fn silent_and_inactive_after_all_off() {
    let sr = 48000.0;
    for model in 0..4 {
        for rotary in [0, 3] {
            let mut p = defaults();
            drawbars(&mut p, "888888888");
            set(&mut p, "organ.model", model as f32);
            set(&mut p, "organ.rotary", rotary as f32);
            set(&mut p, "organ.vibrato", 6.0);
            set(&mut p, "organ.perc", 1.0);
            let mut o = Organ::new(sr);
            for k in [36, 48, 60, 67, 76, 96] {
                o.note_on(k, 0.8);
            }
            render(&mut o, &p, 48000, 256);
            o.note_off(48);
            assert!(o.active());
            o.all_off();
            let (l, r) = render(&mut o, &p, 3 * 48000, 256);
            assert!(!o.active(), "model {model} rotary {rotary} still active 3 s after all_off");
            assert!(peak(&l[96000..]) < 1e-6 && peak(&r[96000..]) < 1e-6);
            // and awake again at once
            o.note_on(60, 0.8);
            assert!(o.active());
            let (l, _) = render(&mut o, &p, 9600, 256);
            assert!(peak(&l) > 0.01);
            o.note_off(60);
            render(&mut o, &p, 3 * 48000, 256);
            assert!(!o.active());
        }
    }
}

#[test]
fn a_drawbar_moved_under_a_held_note_does_not_click() {
    let sr = 48000.0;
    for model in 0..4 {
        for click in [0.0, 0.3, 1.0] {
            let mut p = clean();
            set(&mut p, "organ.model", model as f32);
            set(&mut p, "organ.click", click);
            drawbars(&mut p, "008000000");
            let mut o = Organ::new(sr);
            o.note_on(45, 0.8);
            let (before, _) = render(&mut o, &p, 24000, 64);
            // all the way in, a second drawbar all the way out, and back
            let mut during = Vec::new();
            for reg in ["000000000", "808000000", "008000000", "008000008"] {
                drawbars(&mut p, reg);
                during.extend(render(&mut o, &p, 4800, 64).0);
            }
            let (after, _) = render(&mut o, &p, 24000, 64);
            let steady = roughest(&before[12000..]).max(roughest(&after[12000..]));
            let moving = roughest(&during);
            assert!(
                moving < steady * 1.5 + 1e-4,
                "model {model} click {click}: {moving} while moving, {steady} at rest"
            );
            // percussion and vibrato switches too
            let mut during = Vec::new();
            for (id, v) in [("organ.perc", 1.0), ("organ.perc_soft", 1.0), ("organ.perc", 0.0), ("organ.leak", 1.0)] {
                set(&mut p, id, v);
                during.extend(render(&mut o, &p, 4800, 64).0);
            }
            let moving = roughest(&during);
            assert!(moving < steady * 1.5 + 1e-3, "model {model}: switches click, {moving} against {steady}");
        }
    }
}

#[test]
fn key_click_is_a_setting() {
    let sr = 48000.0;
    let mut rough = [0.0f32; 2];
    for (i, click) in [0.0, 1.0].into_iter().enumerate() {
        let mut p = clean();
        set(&mut p, "organ.click", click);
        drawbars(&mut p, "008000000");
        // many onsets: a contact that happens to close at a zero crossing
        // does not click
        for k in 0..12 {
            let mut o = Organ::new(sr);
            render(&mut o, &p, 2400 + 37 * k, 64);
            o.note_on(40 + k as u8, 1.0);
            let (l, _) = render(&mut o, &p, 2400, 64);
            rough[i] = rough[i].max(roughest(&l));
            o.note_off(40 + k as u8);
            let (l, _) = render(&mut o, &p, 4800, 64);
            rough[i] = rough[i].max(roughest(&l));
            assert!(peak(&l[2400..]) < 1e-4, "released");
        }
    }
    assert!(rough[1] > rough[0] * 5.0, "click 0: {}, click 1: {}", rough[0], rough[1]);
}

#[test]
fn vibrato_and_chorus() {
    let sr = 48000.0;
    let mut p = clean();
    drawbars(&mut p, "008000000");
    let run = |p: &[f32]| {
        let mut o = Organ::new(sr);
        o.note_on(69, 0.8);
        render(&mut o, p, 96000, 256).0
    };
    let plain = run(&p);
    let line = amp(&plain[24000..], sr, 440.0);
    let mut last = line;
    for v in [1.0, 3.0, 5.0] {
        // deeper vibrato takes more out of the line itself
        set(&mut p, "organ.vibrato", v);
        let x = run(&p);
        let a = amp(&x[24000..], sr, 440.0);
        assert!(a < last * 0.995, "V{v}: {a} after {last}");
        assert!((rms(&x[24000..]) / rms(&plain[24000..]) - 1.0).abs() < 0.05, "vibrato keeps the level");
        last = a;
        // chorus: the straight signal is back in
        set(&mut p, "organ.vibrato", v + 1.0);
        let c = run(&p);
        assert!(finite(&c) && rms(&c[24000..]) > 0.5 * rms(&plain[24000..]));
        // the wobble of a chorus is in its loudness, a vibrato has none
        let env = |x: &[f32]| {
            let e: Vec<f32> = x[24000..].chunks(240).map(rms).collect();
            let (lo, hi) = e.iter().fold((f32::MAX, 0.0f32), |(lo, hi), v| (lo.min(*v), hi.max(*v)));
            hi / lo
        };
        assert!(env(&c) > env(&x), "C{v} beats: {} against {}", env(&c), env(&x));
    }
}

#[test]
fn any_sample_rate_any_block_size() {
    for sr in [22050.0, 44100.0, 48000.0, 96000.0, 192000.0] {
        let mut reference = Vec::new();
        for block in [1usize, 13, 256] {
            for model in 0..4 {
                let mut p = defaults();
                drawbars(&mut p, "888888888");
                set(&mut p, "organ.model", model as f32);
                set(&mut p, "organ.vibrato", 6.0);
                set(&mut p, "organ.perc", 2.0);
                set(&mut p, "organ.rotary", 3.0);
                set(&mut p, "organ.rotary_drive", 1.0);
                set(&mut p, "organ.click", 1.0);
                set(&mut p, "organ.leak", 1.0);
                let mut o = Organ::new(sr);
                let n = (sr * 0.25) as usize;
                for k in [24, 36, 60, 64, 67, 96, 108, 127, 0] {
                    o.note_on(k, 1.0);
                }
                let (l, r) = render_bent(&mut o, &p, 2.0, n, block);
                assert!(finite(&l) && finite(&r), "{sr} Hz, block {block}, model {model}");
                assert!(rms(&l) > 0.01 && peak(&l) < 2.0, "{sr} Hz, block {block}, model {model}: {}", peak(&l));
                o.all_off();
                let (l, r) = render_bent(&mut o, &p, -2.0, (sr * 2.0) as usize, block.max(8));
                assert!(finite(&l) && finite(&r));
                assert!(!o.active(), "{sr} Hz, block {block}, model {model} never stops");
            }
            // the same notes sound the same in any block size
            let mut p = clean();
            drawbars(&mut p, "888000000");
            let mut o = Organ::new(sr);
            o.note_on(57, 0.8);
            let (l, _) = render(&mut o, &p, (sr * 0.5) as usize, block);
            let x = &l[(sr * 0.25) as usize..];
            let (f, _) = loudest(x, sr, 216.0, 224.0, 0.25);
            assert!((f - 220.0).abs() < 0.6, "{sr} Hz, block {block}: A3 is {f}");
            if reference.is_empty() {
                reference = x.to_vec();
            } else {
                let d = rms(&x.iter().zip(&reference).map(|(a, b)| a - b).collect::<Vec<_>>());
                assert!(d < 1e-3, "{sr} Hz: block {block} differs by {d}");
            }
        }
    }
}

#[test]
fn nonsense_in_nothing_bad_out() {
    let mut p = defaults();
    for d in params::defs().iter().filter(|d| d.id.starts_with("organ.")) {
        set(&mut p, &d.id, f32::NAN);
    }
    let mut o = Organ::new(48000.0);
    o.note_on(200, 0.5);
    o.note_on(60, f32::NAN);
    o.note_off(61);
    let (l, r) = render_bent(&mut o, &p, f32::INFINITY, 4800, 100);
    assert!(finite(&l) && finite(&r));
    for (i, d) in params::defs().iter().enumerate() {
        if d.id.starts_with("organ.") {
            p[i] = 1e9;
        }
    }
    let (l, r) = render_bent(&mut o, &p, -1e9, 4800, 100);
    assert!(finite(&l) && finite(&r));
    // a short parameter array is not a reason to panic either
    let (mut l, mut r) = ([0.0f32; 64], [0.0f32; 64]);
    o.process(&[], &Ctl::default(), &mut l, &mut r);
    assert!(finite(&l) && finite(&r));
    // the same key twice, and released once
    let p = defaults();
    let mut o = Organ::new(48000.0);
    o.note_on(60, 0.8);
    o.note_on(60, 0.8);
    render(&mut o, &p, 4800, 256);
    o.note_off(60);
    render(&mut o, &p, 3 * 48000, 256);
    assert!(!o.active());
}

#[test]
fn changing_model_keeps_the_keys() {
    let sr = 48000.0;
    let mut p = defaults();
    set(&mut p, "organ.rotary", 0.0);
    let mut o = Organ::new(sr);
    o.note_on(60, 0.8);
    let mut all = Vec::new();
    for model in [0, 1, 2, 3, 0] {
        set(&mut p, "organ.model", model as f32);
        let (l, _) = render(&mut o, &p, 24000, 256);
        assert!(rms(&l[12000..]) > 0.02, "model {model} lost the held key");
        all.extend(l);
    }
    assert!(finite(&all));
    o.note_off(60);
    render(&mut o, &p, 3 * 48000, 256);
    assert!(!o.active());
}
