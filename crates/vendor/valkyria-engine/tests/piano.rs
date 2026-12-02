//! The piano, measured: nobody can listen to a test, so these render notes
//! and check what can be put in numbers. Run with `--nocapture` to read the
//! figures (`cargo test -p valkyria-engine --test piano -- --nocapture`).

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::{Arc, OnceLock};
use std::time::Instant;

use valkyria_engine::params;
use valkyria_engine::piano::{load_bank, Bank, Piano};
use valkyria_engine::Ctl;

const FELT: f32 = 0.0;
const UPRIGHT: f32 = 1.0;
const TINE: f32 = 2.0;
const REED: f32 = 3.0;
const CLAV: f32 = 4.0;
const TYPES: [(&str, f32); 5] = [("Soft Felt", FELT), ("Upright", UPRIGHT), ("Tine EP", TINE), ("Reed EP", REED), ("Clav", CLAV)];

/// Counts this thread's allocations, to show the audio thread makes none.
struct Counting;

thread_local! {
    static ALLOCATIONS: Cell<usize> = const { Cell::new(0) };
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let _ = ALLOCATIONS.try_with(|c| c.set(c.get() + 1));
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        let _ = ALLOCATIONS.try_with(|c| c.set(c.get() + 1));
        unsafe { System.dealloc(p, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn bank() -> Arc<Bank> {
    static BANK: OnceLock<Arc<Bank>> = OnceLock::new();
    BANK.get_or_init(load_bank).clone()
}

/// All parameters at their defaults, then `sets`.
fn program(kind: f32, sets: &[(&str, f32)]) -> Vec<f32> {
    let mut p: Vec<f32> = params::defs().iter().map(|d| d.default).collect();
    p[params::idx("piano.type")] = kind;
    for (id, v) in sets {
        p[params::idx(id)] = *v;
    }
    p
}

/// No tape, no age, no noises, no resonance: the note alone.
const BARE: [(&str, f32); 4] =
    [("piano.warble", 0.0), ("piano.age", 0.0), ("piano.mechanics", 0.0), ("piano.resonance", 0.0)];

fn piano(sr: f32) -> Piano {
    let mut p = Piano::new(sr);
    p.set_bank(bank());
    p
}

fn run(piano: &mut Piano, p: &[f32], seconds: f32, sr: f32, block: usize, l: &mut Vec<f32>, r: &mut Vec<f32>) {
    let ctl = Ctl::default();
    let mut left = (seconds * sr) as usize;
    while left > 0 {
        let n = left.min(block);
        let at = l.len();
        l.resize(at + n, 0.0);
        r.resize(at + n, 0.0);
        piano.process(p, &ctl, &mut l[at..], &mut r[at..]);
        left -= n;
    }
}

/// One note, held for `hold` seconds, `total` seconds rendered.
fn note(p: &[f32], key: u8, vel: f32, hold: f32, total: f32, sr: f32) -> (Vec<f32>, Vec<f32>) {
    let mut pn = piano(sr);
    let (mut l, mut r) = (Vec::new(), Vec::new());
    pn.note_on(key, vel);
    run(&mut pn, p, hold.min(total), sr, 256, &mut l, &mut r);
    pn.note_off(key);
    run(&mut pn, p, (total - hold).max(0.0), sr, 256, &mut l, &mut r);
    (l, r)
}

fn mono(l: &[f32], r: &[f32]) -> Vec<f32> {
    l.iter().zip(r).map(|(a, b)| 0.5 * (a + b)).collect()
}

fn peak(l: &[f32], r: &[f32]) -> f32 {
    l.iter().chain(r).fold(0.0f32, |m, x| m.max(x.abs()))
}

fn db(x: f32) -> f32 {
    20.0 * x.max(1e-12).log10()
}

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}

fn hz(key: f32) -> f32 {
    440.0 * ((key - 69.0) / 12.0).exp2()
}

/// In-place radix-2 FFT.
fn fft(re: &mut [f64], im: &mut [f64]) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let ang = -2.0 * std::f64::consts::PI / len as f64;
        let (wr, wi) = (ang.cos(), ang.sin());
        for start in (0..n).step_by(len) {
            let (mut cr, mut ci) = (1.0, 0.0);
            for k in 0..len / 2 {
                let (a, b) = (start + k, start + k + len / 2);
                let (tr, ti) = (re[b] * cr - im[b] * ci, re[b] * ci + im[b] * cr);
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
                (cr, ci) = (cr * wr - ci * wi, cr * wi + ci * wr);
            }
        }
        len <<= 1;
    }
}

