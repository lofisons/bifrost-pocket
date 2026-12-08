//! Read a project file and write it back as Bifrost Pocket would: `rewrite in.lf out.lf`.
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let lf = pocket_lf::Lf::read(std::fs::read(&a[1]).expect("in")).expect("a project file");
    let by = pocket_lf::Writer { app: "Bifrost Pocket", version: env!("CARGO_PKG_VERSION"), written: "2026-12-02T10:00:00.000Z" };
    std::fs::write(&a[2], lf.write(&by, pocket_lf::TICKS, &[])).expect("out");
}
