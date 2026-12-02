//! The effects rack from the outside: what it must never do (make a click,
//! a NaN, a sound when everything is off) and what each effect must do.

use valkyria_engine::fx::Fx;
use valkyria_engine::params;
use valkyria_engine::Ctl;

const EFFECTS: [&str; 9] = ["drive", "tremolo", "flanger", "phaser", "chorus", "delay", "comp", "eq", "reverb"];

/// Every parameter at its default, and every effect off.
fn base() -> Vec<f32> {
    let mut p: Vec<f32> = params::defs().iter().map(|d| d.default).collect();
    for e in EFFECTS {
        set(&mut p, &format!("fx.{e}.on"), 0.0);
    }
    p
}

fn set(p: &mut [f32], id: &str, v: f32) {
    p[params::idx(id)] = v;
}

fn with(sets: &[(&str, f32)]) -> Vec<f32> {
    let mut p = base();
    for (id, v) in sets {
        set(&mut p, id, *v);
    }
    p
}

fn run(fx: &mut Fx, p: &[f32], ctl: &Ctl, l: &mut [f32], r: &mut [f32], block: usize) {
    for (l, r) in l.chunks_mut(block).zip(r.chunks_mut(block)) {
        fx.process(p, ctl, l, r);
    }
}

struct Rng(u64);
impl Rng {
    /// -1..1
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 40) as f32 / (1u64 << 23) as f32 - 1.0
    }
}

fn noise(n: usize, seed: u64, amp: f32) -> Vec<f32> {
    let mut r = Rng(seed);
    (0..n).map(|_| r.next() * amp).collect()
}

fn sine(n: usize, f: f32, sr: f32, amp: f32) -> Vec<f32> {
    (0..n).map(|i| (std::f32::consts::TAU * f * i as f32 / sr).sin() * amp).collect()
}

/// 20 Hz to 20 kHz, exponentially.
fn sweep(n: usize, sr: f32, amp: f32) -> Vec<f32> {
    let mut ph = 0.0f32;
    (0..n)
        .map(|i| {
            let f = 20.0 * 1000f32.powf(i as f32 / n as f32);
            ph = (ph + f / sr).fract();
            (std::f32::consts::TAU * ph).sin() * amp
        })
        .collect()
}

fn impulse(n: usize) -> Vec<f32> {
    let mut v = vec![0.0; n];
    v[0] = 1.0;
    v
}

/// A click every 150 ms or so.
fn clicks(n: usize) -> Vec<f32> {
    (0..n).map(|i| (i % 7001 == 0) as u8 as f32).collect()
}

fn peak(x: &[f32]) -> f32 {
    x.iter().fold(0.0, |m, v| m.max(v.abs()))
}

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| (v * v) as f64).sum::<f64>() / x.len() as f64).sqrt() as f32
}

fn db(x: f32) -> f32 {
    20.0 * x.max(1e-12).log10()
}

fn max_step(x: &[f32]) -> f32 {
    x.windows(2).fold(0.0, |m, w| m.max((w[1] - w[0]).abs()))
}

fn assert_sane(l: &[f32], r: &[f32], what: &str) {
    for (i, v) in l.iter().chain(r).enumerate() {
        assert!(v.is_finite(), "{what}: not a number at {i}");
        assert!(v.abs() <= 8.0, "{what}: {v} at {i}");
    }
}

