//! The budget's load, natively: how much of one audio callback's time a kit and
//! eight instrument tracks take on this machine.
use std::time::Instant;

fn main() {
    for tracks in [1usize, 8] {
        let mut load = mjolnir_bench::Load::new(tracks, mjolnir_bench::SR);
        for _ in 0..200 {
            load.block();
        }
        let blocks = 3000;
        let t = Instant::now();
        for _ in 0..blocks {
            load.block();
        }
        let per_block = t.elapsed().as_secs_f64() / blocks as f64;
        let budget = mjolnir_bench::BLOCK as f64 / mjolnir_bench::SR as f64;
        println!("kit + {tracks} instrument track(s): {:.1} µs a block of {} = {:.1} % of the callback's time", per_block * 1e6, mjolnir_bench::BLOCK, per_block / budget * 100.0);
    }
}
