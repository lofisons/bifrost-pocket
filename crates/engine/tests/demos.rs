//! The three demos render the same, sample for sample, as they did when this
//! test was written (before the sound makers moved to their own crate). A
//! change that means to change the sound updates the hashes and says why.

use base64::Engine as _;
use mjolnir_engine::controller::ProjectFile;
use mjolnir_engine::export::render;
use mjolnir_engine::sampling::from_wav_bytes;
use std::collections::HashMap;
use std::sync::Arc;

const DEMOS: [(&str, u64); 3] = [("shadow-walk", 0x5b4688a978e61144), ("fog", 0x9fcdf4deca08615b), ("signal", 0xbb8a35c9ca74a0f9)];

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

pub fn render_demo(name: &str) -> Vec<f32> {
    let path = format!("{}/../../ui/public/demos/{name}.mjolnir", env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(&path).expect("the demo");
    let file: ProjectFile = serde_json::from_str(&text).expect("a project");
    let mut samples = HashMap::new();
    for (id, data) in file.samples {
        let bytes = base64::engine::general_purpose::STANDARD.decode(data).unwrap();
        samples.insert(id, Arc::new(from_wav_bytes(&bytes).unwrap()));
    }
    let mut project = file.project;
    project.normalize();
    render(&project, &samples, 22050, None, 0.5)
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
