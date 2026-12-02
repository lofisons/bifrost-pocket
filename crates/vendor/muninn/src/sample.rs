//! A loaded sound and what can be done to it off the audio thread: find
//! its hits, snap an edge to a zero crossing, cut a part out.

#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;
use std::path::PathBuf;

use lazy_core::wav::{self, Wav};

/// A sound in memory, always two channels (a mono file is copied to both).
#[derive(Debug, Clone, Default)]
pub struct Sample {
    pub name: String,
    pub path: Option<PathBuf>,
    pub rate: u32,
    pub l: Vec<f32>,
    pub r: Vec<f32>,
    /// The loudest sample, for Normalize.
    pub peak: f32,
    /// Where each hit starts, in frames, ascending.
    pub hits: Vec<usize>,
}

/// A part to cut out. Frames are of the source; fades are in frames of
/// the result.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cut {
    pub start: usize,
    pub end: usize,
    pub fade_in: usize,
    pub fade_out: usize,
    pub normalize: bool,
    pub reverse: bool,
    /// Turntable pitch: up is shorter, down is longer.
    pub semitones: f32,
}

impl Cut {
    pub fn whole(sample: &Sample) -> Cut {
        Cut {
            start: 0,
            end: sample.frames(),
            fade_in: 0,
            fade_out: 0,
            normalize: false,
            reverse: false,
            semitones: 0.0,
        }
    }
}

/// Four-point interpolation; outside the sound is silence.
#[inline]
pub fn read(buf: &[f32], pos: f64) -> f32 {
    let i = pos.floor();
    let f = (pos - i) as f32;
    let i = i as isize;
    let at = |k: isize| {
        if k >= 0 && (k as usize) < buf.len() {
            buf[k as usize]
        } else {
            0.0
        }
    };
    let (p0, p1, p2, p3) = (at(i - 1), at(i), at(i + 1), at(i + 2));
    let a = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);
    let b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
    let c = 0.5 * (p2 - p0);
    ((a * f + b) * f + c) * f + p1
}

impl Sample {
    pub fn new(name: &str, rate: u32, l: Vec<f32>, r: Vec<f32>) -> Sample {
        let peak = l.iter().chain(&r).fold(0.0f32, |m, v| m.max(v.abs()));
        let mut s = Sample {
            name: name.to_string(),
            path: None,
            rate: rate.max(1),
            l,
            r,
            peak,
            hits: Vec::new(),
        };
        s.hits = s.find_hits();
        s
    }

    pub fn from_wav(name: &str, wav: &Wav) -> Sample {
        let ch = wav.channels.max(1) as usize;
        let frames = wav.frames();
        let (mut l, mut r) = (Vec::with_capacity(frames), Vec::with_capacity(frames));
        for f in wav.samples.chunks_exact(ch) {
            l.push(f[0]);
            r.push(if ch > 1 { f[1] } else { f[0] });
        }
        Sample::new(name, wav.sample_rate, l, r)
    }

    /// A WAV file's bytes (PCM or float) as a sound: how every host gives
    /// the sampler a sound, a browser included.
    pub fn from_bytes(name: &str, bytes: &[u8]) -> Result<Sample, String> {
        let wav = wav::decode(bytes).map_err(|e| format!("{name}: {e}"))?;
        if wav.frames() == 0 {
            return Err(format!("{name}: no sound in it"));
        }
        Ok(Sample::from_wav(name, &wav))
    }

    /// A part of the sound, shaped by `cut`, as the bytes of a WAV file
    /// (16 or 24 bits): how every host is given a part to keep.
    pub fn wav_bytes(&self, cut: &Cut, bits: u16) -> Vec<u8> {
        let (l, r) = self.cut(cut);
        let (data, channels) = Sample::interleave(&l, &r);
        let format = if bits >= 24 { wav::Format::Pcm24 } else { wav::Format::Pcm16 };
        let spec = wav::Spec { sample_rate: self.rate, channels, format };
        wav::encode(&data, spec, &wav::Extras::default())
    }

    /// Read a WAV file (PCM or float). Native hosts only: a browser has no
    /// files to open, and gives bytes to [`Sample::from_bytes`].
    #[cfg(not(target_arch = "wasm32"))]
    pub fn open(path: &Path) -> Result<Sample, String> {
        let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let name = path
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default();
        let mut s = Sample::from_bytes(&name, &bytes).map_err(|e| format!("{}: {e}", path.display()))?;
        s.path = Some(path.to_path_buf());
        Ok(s)
    }

