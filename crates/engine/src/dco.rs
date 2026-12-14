pub const SAW_VOLTS: f64 = 12.0;

pub struct Mix {
    pub saw: f64,
    pub pulse: f64,
    pub sub: f64,
}

#[derive(Default)]
pub struct Dco {
    phase: f64,
    narrow: f64,
    pulse_low: bool,
    sub_low: bool,
    naive: [f64; 2],
    residual: [f64; 4],
    history: [f64; 2],
}

impl Dco {
    pub fn new() -> Self {
        Self {
            narrow: 0.5,
            ..Self::default()
        }
    }

    pub fn restart(&mut self) {
        if self.phase < 0.5 {
            self.sub_low = !self.sub_low;
        }
        self.phase = 0.5;
        self.pulse_low = self.phase >= self.narrow;
    }

    pub fn set_threshold(&mut self, narrow: f64, mix: &Mix) {
        self.narrow = narrow;
        let low = self.phase >= narrow;
        if low != self.pulse_low {
            self.pulse_low = low;
            self.step(if low { -mix.pulse } else { mix.pulse }, 0.0);
        }
    }

    pub fn skip(&mut self, cycles: f64) {
        let toggles = libm::floor(self.phase + cycles + 0.5) - libm::floor(self.phase + 0.5);
        if toggles as u64 % 2 == 1 {
            self.sub_low = !self.sub_low;
        }
        let end = self.phase + cycles;
        self.phase = end - libm::floor(end);
        self.pulse_low = self.phase >= self.narrow;
    }

    pub fn next(&mut self, increment: f64, mix: &Mix) -> f64 {
        let mut remaining = increment;
        loop {
            let half: f64 = if self.phase < 0.5 { 0.5 } else { 1.0 };
            let compare = if self.pulse_low { 1.0 } else { self.narrow };
            let target = half.min(compare);
            if self.phase + remaining < target {
                self.phase += remaining;
                break;
            }
            remaining -= target - self.phase;
            let age = (remaining / increment).clamp(0.0, 1.0);
            self.phase = target;
            if target == 0.5 {
                self.sub_low = !self.sub_low;
                self.step(if self.sub_low { -mix.sub } else { mix.sub }, age);
            }
            if target == self.narrow && !self.pulse_low {
                self.pulse_low = true;
                self.step(-mix.pulse, age);
            }
            if target == 1.0 {
                self.phase = 0.0;
                let pulse = if self.pulse_low { mix.pulse } else { 0.0 };
                self.pulse_low = false;
                self.step(mix.saw + pulse, age);
            }
        }
        let naive = -self.phase * mix.saw
            - if self.pulse_low { mix.pulse } else { 0.0 }
            - if self.sub_low { mix.sub } else { 0.0 };
        let smooth = self.naive[0] + self.residual[0];
        self.naive = [self.naive[1], naive];
        self.residual = [self.residual[1], self.residual[2], self.residual[3], 0.0];
        self.restore_treble(smooth)
    }

    fn restore_treble(&mut self, x: f64) -> f64 {
        let [older, middle] = self.history;
        self.history = [middle, x];
        middle + (2.0 * middle - older - x) / 6.0
    }

    fn step(&mut self, height: f64, age: f64) {
        for (slot, offset) in self.residual.iter_mut().zip([-2.0, -1.0, 0.0, 1.0]) {
            let x = age + offset;
            *slot += height * (smooth_step(x) - if x >= 0.0 { 1.0 } else { 0.0 });
        }
    }
}

fn smooth_step(x: f64) -> f64 {
    let distance = x.abs();
    let u = (2.0 - distance).max(0.0);
    let tail = if distance >= 1.0 {
        u * u * u * u / 24.0
    } else {
        let cube = distance * distance * distance;
        0.5 - distance * (2.0 / 3.0) + cube / 3.0 - cube * distance / 8.0
    };
    if x < 0.0 { tail } else { 1.0 - tail }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rising_resets(dco: &mut Dco, increment: f64, n: usize) -> usize {
        let mix = Mix {
            saw: 1.0,
            pulse: 0.0,
            sub: 0.0,
        };
        let mut last = 0.0;
        let mut count = 0;
        for _ in 0..n {
            let v = dco.next(increment, &mix);
            if v > -0.5 && last <= -0.5 {
                count += 1;
            }
            last = v;
        }
        count
    }

    #[test]
    fn period_is_not_rounded_to_samples() {
        let mut dco = Dco::new();
        assert_eq!(rising_resets(&mut dco, 1.0 / 100.37, 100_370 + 50), 1000);
    }

    #[test]
    fn band_limited_step_is_smooth_through_its_centre() {
        assert_eq!(smooth_step(0.0), 0.5);
        let values: Vec<f64> = (-200..=200)
            .map(|i| smooth_step(f64::from(i) / 100.0))
            .collect();
        assert_eq!((values[0], values[400]), (0.0, 1.0));
        assert!(
            values
                .windows(2)
                .all(|w| (0.0..0.007).contains(&(w[1] - w[0])))
        );
    }

    #[test]
    fn sub_is_locked_one_octave_down() {
        let mix = Mix {
            saw: 0.0,
            pulse: 0.0,
            sub: 1.0,
        };
        let mut dco = Dco::new();
        let out: Vec<f64> = (0..4000).map(|_| dco.next(0.01, &mix)).collect();
        for i in 1000..3800 {
            assert!((out[i] - out[i + 200]).abs() < 1e-9);
            assert!((out[i] + out[i + 100] + 1.0).abs() < 1e-9);
        }
    }

    #[test]
    fn skipping_keeps_phase_and_sub_state() {
        let mix = Mix {
            saw: 1.0,
            pulse: 1.0,
            sub: 1.0,
        };
        let (mut a, mut b) = (Dco::new(), Dco::new());
        for _ in 0..777 {
            a.next(0.0123, &mix);
        }
        b.skip(777.0 * 0.0123);
        assert!((a.phase - b.phase).abs() < 1e-9);
        assert_eq!((a.sub_low, a.pulse_low), (b.sub_low, b.pulse_low));
    }
}
