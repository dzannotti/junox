use std::f64::consts::PI;

use crate::tanh::tanh;
use crate::unit::VCF_POLE_CEILING_HZ;

const PAIR_VOLTS: f64 = 0.0517;
const STAGE_DIVIDER: f64 = 560.0 / (68_000.0 + 2.0 * 560.0);
const STAGE_DRIVE: f64 = STAGE_DIVIDER / PAIR_VOLTS;
const INPUT_NODE_OHMS: f64 = 526.2;
const INPUT_DRIVE: f64 = INPUT_NODE_OHMS / 10e3 / PAIR_VOLTS;
const INPUT_FEEDBACK_DRIVE: f64 = INPUT_NODE_OHMS / 68e3 / PAIR_VOLTS;
const RESONANCE_DRIVE: f64 = INPUT_NODE_OHMS / 1004.9;
const RESONANCE_FROM_INPUT: f64 = 0.030928 / PAIR_VOLTS;
const RESONANCE_FROM_OUTPUT: f64 = 0.014778 / PAIR_VOLTS;
const MATCHED_BELOW_HZ: f64 = 12_000.0;
const RINGS_ABOVE: f64 = 3.8;
const MAX_ITERATIONS: usize = 12;
const TOLERANCE_VOLTS: f64 = 1e-7;

#[derive(Default)]
pub struct Vcf {
    integrator: [f64; 4],
    volts: [f64; 4],
    slew: f64,
}

impl Vcf {
    pub fn set_pole(&mut self, hz: f64, sample_rate: f64) {
        let pole = hz.clamp(1.0, VCF_POLE_CEILING_HZ);
        let matched = pole.min(MATCHED_BELOW_HZ);
        self.slew = pole / matched * libm::tan(PI * matched / sample_rate) / STAGE_DRIVE;
    }

    pub fn next(&mut self, input: f64, feedback: f64) -> f64 {
        let w = self.slew;
        let s = self.integrator;
        let mut v = self.volts;
        for _ in 0..MAX_ITERATIONS {
            let (resonance, resonance_slope) =
                pair(RESONANCE_FROM_INPUT * input - RESONANCE_FROM_OUTPUT * v[3]);
            let drive = INPUT_DRIVE * input
                + INPUT_FEEDBACK_DRIVE * v[0]
                + RESONANCE_DRIVE * feedback * resonance;
            let (current, slope) = pair(drive);
            let pivot = 1.0 + w * slope * INPUT_FEEDBACK_DRIVE;
            let loop_gain =
                -w * slope * RESONANCE_DRIVE * feedback * resonance_slope * RESONANCE_FROM_OUTPUT;
            let first = v[0] - s[0] + w * current;

            let mut offset = [0.0; 4];
            let mut gain = [1.0; 4];
            for n in 1..4 {
                let (current, slope) = pair(STAGE_DRIVE * (v[n - 1] + v[n]));
                let coupling = w * slope * STAGE_DRIVE;
                let error = v[n] - s[n] + w * current;
                offset[n] = -(error + coupling * offset[n - 1]) / (1.0 + coupling);
                gain[n] = -coupling * gain[n - 1] / (1.0 + coupling);
            }
            let step = -(first + loop_gain * offset[3]) / (pivot + loop_gain * gain[3]);

            let mut largest = 0.0f64;
            for n in 0..4 {
                let change = offset[n] + gain[n] * step;
                v[n] += change;
                largest = largest.max(change.abs());
            }
            if largest < TOLERANCE_VOLTS {
                break;
            }
        }
        for n in 0..4 {
            self.integrator[n] = 2.0 * v[n] - s[n];
        }
        self.volts = v;
        v[3]
    }

    pub fn rings(feedback: f64) -> bool {
        feedback > RINGS_ABOVE
    }

    pub fn reset(&mut self) {
        self.integrator = [0.0; 4];
        self.volts = [0.0; 4];
    }
}

fn pair(x: f64) -> (f64, f64) {
    let y = tanh(x);
    (y, 1.0 - y * y)
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 176_400.0;

    fn gain_db(pole: f64, feedback: f64, hz: f64) -> f64 {
        let mut vcf = Vcf::default();
        vcf.set_pole(pole, RATE);
        let n = (RATE * 0.5) as usize;
        let (mut re, mut im) = (0.0, 0.0);
        for i in 0..2 * n {
            let a = 2.0 * PI * hz * i as f64 / RATE;
            let y = vcf.next(1e-4 * a.sin(), feedback);
            if i >= n {
                re += y * a.sin();
                im += y * a.cos();
            }
        }
        20.0 * (re.hypot(im) * 2.0 / n as f64 / 1e-4).log10()
    }

    #[test]
    fn passband_gain_matches_the_circuit() {
        for k in [0.0f64, 1.0, 2.0, 3.0] {
            let circuit = 20.0 * ((6.8 + 2.093 * k) / (1.0 + k)).log10();
            let got = gain_db(2000.0, k, 20.0);
            assert!(
                (got - circuit).abs() < 0.1,
                "k {k}: {got} against {circuit}"
            );
        }
    }

    #[test]
    fn four_poles_give_twelve_db_at_the_pole() {
        let drop = gain_db(1000.0, 0.0, 10.0) - gain_db(1000.0, 0.0, 1000.0);
        assert!((drop - 12.04).abs() < 0.25, "{drop}");
    }

    fn ringing(feedback: f64) -> f64 {
        let mut vcf = Vcf::default();
        vcf.set_pole(500.0, RATE);
        vcf.next(0.05, feedback);
        let mut peak = 0.0f64;
        for i in 0..(3.0 * RATE) as usize {
            let y = vcf.next(0.0, feedback);
            if i as f64 > 2.9 * RATE {
                peak = peak.max(y.abs());
            }
        }
        peak
    }

    #[test]
    fn oscillation_starts_at_feedback_four() {
        assert!(ringing(3.9) < 1e-3);
        assert!(ringing(4.1) > 0.1);
    }
}