/// Power spectrum of `x` under a Hann window, zero-padded to `size`; returns
/// it with the width of a bin in Hz.
fn spectrum(x: &[f32], sr: f32, size: usize) -> (Vec<f64>, f64) {
    let n = x.len().min(size);
    let mut re = vec![0.0; size];
    let mut im = vec![0.0; size];
    for i in 0..n {
        let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / n as f64).cos();
        re[i] = x[i] as f64 * w;
    }
    fft(&mut re, &mut im);
    ((0..size / 2).map(|i| re[i] * re[i] + im[i] * im[i]).collect(), sr as f64 / size as f64)
}

/// Pitch in cents off equal temperament, exactly as `tools/build_piano.py`
/// measures the recordings: up to four partials from `first` on, each the
/// centre of gravity of its peak, brought down to the fundamental and
/// weighted by strength.
fn cents_off(x: &[f32], sr: f32, key: u8, first: u32) -> f32 {
    let f = hz(key as f32) as f64;
    let a = (0.06 * sr) as usize;
    let b = x.len().min((3.0 * sr) as usize);
    let (s, df) = spectrum(&x[a..b], sr, 1 << 19);
    let (mut num, mut den) = (0.0, 0.0);
    for h in first..first + 4 {
        let fh = f * h as f64;
        if (h > first && fh > 5000.0) || fh * 1.04 > sr as f64 / 2.0 {
            break;
        }
        let lo = (fh * 2f64.powf(-60.0 / 1200.0) / df) as usize;
        let hi = (fh * 2f64.powf(60.0 / 1200.0) / df) as usize;
        let k = (lo..hi).max_by(|a, b| s[*a].total_cmp(&s[*b])).unwrap();
        let (ca, cb) = ((k as f64 * 2f64.powf(-25.0 / 1200.0)) as usize, (k as f64 * 2f64.powf(25.0 / 1200.0)) as usize + 1);
        let power: f64 = s[ca..cb].iter().sum();
        let centre = (ca..cb).map(|i| s[i] * i as f64).sum::<f64>() / power * df;
        num += power.sqrt() * centre / h as f64;
        den += power.sqrt();
    }
    (1200.0 * (num / den / f).log2()) as f32
}

/// (spectral centroid in Hz, share of energy above 2 kHz, above 5 kHz) of
/// the first second.
fn colour(x: &[f32], sr: f32) -> (f32, f32, f32) {
    let (s, df) = spectrum(&x[..x.len().min(sr as usize)], sr, 1 << 16);
    let total: f64 = s.iter().sum::<f64>().max(1e-30);
    let centroid = s.iter().enumerate().map(|(i, p)| p * i as f64 * df).sum::<f64>() / total;
    let above = |f: f64| s.iter().skip((f / df) as usize).sum::<f64>() / total;
    (centroid as f32, above(2000.0) as f32, above(5000.0) as f32)
}

/// Seconds from 10 % to 90 % of the loudest point of the first 0.4 s of the
/// envelope (RMS over 8 ms, so the cycles of the note do not count as
/// rises).
fn rise(x: &[f32], sr: f32) -> f32 {
    let w = (0.008 * sr) as usize;
    let mut acc = 0.0f64;
    let env: Vec<f64> = (0..x.len().min((0.4 * sr) as usize))
        .map(|i| {
            acc += (x[i] as f64).powi(2);
            if i >= w {
                acc -= (x[i - w] as f64).powi(2);
            }
            acc.max(0.0).sqrt()
        })
        .collect();
    let top = env.iter().fold(0.0f64, |m, v| m.max(*v));
    let t10 = env.iter().position(|v| *v >= 0.1 * top).unwrap_or(0);
    let t90 = env.iter().position(|v| *v >= 0.9 * top).unwrap_or(0);
    (t90 - t10) as f32 / sr
}

#[test]
fn the_pack_decodes_exactly() {
    let t = Instant::now();
    let fresh = load_bank();
    let took = t.elapsed();
    let (count, seconds) = fresh.size();
    println!("pack: {count} recordings, {seconds:.0} s, decoded in {:.2} s", took.as_secs_f32());
    assert!(fresh.intact(), "a recording did not match its checksum");
    assert!(count >= 80);
}

