//! Sound in and out as WAV, and a change of sample rate for files that
//! do not share the session's.

use std::io::Cursor;

/// Interleaved samples, how many channels, and the sample rate.
pub type Sound = (Vec<f32>, usize, u32);

pub fn read(bytes: &[u8]) -> Result<Sound, String> {
    let mut r = hound::WavReader::new(Cursor::new(bytes)).map_err(|e| format!("not a WAV file: {e}"))?;
    let spec = r.spec();
    let data: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => r.samples::<f32>().map(|s| s.unwrap_or(0.0)).collect(),
        hound::SampleFormat::Int => {
            let scale = 1.0 / (1i64 << (spec.bits_per_sample - 1)) as f32;
            r.samples::<i32>().map(|s| s.unwrap_or(0) as f32 * scale).collect()
        }
    };
    if data.is_empty() {
        return Err("the WAV file has no sound in it".into());
    }
    Ok((data, spec.channels as usize, spec.sample_rate))
}

/// Interleaved stereo as a WAV file: 16 or 24 bits, or 32-bit float.
pub fn write(samples: &[f32], sr: u32, bits: u16) -> Result<Vec<u8>, String> {
    let float = bits == 32;
    let bits = if matches!(bits, 16 | 24 | 32) { bits } else { 24 };
    let spec = hound::WavSpec { channels: 2, sample_rate: sr, bits_per_sample: bits, sample_format: if float { hound::SampleFormat::Float } else { hound::SampleFormat::Int } };
    let mut out = Cursor::new(Vec::with_capacity(samples.len() * bits as usize / 8 + 64));
    {
        let mut w = hound::WavWriter::new(&mut out, spec).map_err(|e| e.to_string())?;
        if float {
            for s in samples {
                w.write_sample(*s).map_err(|e| e.to_string())?;
            }
        } else {
            let max = ((1i64 << (bits - 1)) - 1) as f32;
            // a touch of dither at 16 bits, so quiet tails fade instead of crumbling
            let mut seed = 0x2545F491u32;
            let mut noise = || {
                seed ^= seed << 13;
                seed ^= seed >> 17;
                seed ^= seed << 5;
                seed as f32 / u32::MAX as f32 - 0.5
            };
            for s in samples {
                let d = if bits == 16 { noise() + noise() } else { 0.0 };
                w.write_sample((s.clamp(-1.0, 1.0) * max + d).round().clamp(-max - 1.0, max) as i32).map_err(|e| e.to_string())?;
            }
        }
        w.finalize().map_err(|e| e.to_string())?;
    }
    Ok(out.into_inner())
}

/// Change the sample rate of interleaved audio: a windowed sinc, 32 taps
/// wide, lowered when going down so nothing folds back.
pub fn resample(data: &[f32], channels: usize, from: u32, to: u32) -> Vec<f32> {
    if from == to || data.is_empty() {
        return data.to_vec();
    }
    let ch = channels.max(1);
    let frames = data.len() / ch;
    let ratio = to as f64 / from as f64;
    let out_frames = (frames as f64 * ratio).round() as usize;
    let cutoff = ratio.min(1.0) * 0.96;
    const HALF: isize = 16;
    let span = (HALF as f64 / cutoff).ceil() as isize;
    let mut out = vec![0.0f32; out_frames * ch];
    for o in 0..out_frames {
        let centre = o as f64 / ratio;
        let base = centre.floor() as isize;
        let mut acc = [0.0f64; 2];
        let mut norm = 0.0f64;
        for k in (base - span + 1)..=(base + span) {
            if k < 0 || k as usize >= frames {
                continue;
            }
            let x = (k as f64 - centre) * cutoff;
            let w = if x.abs() >= HALF as f64 {
                0.0
            } else {
                let s = if x.abs() < 1e-9 { 1.0 } else { (std::f64::consts::PI * x).sin() / (std::f64::consts::PI * x) };
                s * (0.5 + 0.5 * (std::f64::consts::PI * x / HALF as f64).cos())
            };
            norm += w;
            for c in 0..ch.min(2) {
                acc[c] += w * data[k as usize * ch + c] as f64;
            }
        }
        for c in 0..ch.min(2) {
            out[o * ch + c] = (acc[c] / norm.max(1e-9)) as f32;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wav_comes_back_as_it_went() {
        let x: Vec<f32> = (0..2000).map(|i| (i as f32 * 0.01).sin() * 0.5).collect();
        for bits in [16, 24, 32] {
            let (y, ch, sr) = read(&write(&x, 44100, bits).unwrap()).unwrap();
            assert_eq!((ch, sr, y.len()), (2, 44100, x.len()));
            let worst = x.iter().zip(&y).fold(0.0f32, |a, (p, q)| a.max((p - q).abs()));
            assert!(worst < if bits == 16 { 1e-4 } else { 1e-6 }, "{bits} bits: {worst}");
        }
        assert!(read(b"not a wav").is_err());
    }

    #[test]
    fn resampling_keeps_a_tone_a_tone() {
        let from = 44100;
        let x: Vec<f32> = (0..from).map(|i| (std::f32::consts::TAU * 1000.0 * i as f32 / from as f32).sin()).collect();
        for to in [48000u32, 22050] {
            let y = resample(&x, 1, from as u32, to);
            assert_eq!(y.len(), to as usize);
            let worst = (200..y.len() - 200).fold(0.0f32, |a, i| a.max((y[i] - (std::f32::consts::TAU * 1000.0 * i as f32 / to as f32).sin()).abs()));
            assert!(worst < 0.01, "to {to}: {worst}");
        }
    }
}
