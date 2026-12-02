//! Playing the instrument with no sound card: for tests, for bouncing a
//! WAV, and for an agent, which has no ears and needs numbers instead.

use std::sync::Arc;

use crate::engine::Engine;
use crate::json::Value;
use crate::service::Service;
use crate::shared::{Event, EventKind, Shared};

/// One note of a passage to render: when, how long, which key, how hard.
#[derive(Debug, Clone, Copy)]
pub struct Note {
    pub start: f32,
    pub length: f32,
    pub note: u8,
    pub vel: f32,
}

/// Render `seconds` of the program `shared` holds, playing `notes`.
/// `pedal` holds the sustain pedal throughout.
pub fn render(shared: &Arc<Shared>, notes: &[Note], seconds: f32, sr: f32, pedal: bool) -> (Vec<f32>, Vec<f32>) {
    let mut engine = Engine::new(sr, shared.clone());
    let mut service = Service::new(shared.clone());
    service.tick();
    let total = (seconds.clamp(0.0, 600.0) * sr) as usize;
    let mut events: Vec<(usize, EventKind)> = Vec::new();
    if pedal {
        events.push((0, EventKind::Sustain(true)));
    }
    for n in notes {
        let on = (n.start.max(0.0) * sr) as usize;
        let off = ((n.start.max(0.0) + n.length.max(0.01)) * sr) as usize;
        events.push((on, EventKind::NoteOn { note: n.note, vel: n.vel.clamp(0.01, 1.0) }));
        events.push((off, EventKind::NoteOff { note: n.note }));
    }
    // releases before attacks at the same instant, so a repeated key retriggers
    events.sort_by_key(|e| (e.0, matches!(e.1, EventKind::NoteOn { .. })));
    let (mut l, mut r) = (vec![0.0f32; total], vec![0.0f32; total]);
    let block = 512;
    let mut next = 0;
    let mut batch: Vec<Event> = Vec::new();
    let mut pos = 0;
    while pos < total {
        let end = (pos + block).min(total);
        batch.clear();
        while next < events.len() && events[next].0 < end {
            batch.push(Event { offset: events[next].0.saturating_sub(pos) as u32, kind: events[next].1 });
            next += 1;
        }
        engine.process(&batch, &mut l[pos..end], &mut r[pos..end]);
        // a note may have switched a section on: give it what it needs
        service.tick();
        pos = end;
    }
    (l, r)
}

/// What can be said about a bounce without hearing it.
pub fn analyze(l: &[f32], r: &[f32], sr: f32) -> Value {
    let n = l.len().min(r.len());
    let mut peak = 0.0f32;
    let mut sum = 0.0f64;
    let mut side = 0.0f64;
    let mut bad = false;
    for i in 0..n {
        bad |= !(l[i].is_finite() && r[i].is_finite());
        peak = peak.max(l[i].abs()).max(r[i].abs());
        sum += (l[i] as f64).powi(2) + (r[i] as f64).powi(2);
        side += ((l[i] - r[i]) as f64 * 0.5).powi(2);
    }
    let rms = (sum / (2 * n.max(1)) as f64).sqrt() as f32;
    let db = |x: f32| if x > 1e-9 { (20.0 * x.log10() * 10.0).round() / 10.0 } else { -180.0 };
    // energy in eight octave bands from 60 Hz up, by a bank of two-pole band-passes
    let centers = [60.0f32, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0];
    let mut bands = Vec::new();
    let (mut weighted, mut total) = (0.0f64, 0.0f64);
    for &fc in &centers {
        if fc > sr * 0.45 {
            break;
        }
        let g = (std::f32::consts::PI * fc / sr).tan();
        let k = 1.0 / 1.4;
        let (mut ic1, mut ic2, mut e) = (0.0f32, 0.0f32, 0.0f64);
        let a1 = 1.0 / (1.0 + g * (g + k));
        for i in 0..n {
            let x = 0.5 * (l[i] + r[i]);
            let v3 = x - ic2;
            let v1 = a1 * ic1 + g * a1 * v3;
            let v2 = ic2 + g * a1 * ic1 + g * g * a1 * v3;
            ic1 = 2.0 * v1 - ic1;
            ic2 = 2.0 * v2 - ic2;
            e += (v1 * k) as f64 * (v1 * k) as f64;
        }
        let e = e / n.max(1) as f64;
        weighted += e * fc as f64;
        total += e;
        bands.push(Value::obj().with("hz", fc).with("db", db(e.sqrt() as f32)));
    }
    let mid = (sum / (2 * n.max(1)) as f64).max(1e-18);
    Value::obj()
        .with("seconds", (n as f32 / sr * 100.0).round() / 100.0)
        .with("peak_db", db(peak))
        .with("rms_db", db(rms))
        .with("clipping", peak > 1.0)
        .with("silent", peak < 1e-4)
        .with("broken", bad)
        .with("brightness_hz", if total > 0.0 { (weighted / total).round() } else { 0.0 })
        .with("stereo_width", ((side / n.max(1) as f64 / mid).sqrt() * 100.0).round() / 100.0)
        .with("bands", bands)
}

/// A 16-bit stereo WAV file.
pub fn wav(l: &[f32], r: &[f32], sr: u32) -> Vec<u8> {
    let n = l.len().min(r.len());
    let mut out = Vec::with_capacity(44 + n * 4);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&((36 + n * 4) as u32).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&sr.to_le_bytes());
    out.extend_from_slice(&(sr * 4).to_le_bytes());
    out.extend_from_slice(&4u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&((n * 4) as u32).to_le_bytes());
    for i in 0..n {
        for s in [l[i], r[i]] {
            out.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
        }
    }
    out
}