/// Each effect's switch, and the settings that make it a different effect.
fn variants() -> Vec<(String, Vec<f32>)> {
    let mut v = Vec::new();
    for e in EFFECTS {
        v.push((e.to_string(), with(&[(&format!("fx.{e}.on"), 1.0)])));
    }
    for (t, name) in params::DRIVE_TYPES.iter().enumerate().skip(1) {
        v.push((format!("drive {name}"), with(&[("fx.drive.on", 1.0), ("fx.drive.type", t as f32)])));
    }
    v.push(("auto pan".into(), with(&[("fx.tremolo.on", 1.0), ("fx.tremolo.pan", 1.0)])));
    v.push(("multiband".into(), with(&[("fx.comp.on", 1.0), ("fx.comp.multiband", 1.0)])));
    v.push(("delay ms".into(), with(&[("fx.delay.on", 1.0), ("fx.delay.sync", 0.0), ("fx.delay.pingpong", 0.0)])));
    // An EQ at its defaults is flat, and should be.
    for (_, p) in v.iter_mut() {
        set(p, "fx.eq.low_gain", 6.0);
        set(p, "fx.eq.mid_gain", -6.0);
        set(p, "fx.eq.high_gain", 6.0);
    }
    v
}

#[test]
fn all_off_is_transparent() {
    let p = base();
    for block in [1, 7, 64, 256] {
        let mut fx = Fx::new(48000.0);
        let (il, ir) = (noise(20000, 1, 1.0), noise(20000, 2, 1.0));
        let (mut l, mut r) = (il.clone(), ir.clone());
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, block);
        assert!(l.iter().zip(&il).all(|(a, b)| a.to_bits() == b.to_bits()));
        assert!(r.iter().zip(&ir).all(|(a, b)| a.to_bits() == b.to_bits()));
    }
}

#[test]
fn off_again_is_transparent_again() {
    // On for a while, then off: once the fade is over nothing is left.
    let mut fx = Fx::new(48000.0);
    let mut p = base();
    for e in EFFECTS {
        set(&mut p, &format!("fx.{e}.on"), 1.0);
    }
    let (mut l, mut r) = (noise(24000, 3, 0.5), noise(24000, 4, 0.5));
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
    let p = base();
    let (il, ir) = (noise(24000, 5, 0.5), noise(24000, 6, 0.5));
    let (mut l, mut r) = (il.clone(), ir.clone());
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
    assert_eq!(l[2000..], il[2000..]);
    assert_eq!(r[2000..], ir[2000..]);
}

#[test]
fn every_effect_alone_is_sane_and_does_something() {
    let sr = 48000.0;
    let n = 48000;
    let signals: [(&str, Vec<f32>, Vec<f32>); 3] = [
        ("clicks", clicks(n), clicks(n)),
        ("sweep", sweep(n, sr, 0.8), sweep(n, sr, 0.8)),
        ("noise", noise(n, 7, 0.8), noise(n, 8, 0.8)),
    ];
    for (name, p) in variants() {
        for (sig, il, ir) in &signals {
            let mut fx = Fx::new(sr);
            let (mut l, mut r) = (il.clone(), ir.clone());
            run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
            let what = format!("{name} on {sig}");
            assert_sane(&l, &r, &what);
            let diff = l.iter().zip(il).chain(r.iter().zip(ir)).fold(0.0f32, |m, (a, b)| m.max((a - b).abs()));
            assert!(diff > 1e-3, "{what}: nothing happened ({diff})");
            assert!(peak(&l) > 1e-3 || peak(&r) > 1e-3, "{what}: silence");
        }
    }
}

/// The time the tail takes to fall by 60 dB, from the slope between -5 and
/// -35 dB of the energy that is still to come.
fn rt60(x: &[f32], sr: f32) -> f32 {
    let mut left = vec![0.0f64; x.len() + 1];
    for i in (0..x.len()).rev() {
        left[i] = left[i + 1] + (x[i] as f64).powi(2);
    }
    let at = |d: f64| left.iter().position(|e| 10.0 * (e / left[0]).max(1e-30).log10() <= d).unwrap() as f32;
    (at(-35.0) - at(-5.0)) / sr * 2.0
}

