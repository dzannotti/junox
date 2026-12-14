const ATTACK_FOOT_OHMS: f64 = 1.8e3;
const LFO_RATE: [(f64, f64); 5] = [
    (0.0, 24.0),
    (2.5, 41.0),
    (5.0, 71.0),
    (7.5, 152.0),
    (10.0, 255.0),
];
const LFO_DELAY: [(f64, f64); 8] = [
    (0.0, 255.0),
    (2.0, 149.0),
    (4.0, 93.0),
    (6.0, 57.0),
    (7.0, 43.0),
    (8.0, 22.0),
    (9.0, 7.0),
    (10.0, 0.0),
];

pub fn linear(slider: f64) -> u8 {
    code(slider * 25.5)
}

pub fn vca_level(slider: f64) -> u8 {
    linear(slider + 5.0)
}

pub fn attack(slider: f64) -> u8 {
    loaded(slider, ATTACK_FOOT_OHMS)
}

pub fn decay(slider: f64) -> u8 {
    loaded(slider, 0.0)
}

pub fn lfo_rate(slider: f64) -> u8 {
    code(crate::panel::interpolate(&LFO_RATE, slider))
}

pub fn lfo_delay(slider: f64) -> u8 {
    code(crate::panel::interpolate(&LFO_DELAY, slider))
}

pub fn slider(code: u8, knob: fn(f64) -> u8) -> f64 {
    let distance = |tenth: &u8| knob(f64::from(*tenth) / 10.0).abs_diff(code);
    f64::from((0..=100).min_by_key(distance).unwrap()) / 10.0
}

fn loaded(slider: f64, foot_ohms: f64) -> u8 {
    let x = slider.clamp(0.0, 10.0) / 10.0;
    let upper = (1.0 - x) * 50e3;
    let upper = upper * 18e3 / (upper + 18e3);
    let lower = x * 50e3 + foot_ohms;
    code(255.0 * lower / (lower + upper))
}

fn code(value: f64) -> u8 {
    libm::round(value.clamp(0.0, 255.0)) as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sliders_write_the_bytes_of_the_factory_tape() {
        let close = |got: u8, tape: u8| got.abs_diff(tape) <= 16;
        for (position, tape) in [(0.0, 31), (2.0, 120), (3.0, 141), (4.0, 162), (6.0, 195)] {
            assert!(
                close(attack(position), tape),
                "attack {position}: {}",
                attack(position)
            );
        }
        for (position, tape) in [(0.0, 0), (2.0, 99), (3.0, 135), (5.0, 180), (8.0, 225)] {
            assert!(
                close(decay(position), tape),
                "decay {position}: {}",
                decay(position)
            );
        }
    }
}