    pub fn frames(&self) -> usize {
        self.l.len().min(self.r.len())
    }

    pub fn is_empty(&self) -> bool {
        self.frames() == 0
    }

    pub fn seconds(&self) -> f32 {
        self.frames() as f32 / self.rate as f32
    }

    pub fn is_mono(&self) -> bool {
        self.l == self.r
    }

    fn mono(&self, i: usize) -> f32 {
        (self.l[i] + self.r[i]) * 0.5
    }

    /// The zero crossing nearest to `frame`, looking `radius` frames each
    /// way; `frame` itself if there is none.
    pub fn snap(&self, frame: usize, radius: usize) -> usize {
        let n = self.frames();
        if n < 2 {
            return frame.min(n);
        }
        let frame = frame.min(n - 1);
        let crosses = |i: usize| {
            i + 1 < n && {
                let (a, b) = (self.mono(i), self.mono(i + 1));
                a == 0.0 || (a < 0.0) != (b < 0.0)
            }
        };
        for d in 0..=radius {
            if frame + d < n && crosses(frame + d) {
                // the sample after the crossing is the closer to zero side
                // to start from
                return frame + d + usize::from(self.mono(frame + d) != 0.0);
            }
            if d <= frame && crosses(frame - d) {
                return frame - d + usize::from(self.mono(frame - d) != 0.0);
            }
        }
        frame
    }

    /// Where the hits start: a fast follower of the level jumping well
    /// above a slow one. Each start is walked back to where the rise began
    /// and snapped to a zero crossing.
    pub fn find_hits(&self) -> Vec<usize> {
        let n = self.frames();
        let sr = self.rate as f32;
        if n == 0 {
            return Vec::new();
        }
        let up = 1.0 - (-1.0 / (0.0008 * sr)).exp();
        let down = 1.0 - (-1.0 / (0.012 * sr)).exp();
        let slow_k = 1.0 - (-1.0 / (0.08 * sr)).exp();
        let floor = (self.peak * 0.04).max(1e-4);
        let gap = (0.07 * sr) as usize;
        let back = (0.006 * sr) as usize;
        let (mut fast, mut slow) = (0.0f32, 0.0f32);
        let mut hits: Vec<usize> = Vec::new();
        let mut armed = true;
        for i in 0..n {
            let x = self.mono(i).abs();
            fast += (x - fast) * if x > fast { up } else { down };
            slow += (fast - slow) * slow_k;
            let jump = fast > slow * 2.2 + floor;
            if jump && armed && hits.last().map_or(true, |&h| i >= h + gap) {
                // back to where the rise began: the quietest point just before
                let from = i
                    .saturating_sub(back)
                    .max(hits.last().copied().unwrap_or(0));
                let start = (from..=i)
                    .rev()
                    .find(|&k| self.mono(k).abs() < floor * 0.5)
                    .unwrap_or(from);
                hits.push(self.snap(start, back).min(i));
                armed = false;
            } else if !jump && fast < slow * 1.2 + floor {
                armed = true;
            }
        }
        hits.dedup();
        hits
    }

    /// The lowest and highest sample of each of `buckets` equal stretches
    /// of `start..end`, for drawing.
    pub fn overview(&self, start: usize, end: usize, buckets: usize) -> Vec<(f32, f32)> {
        let end = end.min(self.frames());
        let len = end.saturating_sub(start);
        (0..buckets)
            .map(|b| {
                let a = start + len * b / buckets.max(1);
                let z = (start + len * (b + 1) / buckets.max(1)).max(a + 1).min(end);
                // long files: look at no more than 256 points per column
                let step = ((z.saturating_sub(a)) / 256).max(1);
                let mut lo = 0.0f32;
                let mut hi = 0.0f32;
                let mut i = a;
                while i < z {
                    let v = self.mono(i);
                    lo = lo.min(v);
                    hi = hi.max(v);
                    i += step;
                }
                (lo, hi)
            })
            .collect()
    }

