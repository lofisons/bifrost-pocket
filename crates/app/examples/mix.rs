//! How long *mix it* takes on a set, and where it lands: on the pieces it
//! measured, and on the whole song (as mixed, and as compare plays it).
//! `cargo run --release -p mjolnir-app --example mix -- ui/public/demos/fog.mjolnir`
use std::time::Instant;

use mjolnir_app::mix::Mixing;
use mjolnir_engine::controller::Controller;
use mjolnir_engine::engine::Engine;
use mjolnir_engine::export::Bounce;
use mjolnir_engine::loudness::LiveLoudness;

fn main() {
    let sr = 44_100;
    for path in std::env::args().skip(1) {
        let json = std::fs::read_to_string(&path).expect("a set file");
        let (_engine, endpoints) = Engine::new(sr as f32);
        let mut c = Controller::new(endpoints, sr as f32);
        c.open_json(&json).expect("a valid set");
        let genre = mjolnir_app::measure::genre_of(&c.project);
        let t = Instant::now();
        let mut m = Mixing::new(&c.project, c.samples(), sr, genre).expect("something to mix");
        let mut marks = Vec::new();
        let mut last = t.elapsed().as_secs_f32();
        let mut was = 0.0;
        loop {
            let done = m.step(0.5);
            let now = t.elapsed().as_secs_f32();
            // the bounces go a step at a time; a step that took much longer than
            // its neighbours is a reckoning between them
            if now - last > 0.2 {
                marks.push(format!("{:.0}%→{:.0}%: {:.2} s", was * 100.0, done * 100.0, now - last));
            }
            last = now;
            was = done;
            if done >= 1.0 {
                break;
            }
        }
        let took = t.elapsed().as_secs_f32();
        let plan = m.plan().unwrap();
        // what it measured on its pieces, against the whole song as it is heard
        let mut mixed = c.project.clone();
        mjolnir_app::mix::apply(&mut mixed, plan);
        let whole = |compare: bool| {
            let mut b = Bounce::new(&mixed, c.samples(), sr, None, 0.5, None);
            b.compare(compare, plan.bypass_gain_db);
            while !b.step(1 << 20) {}
            let mut l = LiveLoudness::new(sr as f32);
            for f in b.out.chunks_exact(2) {
                l.push(f[0], f[1]);
            }
            (l.integrated(), l.true_peak_db())
        };
        let (song, peak) = whole(false);
        let (held, held_peak) = whole(true);
        println!(
            "{:22} {:.2} s; on its pieces {} LUFS (aiming {}), peak {}; the whole song {song:.2} LUFS, peak {peak:.2}; compared at {:+.1} dB {held:.2} LUFS, peak {held_peak:.2}; slow steps: {}",
            path.rsplit('/').next().unwrap(),
            took,
            plan.lufs,
            plan.target_lufs,
            plan.true_peak,
            plan.bypass_gain_db,
            marks.join(", ")
        );
    }
}
