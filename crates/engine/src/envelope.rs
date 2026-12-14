use crate::panel::EnvelopeTimes;

const ATTACK_TARGET: f64 = 1.75;
const SUSTAIN_FULL_SCALE: f64 = 0.97;
const GATE_ATTACK_S: f64 = 0.95e-3;
const GATE_RELEASE_S: f64 = 2.6e-3;
const GATE_RELEASE_TARGET: f64 = -0.11;

#[derive(Clone, Copy, Default, PartialEq)]
enum Stage {
    Attack,
    Decay,
    #[default]
    Release,
}

#[derive(Default)]
pub struct Envelope {
    stage: Stage,
    level: f64,
}

pub struct EnvelopeSteps {
    attack: f64,
    decay: f64,
    release: f64,
    sustain: f64,
}

impl EnvelopeSteps {
    pub fn new(times: &EnvelopeTimes, sample_rate: f64) -> Self {
        Self {
            attack: step(times.attack, sample_rate),
            decay: step(times.decay, sample_rate),
            release: step(times.release, sample_rate),
            sustain: times.sustain * SUSTAIN_FULL_SCALE,
        }
    }
}

fn step(tau: f64, sample_rate: f64) -> f64 {
    -libm::expm1(-1.0 / (tau * sample_rate))
}

impl Envelope {
    pub fn gate_on(&mut self) {
        self.stage = Stage::Attack;
    }

    pub fn gate_off(&mut self) {
        self.stage = Stage::Release;
    }

    pub fn next(&mut self, steps: &EnvelopeSteps) -> f64 {
        match self.stage {
            Stage::Attack => {
                self.level += (ATTACK_TARGET - self.level) * steps.attack;
                if self.level >= 1.0 {
                    self.level = 1.0;
                    self.stage = Stage::Decay;
                }
            }
            Stage::Decay => self.level += (steps.sustain - self.level) * steps.decay,
            Stage::Release => self.level -= self.level * steps.release,
        }
        self.level
    }
}

pub struct GateEnvelope {
    open: bool,
    level: f64,
    rise: f64,
    fall: f64,
}

impl GateEnvelope {
    pub fn new(sample_rate: f64) -> Self {
        Self {
            open: false,
            level: 0.0,
            rise: step(GATE_ATTACK_S, sample_rate),
            fall: step(GATE_RELEASE_S, sample_rate),
        }
    }

    pub fn set(&mut self, open: bool) {
        self.open = open;
    }

    pub fn tick(&mut self) -> f64 {
        self.level = if self.open {
            self.level + (1.0 - self.level) * self.rise
        } else {
            (self.level + (GATE_RELEASE_TARGET - self.level) * self.fall).max(0.0)
        };
        self.level
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 48_000.0;

    fn steps() -> EnvelopeSteps {
        let times = EnvelopeTimes {
            attack: 0.1,
            decay: 0.2,
            sustain: 0.5,
            release: 0.3,
        };
        EnvelopeSteps::new(&times, RATE)
    }

    #[test]
    fn attack_reaches_peak_at_the_circuit_time() {
        let mut env = Envelope::default();
        env.gate_on();
        let samples = (0..).take_while(|_| env.next(&steps()) < 1.0).count();
        let expected = 0.1 * (1.75f64 / 0.75).ln() * RATE;
        assert!((samples as f64 - expected).abs() < 2.0);
    }

    #[test]
    fn retrigger_continues_from_the_present_level() {
        let mut env = Envelope::default();
        env.gate_on();
        for _ in 0..40_000 {
            env.next(&steps());
        }
        env.gate_off();
        let before = env.next(&steps());
        env.gate_on();
        assert!(env.next(&steps()) > before);
    }
}