    /// Cut a part out, shaped. Returns left and right.
    pub fn cut(&self, cut: &Cut) -> (Vec<f32>, Vec<f32>) {
        let end = cut.end.min(self.frames());
        let start = cut.start.min(end);
        let len = end - start;
        let ratio = (cut.semitones as f64 / 12.0).exp2();
        let out_len = (len as f64 / ratio).floor() as usize;
        let mut l = Vec::with_capacity(out_len);
        let mut r = Vec::with_capacity(out_len);
        for i in 0..out_len {
            let at = i as f64 * ratio;
            let pos = if cut.reverse {
                end as f64 - 1.0 - at
            } else {
                start as f64 + at
            };
            // read only inside the part, so nothing outside it leaks in
            l.push(read(&self.l[start..end], pos - start as f64));
            r.push(read(&self.r[start..end], pos - start as f64));
        }
        let mut gain = 1.0;
        if cut.normalize {
            let peak = l.iter().chain(&r).fold(0.0f32, |m, v| m.max(v.abs()));
            if peak > 1e-6 {
                gain = 0.98 / peak;
            }
        }
        let (fi, fo) = (cut.fade_in.min(out_len), cut.fade_out.min(out_len));
        for i in 0..out_len {
            let mut g = gain;
            if i < fi {
                g *= i as f32 / fi as f32;
            }
            if out_len - 1 - i < fo {
                g *= (out_len - 1 - i) as f32 / fo as f32;
            }
            l[i] *= g;
            r[i] *= g;
        }
        (l, r)
    }

    /// Interleave for a WAV writer: one channel if both sides are equal.
    pub fn interleave(l: &[f32], r: &[f32]) -> (Vec<f32>, u16) {
        if l == r {
            (l.to_vec(), 1)
        } else {
            (l.iter().zip(r).flat_map(|(a, b)| [*a, *b]).collect(), 2)
        }
    }
}

/// A file name for a take: the source and where in it the take starts
/// (`rainy-keys_01m12s`).
pub fn take_name(source: &str, start_seconds: f32) -> String {
    let s = start_seconds.max(0.0) as u32;
    let source = if source.is_empty() { "take" } else { source };
    format!("{source}_{:02}m{:02}s", s / 60, s % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: u32 = 48000;

    /// Three short decaying tones at 0.25, 0.75 and 1.25 s.
    fn three_hits() -> Sample {
        let n = SR as usize * 2;
        let mut x = vec![0.0f32; n];
        for start in [0.25, 0.75, 1.25] {
            let at = (start * SR as f32) as usize;
            for i in 0..9600 {
                let t = i as f32 / SR as f32;
                x[at + i] += 0.8 * (-t * 18.0).exp() * (std::f32::consts::TAU * 180.0 * t).sin();
            }
        }
        Sample::new("hits", SR, x.clone(), x)
    }

    #[test]
    fn finds_each_hit_where_it_starts() {
        let s = three_hits();
        assert_eq!(s.hits.len(), 3, "{:?}", s.hits);
        for (hit, want) in s.hits.iter().zip([0.25, 0.75, 1.25]) {
            let got = *hit as f32 / SR as f32;
            assert!((got - want).abs() < 0.004, "{got} vs {want}");
        }
    }

    #[test]
    fn snap_lands_on_a_crossing() {
        let x: Vec<f32> = (0..4800)
            .map(|i| (std::f32::consts::TAU * 100.0 * i as f32 / SR as f32).sin())
            .collect();
        let s = Sample::new("sine", SR, x.clone(), x.clone());
        // 100 Hz crosses zero every 240 frames
        let at = s.snap(250, 200);
        assert!(at.abs_diff(240) <= 1, "{at}");
        assert!(x[at].abs() < 0.02);
        // nothing in reach: stay
        assert_eq!(s.snap(120, 10), 120);
    }

    #[test]
    fn cut_shapes_the_part() {
        let s = three_hits();
        let cut = Cut {
            start: s.hits[1],
            end: s.hits[2],
            fade_in: 0,
            fade_out: 96,
            normalize: true,
            reverse: false,
            semitones: 0.0,
        };
        let (l, _) = s.cut(&cut);
        assert_eq!(l.len(), s.hits[2] - s.hits[1]);
        let peak = l.iter().fold(0.0f32, |m, v| m.max(v.abs()));
        assert!((peak - 0.98).abs() < 1e-3);
        assert_eq!(*l.last().unwrap(), 0.0);

        // an octave down is twice as long; reversed, the loud end is last
        let (slow, _) = s.cut(&Cut {
            semitones: -12.0,
            reverse: true,
            normalize: false,
            fade_out: 0,
            ..cut
        });
        assert_eq!(slow.len(), l.len() * 2);
        let half = slow.len() / 2;
        let level = |x: &[f32]| x.iter().map(|v| v * v).sum::<f32>();
        assert!(level(&slow[half..]) > level(&slow[..half]) * 4.0);
    }

    #[test]
    fn take_names() {
        assert_eq!(take_name("rainy-keys", 72.4), "rainy-keys_01m12s");
        assert_eq!(take_name("", 0.0), "take_00m00s");
    }
}