#[test]
fn the_recordings_are_decoded_once_for_every_piano_in_the_program() {
    // A host with many pianos (a track each, one being auditioned) pays for the pack once.
    let first = load_bank();
    let t = Instant::now();
    let second = load_bank();
    assert!(Arc::ptr_eq(&first, &second), "the pack was decoded again");
    assert!(t.elapsed().as_millis() < 50, "a second piano took {:?} to get its recordings", t.elapsed());
}

#[test]
fn models_need_no_recordings_and_recordings_do() {
    let sr = 48000.0;
    for (name, kind) in TYPES {
        let p = program(kind, &[]);
        let mut pn = Piano::new(sr);
        let (mut l, mut r) = (Vec::new(), Vec::new());
        pn.note_on(60, 0.7);
        run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
        let loud = peak(&l, &r);
        if kind < TINE {
            assert_eq!(loud, 0.0, "{name} sounded without its bank");
        } else {
            assert!(loud > 0.05, "{name} is silent without a bank");
        }
    }
}

#[test]
fn every_key_is_in_tune() {
    let sr = 44100.0;
    let p = program(FELT, &BARE);
    let b = bank();
    let mut worst = (0.0f32, 0);
    let mut line = String::new();
    let mut sum = 0.0;
    for key in 21..=108u8 {
        let (l, r) = note(&p, key, 0.5, 3.0, 3.0, sr);
        let c = cents_off(&mono(&l, &r), sr, key, b.tuning_partial(key));
        line += &format!("{c:+.1} ");
        sum += c.abs();
        if c.abs() > worst.0.abs() {
            worst = (c, key);
        }
    }
    println!("tuning, cents off equal temperament, keys 21..108:\n{line}");
    println!("tuning: mean |error| {:.2} ct, worst {:+.2} ct at key {}", sum / 88.0, worst.0, worst.1);
    assert!(worst.0.abs() <= 6.0, "key {} is {:+.1} cents off", worst.1, worst.0);
}

#[test]
fn felt_is_darker_softer_and_slower_than_the_upright() {
    let sr = 48000.0;
    println!("type       key vel   peak dB  centroid  >2 kHz   >5 kHz  rise 10-90%");
    let mut at_c4 = Vec::new();
    for (name, kind) in [("Soft Felt", FELT), ("Upright", UPRIGHT)] {
        // the tone of the note itself; the mechanics are measured apart
        let p = program(kind, &BARE);
        for key in [36u8, 60, 84] {
            for vel in [0.2, 0.6, 1.0] {
                let (l, r) = note(&p, key, vel, 2.0, 2.0, sr);
                let m = mono(&l, &r);
                let (centroid, hi2, hi5) = colour(&m, sr);
                let t = rise(&m, sr);
                println!(
                    "{name:10} {key:3} {vel:.1}  {:7.1}  {centroid:7.0}  {:6.2}%  {:6.3}%  {:6.1} ms",
                    db(peak(&l, &r)),
                    hi2 * 100.0,
                    hi5 * 100.0,
                    t * 1000.0
                );
                if key == 60 {
                    at_c4.push((centroid, hi2, t, peak(&l, &r)));
                }
            }
        }
    }
    let (felt, upright) = at_c4.split_at(3);
    for i in 0..3 {
        assert!(felt[i].0 < upright[i].0, "felt is not darker (centroid)");
        assert!(felt[i].2 > upright[i].2, "felt does not rise slower");
        assert!(felt[i].1 < 0.05, "felt has {:.1}% of its energy above 2 kHz", felt[i].1 * 100.0);
    }
    // loud playing opens the felt a little
    assert!(felt[2].0 > felt[0].0);
    let range = |x: &[(f32, f32, f32, f32)]| db(x[2].3) - db(x[0].3);
    println!("vel 0.2 -> 1.0 at middle C: felt {:.1} dB, upright {:.1} dB", range(felt), range(upright));
    assert!(range(felt) < 14.0 && range(felt) > 4.0);
    assert!(range(upright) > range(felt) + 6.0);
    // mezzo-forte middle C at about -14 dBFS
    for (name, x) in [("felt", felt), ("upright", upright)] {
        let mf = note(&program(if name == "felt" { FELT } else { UPRIGHT }, &[]), 60, 0.63, 1.0, 1.0, sr);
        println!("{name}: mezzo-forte middle C peaks at {:.1} dBFS (bare {:.1})", db(peak(&mf.0, &mf.1)), db(x[1].3));
        assert!((db(peak(&mf.0, &mf.1)) + 14.0).abs() < 2.5);
    }
}

