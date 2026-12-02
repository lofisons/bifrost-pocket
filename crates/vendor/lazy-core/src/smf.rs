//! Standard MIDI Files: a type-1 writer and a small reader (notes, tempo).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Event {
    NoteOn {
        channel: u8,
        key: u8,
        velocity: u8,
    },
    NoteOff {
        channel: u8,
        key: u8,
    },
    /// Microseconds per quarter note.
    Tempo(u32),
    /// Numerator, denominator (a power of two).
    TimeSignature(u8, u8),
}

#[derive(Debug, Clone, Default)]
pub struct Track {
    pub name: String,
    /// (tick, event); sorted when encoded.
    pub events: Vec<(u32, Event)>,
}

impl Track {
    pub fn new(name: impl Into<String>) -> Self {
        Track {
            name: name.into(),
            events: Vec::new(),
        }
    }

    /// A note from `start` lasting `length` ticks (at least one).
    pub fn note(&mut self, start: u32, length: u32, channel: u8, key: u8, velocity: u8) {
        let channel = channel & 0x0F;
        self.events.push((
            start,
            Event::NoteOn {
                channel,
                key: key & 0x7F,
                velocity: velocity.clamp(1, 127),
            },
        ));
        self.events.push((
            start + length.max(1),
            Event::NoteOff {
                channel,
                key: key & 0x7F,
            },
        ));
    }
}

#[derive(Debug, Clone)]
pub struct Smf {
    pub ppq: u16,
    pub tracks: Vec<Track>,
}

pub fn bpm_to_tempo(bpm: f64) -> u32 {
    (60_000_000.0 / bpm.max(1.0)).round() as u32
}

fn var_len(out: &mut Vec<u8>, mut v: u32) {
    let mut buf = [0u8; 5];
    let mut n = 0;
    loop {
        buf[n] = (v & 0x7F) as u8;
        n += 1;
        v >>= 7;
        if v == 0 {
            break;
        }
    }
    for k in (0..n).rev() {
        out.push(buf[k] | if k > 0 { 0x80 } else { 0 });
    }
}

impl Smf {
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(b"MThd");
        out.extend_from_slice(&6u32.to_be_bytes());
        out.extend_from_slice(&1u16.to_be_bytes());
        out.extend_from_slice(&(self.tracks.len() as u16).to_be_bytes());
        out.extend_from_slice(&self.ppq.to_be_bytes());
        for t in &self.tracks {
            let mut events = t.events.clone();
            // at the same tick: meta first, then note-offs, then note-ons
            let order = |e: &Event| match e {
                Event::Tempo(_) | Event::TimeSignature(..) => 0,
                Event::NoteOff { .. } => 1,
                Event::NoteOn { .. } => 2,
            };
            events.sort_by_key(|(tick, e)| (*tick, order(e)));
            let mut body = Vec::new();
            if !t.name.is_empty() {
                body.push(0);
                body.extend_from_slice(&[0xFF, 0x03]);
                var_len(&mut body, t.name.len() as u32);
                body.extend_from_slice(t.name.as_bytes());
            }
            let mut now = 0;
            for (tick, e) in events {
                var_len(&mut body, tick - now);
                now = tick;
                match e {
                    Event::NoteOn {
                        channel,
                        key,
                        velocity,
                    } => body.extend_from_slice(&[0x90 | channel, key, velocity]),
                    Event::NoteOff { channel, key } => {
                        body.extend_from_slice(&[0x80 | channel, key, 64])
                    }
                    Event::Tempo(us) => {
                        body.extend_from_slice(&[0xFF, 0x51, 3]);
                        body.extend_from_slice(&us.to_be_bytes()[1..]);
                    }
                    Event::TimeSignature(num, den) => {
                        let pow = den.max(1).trailing_zeros() as u8;
                        body.extend_from_slice(&[0xFF, 0x58, 4, num, pow, 24, 8]);
                    }
                }
            }
            body.extend_from_slice(&[0, 0xFF, 0x2F, 0]);
            out.extend_from_slice(b"MTrk");
            out.extend_from_slice(&(body.len() as u32).to_be_bytes());
            out.extend_from_slice(&body);
        }
        out
    }
}

/// A note read back from a file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadNote {
    pub track: usize,
    pub tick: u32,
    pub length: u32,
    pub channel: u8,
    pub key: u8,
    pub velocity: u8,
}

/// What [`read`] found.
#[derive(Debug, Clone, Default)]
pub struct Read {
    pub ppq: u16,
    pub tempo: Option<u32>,
    pub notes: Vec<ReadNote>,
}

