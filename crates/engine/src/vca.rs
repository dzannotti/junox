use crate::tanh::tanh;

const FULL_SCALE_VOLTS: f64 = 47e3 * 0.9 * 189e-6;
const INPUT_DRIVE: f64 = 0.0068 / 0.0517;
const THRESHOLD: f64 = 0.020;
const KNEE: f64 = 0.0025;
const SILENT: f64 = 1e-6;

pub fn envelope_gain(level: f64) -> f64 {
    let over = (level - THRESHOLD) / KNEE;
    let gain = if over > 40.0 {
        over * KNEE
    } else {
        KNEE * libm::log1p(libm::exp(over))
    };
    let gain = gain / (1.0 - THRESHOLD);
    if gain < SILENT { 0.0 } else { gain }
}

pub fn amplify(volts: f64, gain: f64) -> f64 {
    FULL_SCALE_VOLTS * gain * tanh(INPUT_DRIVE * volts)
}

pub fn level_gain(control_volts: f64) -> f64 {
    const DB_AT_CENTRE: f64 = -6.54 + 4.36 * 2.5;
    const DB_PER_VOLT: f64 = 3.8;
    libm::pow(
        10.0,
        (DB_AT_CENTRE + DB_PER_VOLT * (control_volts - 2.5)) / 20.0,
    )
}