#[test]
fn reverb_tail_decays_and_follows_decay() {
    let sr = 48000.0;
    let mut last = 0.0;
    for (decay, secs) in [(0.0, 2.0), (0.25, 3.0), (0.5, 6.0), (0.75, 14.0)] {
        let want = 0.3 * (20.0f32 / 0.3).powf(decay);
        let p = with(&[("fx.reverb.on", 1.0), ("fx.reverb.decay", decay), ("fx.reverb.mix", 1.0), ("fx.reverb.damp", 0.3)]);
        let mut fx = Fx::new(sr);
        let n = (secs * sr) as usize;
        let (mut l, mut r) = (impulse(n), impulse(n));
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 128);
        assert_sane(&l, &r, "reverb");
        let got = rt60(&l, sr);
        // A click is mostly treble, which a room loses first: the figure for
        // all of it together comes out a little under the one asked for,
        // which is the middle's.
        println!("decay {decay}: RT60 {got:.2} s (asked {want:.2} s), peak {:.3}", peak(&l));
        assert!(got > 0.6 * want && got < 1.4 * want, "decay {decay}: {got} s, not {want} s");
        assert!(got > last, "a longer decay must be longer");
        last = got;
        // And it does end: the last tenth is far below the first.
        let tenth = n / 10;
        assert!(rms(&l[n - tenth..]) < 0.05 * rms(&l[..tenth]));
    }
}

#[test]
fn reverb_tail_is_dense_and_even() {
    // What "metallic" means in numbers: a tail that is a few echoes and not
    // noise (high kurtosis), or one that rings at a few frequencies.
    let sr = 48000.0;
    for size in [0.0, 0.6, 1.0] {
        let p = with(&[("fx.reverb.on", 1.0), ("fx.reverb.decay", 0.6), ("fx.reverb.mix", 1.0), ("fx.reverb.size", size)]);
        let mut fx = Fx::new(sr);
        let n = 96000;
        let (mut l, mut r) = (impulse(n), impulse(n));
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 128);
        // 150 to 400 ms after the impulse, with the decay taken out.
        let seg: Vec<f64> = l[7200..19200].iter().map(|v| *v as f64).collect();
        let win = 600;
        let flat: Vec<f64> = seg
            .chunks(win)
            .flat_map(|c| {
                let e = (c.iter().map(|v| v * v).sum::<f64>() / win as f64).sqrt().max(1e-12);
                c.iter().map(move |v| v / e)
            })
            .collect();
        let kurt = flat.iter().map(|v| v.powi(4)).sum::<f64>() / flat.len() as f64;
        // L and R share the room and nothing else.
        let (mut ab, mut aa, mut bb) = (0.0f64, 0.0f64, 0.0f64);
        for i in 7200..48000 {
            ab += (l[i] * r[i]) as f64;
            aa += (l[i] * l[i]) as f64;
            bb += (r[i] * r[i]) as f64;
        }
        let corr = ab / (aa * bb).sqrt();
        println!("size {size}: kurtosis {kurt:.2} (noise is 3), L/R correlation {corr:.3}");
        assert!(kurt < 4.5, "size {size}: the tail is made of separate echoes ({kurt})");
        assert!(corr.abs() < 0.25, "size {size}: the tail is not wide ({corr})");
    }
    // Width 0 is mono.
    let p = with(&[("fx.reverb.on", 1.0), ("fx.reverb.mix", 1.0), ("fx.reverb.width", 0.0)]);
    let mut fx = Fx::new(sr);
    let (mut l, mut r) = (impulse(24000), impulse(24000));
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 128);
    assert!(l.iter().zip(&r).all(|(a, b)| (a - b).abs() < 1e-6));
}

fn first_peak(x: &[f32]) -> usize {
    let top = peak(x);
    x.iter().position(|v| v.abs() > 0.9 * top).unwrap()
}

