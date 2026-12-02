//! Seeded, stateless randomness: the same inputs always give the same value,
//! so chance and humanize repeat exactly for a given seed (and exports are
//! byte-identical).

/// Mix any number of words into one well-distributed 32-bit value
/// (SplitMix64 finaliser over a running state).
pub fn hash(words: &[u32]) -> u32 {
    let mut h: u64 = 0x9E37_79B9_7F4A_7C15;
    for &w in words {
        h ^= w as u64;
        h = h.wrapping_add(0x9E37_79B9_7F4A_7C15);
        h = (h ^ (h >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        h = (h ^ (h >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        h ^= h >> 31;
    }
    (h >> 32) as u32
}

/// A value in 0..1 from `words`.
pub fn unit(words: &[u32]) -> f32 {
    (hash(words) >> 8) as f32 / (1u32 << 24) as f32
}

/// A value in -1..1 from `words`.
pub fn bipolar(words: &[u32]) -> f32 {
    unit(words) * 2.0 - 1.0
}

/// A tiny sequential generator for places that draw many values in a row
/// (pattern generators). Also seeded and repeatable.
#[derive(Clone, Debug)]
pub struct Rng {
    state: u32,
    counter: u32,
}

impl Rng {
    pub fn new(seed: u32) -> Self {
        Rng {
            state: seed,
            counter: 0,
        }
    }

    pub fn unit(&mut self) -> f32 {
        self.counter = self.counter.wrapping_add(1);
        unit(&[self.state, self.counter])
    }

    /// `true` with probability `p`.
    pub fn chance(&mut self, p: f32) -> bool {
        self.unit() < p
    }

    /// An index in 0..n (n > 0).
    pub fn below(&mut self, n: usize) -> usize {
        ((self.unit() * n as f32) as usize).min(n.saturating_sub(1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_is_stable_and_spread() {
        assert_eq!(hash(&[1, 2, 3]), hash(&[1, 2, 3]));
        assert_ne!(hash(&[1, 2, 3]), hash(&[1, 2, 4]));
        assert_ne!(hash(&[1, 2]), hash(&[2, 1]));
        let mean: f32 = (0..10_000).map(|i| unit(&[42, i])).sum::<f32>() / 10_000.0;
        assert!((mean - 0.5).abs() < 0.02, "{mean}");
    }

    #[test]
    fn rng_below_stays_in_range() {
        let mut r = Rng::new(9);
        for _ in 0..1000 {
            assert!(r.below(5) < 5);
        }
    }
}