#[test]
fn neighbouring_keys_match() {
    let sr = 48000.0;
    let b = bank();
    for (name, kind) in [("Soft Felt", FELT), ("Upright", UPRIGHT)] {
        let p = program(kind, &BARE);
        let mut last: Option<(f32, f32)> = None;
        let (mut worst_level, mut worst_colour) = ((0.0f32, 0), (0.0f32, 0));
        let (mut at_seams, mut seams) = (0.0, 0);
        let mut line = String::new();
        for key in 21..=108u8 {
            let (l, r) = note(&p, key, 0.6, 1.0, 1.0, sr);
            let m = mono(&l, &r);
            let level = db(rms(&m[..m.len() / 2]));
            let centroid = colour(&m, sr).0;
            line += &format!("{level:.0}/{centroid:.0} ");
            if let Some((l0, c0)) = last {
                let jump = (level - l0).abs();
                // in semitones of centroid, less the semitone the key moved
                let shift = (12.0 * (centroid / c0).log2()).abs();
                if b.zone_pitch(key) != b.zone_pitch(key - 1) {
                    at_seams += jump;
                    seams += 1;
                }
                if jump > worst_level.0 {
                    worst_level = (jump, key);
                }
                if shift > worst_colour.0 {
                    worst_colour = (shift, key);
                }
            }
            last = Some((level, centroid));
        }
        println!("{name}, level (dB) / centroid (Hz) of the first half second, keys 21..108:\n{line}");
        println!(
            "{name}: between neighbours, level jumps at most {:.1} dB (key {}), mean {:.1} dB at the {seams} zone seams; \
             centroid at most {:.1} semitones (key {})",
            worst_level.0,
            worst_level.1,
            at_seams / seams as f32,
            worst_colour.0,
            worst_colour.1
        );
        assert!(worst_level.0 < 6.0, "{name}: a {:.1} dB step at key {}", worst_level.0, worst_level.1);
    }
}