#[test]
fn delay_echoes_land_on_time() {
    for sr in [44100.0f32, 48000.0, 96000.0] {
        let n = (1.5 * sr) as usize;
        let common = [("fx.delay.on", 1.0), ("fx.delay.mix", 1.0), ("fx.delay.tone", 1.0), ("fx.delay.feedback", 0.5)];

        // Free: 250 ms on both sides, then every 250 ms after.
        let mut p = with(&common);
        set(&mut p, "fx.delay.sync", 0.0);
        set(&mut p, "fx.delay.time", 250.0);
        set(&mut p, "fx.delay.pingpong", 0.0);
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (impulse(n), impulse(n));
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
        let t = (0.25 * sr).round() as usize;
        assert_eq!(first_peak(&l), t, "{sr}");
        assert_eq!(first_peak(&r), t, "{sr}");
        assert!(l[..t].iter().all(|v| v.abs() < 1e-6), "nothing before the first echo");
        assert!((l[2 * t] / l[t] - 0.5).abs() < 0.05, "the second echo is the feedback's");

        // Synced: 1/8 at 100 BPM is 300 ms; ping-pong puts the first echo
        // left and the second right.
        let mut p = with(&common);
        set(&mut p, "fx.delay.sync", 1.0);
        set(&mut p, "fx.delay.div", params::DIVISIONS.iter().position(|d| d.0 == "1/8").unwrap() as f32);
        set(&mut p, "fx.delay.pingpong", 1.0);
        let ctl = Ctl { tempo: 100.0, ..Ctl::default() };
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (impulse(n), impulse(n));
        run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
        let t = (0.3 * sr).round() as usize;
        assert_eq!(first_peak(&l), t, "{sr}");
        assert_eq!(first_peak(&r), 2 * t, "{sr}");
        assert!(l[2 * t].abs() < 1e-3 && r[t].abs() < 1e-3);

        // A division too long for the line still falls on the beat.
        set(&mut p, "fx.delay.div", 0.0);
        set(&mut p, "fx.delay.pingpong", 0.0);
        let ctl = Ctl { tempo: 120.0, ..Ctl::default() };
        let mut fx = Fx::new(sr);
        let n = (2.5 * sr) as usize;
        let (mut l, mut r) = (impulse(n), impulse(n));
        run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
        assert_eq!(first_peak(&l), (2.0 * sr) as usize, "{sr}");
    }
}

fn fx_params() -> Vec<usize> {
    params::defs().iter().enumerate().filter(|(_, d)| d.id.starts_with("fx.")).map(|(i, _)| i).collect()
}

#[test]
fn extremes_never_blow_up() {
    let ids = fx_params();
    let mut rng = Rng(99);
    for sr in [22050.0f32, 44100.0, 48000.0, 96000.0, 192000.0] {
        for block in [1usize, 7, 64, 256] {
            // The odd rates get one pass, the usual ones all of them.
            let heavy = sr == 44100.0 || sr == 48000.0 || sr == 96000.0;
            if !heavy && block != 64 {
                continue;
            }
            let n = (sr * 0.4) as usize;
            for case in 0..7 {
                let mut p = base();
                for &i in &ids {
                    let d = &params::defs()[i];
                    p[i] = match case {
                        0 => d.min,
                        1 => d.max,
                        _ => d.denorm(rng.next() * 0.5 + 0.5),
                    };
                }
                for e in EFFECTS {
                    // "All min" would switch everything off.
                    set(&mut p, &format!("fx.{e}.on"), 1.0);
                }
                let mut fx = Fx::new(sr);
                let ctl = Ctl { tempo: [120.0, 20.0, 400.0][case % 3], ..Ctl::default() };
                let (mut l, mut r) = match case % 3 {
                    0 => (noise(n, 11, 1.0), noise(n, 12, 1.0)),
                    1 => (sweep(n, sr, 1.0), sweep(n, sr, 1.0)),
                    _ => (sine(n, 55.0, sr, 1.0), sine(n, 3000.0, sr, 1.0)),
                };
                let (mut done, mut k) = (0, 0);
                while done < n {
                    let end = (done + block).min(n);
                    fx.process(&p, &ctl, &mut l[done..end], &mut r[done..end]);
                    done = end;
                    k += 1;
                    // The random cases keep turning knobs while it plays.
                    if case >= 4 && k % (1 + 2000 / block) == 0 {
                        for _ in 0..8 {
                            let i = ids[((rng.next() * 0.5 + 0.5) * ids.len() as f32) as usize % ids.len()];
                            p[i] = params::defs()[i].denorm(rng.next() * 0.5 + 0.5);
                        }
                    }
                }
                assert_sane(&l, &r, &format!("{sr} Hz, block {block}, case {case}"));
            }
        }
    }
}

