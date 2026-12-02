//! The phase vocoder behind Smooth: every quarter window, find the peaks of
//! the spectrum and move each one, with the bins around it, to its new
//! frequency, turning its phase by what the move adds between two frames.
//! Bins that belong to one peak keep their phase relations, which is what
//! keeps the sound from going hollow.
//!
//! One sample in, one sample out, a window late. Nothing allocates.

use lazy_core::fft::Fft;

use std::f32::consts::TAU;

pub struct Vocoder {
    n: usize,
    hop: usize,
    fft: Fft,
    window: Vec<f32>,
    /// The last `n` inputs.
    input: Vec<f32>,
    /// Overlap-added output, twice the window long.
    output: Vec<f32>,
    /// Samples taken in so far.
    pos: usize,
    re: Vec<f32>,
    im: Vec<f32>,
    out_re: Vec<f32>,
    out_im: Vec<f32>,
    mag: Vec<f32>,
    phase: Vec<f32>,
    last_phase: Vec<f32>,
    /// How far each output bin has been turned so far.
    turn: Vec<f32>,
    next_turn: Vec<f32>,
}

fn wrap(phase: f32) -> f32 {
    phase - TAU * (phase / TAU).round()
}

impl Vocoder {
    pub fn new(n: usize) -> Vocoder {
        let bins = n / 2 + 1;
        Vocoder {
            n,
            hop: n / 4,
            fft: Fft::new(n),
            window: (0..n)
                .map(|i| 0.5 - 0.5 * (TAU * i as f32 / n as f32).cos())
                .collect(),
            input: vec![0.0; n],
            output: vec![0.0; 2 * n],
            pos: 0,
            re: vec![0.0; n],
            im: vec![0.0; n],
            out_re: vec![0.0; n],
            out_im: vec![0.0; n],
            mag: vec![0.0; bins],
            phase: vec![0.0; bins],
            last_phase: vec![0.0; bins],
            turn: vec![0.0; bins],
            next_turn: vec![0.0; bins],
        }
    }

    pub fn clear(&mut self) {
        self.input.fill(0.0);
        self.output.fill(0.0);
        self.last_phase.fill(0.0);
        self.turn.fill(0.0);
    }

    /// Keep the input window current while another mode makes the sound.
    pub fn idle(&mut self, x: f32) {
        self.input[self.pos % self.n] = x;
        let out = (self.pos + self.n) % (2 * self.n);
        self.output[out] = 0.0;
        self.pos += 1;
    }

    /// Take a sample; give the shifted sample from a window ago.
    pub fn push(&mut self, x: f32, ratio: f32) -> f32 {
        let n = self.n;
        self.input[self.pos % n] = x;
        self.pos += 1;
        if self.pos % self.hop == 0 {
            self.frame(ratio);
        }
        // the frame just made covers the last `n` positions; the one read
        // here is a window behind them, so every frame has reached it
        let at = (self.pos - 1 + n) % (2 * n);
        let y = self.output[at];
        self.output[at] = 0.0;
        y
    }

    fn frame(&mut self, ratio: f32) {
        let (n, hop) = (self.n, self.hop);
        let half = n / 2;
        let bins = half + 1;
        // the window, turned so its middle sits at index 0: a steady tone
        // then has the same phase in every bin of its peak
        for i in 0..n {
            let s = self.input[(self.pos + i) % n] * self.window[i];
            self.re[(i + half) % n] = s;
        }
        self.im.fill(0.0);
        self.fft.forward(&mut self.re, &mut self.im);
        for k in 0..bins {
            let (r, i) = (self.re[k], self.im[k]);
            self.mag[k] = (r * r + i * i).sqrt();
            self.phase[k] = i.atan2(r);
        }

        self.out_re.fill(0.0);
        self.out_im.fill(0.0);
        self.next_turn.copy_from_slice(&self.turn);

        // walk the peaks; each owns the bins up to the dips on either side
        let mut start = 0usize;
        let mut k = 0usize;
        while k < bins {
            // climb to the next peak
            let mut peak = k;
            while peak + 1 < bins && self.mag[peak + 1] > self.mag[peak] {
                peak += 1;
            }
            // and down to the dip after it
            let mut end = peak;
            while end + 1 < bins && self.mag[end + 1] <= self.mag[end] {
                end += 1;
            }
            // the dip belongs to the next peak, unless this is the last one
            let stop = if end + 1 >= bins { bins } else { end };
            self.move_peak(peak, start, stop, ratio, hop);
            start = stop;
            k = stop.max(k + 1);
        }

        std::mem::swap(&mut self.turn, &mut self.next_turn);
        self.last_phase.copy_from_slice(&self.phase);

        // the other half of the spectrum mirrors the first
        for k in 1..half {
            self.out_re[n - k] = self.out_re[k];
            self.out_im[n - k] = -self.out_im[k];
        }
        self.out_im[0] = 0.0;
        self.out_im[half] = 0.0;
        self.fft.inverse(&mut self.out_re, &mut self.out_im);
        // a squared Hann window every quarter adds up to 1.5
        let gain = 1.0 / 1.5;
        for i in 0..n {
            let s = self.out_re[(i + half) % n] * self.window[i] * gain;
            self.output[(self.pos + n + i) % (2 * n)] += s;
        }
    }

    /// Move the bins `start..stop` around `peak` to `ratio` times their
    /// frequency.
    fn move_peak(&mut self, peak: usize, start: usize, stop: usize, ratio: f32, hop: usize) {
        let n = self.n as f32;
        let bins = self.mag.len();
        // where the peak really is: its bin, corrected by how far its phase
        // ran ahead of the bin's own between two frames
        let centre = TAU * peak as f32 / n;
        let ahead = wrap(self.phase[peak] - self.last_phase[peak] - centre * hop as f32);
        let freq = centre + ahead / hop as f32;
        let by = freq * (ratio - 1.0);
        let shift = by * n / TAU;
        let whole = shift.floor();
        let part = shift - whole;
        let land = peak as isize + shift.round() as isize;
        if land < 0 || land >= bins as isize {
            return;
        }
        let turn = wrap(self.turn[land as usize] + by * hop as f32);
        let (sin, cos) = turn.sin_cos();
        for k in start..stop {
            let (r, i) = (self.re[k], self.im[k]);
            let (r, i) = (r * cos - i * sin, r * sin + i * cos);
            let to = k as isize + whole as isize;
            for (dest, weight) in [(to, 1.0 - part), (to + 1, part)] {
                if dest >= 0 && (dest as usize) < bins && weight > 0.0 {
                    let d = dest as usize;
                    self.out_re[d] += r * weight;
                    self.out_im[d] += i * weight;
                    self.next_turn[d] = turn;
                }
            }
        }
    }
}