#[test]
fn release_and_pedal() {
    let sr = 48000.0;
    let p = program(FELT, &BARE);
    let tail = |l: &[f32], r: &[f32], from: f32, to: f32| {
        db(rms(&mono(&l[(from * sr) as usize..(to * sr) as usize], &r[(from * sr) as usize..(to * sr) as usize])))
    };
    // held, released, released under the pedal, pedal then let go
    let (hl, hr) = note(&p, 60, 0.7, 3.0, 3.0, sr);
    let (rl, rr) = note(&p, 60, 0.7, 0.5, 3.0, sr);
    let held = tail(&hl, &hr, 1.5, 2.0);
    let released = tail(&rl, &rr, 1.5, 2.0);
    let mut pn = piano(sr);
    let (mut l, mut r) = (Vec::new(), Vec::new());
    pn.sustain(true);
    pn.note_on(60, 0.7);
    run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
    pn.note_off(60);
    run(&mut pn, &p, 1.5, sr, 256, &mut l, &mut r);
    pn.sustain(false);
    run(&mut pn, &p, 1.5, sr, 256, &mut l, &mut r);
    let pedalled = tail(&l, &r, 1.5, 2.0);
    let after = tail(&l, &r, 3.0, 3.5);
    println!("middle C at 1.5-2 s: held {held:.1} dB, released {released:.1} dB, under the pedal {pedalled:.1} dB, pedal up {after:.1} dB");
    assert!(released < held - 40.0);
    assert!((pedalled - held).abs() < 1.5);
    assert!(after < held - 40.0);

    // the release knob
    let quick = note(&program(FELT, &[BARE[0], BARE[1], BARE[2], BARE[3], ("piano.release", 0.0)]), 60, 0.7, 0.5, 1.5, sr);
    let slow = note(&program(FELT, &[BARE[0], BARE[1], BARE[2], BARE[3], ("piano.release", 1.0)]), 60, 0.7, 0.5, 1.5, sr);
    let (q, s) = (tail(&quick.0, &quick.1, 0.6, 0.8), tail(&slow.0, &slow.1, 0.6, 0.8));
    println!("0.1-0.3 s after key up: release 0 {q:.1} dB, release 1 {s:.1} dB");
    assert!(s > q + 20.0);

    // no dampers at the top: the note rings on after the key
    let (tl, tr) = note(&p, 96, 0.7, 0.2, 1.5, sr);
    let (ul, ur) = note(&p, 96, 0.7, 1.5, 1.5, sr);
    let (top, top_held) = (tail(&tl, &tr, 0.5, 0.7), tail(&ul, &ur, 0.5, 0.7));
    println!("C7 0.3 s after key up: {top:.1} dB (held {top_held:.1} dB)");
    assert!(top > top_held - 6.0);

    // the pedal makes the strings ring: more comes back with it down
    let wet = program(FELT, &[("piano.warble", 0.0), ("piano.age", 0.0), ("piano.mechanics", 0.0)]);
    let ring = |pedal: bool| {
        let mut pn = piano(sr);
        let (mut l, mut r) = (Vec::new(), Vec::new());
        pn.sustain(pedal);
        for k in [48, 55, 64] {
            pn.note_on(k, 0.8);
        }
        run(&mut pn, &wet, 0.3, sr, 256, &mut l, &mut r);
        // stop the notes dead (the pedal too), keep only what the strings hold
        pn.all_off();
        pn.sustain(pedal);
        run(&mut pn, &wet, 1.0, sr, 256, &mut l, &mut r);
        (tail(&l, &r, 0.1, 0.3), tail(&l, &r, 0.5, 1.0))
    };
    let (up, down) = (ring(false), ring(true));
    println!("chord at {:.1} dB; what rings after it is cut: dampers down {:.1} dB, pedal down {:.1} dB", up.0, up.1, down.1);
    assert!(down.1 > up.1 + 15.0);
    assert!(down.1 < down.0 - 12.0, "the resonance is as loud as the notes");

    // mechanics: the noises are there, and can be turned off. With no age
    // and no tape a note renders the same twice, so what differs between
    // mechanics on and off is the noises alone.
    let noises = |amount: f32| {
        let p = program(FELT, &[("piano.warble", 0.0), ("piano.age", 0.0), ("piano.resonance", 0.0), ("piano.mechanics", amount)]);
        let mut pn = piano(sr);
        let (mut l, mut r) = (Vec::new(), Vec::new());
        pn.sustain(true);
        run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
        pn.sustain(false);
        run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
        pn.note_on(72, 0.6);
        run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
        pn.note_off(72);
        run(&mut pn, &p, 2.5, sr, 256, &mut l, &mut r);
        (mono(&l, &r), pn.active())
    };
    let (with, still) = noises(0.4);
    let (without, _) = noises(0.0);
    let diff: Vec<f32> = with.iter().zip(&without).map(|(a, b)| a - b).collect();
    let part = |a: f32, b: f32| db(peak(&diff[(a * sr) as usize..(b * sr) as usize], &[]));
    let (down, up, knock, key_up) = (part(0.0, 0.5), part(0.5, 1.0), part(1.0, 1.5), part(1.5, 2.0));
    println!(
        "mechanics 0.4, peaks: pedal down {down:.1} dBFS, pedal up {up:.1} dBFS, knock of C5 {knock:.1} dBFS, key up {key_up:.1} dBFS \
         (the note itself: {:.1} dBFS)",
        db(peak(&without, &[]))
    );
    assert!(down > -60.0 && up > -60.0 && knock > -60.0 && key_up > -60.0);
    assert!(peak(&without[..(1.0 * sr) as usize], &[]) == 0.0, "the pedal is heard with mechanics at 0");
    assert!(!still, "the piano never came to rest");
}

#[test]
fn the_knock_follows_mechanics() {
    let sr = 48000.0;
    let with = |m: f32| {
        let p = program(FELT, &[("piano.warble", 0.0), ("piano.age", 0.0), ("piano.resonance", 0.0), ("piano.mechanics", m)]);
        let (l, r) = note(&p, 84, 0.5, 0.5, 0.5, sr);
        // what lies under the fundamental of C6 is the knock
        let (s, df) = spectrum(&mono(&l, &r), sr, 1 << 15);
        let low: f64 = s[(60.0 / df) as usize..(600.0 / df) as usize].iter().sum();
        let all: f64 = s.iter().sum();
        10.0 * (low / all).log10()
    };
    let (none, some, all) = (with(0.0), with(0.4), with(1.0));
    println!("C6, energy under 600 Hz against the whole: mechanics 0 {none:.1} dB, 0.4 {some:.1} dB, 1 {all:.1} dB");
    assert!(some > none + 3.0 && all > some + 6.0);
}

