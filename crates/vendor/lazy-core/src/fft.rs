//! A radix-2 complex FFT with its tables built once, so the transform
//! itself never allocates (it runs on the audio thread).

pub struct Fft {
    n: usize,
    /// cos and sin of -2πk/n, for k < n/2.
    cos: Vec<f32>,
    sin: Vec<f32>,
    rev: Vec<u32>,
}

impl Fft {
    /// `n` must be a power of two.
    pub fn new(n: usize) -> Fft {
        assert!(n.is_power_of_two() && n >= 2);
        let bits = n.trailing_zeros();
        Fft {
            n,
            cos: (0..n / 2)
                .map(|k| (-std::f64::consts::TAU * k as f64 / n as f64).cos() as f32)
                .collect(),
            sin: (0..n / 2)
                .map(|k| (-std::f64::consts::TAU * k as f64 / n as f64).sin() as f32)
                .collect(),
            rev: (0..n as u32)
                .map(|i| i.reverse_bits() >> (32 - bits))
                .collect(),
        }
    }

    pub fn len(&self) -> usize {
        self.n
    }

    pub fn is_empty(&self) -> bool {
        false
    }

    /// Forward transform, in place.
    pub fn forward(&self, re: &mut [f32], im: &mut [f32]) {
        self.run(re, im);
    }

    /// Inverse transform, in place, scaled by 1/n.
    pub fn inverse(&self, re: &mut [f32], im: &mut [f32]) {
        // conj, forward, conj
        for v in im.iter_mut() {
            *v = -*v;
        }
        self.run(re, im);
        let k = 1.0 / self.n as f32;
        for (r, i) in re.iter_mut().zip(im.iter_mut()) {
            *r *= k;
            *i *= -k;
        }
    }

    fn run(&self, re: &mut [f32], im: &mut [f32]) {
        let n = self.n;
        assert!(re.len() == n && im.len() == n);
        for i in 0..n {
            let j = self.rev[i] as usize;
            if j > i {
                re.swap(i, j);
                im.swap(i, j);
            }
        }
        let mut size = 2;
        while size <= n {
            let half = size / 2;
            let step = n / size;
            for start in (0..n).step_by(size) {
                for k in 0..half {
                    let (c, s) = (self.cos[k * step], self.sin[k * step]);
                    let (a, b) = (start + k, start + k + half);
                    let tr = re[b] * c - im[b] * s;
                    let ti = re[b] * s + im[b] * c;
                    re[b] = re[a] - tr;
                    im[b] = im[a] - ti;
                    re[a] += tr;
                    im[a] += ti;
                }
            }
            size *= 2;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sine_lands_in_its_bin_and_comes_back() {
        let n = 256;
        let fft = Fft::new(n);
        let src: Vec<f32> = (0..n)
            .map(|i| (std::f32::consts::TAU * 5.0 * i as f32 / n as f32).sin())
            .collect();
        let (mut re, mut im) = (src.clone(), vec![0.0; n]);
        fft.forward(&mut re, &mut im);
        let mag = |k: usize| (re[k] * re[k] + im[k] * im[k]).sqrt();
        assert!((mag(5) - n as f32 / 2.0).abs() < 1e-2);
        assert!(mag(4) < 1e-2 && mag(6) < 1e-2);
        fft.inverse(&mut re, &mut im);
        for (a, b) in re.iter().zip(&src) {
            assert!((a - b).abs() < 1e-4);
        }
    }
}
