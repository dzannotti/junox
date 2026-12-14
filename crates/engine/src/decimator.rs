use std::f64::consts::PI;

pub const FACTOR: usize = 4;

const PASSBAND_HZ: f64 = 20_000.0;
const ATTENUATION_DB: f64 = 100.0;

pub struct Decimator {
    taps: Vec<f64>,
    history: Vec<f64>,
    at: usize,
}

impl Decimator {
    pub fn new(output_rate: f64) -> Self {
        let taps = design(output_rate);
        Self {
            history: vec![0.0; taps.len() * 2],
            taps,
            at: 0,
        }
    }

    pub fn next(&mut self, input: [f64; FACTOR]) -> f64 {
        let n = self.taps.len();
        for x in input {
            self.history[self.at] = x;
            self.history[self.at + n] = x;
            self.at = (self.at + 1) % n;
        }
        let window = &self.history[self.at..self.at + n];
        self.taps.iter().zip(window).map(|(t, x)| t * x).sum()
    }
}

fn design(output_rate: f64) -> Vec<f64> {
    let rate = output_rate * FACTOR as f64;
    let stopband = output_rate - PASSBAND_HZ;
    let width = 2.0 * PI * (stopband - PASSBAND_HZ) / rate;
    let half = libm::ceil((ATTENUATION_DB - 8.0) / (2.285 * width) / 2.0) as i32;
    let beta = 0.1102 * (ATTENUATION_DB - 8.7);
    let cutoff = (PASSBAND_HZ + stopband) / rate;
    let taps: Vec<f64> = (-half..=half)
        .map(|i| {
            let x = f64::from(i);
            let edge = x / f64::from(half + 1);
            let sinc = if i == 0 {
                cutoff
            } else {
                libm::sin(PI * cutoff * x) / (PI * x)
            };
            sinc * bessel_i0(beta * libm::sqrt(1.0 - edge * edge))
        })
        .collect();
    let sum: f64 = taps.iter().sum();
    taps.iter().map(|t| t / sum).collect()
}

fn bessel_i0(x: f64) -> f64 {
    let mut term = 1.0;
    let mut sum = 1.0;
    for k in 1..60 {
        term *= (x / (2.0 * f64::from(k))) * (x / (2.0 * f64::from(k)));
        sum += term;
    }
    sum
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gain_db(hz: f64) -> f64 {
        let rate = 44_100.0;
        let taps = design(rate);
        let (mut re, mut im) = (0.0, 0.0);
        for (i, t) in taps.iter().enumerate() {
            let a = 2.0 * PI * hz / (rate * FACTOR as f64) * i as f64;
            re += t * a.cos();
            im += t * a.sin();
        }
        20.0 * re.hypot(im).log10()
    }

    #[test]
    fn passes_audio_and_rejects_what_folds_into_it() {
        for hz in [100.0, 10_000.0, 20_000.0] {
            assert!(gain_db(hz).abs() < 0.01, "{hz}");
        }
        for hz in [24_100.0, 30_000.0, 44_100.0, 80_000.0] {
            assert!(gain_db(hz) < -98.0, "{hz}: {}", gain_db(hz));
        }
    }
}