#[test]
fn the_models_are_in_tune() {
    let sr = 44100.0;
    for (name, kind) in [("Tine EP", TINE), ("Reed EP", REED), ("Clav", CLAV)] {
        let p = program(kind, &BARE);
        let mut line = String::new();
        for key in [28u8, 40, 52, 60, 72, 84, 96] {
            let (l, r) = note(&p, key, 0.6, 2.0, 2.0, sr);
            let c = cents_off(&mono(&l, &r), sr, key, 1);
            line += &format!("{key}: {c:+.1}  ");
            assert!(peak(&l, &r) > 0.02, "{name} key {key} is silent");
            assert!(c.abs() < 5.0, "{name} key {key} is {c:+.1} cents off");
        }
        println!("{name}, cents off: {line}");
    }
}

/// Share of the energy that lies on no harmonic of `f0` (within 3 %): what a
/// model aliases, plus its inharmonic bell and its noises.
fn off_harmonics(x: &[f32], sr: f32, f0: f32) -> f32 {
    let (s, df) = spectrum(x, sr, 1 << 16);
    let total: f64 = s.iter().sum::<f64>().max(1e-30);
    let off: f64 = s
        .iter()
        .enumerate()
        .filter(|(i, _)| {
            let h = *i as f64 * df / f0 as f64;
            (h - h.round()).abs() > 0.03 * h.max(1.0) || h < 0.5
        })
        .map(|(_, p)| p)
        .sum();
    (off / total) as f32
}

#[test]
fn the_models_have_their_character() {
    let sr = 44100.0;
    println!("type     key vel  centroid/f0  2nd harm  3rd harm  off-harmonic  0.5 s after key up");
    let mut colour_of = Vec::new();
    for (name, kind) in [("Tine EP", TINE), ("Reed EP", REED), ("Clav", CLAV)] {
        let p = program(kind, &[("piano.warble", 0.0), ("piano.age", 0.0), ("piano.mechanics", 0.0)]);
        for key in [36u8, 60, 84, 108] {
            for vel in [0.3, 1.0] {
                let (l, r) = note(&p, key, vel, 1.0, 1.6, sr);
                let m = mono(&l, &r);
                let f0 = hz(key as f32);
                let held = &m[(0.05 * sr) as usize..(0.8 * sr) as usize];
                let (s, df) = spectrum(held, sr, 1 << 16);
                let at = |h: f64| {
                    let k = (h * f0 as f64 / df) as usize;
                    s.get(k.saturating_sub(3)..k + 4).map_or(0.0, |b| b.iter().sum::<f64>())
                };
                let rel = |h: f64| 10.0 * (at(h) / at(1.0)).max(1e-12).log10();
                let centroid = colour(held, sr).0 / f0;
                let off = off_harmonics(held, sr, f0);
                let after = db(rms(&m[(1.5 * sr) as usize..])) - db(rms(&m[(0.5 * sr) as usize..(1.0 * sr) as usize]));
                println!(
                    "{name:8} {key:3} {vel:.1}  {centroid:9.2}  {:7.1}  {:7.1}  {:10.2}%  {after:8.1} dB",
                    rel(2.0),
                    rel(3.0),
                    off * 100.0
                );
                assert!(after < -30.0, "{name} key {key} does not stop");
                // low down this is the bell and the pluck; at the top, where
                // neither is left, it would be aliasing
                assert!(key < 84 || off < 0.05, "{name} key {key} vel {vel}: {:.1}% off the harmonics", off * 100.0);
                if key == 60 {
                    colour_of.push(centroid);
                }
            }
        }
    }
    // harder is brighter, for each
    for pair in colour_of.chunks(2) {
        assert!(pair[1] > pair[0] * 1.1);
    }
}

