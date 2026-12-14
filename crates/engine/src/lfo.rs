#[derive(Clone, Copy, PartialEq)]
enum Delay {
    Hold(f64),
    Fade(f64),
    Open,
}

pub struct Lfo {
    phase: f64,
    delay: Delay,
}

pub struct LfoOutput {
    pub triangle: f64,
    pub pitch: f64,
    pub cutoff: f64,
}

impl Lfo {
    pub fn new(phase: f64) -> Self {
        Self {
            phase,
            delay: Delay::Open,
        }
    }

    pub fn restart_delay(&mut self) {
        self.delay = Delay::Hold(0.0);
    }

    pub fn next(&mut self, rate_hz: f64, (hold, fade): (f64, f64), dt: f64) -> LfoOutput {
        self.phase += rate_hz * dt;
        self.phase -= libm::floor(self.phase);
        let triangle = 1.0 - 4.0 * (self.phase - 0.5).abs();
        let depth = self.depth(hold, fade, dt);
        let rounded = libm::tanh(1.9 * triangle) / 0.956;
        LfoOutput {
            triangle,
            pitch: depth * libm::tanh(0.72 * rounded) / 0.617,
            cutoff: depth * rounded,
        }
    }

    fn depth(&mut self, hold: f64, fade: f64, dt: f64) -> f64 {
        match self.delay {
            Delay::Hold(t) if t < hold => {
                self.delay = Delay::Hold(t + dt);
                0.0
            }
            Delay::Hold(_) => {
                self.delay = Delay::Fade(0.0);
                0.0
            }
            Delay::Fade(level) => {
                let level = level + dt / fade.max(dt);
                self.delay = if level < 1.0 {
                    Delay::Fade(level)
                } else {
                    Delay::Open
                };
                level.min(1.0)
            }
            Delay::Open => 1.0,
        }
    }
}
