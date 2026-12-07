//! The demos as project files: each `ui/public/demos/<name>.mjolnir` (the
//! 0.4.0 set, kept to test the old reader) converted to `<name>.lf`, the file
//! the app opens. Run after changing a demo or the mapping:
//! `cargo run -p mjolnir-engine --example demos`.

use mjolnir_engine::lf;

fn main() {
    let dir = format!("{}/../../ui/public/demos", env!("CARGO_MANIFEST_DIR"));
    for name in ["shadow-walk", "fog", "signal"] {
        let old = std::fs::read(format!("{dir}/{name}.mjolnir")).expect("the demo");
        let mut opened = lf::open(old).expect("an old set");
        lf::assign_ids(&mut opened.project, &opened.kept);
        // a fixed time, so the files change only when the song does
        let bytes = lf::write(&opened.project, &opened.samples, &mut opened.kept, "2026-12-07T00:00:00.000Z");
        std::fs::write(format!("{dir}/{name}.lf"), &bytes).expect("written");
        println!("{name}.lf: {} bytes", bytes.len());
    }
}
