//! The `.lf` project file, format `lf/1`, as Bifrost's `docs/lf-format.md`
//! defines it: a zip of stored entries holding `manifest.json`,
//! `project.json`, `summary.json`, `preview.wav` and `audio/<id>.wav`.
//!
//! This crate is the container only: it takes and gives bytes (the host owns
//! files), reads the manifest at once and every other entry when asked, and
//! hands the project on as its JSON text without interpreting it. It keeps
//! what it does not know: unknown manifest fields are written back, unknown
//! entries are copied, and an entry nobody changed is written back byte for
//! byte from the file it was read from.

pub mod json;
pub mod zip;

use json::Value;
use std::ops::Range;

pub const MAJOR: u32 = 1;
pub const MINOR: u32 = 0;
/// Ticks to a quarter note in an `lf/1` project.
pub const TICKS: u32 = 48;

pub const MANIFEST: &str = "manifest.json";
pub const PROJECT: &str = "project.json";
pub const SUMMARY: &str = "summary.json";
pub const PREVIEW: &str = "preview.wav";

const KNOWN: [&str; 6] = ["format", "app", "version", "written", "ticks", "features"];

/// Where an entry's bytes are: still in the file read, or new.
#[derive(Debug, Clone)]
enum Data {
    Read(Range<usize>),
    New(Vec<u8>),
}

/// A project file, open.
#[derive(Debug, Clone)]
pub struct Lf {
    /// The bytes it was read from (empty for a new one).
    source: Vec<u8>,
    /// Every entry but the manifest, in the order they will be written.
    entries: Vec<(String, Data)>,
    /// The manifest as read: its unknown fields are written back.
    pub manifest: Value,
    /// Said once when the file came from a newer minor version.
    pub notice: Option<String>,
}

/// Who writes the file, and when (the host has the clock).
pub struct Writer<'a> {
    pub app: &'a str,
    pub version: &'a str,
    /// ISO 8601 in UTC: `2026-11-30T18:04:11.512Z`.
    pub written: &'a str,
}

