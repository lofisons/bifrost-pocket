//! WAV (RIFF/WAVE) files: a writer for PCM 16/24-bit and float, with
//! optional loop points (`smpl` chunk) and tempo (`acid` chunk), and a
//! reader for PCM and float files.

#[cfg(not(target_arch = "wasm32"))]
use std::io;
#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Pcm16,
    Pcm24,
    Float32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Spec {
    pub sample_rate: u32,
    pub channels: u16,
    pub format: Format,
}

/// A loop over frames `start..end` (end exclusive).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Loop {
    pub start: u32,
    pub end: u32,
}

/// Tempo information for DAWs that read "acidized" WAVs.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tempo {
    pub bpm: f32,
    pub beats: u32,
    pub meter_num: u16,
    pub meter_den: u16,
}

#[derive(Debug, Clone, Default)]
pub struct Extras {
    pub loop_points: Option<Loop>,
    pub tempo: Option<Tempo>,
}

fn put_u16(b: &mut Vec<u8>, v: u16) {
    b.extend_from_slice(&v.to_le_bytes());
}
fn put_u32(b: &mut Vec<u8>, v: u32) {
    b.extend_from_slice(&v.to_le_bytes());
}
fn chunk(b: &mut Vec<u8>, id: &[u8; 4], body: &[u8]) {
    b.extend_from_slice(id);
    put_u32(b, body.len() as u32);
    b.extend_from_slice(body);
    if body.len() % 2 == 1 {
        b.push(0);
    }
}

/// Encode interleaved samples (-1..1; louder values are clipped).
pub fn encode(interleaved: &[f32], spec: Spec, extras: &Extras) -> Vec<u8> {
    let channels = spec.channels.max(1);
    let (bytes, tag, bits) = match spec.format {
        Format::Pcm16 => (2u16, 1u16, 16u16),
        Format::Pcm24 => (3, 1, 24),
        Format::Float32 => (4, 3, 32),
    };
    let mut fmt = Vec::with_capacity(16);
    put_u16(&mut fmt, tag);
    put_u16(&mut fmt, channels);
    put_u32(&mut fmt, spec.sample_rate);
    put_u32(&mut fmt, spec.sample_rate * (channels * bytes) as u32);
    put_u16(&mut fmt, channels * bytes);
    put_u16(&mut fmt, bits);

    let mut data = Vec::with_capacity(interleaved.len() * bytes as usize);
    for &x in interleaved {
        let x = if x.is_finite() {
            x.clamp(-1.0, 1.0)
        } else {
            0.0
        };
        match spec.format {
            Format::Pcm16 => data.extend_from_slice(&((x * 32767.0).round() as i16).to_le_bytes()),
            Format::Pcm24 => {
                let v = (x * 8_388_607.0).round() as i32;
                data.extend_from_slice(&v.to_le_bytes()[..3]);
            }
            Format::Float32 => data.extend_from_slice(&x.to_le_bytes()),
        }
    }

    let mut body = Vec::with_capacity(data.len() + 128);
    body.extend_from_slice(b"WAVE");
    chunk(&mut body, b"fmt ", &fmt);
    if let Some(lp) = extras.loop_points {
        let mut s = Vec::with_capacity(60);
        for v in [
            0,                                       // manufacturer
            0,                                       // product
            1_000_000_000 / spec.sample_rate.max(1), // sample period, ns
            60,                                      // unity note
            0,                                       // pitch fraction
            0,                                       // SMPTE format
            0,                                       // SMPTE offset
            1,                                       // loops
            0,                                       // sampler data
            0,                                       // cue point id
            0,                                       // forward loop
            lp.start,
            lp.end.saturating_sub(1).max(lp.start), // inclusive end
            0,                                      // fraction
            0,                                      // play forever
        ] {
            put_u32(&mut s, v);
        }
        chunk(&mut body, b"smpl", &s);
    }
    if let Some(t) = extras.tempo {
        let mut a = Vec::with_capacity(24);
        put_u32(&mut a, 0x04); // a stretchable loop, not a one-shot
        put_u16(&mut a, 60);
        put_u16(&mut a, 0x8000);
        a.extend_from_slice(&0f32.to_le_bytes());
        put_u32(&mut a, t.beats);
        put_u16(&mut a, t.meter_den);
        put_u16(&mut a, t.meter_num);
        a.extend_from_slice(&t.bpm.to_le_bytes());
        chunk(&mut body, b"acid", &a);
    }
    chunk(&mut body, b"data", &data);

    let mut out = Vec::with_capacity(body.len() + 8);
    out.extend_from_slice(b"RIFF");
    put_u32(&mut out, body.len() as u32);
    out.extend_from_slice(&body);
    out
}