/// Read notes and the first tempo from SMF type 0 or 1 bytes (PPQ timing).
pub fn read(bytes: &[u8]) -> Result<Read, String> {
    let be32 = |b: &[u8], i: usize| -> Result<u32, String> {
        b.get(i..i + 4)
            .map(|s| u32::from_be_bytes([s[0], s[1], s[2], s[3]]))
            .ok_or_else(|| "truncated".to_string())
    };
    if bytes.len() < 14 || &bytes[0..4] != b"MThd" {
        return Err("not a MIDI file".into());
    }
    let ntracks = u16::from_be_bytes([bytes[10], bytes[11]]) as usize;
    let division = u16::from_be_bytes([bytes[12], bytes[13]]);
    if division & 0x8000 != 0 {
        return Err("SMPTE timing is not supported".into());
    }
    let mut out = Read {
        ppq: division,
        ..Default::default()
    };
    let mut pos = 8 + be32(bytes, 4)? as usize;
    for track in 0..ntracks {
        if bytes.get(pos..pos + 4) != Some(b"MTrk") {
            return Err("missing track".into());
        }
        let len = be32(bytes, pos + 4)? as usize;
        let body = bytes.get(pos + 8..pos + 8 + len).ok_or("truncated track")?;
        pos += 8 + len;
        let mut i = 0;
        let mut tick = 0u32;
        let mut status = 0u8;
        let mut open: Vec<(u8, u8, u32, u8, usize)> = Vec::new();
        let byte = |i: usize| body.get(i).copied().ok_or("truncated event");
        while i < body.len() {
            let mut delta = 0u32;
            loop {
                let b = byte(i)?;
                i += 1;
                delta = (delta << 7) | (b & 0x7F) as u32;
                if b & 0x80 == 0 {
                    break;
                }
            }
            tick += delta;
            let mut b = byte(i)?;
            if b & 0x80 != 0 {
                status = b;
                i += 1;
                b = byte(i).unwrap_or(0);
            } else if status == 0 {
                return Err("running status without status".into());
            }
            match status {
                0xFF => {
                    let kind = b;
                    i += 1;
                    let mut l = 0usize;
                    loop {
                        let c = byte(i)?;
                        i += 1;
                        l = (l << 7) | (c & 0x7F) as usize;
                        if c & 0x80 == 0 {
                            break;
                        }
                    }
                    let data = body.get(i..i + l).ok_or("truncated meta")?;
                    if kind == 0x51 && l == 3 && out.tempo.is_none() {
                        out.tempo = Some(u32::from_be_bytes([0, data[0], data[1], data[2]]));
                    }
                    i += l;
                    status = 0;
                    if kind == 0x2F {
                        break;
                    }
                }
                0xF0 | 0xF7 => {
                    let mut l = 0usize;
                    let mut j = i;
                    loop {
                        let c = byte(j)?;
                        j += 1;
                        l = (l << 7) | (c & 0x7F) as usize;
                        if c & 0x80 == 0 {
                            break;
                        }
                    }
                    i = j + l;
                    status = 0;
                }
                s => {
                    let kind = s & 0xF0;
                    let ch = s & 0x0F;
                    let n = if kind == 0xC0 || kind == 0xD0 { 1 } else { 2 };
                    let d0 = byte(i)?;
                    let d1 = if n == 2 { byte(i + 1)? } else { 0 };
                    i += n;
                    let on = kind == 0x90 && d1 > 0;
                    let off = kind == 0x80 || (kind == 0x90 && d1 == 0);
                    if on {
                        open.push((ch, d0, tick, d1, out.notes.len()));
                        out.notes.push(ReadNote {
                            track,
                            tick,
                            length: 0,
                            channel: ch,
                            key: d0,
                            velocity: d1,
                        });
                    } else if off {
                        if let Some(k) = open.iter().position(|o| o.0 == ch && o.1 == d0) {
                            let o = open.remove(k);
                            out.notes[o.4].length = tick - o.2;
                        }
                    }
                }
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn var_len_matches_the_spec_examples() {
        for (v, bytes) in [
            (0u32, vec![0x00]),
            (0x40, vec![0x40]),
            (0x7F, vec![0x7F]),
            (0x80, vec![0x81, 0x00]),
            (0x2000, vec![0xC0, 0x00]),
            (0x0FFF_FFFF, vec![0xFF, 0xFF, 0xFF, 0x7F]),
        ] {
            let mut out = Vec::new();
            var_len(&mut out, v);
            assert_eq!(out, bytes, "{v:#x}");
        }
    }

    #[test]
    fn writes_and_reads_back_notes_and_tempo() {
        let mut meta = Track::new("Beat");
        meta.events.push((0, Event::Tempo(bpm_to_tempo(140.0))));
        meta.events.push((0, Event::TimeSignature(4, 4)));
        let mut drums = Track::new("Drums");
        drums.note(0, 120, 9, 36, 127);
        drums.note(480, 60, 9, 42, 40);
        drums.note(480, 60, 9, 36, 100);
        let smf = Smf {
            ppq: 960,
            tracks: vec![meta, drums],
        };
        let r = read(&smf.encode()).unwrap();
        assert_eq!(r.ppq, 960);
        assert_eq!(r.tempo, Some(bpm_to_tempo(140.0)));
        assert_eq!(r.notes.len(), 3);
        assert_eq!(
            r.notes[0],
            ReadNote {
                track: 1,
                tick: 0,
                length: 120,
                channel: 9,
                key: 36,
                velocity: 127
            }
        );
        assert!(r
            .notes
            .iter()
            .any(|n| n.key == 42 && n.tick == 480 && n.length == 60));
    }
}
