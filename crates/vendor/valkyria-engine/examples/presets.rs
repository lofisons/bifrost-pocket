//! Every factory program by numbers: what it peaks at, how loud it is on
//! average and how bright, for a chord held two seconds.
//!
//!   cargo run --release -p valkyria-engine --example presets [wav-folder]
//!
//! With a folder, each program is also written there as a WAV to listen to.

use valkyria_engine::render::{analyze, render, wav, Note};
use valkyria_engine::{preset, Shared};

fn main() {
    let folder = std::env::args().nth(1);
    if let Some(f) = &folder {
        std::fs::create_dir_all(f).expect("the folder");
    }
    println!("{:<8} {:<20} {:>7} {:>7} {:>8} {:>6}  {:>7}", "category", "program", "peak", "rms", "bright", "width", "tail");
    for p in preset::factory() {
        let s = Shared::new();
        preset::load(&s, &p.name).unwrap();
        // basses are played low and alone; everything else as a chord
        let keys: &[u8] = if p.category == "Bass" { &[36] } else { &[48, 60, 64, 67] };
        let notes: Vec<Note> = keys.iter().map(|n| Note { start: 0.0, length: 2.0, note: *n, vel: 0.8 }).collect();
        let (l, r) = render(&s, &notes, 6.0, 48000.0, false);
        let a = analyze(&l[..144000], &r[..144000], 48000.0);
        let tail = analyze(&l[240000..], &r[240000..], 48000.0);
        let f = |v: &valkyria_engine::json::Value, k: &str| v.get(k).and_then(|x| x.as_f64()).unwrap_or(0.0);
        println!(
            "{:<8} {:<20} {:>7.1} {:>7.1} {:>8.0} {:>6.2}  {:>7.1}",
            p.category, p.name, f(&a, "peak_db"), f(&a, "rms_db"), f(&a, "brightness_hz"), f(&a, "stereo_width"), f(&tail, "rms_db")
        );
        if let Some(folder) = &folder {
            let name = format!("{folder}/{} - {}.wav", p.category, p.name);
            std::fs::write(&name, wav(&l, &r, 48000)).expect("the file");
        }
    }
}
