//! What the helper and the audio path cost: ten tracks of three minutes.
//!
//!   cargo run --release -p freya-engine --example bench

use std::sync::Arc;
use std::time::Instant;

use freya_engine::analysis::analyze_audio;
use freya_engine::auto::auto_mix;
use freya_engine::mixer::{render, What};
use freya_engine::model::{Audio, Genre, Role, Session, Track};

fn main() {
    let sr = 48000.0;
    let seconds = 180;
    let roles = [Role::Kick, Role::Snare, Role::Hats, Role::Bass, Role::Guitar, Role::Guitar, Role::Keys, Role::Synth, Role::Vocal, Role::Backing];
    let mut session = Session { genre: Genre::Pop, ..Session::default() };
    let mut audio = Vec::new();
    let mut seed = 1u32;
    for (i, role) in roles.iter().enumerate() {
        let mut lp = 0.0f32;
        let data: Vec<f32> = (0..(sr as usize * seconds) * 2).map(|n| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            lp += ((seed as f32 / u32::MAX as f32 - 0.5) - lp) * (0.02 + 0.09 * i as f32);
            lp * if (n / 20000) % 3 == 0 { 0.2 } else { 0.6 }
        }).collect();
        session.tracks.push(Track::named(&format!("{}", role.id()), *role));
        audio.push(Arc::new(Audio::new(data, 2)));
    }
    let song = seconds as f64;
    let t = Instant::now();
    let stats: Vec<_> = audio.iter().map(|a| analyze_audio(a, sr)).collect();
    println!("measure 10 files      {:6.2} s", t.elapsed().as_secs_f64());
    let t = Instant::now();
    let report = auto_mix(&mut session, &audio, &stats, sr);
    println!("the helper            {:6.2} s   → {} LUFS", t.elapsed().as_secs_f64(), report.mix.lufs);
    let t = Instant::now();
    let out = render(&session, &audio, sr, What::Mix);
    let took = t.elapsed().as_secs_f64();
    println!("bounce {:.0} s of song  {:6.2} s   {:.0}× real time, {:.1}% of one core live", song, took, song / took, 100.0 * took / song);
    assert!(!out.is_empty());
}