#[test]
fn levels() {
    let sr = 48000.0;
    let mut bad = Vec::new();
    for (name, kind) in TYPES {
        let p = program(kind, &[]);
        let (l, r) = note(&p, 60, 0.63, 1.0, 1.0, sr);
        let mf = db(peak(&l, &r));
        let mut pn = piano(sr);
        let (mut l, mut r) = (Vec::new(), Vec::new());
        for k in [36, 43, 48, 52, 55, 60, 64, 67, 72, 76] {
            pn.note_on(k, 1.0);
        }
        run(&mut pn, &p, 1.5, sr, 256, &mut l, &mut r);
        let chord = db(peak(&l, &r));
        let (ql, qr) = note(&p, 60, 0.2, 1.0, 1.0, sr);
        let (fl, fr) = note(&p, 60, 1.0, 1.0, 1.0, sr);
        let range = db(peak(&fl, &fr)) - db(peak(&ql, &qr));
        println!("{name:10} mf middle C {mf:6.1} dBFS, ten notes ff {chord:6.1} dBFS, vel 0.2 -> 1.0: {range:.1} dB");
        if (mf + 14.0).abs() > 2.0 || chord > 0.0 {
            bad.push(name);
        }
    }
    assert!(bad.is_empty(), "out of range: {bad:?}");
}

#[test]
fn any_rate_any_block() {
    for sr in [22050.0, 44100.0, 48000.0, 96000.0, 192000.0f32] {
        for block in [1usize, 17, 256] {
            for (name, kind) in TYPES {
                // the long blocks of single samples only need to be long enough
                let seconds = if block == 1 { 0.15 } else { 0.6 } * (48000.0 / sr).min(1.0);
                let p = program(kind, &[("piano.age", 1.0), ("piano.warble", 1.0), ("piano.mechanics", 1.0), ("piano.resonance", 1.0)]);
                let mut pn = piano(sr);
                let (mut l, mut r) = (Vec::new(), Vec::new());
                let mut seed = 12345u32;
                for step in 0..8 {
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    let key = (seed >> 24) as u8 % 128;
                    pn.note_on(key, (seed >> 8 & 255) as f32 / 255.0);
                    if step == 2 {
                        pn.sustain(true);
                    }
                    if step == 5 {
                        pn.sustain(false);
                    }
                    run(&mut pn, &p, seconds / 8.0, sr, block, &mut l, &mut r);
                    if step % 2 == 0 {
                        pn.note_off(key);
                    }
                }
                assert!(l.iter().chain(&r).all(|x| x.is_finite()), "{name} at {sr} Hz, blocks of {block}");
                let top = peak(&l, &r);
                assert!(top <= 1.0 && top > 0.0, "{name} at {sr} Hz, blocks of {block}: peak {top}");
            }
        }
    }
    // a pitch bend out of all reason, and parameters that are not numbers
    let mut p = program(CLAV, &[]);
    p[params::idx("piano.tone")] = f32::NAN;
    let mut pn = piano(48000.0);
    let (mut l, mut r) = (vec![0.0; 256], vec![0.0; 256]);
    for (kind, bend) in [(CLAV, -60.0), (TINE, 60.0), (FELT, f32::INFINITY), (REED, -60.0)] {
        p[params::idx("piano.type")] = kind;
        pn.note_on(21, 1.0);
        pn.note_on(127, 1.0);
        pn.process(&p, &Ctl { bend, ..Ctl::default() }, &mut l, &mut r);
    }
    assert!(l.iter().chain(&r).all(|x| x.is_finite()));
}

#[test]
fn two_hundred_notes_under_the_pedal() {
    let sr = 48000.0;
    for (name, kind) in TYPES {
        let p = program(kind, &[("piano.resonance", 1.0), ("piano.mechanics", 1.0)]);
        let mut pn = piano(sr);
        let (mut l, mut r) = (Vec::new(), Vec::new());
        pn.sustain(true);
        let mut seed = 99u32;
        for _ in 0..200 {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let key = 21 + (seed >> 16) as u8 % 88;
            pn.note_on(key, 0.5 + (seed >> 8 & 255) as f32 / 510.0);
            run(&mut pn, &p, 0.02, sr, 64, &mut l, &mut r);
            pn.note_off(key);
        }
        run(&mut pn, &p, 2.0, sr, 256, &mut l, &mut r);
        let top = peak(&l, &r);
        println!("{name:10} 200 notes under the pedal: peak {:.1} dBFS", db(top));
        assert!(l.iter().chain(&r).all(|x| x.is_finite()));
        assert!(top <= 1.0);
        // and it ends
        pn.sustain(false);
        let mut quiet = false;
        for _ in 0..40 {
            let (mut l, mut r) = (Vec::new(), Vec::new());
            run(&mut pn, &p, 0.5, sr, 256, &mut l, &mut r);
            if !pn.active() {
                quiet = true;
                break;
            }
        }
        assert!(quiet, "{name} never came to rest");
    }
}

