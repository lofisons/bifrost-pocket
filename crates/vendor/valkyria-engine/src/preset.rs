//! The programs that ship with the instrument. They are one JSON file, the
//! same shape a saved program has, read the first time they are asked for.

use std::sync::OnceLock;

use crate::json::{self, Value};
use crate::shared::Shared;

pub struct Preset {
    pub name: String,
    pub category: String,
    /// What the program is for, in a line.
    pub about: String,
    program: Value,
}

const FACTORY: &str = include_str!("../presets/factory.json");

pub fn factory() -> &'static [Preset] {
    static ALL: OnceLock<Vec<Preset>> = OnceLock::new();
    ALL.get_or_init(|| {
        let text = |v: &Value, k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        json::parse(FACTORY)
            .ok()
            .and_then(|v| v.as_arr().map(|a| a.to_vec()))
            .unwrap_or_default()
            .into_iter()
            .map(|p| Preset { name: text(&p, "name"), category: text(&p, "category"), about: text(&p, "about"), program: p })
            .collect()
    })
}

/// Load a factory program by name (any case).
pub fn load(shared: &Shared, name: &str) -> Result<&'static Preset, String> {
    let p = factory()
        .iter()
        .find(|p| p.name.eq_ignore_ascii_case(name.trim()))
        .ok_or_else(|| format!("no program called \"{name}\""))?;
    shared.load_state(&p.program)?;
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::render::{analyze, render, Note};

    #[test]
    fn every_factory_program_loads_and_sounds() {
        assert!(!factory().is_empty(), "factory.json did not parse");
        let mut names = std::collections::HashSet::new();
        for p in factory() {
            assert!(!p.name.is_empty() && !p.category.is_empty(), "a program has no name or category");
            assert!(names.insert(p.name.to_lowercase()), "two programs are called {}", p.name);
            let s = Shared::new();
            let skipped = s.load_state(&p.program).unwrap();
            assert!(skipped.is_empty(), "{}: {skipped:?}", p.name);
            let notes: Vec<Note> =
                [48u8, 60, 64, 67].iter().map(|n| Note { start: 0.0, length: 1.0, note: *n, vel: 0.8 }).collect();
            let (l, r) = render(&s, &notes, 1.5, 48000.0, false);
            let a = analyze(&l, &r, 48000.0);
            assert_eq!(a.get("broken").and_then(|b| b.as_bool()), Some(false), "{}", p.name);
            let peak = a.get("peak_db").and_then(|b| b.as_f64()).unwrap();
            assert!(peak > -40.0, "{} is too quiet: {peak} dB", p.name);
            assert!(peak < -0.5, "{} hits the ceiling: {peak} dB", p.name);
        }
    }
}
