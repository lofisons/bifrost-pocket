//! The three demos render the same, sample for sample, as they did when this
//! test was written (before the sound makers moved to their own crate). A
//! change that means to change the sound updates the hashes and says why.
//!
//! Changed for ticket 13: the shared echo is the vendored tape echo and the
//! master's tape, warmth and vinyl the vendored lo-fi unit; `effects.rs`
//! holds them within half a decibel of how they sounded before.

mod common;
use common::render_demo;

const DEMOS: [(&str, u64); 3] = [("shadow-walk", 0xc88c3e0d9d91d318), ("fog", 0x43b24baf2122a553), ("signal", 0xc1a479af47d4ed26)];

fn hash(samples: &[f32]) -> u64 {
    // FNV-1a over the bits of every sample
    let mut h: u64 = 0xcbf29ce484222325;
    for s in samples {
        for b in s.to_bits().to_le_bytes() {
            h ^= b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    }
    h
}

#[test]
fn the_demos_render_as_before() {
    let mut wrong = vec![];
    for (name, want) in DEMOS {
        let got = hash(&render_demo(name));
        println!("{name}: {got:#x}");
        if got != want {
            wrong.push(format!("{name}: {got:#x}"));
        }
    }
    assert!(wrong.is_empty(), "renders changed: {wrong:?}");
}