#[test]
fn nonsense_in_the_parameters_is_survived() {
    let ids = fx_params();
    for bad in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY, 1e30, -1e30] {
        let mut p = base();
        for &i in &ids {
            p[i] = bad;
        }
        for e in EFFECTS {
            set(&mut p, &format!("fx.{e}.on"), 1.0);
        }
        let mut fx = Fx::new(48000.0);
        let ctl = Ctl { tempo: bad, ..Ctl::default() };
        let (mut l, mut r) = (noise(20000, 1, 1.0), noise(20000, 2, 1.0));
        run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
        assert_sane(&l, &r, &format!("parameters at {bad}"));
    }
}

#[test]
fn odd_calls_are_survived() {
    let mut p = base();
    for e in EFFECTS {
        set(&mut p, &format!("fx.{e}.on"), 1.0);
    }
    let ctl = Ctl::default();
    let mut fx = Fx::new(48000.0);
    // Too few parameters, no samples, sides of different lengths, a block
    // longer than promised.
    fx.process(&p[..10], &ctl, &mut [0.5; 16], &mut [0.5; 16]);
    fx.process(&p, &ctl, &mut [], &mut []);
    fx.process(&p, &ctl, &mut [0.5; 16], &mut [0.5; 9]);
    let (mut l, mut r) = (noise(5000, 1, 0.5), noise(5000, 2, 0.5));
    fx.process(&p, &ctl, &mut l, &mut r);
    assert_sane(&l, &r, "long block");

    // A NaN in the input does not stay in the delay lines for ever.
    let (mut l, mut r) = (noise(256, 1, 0.5), noise(256, 2, 0.5));
    l[100] = f32::NAN;
    r[3] = f32::INFINITY;
    fx.process(&p, &ctl, &mut l, &mut r);
    assert_sane(&l, &r, "after NaN");
    let (mut l, mut r) = (noise(4800, 3, 0.5), noise(4800, 4, 0.5));
    run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
    assert_sane(&l, &r, "recovered");
    assert!(rms(&l) > 0.01);

    // Odd sample rates make an Fx all the same.
    for sr in [0.0, -1.0, f32::NAN, 1e9] {
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (noise(256, 1, 0.5), noise(256, 2, 0.5));
        fx.process(&p, &ctl, &mut l, &mut r);
        assert_sane(&l, &r, "odd rate");
    }

    // reset() silences the tails.
    let mut fx = Fx::new(48000.0);
    let (mut l, mut r) = (noise(4800, 3, 0.5), noise(4800, 4, 0.5));
    run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
    fx.reset();
    let (mut l, mut r) = (vec![0.0; 4800], vec![0.0; 4800]);
    run(&mut fx, &p, &ctl, &mut l, &mut r, 64);
    assert!(peak(&l) < 1e-6 && peak(&r) < 1e-6, "{} {}", peak(&l), peak(&r));
}

