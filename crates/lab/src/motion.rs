use std::f64::consts::TAU;

use junox_engine::knobs::{self, linear};
use junox_engine::panel::{self, EnvelopeTimes};
use junox_engine::{EnvPolarity, Patch, PwmSource, VcaMode};

use crate::audio::{HARDWARE_RATE, hardware};
use crate::measure::{cents, db, partial, size};
use crate::session::Take;

const HOP_S: f64 = 0.005;
const PERIODS: f64 = 4.0;
const FLOOR_DBFS: f64 = -85.0;
const TRACKED: [usize; 7] = [1, 3, 5, 9, 15, 21, 31];
const WIDTH_HARMONICS: usize = 5;
const A4_HZ: f64 = 439.75;

#[derive(Clone)]
pub struct Motion {
    pub file: &'static str,
    pub patch: Patch,
    pub gate_s: f64,
    pub span_s: f64,
    pub lfo_phase: f64,
    pub unknown: &'static [Knob],
    pub limit_rms: f64,
    pub metric: Metric,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Metric {
    Db,
    PercentOfOpenPulse,
    Cents,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Knob {
    KeyUp,
    LfoPhase,
    LfoRate,
    LfoDepth,
    LfoDelay,
    Cutoff,
    EnvDepth,
    Attack,
    Decay,
    Sustain,
    Release,
}

impl Knob {
    fn turn(self, m: &mut Motion, amount: f64) {
        let patch = &mut m.patch;
        let (code, reach) = match self {
            Knob::KeyUp => return m.gate_s += 0.3 * amount,
            Knob::LfoPhase => return m.lfo_phase += 0.5 * amount,
            Knob::LfoRate => (&mut patch.lfo_rate, 10.0),
            Knob::LfoDepth => (&mut patch.vcf_lfo, 20.0),
            Knob::LfoDelay => (&mut patch.lfo_delay, 8.0),
            Knob::Cutoff => (&mut patch.cutoff, 25.0),
            Knob::EnvDepth => (&mut patch.vcf_env, 20.0),
            Knob::Attack => (&mut patch.attack, 12.0),
            Knob::Decay => (&mut patch.decay, 12.0),
            Knob::Sustain => (&mut patch.sustain, 10.0),
            Knob::Release => (&mut patch.release, 12.0),
        };
        let step = (reach * amount).abs().max(1.0).copysign(amount);
        *code = (f64::from(*code) + step).round().clamp(0.0, 255.0) as u8;
    }

    fn value(self, m: &Motion) -> f64 {
        let code = match self {
            Knob::KeyUp => return m.gate_s,
            Knob::LfoPhase => return m.lfo_phase,
            Knob::LfoRate => m.patch.lfo_rate,
            Knob::LfoDepth => m.patch.vcf_lfo,
            Knob::LfoDelay => m.patch.lfo_delay,
            Knob::Cutoff => m.patch.cutoff,
            Knob::EnvDepth => m.patch.vcf_env,
            Knob::Attack => m.patch.attack,
            Knob::Decay => m.patch.decay,
            Knob::Sustain => m.patch.sustain,
            Knob::Release => m.patch.release,
        };
        f64::from(code)
    }
}

type Track = Vec<[f64; TRACKED.len()]>;

fn local_cents(x: &[f64]) -> f64 {
    let hop = x.len() / 5;
    let (a, b) = (
        partial(&x[..4 * hop], A4_HZ),
        partial(&x[hop..5 * hop], A4_HZ),
    );
    let expected = TAU * A4_HZ * hop as f64 / HARDWARE_RATE;
    let turn = b.1.atan2(b.0) - a.1.atan2(a.0) - expected;
    let turn = turn - TAU * (turn / TAU).round();
    cents(A4_HZ + turn * HARDWARE_RATE / (TAU * hop as f64), A4_HZ)
}

fn track(metric: Metric, x: &[f64], start: usize, frames: usize) -> Track {
    let hop = (HOP_S * HARDWARE_RATE) as usize;
    let window = (PERIODS * HARDWARE_RATE / A4_HZ).round() as usize;
    (0..frames)
        .map(|i| start + i * hop)
        .take_while(|a| a + window <= x.len())
        .map(|a| &x[a..a + window])
        .map(|x| match metric {
            Metric::Cents => [local_cents(x); TRACKED.len()],
            _ => {
                let hz = A4_HZ * 2f64.powf(local_cents(x) / 1200.0);
                TRACKED.map(|k| db(size(partial(x, hz * k as f64))))
            }
        })
        .collect()
}

fn onset(x: &[f64]) -> usize {
    let peak = x.iter().fold(0.0f64, |a, b| a.max(b.abs()));
    x.iter().position(|v| v.abs() > 0.02 * peak).unwrap()
}

fn open_pulse_db(k: usize) -> f64 {
    -13.2 - 20.0 * (TRACKED[k] as f64).log10()
}

fn difference(metric: Metric, real: &Track, model: &Track) -> f64 {
    let (mut sum, mut count) = (0.0, 0.0);
    for (r, m) in real.iter().zip(model) {
        for (k, (r, m)) in r.iter().zip(m).enumerate() {
            let e = match metric {
                Metric::Db if *r <= FLOOR_DBFS + 10.0 => continue,
                Metric::Db => m.max(FLOOR_DBFS) - r,
                Metric::Cents if k > 0 => continue,
                Metric::Cents => m - r,
                Metric::PercentOfOpenPulse if TRACKED[k] > WIDTH_HARMONICS => continue,
                Metric::PercentOfOpenPulse => {
                    let linear = |db: f64| 100.0 * 10f64.powf((db - open_pulse_db(k)) / 20.0);
                    linear(*m) - linear(*r)
                }
            };
            sum += e * e;
            count += 1.0;
        }
    }
    f64::sqrt(sum / count)
}

impl Motion {
    fn frames(&self) -> usize {
        (self.span_s / HOP_S) as usize
    }

    fn real(&self) -> Track {
        let [real, _] = hardware(self.file);
        track(self.metric, &real, onset(&real), self.frames())
    }

    fn against(&self, real: &Track) -> f64 {
        let mut take = Take::new(self.patch, &[69]).gate(self.gate_s, self.span_s + 0.1);
        take.phases.lfo = self.lfo_phase;
        let [model, _] = take.record();
        difference(
            self.metric,
            real,
            &track(self.metric, &model, onset(&model), self.frames()),
        )
    }

    pub fn run(&self) -> f64 {
        self.against(&self.real())
    }

    pub fn settle(&self) -> (Motion, f64) {
        let real = self.real();
        let mut best = (self.clone(), self.against(&real));
        for round in 0..9 {
            for &knob in self.unknown {
                let centre = best.0.clone();
                for i in (-5..=5).filter(|i| *i != 0) {
                    let mut trial = centre.clone();
                    knob.turn(&mut trial, 0.6f64.powi(round) * f64::from(i) / 5.0);
                    let error = trial.against(&real);
                    if error < best.1 {
                        best = (trial, error);
                    }
                }
            }
        }
        best
    }

    pub fn unknown_values(&self) -> Vec<(Knob, f64)> {
        self.unknown.iter().map(|k| (*k, k.value(self))).collect()
    }
}

fn nearest(tau: f64, time: fn(&EnvelopeTimes) -> f64) -> u8 {
    let distance = |code: &u8| {
        let patch = Patch {
            attack: *code,
            decay: *code,
            ..Patch::default()
        };
        (time(&panel::envelope_times(&patch)) / tau).ln().abs()
    };
    (0..=255)
        .min_by(|a, b| distance(a).total_cmp(&distance(b)))
        .unwrap()
}

pub fn motions() -> Vec<Motion> {
    let envelope = |a: f64, d: f64, s: f64, r: f64| Patch {
        saw: false,
        pulse: true,
        vca_mode: VcaMode::Env,
        attack: nearest(a, |t| t.attack),
        decay: nearest(d, |t| t.decay),
        sustain: linear(s / 0.97 * 10.0),
        release: nearest(r, |t| t.decay),
        ..Patch::default()
    };
    let shape = |file, patch, gate_s, span_s| Motion {
        file,
        patch,
        gate_s,
        span_s,
        lfo_phase: 0.0,
        unknown: &[Knob::KeyUp],
        limit_rms: 1.0,
        metric: Metric::Db,
    };
    let pulse = Patch {
        saw: false,
        pulse: true,
        ..Patch::default()
    };
    let env = |[attack, decay, sustain, release]: [f64; 4]| Patch {
        vca_mode: VcaMode::Env,
        attack: knobs::attack(attack),
        decay: knobs::decay(decay),
        sustain: linear(sustain),
        release: knobs::decay(release),
        ..pulse
    };
    let vibrato = |file, lfo_rate, lfo_delay, unknown, span_s, lfo_phase, limit_rms| Motion {
        unknown,
        lfo_phase,
        limit_rms,
        metric: Metric::Cents,
        ..shape(
            file,
            Patch {
                dco_lfo: linear(10.0),
                lfo_rate: knobs::lfo_rate(lfo_rate),
                lfo_delay: knobs::lfo_delay(lfo_delay),
                ..pulse
            },
            9.0,
            span_s,
        )
    };
    const VIBRATO: &[Knob] = &[Knob::LfoPhase, Knob::LfoRate];
    const DELAYED: &[Knob] = &[Knob::LfoPhase, Knob::LfoRate, Knob::LfoDelay];
    vec![
        vibrato(
            "lfo/rate-2-5-dco-depth-10",
            2.5,
            0.0,
            VIBRATO,
            2.1,
            -0.229,
            10.0,
        ),
        vibrato(
            "lfo/rate-10-dco-depth-10",
            10.0,
            0.0,
            VIBRATO,
            0.5,
            -0.175,
            20.0,
        ),
        vibrato("lfo/delay-10", 10.0, 10.0, DELAYED, 3.2, 0.447, 5.0),
        shape(
            "envelope/attack-0-decay-5-sustain-5",
            envelope(5e-4, 0.303, 0.496, 0.381),
            3.937,
            5.3,
        ),
        shape(
            "envelope/attack-10",
            envelope(3.862, 0.303, 0.496, 0.381),
            4.159,
            5.1,
        ),
        shape(
            "envelope/decay-7-5-sustain-0",
            envelope(0.2585, 1.3805, 0.0, 0.303),
            4.523,
            4.6,
        ),
        shape(
            "envelope/release-0-sustain-10",
            envelope(0.2877, 0.303, 0.97, 5.8e-4),
            2.947,
            3.2,
        ),
        shape(
            "envelope/release-5-sustain-10",
            envelope(0.2901, 0.303, 0.97, 0.3032),
            2.987,
            4.1,
        ),
        shape(
            "envelope/release-10-sustain-10",
            envelope(0.2825, 0.303, 0.97, 5.36),
            2.819,
            16.0,
        ),
        Motion {
            unknown: &[
                Knob::KeyUp,
                Knob::Attack,
                Knob::Decay,
                Knob::Sustain,
                Knob::Release,
            ],
            limit_rms: 3.0,
            metric: Metric::PercentOfOpenPulse,
            ..shape(
                "lfo/pwm-envelope-10",
                Patch {
                    pwm: linear(10.0),
                    pwm_source: PwmSource::Env,
                    ..env([5.137, 5.582, 5.468, 5.512])
                },
                4.065,
                5.0,
            )
        },
        Motion {
            unknown: &[
                Knob::Cutoff,
                Knob::EnvDepth,
                Knob::KeyUp,
                Knob::Attack,
                Knob::Decay,
                Knob::Sustain,
                Knob::Release,
            ],
            limit_rms: 1.3,
            ..shape(
                "vcf/envelope-positive-10",
                Patch {
                    cutoff: linear(1.2),
                    vcf_env: linear(10.0),
                    ..env([4.553, 5.538, 5.052, 5.652])
                },
                3.998,
                4.3,
            )
        },
        Motion {
            unknown: &[
                Knob::EnvDepth,
                Knob::KeyUp,
                Knob::Attack,
                Knob::Decay,
                Knob::Sustain,
                Knob::Release,
            ],
            limit_rms: 1.0,
            ..shape(
                "vcf/envelope-negative-5",
                Patch {
                    vcf_env: linear(4.782),
                    vcf_env_polarity: EnvPolarity::Negative,
                    ..env([5.229, 5.511, 5.122, 5.392])
                },
                3.777,
                5.0,
            )
        },
        Motion {
            unknown: &[Knob::LfoPhase, Knob::LfoRate, Knob::Cutoff, Knob::LfoDepth],
            limit_rms: 1.5,
            lfo_phase: -0.432,
            ..shape(
                "vcf/lfo-depth-5",
                Patch {
                    cutoff: linear(3.889),
                    vcf_lfo: linear(4.692),
                    lfo_rate: 45,
                    ..pulse
                },
                9.0,
                1.9,
            )
        },
        Motion {
            unknown: VIBRATO,
            limit_rms: 4.0,
            lfo_phase: 0.362,
            metric: Metric::PercentOfOpenPulse,
            ..shape(
                "lfo/pwm-lfo-depth-5",
                Patch {
                    pwm: linear(5.0),
                    pwm_source: PwmSource::Lfo,
                    dco_lfo: linear(5.0),
                    lfo_rate: 37,
                    ..pulse
                },
                9.0,
                1.9,
            )
        },
    ]
}