#[test]
fn a_struck_key_rings_under_its_next_strike() {
    let sr = 48000.0;
    let p = program(FELT, &BARE);
    let mut pn = piano(sr);
    let (mut l, mut r) = (Vec::new(), Vec::new());
    for _ in 0..40 {
        pn.note_on(60, 0.7);
        run(&mut pn, &p, 0.05, sr, 256, &mut l, &mut r);
    }
    // forty strikes in two seconds are not forty times as loud
    let (one, _) = note(&p, 60, 0.7, 1.0, 1.0, sr);
    let (one, one_r) = (one, note(&p, 60, 0.7, 1.0, 1.0, sr).1);
    println!("single {:.1} dBFS, repeated {:.1} dBFS", db(peak(&one, &one_r)), db(peak(&l, &r)));
    let ratio = db(peak(&l, &r)) - db(peak(&one, &one_r));
    println!("a key repeated 20 times a second peaks {ratio:+.1} dB over a single strike");
    assert!(ratio < 8.0);
}

#[test]
fn what_it_costs() {
    let sr = 48000.0;
    let bare = [("Soft Felt, no resonance", FELT, "piano.resonance"), ("Soft Felt, no age", FELT, "piano.age")];
    let all = TYPES.iter().map(|t| (t.0, t.1, "")).chain(bare);
    for (name, kind, without) in all {
        let p = if without.is_empty() { program(kind, &[]) } else { program(kind, &[(without, 0.0)]) };
        let mut pn = piano(sr);
        let ctl = Ctl::default();
        pn.sustain(true);
        for k in [36, 43, 48, 52, 55, 60, 64, 67, 72, 76] {
            pn.note_on(k, 0.8);
        }
        let (mut l, mut r) = (vec![0.0f32; 256], vec![0.0f32; 256]);
        let blocks = 750; // four seconds
        let t = Instant::now();
        for _ in 0..blocks {
            pn.process(&p, &ctl, &mut l, &mut r);
        }
        let ns = t.elapsed().as_nanos() as f64 / (blocks * 256) as f64;
        println!("{name:24} ten notes, pedal down: {ns:6.0} ns per sample = {:.2} % of one core at 48 kHz", ns * sr as f64 / 1e7);
    }
}

#[test]
fn the_audio_thread_does_not_allocate() {
    let sr = 48000.0;
    let b = bank();
    let spare = b.clone();
    let mut pn = Piano::new(sr);
    let programs: Vec<Vec<f32>> = TYPES
        .iter()
        .map(|t| program(t.1, &[("piano.age", 1.0), ("piano.warble", 1.0), ("piano.mechanics", 1.0), ("piano.resonance", 1.0)]))
        .collect();
    let ctl = Ctl::default();
    let (mut l, mut r) = (vec![0.0f32; 256], vec![0.0f32; 256]);
    let before = ALLOCATIONS.with(|c| c.get());
    let mut old = pn.set_bank(b);
    let mut seed = 7u32;
    for step in 0..600 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let key = (seed >> 24) as u8 % 128;
        match step % 7 {
            0..=2 => pn.note_on(key, (seed >> 8 & 255) as f32 / 255.0),
            3 => pn.note_off(key),
            4 => pn.sustain(step % 14 == 4),
            5 if step % 91 == 5 => pn.all_off(),
            _ => {}
        }
        if step == 300 {
            // a new bank while everything sounds; the old one comes back
            // out and is not freed here
            old = pn.set_bank(spare.clone());
        }
        pn.process(&programs[step / 40 % 5], &ctl, &mut l, &mut r);
        let _ = pn.active();
    }
    let after = ALLOCATIONS.with(|c| c.get());
    assert_eq!(after, before, "allocated or freed on the audio thread");
    assert!(old.is_some());
}
