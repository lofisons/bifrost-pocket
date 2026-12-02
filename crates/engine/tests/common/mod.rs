//! What the engine's tests share: the three demos, rendered.

use base64::Engine as _;
use mjolnir_engine::controller::ProjectFile;
use mjolnir_engine::export::render;
use mjolnir_engine::model::Project;
use mjolnir_engine::sampling::from_wav_bytes;
use std::collections::HashMap;
use std::sync::Arc;

pub fn demo(name: &str) -> (Project, HashMap<mjolnir_engine::model::SampleId, Arc<mjolnir_engine::instruments::SampleData>>) {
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
    (project, samples)
}

#[allow(dead_code)]
pub fn render_demo(name: &str) -> Vec<f32> {
    let (project, samples) = demo(name);
    render(&project, &samples, 22050, None, 0.5)
}
