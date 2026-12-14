use std::cell::RefCell;

use junox_engine::knobs::{self, linear};
use junox_engine::{ChorusMode, Engine, EnvPolarity, Patch, Phases, PwmSource, Range, VcaMode};

pub const BLOCK: usize = 128;

struct Synth {
    engine: Engine,
    patch: Patch,
    memory: [u8; 18],
    bend: [f64; 3],
    block: [[f32; BLOCK]; 2],
}

thread_local! {
    static SYNTH: RefCell<Option<Synth>> = const { RefCell::new(None) };
}

fn with<R>(action: impl FnOnce(&mut Synth) -> R) -> R {
    SYNTH.with_borrow_mut(|synth| action(synth.as_mut().expect("junox_start comes first")))
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_start(sample_rate: f64, seed: u32) {
    let patch = Patch::default();
    let synth = Synth {
        engine: Engine::new(sample_rate, patch, Phases::default(), u64::from(seed)),
        patch,
        memory: [0; 18],
        bend: [0.0; 3],
        block: [[0.0; BLOCK]; 2],
    };
    SYNTH.set(Some(synth));
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_note_on(key: u32) {
    with(|s| s.engine.note_on(key as u8));
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_note_off(key: u32) {
    with(|s| s.engine.note_off(key as u8));
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_set(control: u32, value: f64) {
    with(|s| {
        match control {
            24..=26 => {
                s.bend[control as usize - 24] = value;
                let [position, to_pitch, to_cutoff] = s.bend;
                s.engine.set_bend(position, to_pitch, to_cutoff);
            }
            _ => {
                turn(&mut s.patch, control, value);
                s.engine.set_patch(s.patch);
            }
        };
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_memory(address: u32, byte: u32) {
    with(|s| s.memory[address as usize] = byte as u8);
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_recall(feet: u32) {
    with(|s| {
        let range = match feet {
            16 => Range::Feet16,
            4 => Range::Feet4,
            _ => Range::Feet8,
        };
        let sliders = std::array::from_fn(|i| s.memory[i]);
        s.patch = Patch::from_memory(sliders, [s.memory[16], s.memory[17]], range);
        s.engine.set_patch(s.patch);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_get(control: u32) -> f64 {
    with(|s| position(&s.patch, control))
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_render(frames: u32) {
    with(|s| {
        let frames = frames as usize;
        let [left, right] = &mut s.block;
        s.engine.render(&mut left[..frames], &mut right[..frames]);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn junox_block(side: u32) -> *const f32 {
    with(|s| s.block[side as usize].as_ptr())
}

pub fn read_block(side: usize, frames: usize) -> Vec<f32> {
    with(|s| s.block[side][..frames].to_vec())
}

fn turn(patch: &mut Patch, control: u32, value: f64) {
    let position = value as usize;
    match control {
        0 => patch.lfo_rate = knobs::lfo_rate(value),
        1 => patch.lfo_delay = knobs::lfo_delay(value),
        2 => patch.dco_lfo = linear(value),
        3 => patch.pwm = linear(value),
        4 => patch.pwm_source = [PwmSource::Lfo, PwmSource::Manual, PwmSource::Env][position],
        5 => patch.range = [Range::Feet16, Range::Feet8, Range::Feet4][position],
        6 => patch.saw = value > 0.5,
        7 => patch.pulse = value > 0.5,
        8 => patch.sub = linear(value),
        9 => patch.noise = linear(value),
        10 => patch.hpf = position.min(3),
        11 => patch.cutoff = linear(value),
        12 => patch.resonance = linear(value),
        13 => patch.vcf_env = linear(value),
        14 => patch.vcf_env_polarity = [EnvPolarity::Positive, EnvPolarity::Negative][position],
        15 => patch.vcf_lfo = linear(value),
        16 => patch.vcf_key = linear(value),
        17 => patch.vca_mode = [VcaMode::Env, VcaMode::Gate][position],
        18 => patch.vca_level = knobs::vca_level(value),
        19 => patch.attack = knobs::attack(value),
        20 => patch.decay = knobs::decay(value),
        21 => patch.sustain = linear(value),
        22 => patch.release = knobs::decay(value),
        23 => {
            patch.chorus = [
                ChorusMode::Off,
                ChorusMode::I,
                ChorusMode::II,
                ChorusMode::Both,
            ][position]
        }
        _ => panic!("no control {control}"),
    }
}

fn position(patch: &Patch, control: u32) -> f64 {
    let at = knobs::slider;
    match control {
        0 => at(patch.lfo_rate, knobs::lfo_rate),
        1 => at(patch.lfo_delay, knobs::lfo_delay),
        2 => at(patch.dco_lfo, linear),
        3 => at(patch.pwm, linear),
        4 => f64::from(patch.pwm_source as u8),
        5 => f64::from(patch.range as u8),
        6 => f64::from(patch.saw),
        7 => f64::from(patch.pulse),
        8 => at(patch.sub, linear),
        9 => at(patch.noise, linear),
        10 => patch.hpf as f64,
        11 => at(patch.cutoff, linear),
        12 => at(patch.resonance, linear),
        13 => at(patch.vcf_env, linear),
        14 => f64::from(patch.vcf_env_polarity as u8),
        15 => at(patch.vcf_lfo, linear),
        16 => at(patch.vcf_key, linear),
        17 => f64::from(patch.vca_mode as u8),
        18 => at(patch.vca_level, linear) - 5.0,
        19 => at(patch.attack, knobs::attack),
        20 => at(patch.decay, knobs::decay),
        21 => at(patch.sustain, linear),
        22 => at(patch.release, knobs::decay),
        23 => f64::from(patch.chorus as u8),
        _ => panic!("no control {control}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_control_reads_back_what_was_set() {
        let mut patch = Patch::default();
        for control in 0..24 {
            let value = match control {
                4 | 5 | 10 | 23 => 2.0,
                6 | 7 | 14 | 17 => 1.0,
                18 => -3.0,
                _ => 6.0,
            };
            turn(&mut patch, control, value);
            assert_eq!(position(&patch, control), value, "control {control}");
        }
    }
}
