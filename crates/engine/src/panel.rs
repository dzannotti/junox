use crate::patch::{Patch, PwmSource};
use crate::unit::VCF_POLE_AT_SLIDER_3_HZ;

pub const PANEL_LOOP_S: f64 = 7.2e-3;

const REFERENCE_VOLTS: f64 = 5.0;
const JUNCTION_VOLTS: f64 = 0.58;
const PWM_SQUARE_VOLTS: f64 = 6.0;
const PWM_SPAN_VOLTS: f64 = 5.42;
const PWM_CLAMP_VOLTS: f64 = 0.39;
const LFO_HOLD_S: [(f64, f64); 5] = [
    (0.0, 2.50),
    (32.0, 1.03),
    (72.0, 0.40),
    (130.0, 0.055),
    (255.0, 0.0013),
];
const LFO_FADE_S: [(f64, f64); 5] = [
    (0.0, 1.32),
    (32.0, 0.55),
    (72.0, 0.215),
    (130.0, 0.06),
    (255.0, 0.0015),
];

pub struct EnvelopeTimes {
    pub attack: f64,
    pub decay: f64,
    pub sustain: f64,
    pub release: f64,
}

pub fn volts(code: u8) -> f64 {
    REFERENCE_VOLTS * f64::from(code) / 255.0
}

pub fn transistor_depth(volts: f64) -> f64 {
    ((volts - JUNCTION_VOLTS) / (REFERENCE_VOLTS - JUNCTION_VOLTS)).max(0.0)
}

pub fn audio_taper(slider: f64) -> f64 {
    const HALF_WAY: f64 = 0.18;
    libm::pow(slider.clamp(0.0, 10.0) / 10.0, -libm::log2(HALF_WAY))
}

pub fn envelope_times(patch: &Patch) -> EnvelopeTimes {
    EnvelopeTimes {
        attack: 3.86 * rate_factor(patch.attack),
        decay: 5.36 * rate_factor(patch.decay),
        sustain: volts(patch.sustain) / REFERENCE_VOLTS,
        release: 5.36 * rate_factor(patch.release),
    }
}

fn rate_factor(code: u8) -> f64 {
    const PER_VOLT: f64 = 2.0;
    const SHORTEST: f64 = 1.1e-4;
    libm::exp(-PER_VOLT * (REFERENCE_VOLTS - volts(code))).max(SHORTEST)
}

pub fn resonance_feedback(volts: f64) -> f64 {
    4.33 * transistor_depth(volts)
}

pub fn cutoff_octaves(volts: f64) -> f64 {
    1.36 * (2.0 * volts - 3.0)
}

pub fn pole_hz(octaves: f64) -> f64 {
    VCF_POLE_AT_SLIDER_3_HZ * libm::exp2(octaves)
}

pub fn narrow_fraction(volts: f64, source: PwmSource, triangle: f64, envelope: f64) -> f64 {
    let source = match source {
        PwmSource::Manual => 1.0,
        PwmSource::Lfo => 0.487 * (1.0 + triangle),
        PwmSource::Env => 1.03 * envelope,
    };
    let threshold = PWM_SQUARE_VOLTS - PWM_SPAN_VOLTS * transistor_depth(volts) * source;
    threshold.max(PWM_CLAMP_VOLTS) / crate::dco::SAW_VOLTS
}

pub fn sub_level(volts: f64) -> f64 {
    ((2.52 * volts - 0.5) / 12.1).max(0.0)
}

pub fn lfo_rate_hz(volts: f64) -> f64 {
    const FASTEST_HZ: f64 = 22.1;
    const JUNCTION: f64 = 0.735;
    const KNEE: f64 = 0.18;
    let drive = KNEE * libm::log1p(libm::exp((volts - JUNCTION) / KNEE));
    FASTEST_HZ * drive / (REFERENCE_VOLTS - JUNCTION)
}

pub fn lfo_delay_s(code: u8) -> (f64, f64) {
    let time = |points: [(f64, f64); 5]| {
        let logs = points.map(|(code, seconds)| (code, libm::log(seconds)));
        libm::exp(interpolate(&logs, f64::from(code)))
    };
    (time(LFO_HOLD_S), time(LFO_FADE_S))
}

pub fn interpolate(points: &[(f64, f64)], x: f64) -> f64 {
    let last = points.len() - 2;
    let i = points[1..=last].iter().take_while(|p| p.0 <= x).count();
    let ((x0, y0), (x1, y1)) = (points[i], points[i + 1]);
    y0 + (y1 - y0) * (x - x0) / (x1 - x0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn envelope_codes_cover_the_specified_times() {
        let at = |code| {
            envelope_times(&Patch {
                attack: code,
                decay: code,
                ..Patch::default()
            })
        };
        let to_peak = |tau: f64| tau * (1.75f64 / 0.75).ln();
        assert!(to_peak(at(0).attack) < 1e-3);
        assert!((3.0..3.5).contains(&to_peak(at(255).attack)));
        assert!(at(0).decay < 1e-3);
        assert!((at(255).decay * 10f64.ln() - 12.0).abs() < 0.5);
    }

    #[test]
    fn pulse_never_closes() {
        for source in [PwmSource::Manual, PwmSource::Lfo, PwmSource::Env] {
            assert!(narrow_fraction(5.0, source, 1.0, 1.0) > 0.03);
        }
    }
}
