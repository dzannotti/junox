use crate::dco::{Dco, Mix};
use crate::decimator::FACTOR;
use crate::divider::divisor;
use crate::envelope::{Envelope, EnvelopeSteps, GateEnvelope};
use crate::noise::Rng;
use crate::onepole::OnePole;
use crate::panel::{self, volts};
use crate::patch::{EnvPolarity, Patch, PwmSource, Range, VcaMode};
use crate::unit;
use crate::vca;
use crate::vcf::Vcf;

const THERMAL_NOISE_VOLTS: f64 = 50e-6;
const KEY_CENTRE: f64 = 60.0;
const ENV_DEPTH_OCTAVES: f64 = 11.9;
const LFO_DEPTH_OCTAVES: f64 = 3.3;
const ENV_DRIVE: f64 = 0.1205 * 7.4;

pub struct Shared<'a> {
    pub patch: &'a Patch,
    pub steps: &'a EnvelopeSteps,
    pub mix: &'a Mix,
    pub noise: [f64; FACTOR],
    pub clock_hz: f64,
    pub ramp: f64,
    pub triangle: f64,
    pub cutoff_lfo: f64,
    pub cutoff: f64,
    pub bend_octaves: f64,
    pub feedback: f64,
}

pub struct Voice {
    rate: f64,
    pub key: Option<u8>,
    pub held: bool,
    divisor: f64,
    note: f64,
    dco: Dco,
    vcf: Vcf,
    envelope: Envelope,
    gate: GateEnvelope,
    gain: f64,
    thermal: Rng,
    mixer_coupling: OnePole,
    vca_coupling: OnePole,
}

impl Voice {
    pub fn new(sample_rate: f64, seed: u64) -> Self {
        let rate = sample_rate * FACTOR as f64;
        let mut vcf = Vcf::default();
        vcf.set_pole(panel::pole_hz(0.0), rate);
        Self {
            rate,
            key: None,
            held: false,
            divisor: f64::from(divisor(69)),
            note: 69.0,
            dco: Dco::new(),
            vcf,
            envelope: Envelope::default(),
            gate: GateEnvelope::new(sample_rate),
            gain: 0.0,
            thermal: Rng::new(seed),
            mixer_coupling: OnePole::new(1.2, rate),
            vca_coupling: OnePole::new(2.4, rate),
        }
    }

    pub fn note_on(&mut self, key: u8, range: Range) {
        let before = self.divisor;
        self.key = Some(key);
        self.held = true;
        self.tune(range);
        if self.divisor != before {
            self.dco.restart();
        }
        self.envelope.gate_on();
        self.gate.set(true);
    }

    pub fn note_off(&mut self) {
        self.held = false;
        self.envelope.gate_off();
        self.gate.set(false);
    }

    pub fn tune(&mut self, range: Range) {
        let Some(key) = self.key else { return };
        let note = match range {
            Range::Feet16 => key.saturating_sub(12),
            Range::Feet8 => key,
            Range::Feet4 => key.saturating_add(12),
        };
        self.note = f64::from(note);
        self.divisor = f64::from(divisor(note));
    }

    pub fn sample_controls(&mut self, shared: &Shared, envelope: f64) {
        let patch = shared.patch;
        let triangle = if patch.pwm_source == PwmSource::Lfo {
            shared.triangle
        } else {
            0.0
        };
        let lag = unit::PWM_COMPARATOR_LAG_S * shared.clock_hz / self.divisor;
        let narrow = panel::narrow_fraction(volts(patch.pwm), patch.pwm_source, triangle, envelope);
        self.dco.set_threshold(
            (narrow + unit::PWM_COMPARATOR_OFFSET) / shared.ramp + lag,
            shared.mix,
        );
        let sign = match patch.vcf_env_polarity {
            EnvPolarity::Positive => 1.0,
            EnvPolarity::Negative => -1.0,
        };
        let octaves = panel::cutoff_octaves(shared.cutoff)
            + sign
                * ENV_DEPTH_OCTAVES
                * panel::transistor_depth(volts(patch.vcf_env))
                * libm::tanh(ENV_DRIVE * envelope)
                / libm::tanh(ENV_DRIVE)
            + LFO_DEPTH_OCTAVES * panel::transistor_depth(volts(patch.vcf_lfo)) * shared.cutoff_lfo
            + panel::transistor_depth(volts(patch.vcf_key)) * (self.note - KEY_CENTRE) / 12.0
            + shared.bend_octaves;
        self.vcf.set_pole(panel::pole_hz(octaves), self.rate);
    }

    pub fn next(&mut self, shared: &Shared, refresh: bool, out: &mut [f64; FACTOR]) {
        let envelope = self.envelope.next(shared.steps);
        let gate = self.gate.tick();
        let target = match shared.patch.vca_mode {
            VcaMode::Env => vca::envelope_gain(envelope),
            VcaMode::Gate => gate,
        };
        let increment = shared.clock_hz / self.divisor / self.rate;
        if target == 0.0 && self.gain == 0.0 && !Vcf::rings(shared.feedback) {
            self.dco.skip(increment * FACTOR as f64);
            self.vcf.reset();
            return;
        }
        if refresh {
            self.sample_controls(shared, envelope);
        }
        let ramp = (target - self.gain) / FACTOR as f64;
        for (out, noise) in out.iter_mut().zip(shared.noise) {
            self.gain += ramp;
            let thermal = THERMAL_NOISE_VOLTS * self.thermal.gaussian();
            let mix = self.dco.next(increment, shared.mix) + noise + thermal;
            let filtered = self
                .vcf
                .next(self.mixer_coupling.high(mix), shared.feedback);
            *out -= vca::amplify(self.vca_coupling.high(filtered), self.gain);
        }
        self.gain = target;
    }
}
