use std::f64::consts::TAU;

use junox_engine::{ChorusMode, Patch};

use crate::audio::{HARDWARE_RATE, Stereo, hardware};
use crate::measure::{Partial, db, partial, pitch, sounding};
use crate::session::Take;

const A2_HZ: f64 = 109.9;
const HARMONICS: usize = 36;
const PERIODS: f64 = 4.0;
const HOP_S: f64 = 0.02;
const SETTLE_S: f64 = 0.1;
const SPAN_S: f64 = 3.8;

pub struct Ensemble {
    pub file: &'static str,
    pub mode: ChorusMode,
    pub chorus_phase: f64,
    pub limit_null_db: f64,
}

#[derive(Debug)]
pub struct EnsembleMatch {
    pub null_db: f64,
    pub level_db: f64,
    pub chorus_phase: f64,
}

type Spectrogram = Vec<[Partial; HARMONICS]>;

struct Tracks {
    sides: [Spectrogram; 2],
}

fn tracks(audio: &Stereo) -> Tracks {
    let start = sounding(&audio[0]).start + (SETTLE_S * HARDWARE_RATE) as usize;
    let span = (SPAN_S * HARDWARE_RATE) as usize;
    let hz = pitch(&audio[0][start..start + span], A2_HZ);
    let window = (PERIODS * HARDWARE_RATE / hz).round() as usize;
    let hop = HOP_S * HARDWARE_RATE;
    let sides = [0, 1].map(|side| {
        (0..(SPAN_S / HOP_S) as usize)
            .map(|i| start + (i as f64 * hop) as usize)
            .take_while(|at| at + window <= start + span)
            .map(|at| {
                let turn = -TAU * hz * (at - start) as f64 / HARDWARE_RATE;
                std::array::from_fn(|k| {
                    let order = (k + 1) as f64;
                    rotate(
                        partial(&audio[side][at..at + window], hz * order),
                        order * turn,
                    )
                })
            })
            .collect()
    });
    Tracks { sides }
}

fn rotate((re, im): Partial, angle: f64) -> Partial {
    let (s, c) = angle.sin_cos();
    (re * c - im * s, re * s + im * c)
}

struct Fit {
    null_db: f64,
    level_db: f64,
}

fn fit(real: &Tracks, model: &Tracks, offset: f64, drift: f64) -> Fit {
    let (mut common, mut own, mut total) = (0.0, 0.0, 0.0);
    let middle = real.sides[0].len() as f64 / 2.0;
    for (real, model) in real.sides.iter().zip(&model.sides) {
        for (i, (r, m)) in real.iter().zip(model).enumerate() {
            let turn = offset + drift * (i as f64 - middle);
            for k in 0..HARMONICS {
                let m = rotate(m[k], turn * (k + 1) as f64);
                common += r[k].0 * m.0 + r[k].1 * m.1;
                own += m.0 * m.0 + m.1 * m.1;
                total += r[k].0.powi(2) + r[k].1.powi(2);
            }
        }
    }
    let gain = common / own;
    Fit {
        null_db: 10.0 * (1.0 - gain * common / total).log10(),
        level_db: -db(gain),
    }
}

fn minimise(
    centre: f64,
    reach: f64,
    steps: i32,
    rounds: u32,
    f: impl Fn(f64) -> f64,
) -> (f64, f64) {
    let mut best = (centre, f(centre));
    for round in 0..rounds {
        let middle = best.0;
        let reach = reach * (2.0 / f64::from(steps)).powi(round as i32);
        for i in -steps..=steps {
            let x = middle + reach * f64::from(i) / f64::from(steps);
            let y = f(x);
            if y < best.1 {
                best = (x, y);
            }
        }
    }
    best
}

fn aligned(real: &Tracks, model: &Tracks) -> Fit {
    let (mut offset, mut drift) = (0.0, 0.0);
    let mut reach = TAU / 2.0;
    for _ in 0..4 {
        (offset, _) = minimise(offset, reach, 60, 2, |o| fit(real, model, o, drift).null_db);
        (drift, _) = minimise(drift, 2e-3, 20, 3, |d| fit(real, model, offset, d).null_db);
        reach = 0.05;
    }
    fit(real, model, offset, drift)
}

impl Ensemble {
    fn render(&self, chorus_phase: f64) -> Tracks {
        let patch = Patch {
            chorus: self.mode,
            ..Patch::default()
        };
        let mut take = Take::new(patch, &[45]).gate(9.0, SPAN_S + 2.0 * SETTLE_S);
        take.phases.chorus = chorus_phase;
        tracks(&take.record())
    }

    pub fn run(&self) -> EnsembleMatch {
        self.at(&tracks(&hardware(self.file)), self.chorus_phase)
    }

    fn at(&self, real: &Tracks, chorus_phase: f64) -> EnsembleMatch {
        let Fit { null_db, level_db } = aligned(real, &self.render(chorus_phase));
        EnsembleMatch {
            null_db,
            level_db,
            chorus_phase,
        }
    }

    pub fn settle(&self) -> EnsembleMatch {
        let real = tracks(&hardware(self.file));
        let mut best = self.at(&real, self.chorus_phase);
        let mut reach = 0.5;
        for steps in [12, 4, 4, 4] {
            let centre = best.chorus_phase;
            for i in -steps..=steps {
                let trial = self.at(&real, centre + reach * f64::from(i) / f64::from(steps));
                if trial.null_db < best.null_db {
                    best = trial;
                }
            }
            reach /= f64::from(steps) * 0.7;
        }
        best
    }
}

pub fn ensembles() -> Vec<Ensemble> {
    let case = |file, mode, chorus_phase, limit_null_db| Ensemble {
        file,
        mode,
        chorus_phase,
        limit_null_db,
    };
    vec![
        case("chorus/saw-a2-off", ChorusMode::Off, 0.0, -33.0),
        case("chorus/saw-a2-chorus-1", ChorusMode::I, 0.0852, -30.0),
        case("chorus/saw-a2-chorus-2", ChorusMode::II, -0.0202, -30.0),
        case("chorus/saw-a2-chorus-1-2", ChorusMode::Both, 0.1197, -35.0),
    ]
}