/// The largest jump between two samples while `change` is applied to the
/// parameters a third of the way in and taken back at two thirds, against
/// the largest jump there is with it applied or not applied all along.
fn steps(before: &[f32], change: &[(&str, f32)], block: usize) -> (f32, f32) {
    let sr = 48000.0;
    let n = 43200;
    let mut after = before.to_vec();
    for (id, v) in change {
        set(&mut after, id, *v);
    }
    let input = || (sine(n, 220.0, sr, 0.5), sine(n, 220.0, sr, 0.5));
    let ctl = Ctl::default();
    let mut calm = 0.0f32;
    for p in [before, &after[..]] {
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = input();
        run(&mut fx, p, &ctl, &mut l, &mut r, block);
        // The very first samples of a delay-based effect are a start, not a
        // switch.
        calm = calm.max(max_step(&l[2400..])).max(max_step(&r[2400..]));
    }
    let mut fx = Fx::new(sr);
    let (mut l, mut r) = input();
    let third = n / 3;
    run(&mut fx, before, &ctl, &mut l[..third], &mut r[..third], block);
    run(&mut fx, &after, &ctl, &mut l[third..2 * third], &mut r[third..2 * third], block);
    run(&mut fx, before, &ctl, &mut l[2 * third..], &mut r[2 * third..], block);
    (max_step(&l[2400..]).max(max_step(&r[2400..])), calm)
}

#[test]
fn switching_effects_makes_no_click() {
    for block in [1usize, 64, 256] {
        for (name, on) in variants() {
            // Everything this variant sets, switched on from all-off.
            let off = base();
            let change: Vec<(String, f32)> = params::defs()
                .iter()
                .enumerate()
                .filter(|(i, _)| on[*i] != off[*i])
                .map(|(i, d)| (d.id.clone(), on[i]))
                .collect();
            let change: Vec<(&str, f32)> = change.iter().map(|(s, v)| (s.as_str(), *v)).collect();
            let (got, calm) = steps(&off, &change, block);
            assert!(got <= calm * 1.25 + 0.01, "{name}, block {block}: a step of {got} (it is {calm} at rest)");
        }
    }
}