#[cfg(not(target_arch = "wasm32"))]
pub fn write(path: &Path, interleaved: &[f32], spec: Spec, extras: &Extras) -> io::Result<()> {
    std::fs::write(path, encode(interleaved, spec, extras))
}

/// A decoded WAV file.
#[derive(Debug, Clone)]
pub struct Wav {
    pub sample_rate: u32,
    pub channels: u16,
    /// Interleaved, -1..1.
    pub samples: Vec<f32>,
    pub loop_points: Option<Loop>,
}

impl Wav {
    pub fn frames(&self) -> usize {
        self.samples.len() / self.channels.max(1) as usize
    }
}

/// Decode PCM (8/16/24/32-bit) or float (32/64-bit) WAV bytes.
pub fn decode(bytes: &[u8]) -> Result<Wav, String> {
    let rd16 = |b: &[u8], i: usize| u16::from_le_bytes([b[i], b[i + 1]]);
    let rd32 = |b: &[u8], i: usize| u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a WAV file".into());
    }
    let mut fmt: Option<(u16, u16, u32, u16)> = None;
    let mut data: Option<&[u8]> = None;
    let mut loop_points = None;
    let mut i = 12;
    while i + 8 <= bytes.len() {
        let id = &bytes[i..i + 4];
        let len = rd32(bytes, i + 4) as usize;
        let start = i + 8;
        let end = start.saturating_add(len).min(bytes.len());
        let body = &bytes[start..end];
        match id {
            b"fmt " if body.len() >= 16 => {
                let mut tag = rd16(body, 0);
                if tag == 0xFFFE && body.len() >= 26 {
                    tag = rd16(body, 24); // WAVE_FORMAT_EXTENSIBLE sub-format
                }
                fmt = Some((tag, rd16(body, 2), rd32(body, 4), rd16(body, 14)));
            }
            b"data" => data = Some(body),
            b"smpl" if body.len() >= 60 && rd32(body, 28) > 0 => {
                loop_points = Some(Loop {
                    start: rd32(body, 44),
                    end: rd32(body, 48).saturating_add(1),
                });
            }
            _ => {}
        }
        i = start + len + (len & 1);
    }
    let (tag, channels, sample_rate, bits) = fmt.ok_or("no fmt chunk")?;
    let data = data.ok_or("no data chunk")?;
    if channels == 0 {
        return Err("no channels".into());
    }
    let samples: Vec<f32> = match (tag, bits) {
        (1, 8) => data.iter().map(|&b| (b as f32 - 128.0) / 128.0).collect(),
        (1, 16) => data
            .chunks_exact(2)
            .map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0)
            .collect(),
        (1, 24) => data
            .chunks_exact(3)
            .map(|c| i32::from_le_bytes([0, c[0], c[1], c[2]]) as f32 / 2_147_483_648.0)
            .collect(),
        (1, 32) => data
            .chunks_exact(4)
            .map(|c| i32::from_le_bytes([c[0], c[1], c[2], c[3]]) as f32 / 2_147_483_648.0)
            .collect(),
        (3, 32) => data
            .chunks_exact(4)
            .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
            .collect(),
        (3, 64) => data
            .chunks_exact(8)
            .map(|c| f64::from_le_bytes(c.try_into().unwrap()) as f32)
            .collect(),
        _ => return Err(format!("unsupported WAV format {tag}/{bits}-bit")),
    };
    Ok(Wav {
        sample_rate,
        channels,
        samples,
        loop_points,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_every_format_with_loop_points() {
        let src: Vec<f32> = (0..2000).map(|i| ((i as f32) * 0.01).sin() * 0.9).collect();
        for (format, tol) in [
            (Format::Pcm16, 1.0 / 16000.0),
            (Format::Pcm24, 1.0 / 4_000_000.0),
            (Format::Float32, 0.0),
        ] {
            let spec = Spec {
                sample_rate: 44100,
                channels: 2,
                format,
            };
            let extras = Extras {
                loop_points: Some(Loop {
                    start: 0,
                    end: 1000,
                }),
                tempo: Some(Tempo {
                    bpm: 90.0,
                    beats: 4,
                    meter_num: 4,
                    meter_den: 4,
                }),
            };
            let w = decode(&encode(&src, spec, &extras)).unwrap();
            assert_eq!((w.sample_rate, w.channels, w.frames()), (44100, 2, 1000));
            assert_eq!(w.loop_points, extras.loop_points);
            for (a, b) in src.iter().zip(&w.samples) {
                assert!((a - b).abs() <= tol, "{format:?}: {a} vs {b}");
            }
        }
    }

    #[test]
    fn rejects_garbage() {
        assert!(decode(b"hello").is_err());
        assert!(decode(b"RIFF\0\0\0\0WAVE").is_err());
    }
}