/// A recording's id as its entry names it: `encodeURIComponent`.
pub fn audio_entry(id: &str) -> String {
    let mut out = String::from("audio/");
    for b in id.bytes() {
        let keep = b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b);
        if keep {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out.push_str(".wav");
    out
}

/// The recording an entry holds, if it is one: `decodeURIComponent` of its name.
pub fn recording_of(name: &str) -> Option<String> {
    let inner = name.strip_prefix("audio/")?.strip_suffix(".wav")?;
    let b = inner.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn version_of(format: &str) -> Option<(u32, u32)> {
    let rest = format.trim().strip_prefix("lf/")?;
    let (major, minor) = match rest.split_once('.') {
        Some((a, b)) => (a, b),
        None => (rest, "0"),
    };
    Some((major.parse().ok()?, minor.parse().ok()?))
}

impl Lf {
    /// A new, empty project file: no entries yet.
    pub fn new() -> Lf {
        Lf { source: Vec::new(), entries: Vec::new(), manifest: Value::obj(), notice: None }
    }

    /// Open a file. A newer major version is refused with a sentence that
    /// says what to do; a newer minor opens with a notice.
    pub fn read(bytes: Vec<u8>) -> Result<Lf, String> {
        let list = zip::entries(&bytes).map_err(|e| format!("it is not a project file: {e}"))?;
        let manifest = list.iter().find(|e| e.name == MANIFEST).ok_or("it is a zip but not a project file: it has no manifest")?;
        let text = std::str::from_utf8(zip::read(&bytes, manifest).map_err(|e| format!("it is damaged: {e}"))?)
            .map_err(|_| "it is damaged: its manifest is not text".to_string())?;
        let manifest = json::parse(text).map_err(|_| "it is damaged: its manifest is not JSON".to_string())?;
        let format = manifest.get("format").and_then(Value::as_str).unwrap_or("");
        let (major, minor) = version_of(format).ok_or_else(|| format!("it is not a project file: its format is {format:?}, not lf"))?;
        let app = manifest.get("app").and_then(Value::as_str).unwrap_or("an app");
        let by = match manifest.get("version").and_then(Value::as_str) {
            Some(v) => format!("{app} {v}"),
            None => app.to_string(),
        };
        if major > MAJOR {
            return Err(format!("it was saved by {by} in a newer format ({format}) than this version reads (lf/{MAJOR}) → update Bifrost Pocket to open it"));
        }
        let notice = (major == MAJOR && minor > MINOR)
            .then(|| format!("it was saved by {by} in a newer format ({format}): what this version does not know of it is kept, and saved back with it"));
        if !list.iter().any(|e| e.name == PROJECT) {
            return Err("it is damaged: it holds no project".into());
        }
        // checked once here, so that reading an entry later cannot fail
        for e in &list {
            zip::read(&bytes, e).map_err(|err| format!("it is damaged: {err}"))?;
        }
        let entries = list.into_iter().filter(|e| e.name != MANIFEST).map(|e| (e.name, Data::Read(e.data))).collect();
        Ok(Lf { source: bytes, entries, manifest, notice })
    }

    /// Every entry's name but the manifest's, in order.
    pub fn names(&self) -> impl Iterator<Item = &str> {
        self.entries.iter().map(|(n, _)| n.as_str())
    }

    /// An entry's bytes.
    pub fn entry(&self, name: &str) -> Option<&[u8]> {
        self.entries.iter().find(|(n, _)| n == name).map(|(_, d)| match d {
            Data::Read(r) => &self.source[r.clone()],
            Data::New(v) => v.as_slice(),
        })
    }

    /// Put an entry, replacing one of the same name where it was.
    pub fn set_entry(&mut self, name: &str, data: Vec<u8>) {
        match self.entries.iter_mut().find(|(n, _)| n == name) {
            Some((_, d)) => *d = Data::New(data),
            None => self.entries.push((name.to_string(), Data::New(data))),
        }
    }

    pub fn remove_entry(&mut self, name: &str) {
        self.entries.retain(|(n, _)| n != name);
    }

    /// The project as its JSON text.
    pub fn project(&self) -> Option<&str> {
        self.entry(PROJECT).and_then(|b| std::str::from_utf8(b).ok())
    }

    pub fn set_project(&mut self, json: String) {
        self.set_entry(PROJECT, json.into_bytes());
    }

    /// A recording's audio (a WAV file's bytes).
    pub fn audio(&self, id: &str) -> Option<&[u8]> {
        self.entry(&audio_entry(id))
    }

    pub fn set_audio(&mut self, id: &str, wav: Vec<u8>) {
        self.set_entry(&audio_entry(id), wav);
    }

    /// The recordings that have audio in the file.
    pub fn recordings(&self) -> Vec<String> {
        self.names().filter_map(recording_of).collect()
    }

    /// The file's bytes. The manifest is written anew (`format`, `app`,
    /// `version`, `written`, `ticks`, `features`, then the fields it had that
    /// this version does not know); every other entry is written as it is,
    /// the manifest first and the project second.
    pub fn write(&self, by: &Writer, ticks: u32, features: &[&str]) -> Vec<u8> {
        let mut manifest = Value::obj()
            .with("format", format!("lf/{MAJOR}.{MINOR}"))
            .with("app", by.app)
            .with("version", by.version)
            .with("written", by.written)
            .with("ticks", ticks)
            .with("features", Value::Arr(features.iter().map(|f| Value::from(*f)).collect()));
        if let Some(fields) = self.manifest.as_obj() {
            for (k, v) in fields {
                if !KNOWN.contains(&k.as_str()) {
                    manifest.set(k, v.clone());
                }
            }
        }
        let manifest = manifest.to_pretty();
        let mut files: Vec<(&str, &[u8])> = vec![(MANIFEST, manifest.as_bytes())];
        let mut rest: Vec<(&str, &[u8])> = self.entries.iter().map(|(n, _)| (n.as_str(), self.entry(n).unwrap_or(&[]))).collect();
        // the project right after the manifest, the rest in the order they came
        rest.sort_by_key(|(n, _)| *n != PROJECT);
        files.extend(rest);
        zip::write(&files, dos_of(by.written))
    }
}

impl Default for Lf {
    fn default() -> Self {
        Lf::new()
    }
}

/// The zip time of an ISO date, or 1980-01-01 when it is not one.
fn dos_of(iso: &str) -> (u16, u16) {
    let n = |r: Range<usize>| iso.get(r).and_then(|s| s.parse::<u32>().ok());
    match (n(0..4), n(5..7), n(8..10), n(11..13), n(14..16), n(17..19)) {
        (Some(y), Some(mo), Some(d), Some(h), Some(mi), Some(s)) => zip::dos_time(y, mo, d, h, mi, s),
        _ => zip::dos_time(1980, 1, 1, 0, 0, 0),
    }
}

/// Whether bytes look like a project file (a zip) rather than an old JSON one.
pub fn is_lf(head: &[u8]) -> bool {
    head.len() >= 2 && head[0] == b'P' && head[1] == b'K'
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_encoded_as_javascript_does() {
        assert_eq!(audio_entry("r12ab"), "audio/r12ab.wav");
        assert_eq!(audio_entry("a b/ü"), "audio/a%20b%2F%C3%BC.wav");
        assert_eq!(recording_of("audio/a%20b%2F%C3%BC.wav").as_deref(), Some("a b/ü"));
        assert_eq!(recording_of("preview.wav"), None);
    }

    #[test]
    fn the_crc_is_zips() {
        assert_eq!(zip::crc32(b"123456789"), 0xCBF4_3926);
    }

    #[test]
    fn versions_are_read() {
        assert_eq!(version_of("lf/1"), Some((1, 0)));
        assert_eq!(version_of("lf/1.4"), Some((1, 4)));
        assert_eq!(version_of("odin"), None);
    }
}