#[test]
fn turning_knobs_makes_no_click() {
    // From one end to the other in one go, with the effect on: the worst a
    // host's automation or a preset change can do.
    type Knob = (&'static str, f32, f32);
    let cases: &[(&str, &[Knob])] = &[
        ("drive", &[("fx.drive.amount", 0.0, 1.0), ("fx.drive.mix", 0.0, 1.0), ("fx.drive.tone", 0.0, 1.0), ("fx.drive.type", 0.0, 2.0), ("fx.drive.type", 1.0, 3.0)]),
        ("tremolo", &[("fx.tremolo.depth", 0.0, 1.0), ("fx.tremolo.pan", 0.0, 1.0), ("fx.tremolo.rate", 0.1, 20.0)]),
        ("flanger", &[("fx.flanger.mix", 0.0, 1.0), ("fx.flanger.feedback", -1.0, 1.0), ("fx.flanger.depth", 0.0, 1.0)]),
        ("phaser", &[("fx.phaser.mix", 0.0, 1.0), ("fx.phaser.feedback", 0.0, 1.0), ("fx.phaser.depth", 0.0, 1.0)]),
        ("chorus", &[("fx.chorus.mix", 0.0, 1.0), ("fx.chorus.delay", 1.0, 40.0), ("fx.chorus.depth", 0.0, 1.0)]),
        ("delay", &[("fx.delay.mix", 0.0, 1.0), ("fx.delay.div", 14.0, 8.0), ("fx.delay.pingpong", 0.0, 1.0), ("fx.delay.feedback", 0.0, 1.0), ("fx.delay.sync", 0.0, 1.0)]),
        ("comp", &[("fx.comp.threshold", 0.0, -60.0), ("fx.comp.makeup", 0.0, 12.0), ("fx.comp.multiband", 0.0, 1.0), ("fx.comp.mix", 0.0, 1.0), ("fx.comp.ratio", 1.0, 20.0)]),
        ("eq", &[("fx.eq.low_gain", -18.0, 18.0), ("fx.eq.mid_gain", 18.0, -18.0), ("fx.eq.high_gain", -18.0, 18.0), ("fx.eq.mid_freq", 100.0, 8000.0), ("fx.eq.mid_q", 0.3, 8.0)]),
        ("reverb", &[("fx.reverb.mix", 0.0, 1.0), ("fx.reverb.size", 0.0, 1.0), ("fx.reverb.decay", 0.0, 1.0), ("fx.reverb.predelay", 0.0, 200.0), ("fx.reverb.width", 0.0, 1.0), ("fx.reverb.damp", 0.0, 1.0)]),
    ];
    for block in [1usize, 64, 256] {
        for (e, knobs) in cases {
            for (id, from, to) in knobs.iter() {
                let before = with(&[(&format!("fx.{e}.on"), 1.0), (id, *from)]);
                let (got, calm) = steps(&before, &[(id, *to)], block);
                // A delay time on the move bends the pitch for a moment: a
                // steeper wave, which is not a click.
                let bends = ["fx.chorus.delay", "fx.reverb.size", "fx.reverb.predelay"].contains(id);
                assert!(got <= calm * if bends { 3.0 } else { 1.5 } + 0.012, "{id} {from} → {to}, block {block}: a step of {got} (it is {calm} at rest)");
            }
        }
    }
}

#[test]
fn drive_keeps_the_level() {
    let sr = 48000.0;
    for ty in 0..4 {
        let mut levels = Vec::new();
        for amount in [0.0, 0.3, 0.6, 1.0] {
            let p = with(&[("fx.drive.on", 1.0), ("fx.drive.type", ty as f32), ("fx.drive.amount", amount), ("fx.drive.tone", 1.0)]);
            let mut fx = Fx::new(sr);
            let (mut l, mut r) = (sine(24000, 220.0, sr, 0.5), sine(24000, 220.0, sr, 0.5));
            run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
            levels.push(db(rms(&l[4800..]) / (0.5 * std::f32::consts::FRAC_1_SQRT_2)));
        }
        println!("{}: level against the input at amount 0, 0.3, 0.6, 1: {levels:.1?} dB", params::DRIVE_TYPES[ty]);
        assert!(levels[0].abs() < 1.0, "amount 0 is nearly clean");
        assert!(levels.iter().all(|d| d.abs() < 4.5), "{levels:?}");
    }
    // Mix 0 is the dry sound, a few samples late.
    let p = with(&[("fx.drive.on", 1.0), ("fx.drive.mix", 0.0), ("fx.drive.amount", 1.0)]);
    let mut fx = Fx::new(sr);
    let input = noise(4800, 5, 0.5);
    let (mut l, mut r) = (input.clone(), input.clone());
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
    assert!((0..4000).all(|i| (l[i + 15] - input[i]).abs() < 1e-6));
}

#[test]
fn tremolo_pans_in_antiphase() {
    let sr = 48000.0;
    let n = 48000;
    for pan in [0.0, 1.0] {
        let p = with(&[("fx.tremolo.on", 1.0), ("fx.tremolo.pan", pan), ("fx.tremolo.depth", 1.0), ("fx.tremolo.rate", 4.0)]);
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (vec![1.0; n], vec![1.0; n]);
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
        assert!(peak(&l) <= 1.0001 && l.iter().fold(1.0f32, |m, v| m.min(*v)) < 0.01);
        if pan == 0.0 {
            assert!(l.iter().zip(&r).all(|(a, b)| (a - b).abs() < 1e-6));
        } else {
            // What one side loses the other has.
            assert!(l.iter().zip(&r).all(|(a, b)| (a + b - 1.0).abs() < 1e-3));
        }
    }
}

#[test]
fn compressor_compresses() {
    let sr = 48000.0;
    // -6 dBFS into a threshold of -18 dB at 4:1 is 12 dB over, 9 dB off.
    let p = with(&[("fx.comp.on", 1.0), ("fx.comp.threshold", -18.0), ("fx.comp.ratio", 4.0), ("fx.comp.release", 300.0)]);
    let mut fx = Fx::new(sr);
    let (mut l, mut r) = (sine(48000, 1000.0, sr, 0.5), sine(48000, 1000.0, sr, 0.5));
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
    let got = db(peak(&l[24000..]) / 0.5);
    println!("compressor: {got:.2} dB (9 dB asked)");
    assert!((got + 9.0).abs() < 1.0, "{got}");
    // Below the threshold nothing is touched.
    let mut fx = Fx::new(sr);
    let (mut l, mut r) = (sine(48000, 1000.0, sr, 0.02), sine(48000, 1000.0, sr, 0.02));
    run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
    assert!(db(peak(&l[24000..]) / 0.02).abs() < 0.1);

    // Three bands: loud comes down, quiet comes up, and at depth 0 the
    // bands add up to what went in.
    let mb = |amp: f32, mix: f32| {
        let p = with(&[("fx.comp.on", 1.0), ("fx.comp.multiband", 1.0), ("fx.comp.mix", mix)]);
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (noise(96000, 1, amp), noise(96000, 2, amp));
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
        db(rms(&l[48000..]) / (amp * 0.57735))
    };
    let (loud, quiet, flat) = (mb(1.0, 1.0), mb(0.003, 1.0), mb(0.3, 0.0));
    println!("multiband: loud {loud:.1} dB, quiet {quiet:.1} dB, depth 0 {flat:.2} dB");
    assert!(loud < -3.0 && quiet > 3.0 && flat.abs() < 0.1);
}

#[test]
fn eq_boosts_where_it_says() {
    let sr = 48000.0;
    let gain = |sets: &[(&str, f32)], f: f32| {
        let mut p = with(sets);
        set(&mut p, "fx.eq.on", 1.0);
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (sine(24000, f, sr, 0.1), sine(24000, f, sr, 0.1));
        run(&mut fx, &p, &Ctl::default(), &mut l, &mut r, 64);
        db(peak(&l[12000..]) / 0.1)
    };
    let mid = [("fx.eq.mid_gain", 12.0), ("fx.eq.mid_freq", 1000.0)];
    assert!((gain(&mid, 1000.0) - 12.0).abs() < 0.2);
    assert!(gain(&mid, 60.0).abs() < 0.3 && gain(&mid, 12000.0).abs() < 0.3);
    let low = [("fx.eq.low_gain", -12.0), ("fx.eq.low_freq", 200.0)];
    assert!((gain(&low, 30.0) + 12.0).abs() < 0.5 && gain(&low, 5000.0).abs() < 0.2);
    let high = [("fx.eq.high_gain", 9.0), ("fx.eq.high_freq", 4000.0)];
    assert!((gain(&high, 18000.0) - 9.0).abs() < 0.5 && gain(&high, 200.0).abs() < 0.2);
    assert!(gain(&[], 1000.0).abs() < 1e-4, "at its defaults it is flat");
}

#[test]
fn cost_per_sample() {
    let sr = 48000.0;
    let n = 48000 * 4;
    let time = |p: &[f32], block: usize| {
        let mut fx = Fx::new(sr);
        let (mut l, mut r) = (noise(n, 1, 0.3), noise(n, 2, 0.3));
        let t = std::time::Instant::now();
        run(&mut fx, p, &Ctl::default(), &mut l, &mut r, block);
        std::hint::black_box((&l, &r));
        t.elapsed().as_nanos() as f64 / n as f64
    };
    let mut all = base();
    for e in EFFECTS {
        set(&mut all, &format!("fx.{e}.on"), 1.0);
    }
    for id in ["fx.eq.low_gain", "fx.eq.mid_gain", "fx.eq.high_gain"] {
        set(&mut all, id, 3.0);
    }
    for block in [16, 64, 256] {
        let ns = time(&all, block);
        println!("everything on, blocks of {block}: {ns:.0} ns/sample ({:.2} % of one core at 48 kHz)", ns * 48000.0 / 1e7);
    }
    set(&mut all, "fx.comp.multiband", 1.0);
    println!("everything on, multiband: {:.0} ns/sample", time(&all, 64));
    println!("everything off: {:.1} ns/sample", time(&base(), 64));
    for (name, p) in variants() {
        println!("  {name}: {:.0} ns/sample", time(&p, 64));
    }
}
