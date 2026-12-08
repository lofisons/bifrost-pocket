//! The container against files written by Bifrost's own code
//! (`tests/fixtures/lf/`, made by `make.mjs` there).

use pocket_lf::{json, zip, Lf, Writer};
use std::path::PathBuf;

fn fixtures() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/lf")
}

fn all() -> Vec<(String, Vec<u8>)> {
    let mut out: Vec<_> = std::fs::read_dir(fixtures())
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "lf"))
        .map(|p| (p.file_name().unwrap().to_string_lossy().into_owned(), std::fs::read(&p).unwrap()))
        .collect();
    out.sort();
    assert!(out.len() >= 5, "the fixtures are there");
    out
}

const ME: Writer = Writer { app: "Bifrost Pocket", version: "0.5.0", written: "2026-12-02T10:00:00.000Z" };

fn entries(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    zip::entries(bytes).unwrap().into_iter().map(|e| (e.name.clone(), zip::read(bytes, &e).unwrap().to_vec())).collect()
}

#[test]
fn every_fixture_is_read_and_written_back_entry_for_entry() {
    for (name, bytes) in all() {
        let lf = Lf::read(bytes.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(lf.notice.is_none(), "{name}");
        let features: Vec<String> = lf.manifest.get("features").and_then(json::Value::as_arr).unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect();
        let f: Vec<&str> = features.iter().map(String::as_str).collect();
        let out = lf.write(&ME, 48, &f);
        let (a, b) = (entries(&bytes), entries(&out));
        assert_eq!(a.iter().map(|e| &e.0).collect::<Vec<_>>(), b.iter().map(|e| &e.0).collect::<Vec<_>>(), "{name}: the same entries in the same order");
        for ((n, x), (_, y)) in a.iter().zip(&b) {
            if n == "manifest.json" {
                // everything but who wrote it and when
                let (mx, my) = (json::parse(std::str::from_utf8(x).unwrap()).unwrap(), json::parse(std::str::from_utf8(y).unwrap()).unwrap());
                for (k, v) in mx.as_obj().unwrap() {
                    if !["app", "version", "written"].contains(&k.as_str()) {
                        assert_eq!(my.get(k), Some(v), "{name}: manifest {k}");
                    }
                }
                assert_eq!(my.get("app").and_then(json::Value::as_str), Some("Bifrost Pocket"));
            } else {
                assert!(x == y, "{name}: {n} byte for byte");
            }
        }
    }
}

#[test]
fn unknown_manifest_fields_and_entries_survive() {
    let bytes = std::fs::read(fixtures().join("unknown.lf")).unwrap();
    let lf = Lf::read(bytes).unwrap();
    let out = Lf::read(lf.write(&ME, 48, &[])).unwrap();
    assert_eq!(out.manifest.get("mood").and_then(json::Value::as_str), Some("late"));
    assert_eq!(out.manifest.get("made").and_then(|m| m.get("by")).and_then(json::Value::as_str), Some("hand"));
    assert_eq!(out.entry("extra/thing.json"), Some(&b"{\"kept\": true}"[..]));
}

#[test]
fn recordings_are_found_by_their_ids() {
    let lf = Lf::read(std::fs::read(fixtures().join("recordings.lf")).unwrap()).unwrap();
    let mut ids = lf.recordings();
    ids.sort();
    assert_eq!(ids, ["r12ab", "vox 2/ü"]);
    assert_eq!(&lf.audio("r12ab").unwrap()[..4], b"RIFF");
}

fn with_format(format: &str) -> Vec<u8> {
    let lf = Lf::read(std::fs::read(fixtures().join("example.lf")).unwrap()).unwrap();
    let bytes = lf.write(&ME, 48, &[]);
    let mut files = entries(&bytes);
    let m = String::from_utf8(files[0].1.clone()).unwrap().replace("\"lf/1.0\"", &format!("\"{format}\""));
    files[0].1 = m.into_bytes();
    let refs: Vec<(&str, &[u8])> = files.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    zip::write(&refs, zip::dos_time(2026, 12, 2, 10, 0, 0))
}

#[test]
fn a_newer_minor_opens_with_a_notice_and_a_newer_major_is_refused() {
    let lf = Lf::read(with_format("lf/1.4")).unwrap();
    assert!(lf.notice.as_deref().unwrap().contains("lf/1.4"));
    let e = Lf::read(with_format("lf/2.0")).unwrap_err();
    assert!(e.contains("newer format (lf/2.0)") && e.contains("update"), "{e}");
}

#[test]
fn damage_is_named() {
    let mut bytes = std::fs::read(fixtures().join("example.lf")).unwrap();
    // a byte of the project changed under its checksum
    let at = bytes.windows(9).position(|w| w == b"\"tracks\":").unwrap();
    bytes[at + 1] = b'T';
    assert!(Lf::read(bytes).unwrap_err().contains("damaged"));
    assert!(Lf::read(b"not a zip at all, but long enough to look".to_vec()).unwrap_err().contains("not a project file"));
}

#[test]
fn a_file_written_here_opens_with_a_standard_unzip() {
    let mut lf = Lf::new();
    lf.set_project("{\"tracks\": []}".into());
    lf.set_audio("a b", b"RIFF....".to_vec());
    let bytes = lf.write(&ME, 48, &["recordings"]);
    let dir = std::env::temp_dir().join(format!("pocket-lf-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("t.lf");
    std::fs::write(&file, &bytes).unwrap();
    match std::process::Command::new("unzip").arg("-t").arg(&file).output() {
        Ok(o) => assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stdout)),
        Err(_) => eprintln!("no unzip here: skipped"),
    }
    let _ = std::fs::remove_dir_all(&dir);
}
