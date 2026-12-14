use std::f64::consts::PI;

#[derive(Clone, Copy, Default)]
pub struct OnePole {
    coefficient: f64,
    state: f64,
}

impl OnePole {
    pub fn new(corner_hz: f64, sample_rate: f64) -> Self {
        let g = libm::tan(PI * corner_hz / sample_rate);
        Self {
            coefficient: g / (1.0 + g),
            state: 0.0,
        }
    }

    pub fn low(&mut self, x: f64) -> f64 {
        let v = self.coefficient * (x - self.state);
        let y = v + self.state;
        self.state = y + v;
        y
    }

    pub fn high(&mut self, x: f64) -> f64 {
        x - self.low(x)
    }
}
