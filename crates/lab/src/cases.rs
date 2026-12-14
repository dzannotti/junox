use junox_engine::knobs::{self, linear};
use junox_engine::{Patch, Range};

use crate::audio::hardware;
use crate::measure::{ToneMatch, compare_tone, steady};
use crate::session::Take;

pub struct Tone {
    pub file: &'static str,
    pub patch: Patch,
    pub key: u8,
    pub hz: f64,
    pub highest_hz: f64,
    pub bend: Option<f64>,
    pub limit: Limit,
}

#[derive(Clone, Copy)]
pub struct Limit {
    pub cents: f64,
    pub level_db: f64,
    pub harmonic_rms_db: f64,
    pub worst_db: f64,
}

const SOURCE: Limit = Limit {
    cents: 0.5,
    level_db: 0.7,
    harmonic_rms_db: 0.6,
    worst_db: 1.4,
};
const DRIVEN: Limit = Limit {
    harmonic_rms_db: 0.9,
    worst_db: 1.9,
    ..SOURCE
};
const RESONANT: Limit = Limit {
    harmonic_rms_db: 1.6,
    worst_db: 3.0,
    ..SOURCE
};
const PITCH: Limit = Limit {
    harmonic_rms_db: f64::INFINITY,
    worst_db: f64::INFINITY,
    ..SOURCE
};

pub fn pole_code(hz: f64) -> u8 {
    const FIRST_STAGE_IS_LOWER: f64 = 1.0115;
    linear(3.0 + (hz * FIRST_STAGE_IS_LOWER / 270.0).log2() / 1.36)
}

pub fn feedback_code(k: f64) -> u8 {
    linear(2.0 * (0.58 + 4.42 * k / 4.33))
}

pub fn tones() -> Vec<Tone> {
    let base = Patch::default();
    let pulse = Patch {
        saw: false,
        pulse: true,
        ..base
    };
    let low = Patch {
        range: Range::Feet16,
        ..base
    };
    let tone = |file, patch, key, hz| Tone {
        file,
        patch,
        key,
        hz,
        highest_hz: 15_000.0,
        bend: None,
        limit: SOURCE,
    };
    vec![
        Tone {
            bend: Some(-1.0),
            limit: PITCH,
            ..tone("modulation/bender-dco-10-left", pulse, 69, 285.0)
        },
        tone("dco/saw-a1-55hz", low, 45, 55.0),
        tone("dco/saw-a4-440hz", base, 69, 440.0),
        tone(
            "dco/saw-a7-3520hz",
            Patch {
                range: Range::Feet4,
                ..base
            },
            93,
            3520.0,
        ),
        tone("dco/pulse-a4-pwm-0", pulse, 69, 440.0),
        tone(
            "dco/pulse-a4-pwm-5",
            Patch {
                pwm: linear(5.0),
                ..pulse
            },
            69,
            440.0,
        ),
        tone(
            "dco/pulse-a4-pwm-10",
            Patch {
                pwm: linear(10.0),
                ..pulse
            },
            69,
            440.0,
        ),
        tone(
            "dco/sub-a4-level-10",
            Patch {
                saw: false,
                sub: linear(10.0),
                ..base
            },
            69,
            220.0,
        ),
        tone(
            "dco/mix-pulse-saw-a4",
            Patch { saw: true, ..pulse },
            69,
            440.0,
        ),
        tone(
            "dco/mix-pulse-saw-sub10-a4",
            Patch {
                saw: true,
                sub: linear(10.0),
                ..pulse
            },
            69,
            220.0,
        ),
        Tone {
            limit: DRIVEN,
            ..tone(
                "vca/level-slider-minus-5",
                Patch {
                    saw: true,
                    vca_level: knobs::vca_level(-5.0),
                    ..pulse
                },
                69,
                440.0,
            )
        },
        tone("hpf/position-0-a2", base, 45, 110.0),
        tone("hpf/position-1-a2", Patch { hpf: 1, ..base }, 45, 110.0),
        tone("hpf/position-2-a2", Patch { hpf: 2, ..base }, 45, 110.0),
        tone("hpf/position-3-a2", Patch { hpf: 3, ..base }, 45, 110.0),
        tone(
            "vcf/cutoff-7-5-a1",
            Patch {
                cutoff: pole_code(15_360.0),
                ..low
            },
            45,
            55.0,
        ),
        tone(
            "vcf/cutoff-5-a1",
            Patch {
                cutoff: pole_code(1346.0),
                ..low
            },
            45,
            55.0,
        ),
        tone(
            "vcf/cutoff-2-5-a1",
            Patch {
                cutoff: pole_code(64.9),
                ..low
            },
            45,
            55.0,
        ),
        Tone {
            limit: RESONANT,
            ..tone(
                "vcf/resonance-5-cutoff-2-5-a1",
                Patch {
                    cutoff: pole_code(64.9),
                    resonance: feedback_code(1.78),
                    ..low
                },
                45,
                55.0,
            )
        },
        Tone {
            limit: RESONANT,
            ..tone(
                "vcf/resonance-7-5-cutoff-2-5-a1",
                Patch {
                    cutoff: pole_code(64.9),
                    resonance: feedback_code(3.32),
                    ..low
                },
                45,
                55.0,
            )
        },
        Tone {
            limit: RESONANT,
            ..tone(
                "vcf/resonance-10-cutoff-2-5-a1",
                Patch {
                    cutoff: pole_code(64.9),
                    resonance: feedback_code(3.85),
                    ..low
                },
                45,
                55.0,
            )
        },
    ]
}

impl Limit {
    pub fn holds(&self, m: &ToneMatch) -> bool {
        m.cents.abs() <= self.cents
            && m.level_db.abs() <= self.level_db
            && m.harmonic_rms_db <= self.harmonic_rms_db
            && m.worst.1.abs() <= self.worst_db
    }
}

impl Tone {
    pub fn run(&self) -> ToneMatch {
        let floor_db = -95.0;
        let keys = std::slice::from_ref(Box::leak(Box::new(self.key)));
        let mut take = Take::new(self.patch, keys);
        take.bend = self.bend;
        let model = take.record();
        let real = hardware(self.file);
        compare_tone(
            steady(&real[0]),
            steady(&model[0]),
            self.hz,
            self.highest_hz,
            floor_db,
        )
    }
}
