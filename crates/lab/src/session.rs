use junox_engine::onepole::OnePole;
use junox_engine::{Engine, Patch, Phases};

use crate::audio::{HARDWARE_RATE, Stereo};

const INTERFACE_HIGHPASS_HZ: f64 = 6.2;

pub struct Take {
    pub patch: Patch,
    pub keys: &'static [u8],
    pub gate_s: f64,
    pub length_s: f64,
    pub phases: Phases,
    pub bend: Option<f64>,
}

impl Take {
    pub fn new(patch: Patch, keys: &'static [u8]) -> Self {
        Self {
            patch,
            keys,
            gate_s: 2.0,
            length_s: 2.0,
            phases: Phases::default(),
            bend: None,
        }
    }

    pub fn gate(self, gate_s: f64, length_s: f64) -> Self {
        Self {
            gate_s,
            length_s,
            ..self
        }
    }

    pub fn record(&self) -> Stereo {
        let mut engine = Engine::new(HARDWARE_RATE, self.patch, self.phases, 1).without_hiss();
        if let Some(bend) = self.bend {
            engine.set_bend(bend, 10.0, 0.0);
        }
        for &key in self.keys {
            engine.note_on(key);
        }
        let mut interface = [OnePole::new(INTERFACE_HIGHPASS_HZ, HARDWARE_RATE); 2];
        let mut out = [Vec::new(), Vec::new()];
        for i in 0..(self.length_s * HARDWARE_RATE) as usize {
            if i == (self.gate_s * HARDWARE_RATE) as usize {
                self.keys.iter().for_each(|&key| engine.note_off(key));
            }
            let frame = engine.frame();
            for side in 0..2 {
                out[side].push(interface[side].high(frame[side]));
            }
        }
        out
    }
}
