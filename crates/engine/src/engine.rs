use crate::chorus::Chorus;
use crate::dco::Mix;
use crate::decimator::{Decimator, FACTOR};
use crate::envelope::EnvelopeSteps;
use crate::lfo::Lfo;
use crate::noise::Rng;
use crate::onepole::OnePole;
use crate::panel::{self, PANEL_LOOP_S, volts};
use crate::patch::Patch;
use crate::unit;
use crate::vca;
use crate::voice::{Shared, Voice};

const VOICES: usize = 6;
const MUX_FRAME_S: f64 = 0.797e-3;
const MUX_SLOTS: usize = 8;

const SAW_VOLTS: f64 = 0.571;
const PULSE_VOLTS: f64 = 0.95 * SAW_VOLTS;
const SUB_VOLTS: f64 = 0.90 * SAW_VOLTS;
const NOISE_RMS_VOLTS: f64 = 0.192 * SAW_VOLTS;
const NOISE_POLE_HZ: f64 = 4650.0;
const AUDIBLE_NOISE_SHARE: f64 = 0.854;

const VOICE_SUM_GAIN: f64 = 0.1;
const VOLUME: f64 = 0.2548;

#[derive(Clone, Copy, Default)]
pub struct Phases {
    pub lfo: f64,
    pub chorus: f64,
}

struct Smoothed {
    value: f64,
    step: f64,
}

impl Smoothed {
    fn new(value: f64, tau_s: f64, sample_rate: f64) -> Self {
        Self {
            value,
            step: -libm::expm1(-1.0 / (tau_s * sample_rate)),
        }
    }

    fn next(&mut self, target: f64) -> f64 {
        self.value += (target - self.value) * self.step;
        self.value
    }
}

struct Multiplexer {
    slot: usize,
    position: f64,
    step: f64,
}

impl Multiplexer {
    fn new(sample_rate: f64) -> Self {
        Self {
            slot: MUX_SLOTS - 1,
            position: 1.0,
            step: MUX_SLOTS as f64 / (MUX_FRAME_S * sample_rate),
        }
    }

    fn next(&mut self) -> Option<usize> {
        self.position += self.step;
        if self.position < 1.0 {
            return None;
        }
        self.position -= 1.0;
        self.slot = (self.slot + 1) % MUX_SLOTS;
        Some(self.slot)
    }
}

pub struct Engine {
    sample_rate: f64,
    patch: Patch,
    voices: Vec<Voice>,
    next_voice: usize,
    lfo: Lfo,
    noise: Rng,
    noise_low: OnePole,
    noise_high: OnePole,
    noise_gain: f64,
    decimator: Decimator,
    sum_coupling: OnePole,
    level_coupling: OnePole,
    output_coupling: [OnePole; 2],
    hpf: [OnePole; 4],
    chorus: Chorus,
    pitch: Smoothed,
    cutoff: Smoothed,
    sub: Smoothed,
    noise_level: Smoothed,
    dco_lfo: Smoothed,
    level: Smoothed,
    steps: EnvelopeSteps,
    scanned: Patch,
    panel_clock: f64,
    mux: Multiplexer,
    bend: f64,
    bend_to_pitch: f64,
    bend_to_cutoff: f64,
}

impl Engine {
    pub fn new(sample_rate: f64, patch: Patch, phases: Phases, seed: u64) -> Self {
        let mut seeds = Rng::new(seed);
        let oversampled = sample_rate * FACTOR as f64;
        let noise_g = libm::tan(std::f64::consts::PI * NOISE_POLE_HZ / oversampled);
        Self {
            sample_rate,
            voices: (0..VOICES)
                .map(|_| Voice::new(sample_rate, seeds.next_u64()))
                .collect(),
            next_voice: 0,
            lfo: Lfo::new(phases.lfo),
            noise: Rng::new(seeds.next_u64()),
            noise_low: OnePole::new(NOISE_POLE_HZ, oversampled),
            noise_high: OnePole::new(34.0, oversampled),
            noise_gain: NOISE_RMS_VOLTS
                * libm::sqrt((1.0 + noise_g) / noise_g / AUDIBLE_NOISE_SHARE),
            decimator: Decimator::new(sample_rate),
            sum_coupling: OnePole::new(1.0, sample_rate),
            level_coupling: OnePole::new(0.48, sample_rate),
            output_coupling: [OnePole::new(1.78, sample_rate); 2],
            hpf: unit::HPF_CORNERS_HZ.map(|hz| OnePole::new(hz, sample_rate)),
            chorus: Chorus::new(sample_rate, phases.chorus, seeds.next_u64()),
            pitch: Smoothed::new(0.0, 1.1e-3, sample_rate),
            cutoff: Smoothed::new(volts(patch.cutoff), 15.5e-3, sample_rate),
            sub: Smoothed::new(volts(patch.sub), 10e-3, sample_rate),
            noise_level: Smoothed::new(volts(patch.noise), 7e-3, sample_rate),
            dco_lfo: Smoothed::new(volts(patch.dco_lfo), 7e-3, sample_rate),
            level: Smoothed::new(volts(patch.vca_level), 10e-3, sample_rate),
            steps: EnvelopeSteps::new(&panel::envelope_times(&patch), sample_rate),
            scanned: patch,
            patch,
            panel_clock: 0.0,
            mux: Multiplexer::new(sample_rate),
            bend: 0.0,
            bend_to_pitch: 0.0,
            bend_to_cutoff: 0.0,
        }
    }

    pub fn without_hiss(mut self) -> Self {
        self.chorus.hiss = false;
        self
    }

    pub fn set_patch(&mut self, patch: Patch) {
        self.patch = patch;
    }

    pub fn set_bend(&mut self, position: f64, to_pitch: f64, to_cutoff: f64) {
        self.bend = position.clamp(-1.0, 1.0);
        self.bend_to_pitch = panel::audio_taper(to_pitch);
        self.bend_to_cutoff = to_cutoff / 10.0;
    }

    pub fn note_on(&mut self, key: u8) {
        if !self.voices.iter().any(|v| v.held) {
            self.lfo.restart_delay();
        }
        let index = match self.voices.iter().position(|v| v.key == Some(key)) {
            Some(same) => same,
            None => {
                let index = self.free_voice();
                self.next_voice = (index + 1) % VOICES;
                index
            }
        };
        self.voices[index].note_on(key, self.patch.range);
    }

    fn free_voice(&self) -> usize {
        (0..VOICES)
            .map(|i| (self.next_voice + i) % VOICES)
            .find(|&i| !self.voices[i].held)
            .unwrap_or(self.next_voice)
    }

    pub fn note_off(&mut self, key: u8) {
        for voice in &mut self.voices {
            if voice.key == Some(key) && voice.held {
                voice.note_off();
            }
        }
    }

    pub fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        for (left, right) in left.iter_mut().zip(right) {
            let [l, r] = self.frame();
            *left = l as f32;
            *right = r as f32;
        }
    }

    pub fn frame(&mut self) -> [f64; 2] {
        let dt = 1.0 / self.sample_rate;
        self.scan_panel(dt);
        let patch = self.scanned;

        let lfo = self.lfo.next(
            panel::lfo_rate_hz(volts(patch.lfo_rate)),
            panel::lfo_delay_s(patch.lfo_delay),
            dt,
        );
        let depth = panel::transistor_depth(self.dco_lfo.next(volts(patch.dco_lfo)));
        let vibrato = depth
            * lfo.pitch
            * if lfo.pitch > 0.0 {
                unit::PITCH_LFO_UP_CENTS
            } else {
                unit::PITCH_LFO_DOWN_CENTS
            };
        let bend_cents = if self.bend > 0.0 {
            unit::BEND_UP_CENTS
        } else {
            unit::BEND_DOWN_CENTS
        };
        let cents = self
            .pitch
            .next(vibrato + self.bend * self.bend_to_pitch * bend_cents);
        let ramp = libm::exp2(unit::RAMP_OCTAVES_PER_OCTAVE * cents / 1200.0);

        let saw = if patch.saw { SAW_VOLTS } else { 0.0 };
        let mix = Mix {
            saw: saw * ramp,
            pulse: if patch.pulse { PULSE_VOLTS } else { 0.0 },
            sub: SUB_VOLTS * panel::sub_level(self.sub.next(volts(patch.sub)))
                / panel::sub_level(5.0),
        };
        let noise_level = panel::transistor_depth(self.noise_level.next(volts(patch.noise)));
        let mut noise = [0.0; FACTOR];
        if noise_level > 0.0 {
            for n in &mut noise {
                let white = self.noise_gain * self.noise.gaussian();
                *n = noise_level * self.noise_high.high(self.noise_low.low(white));
            }
        }

        let shared = Shared {
            patch: &patch,
            steps: &self.steps,
            mix: &mix,
            noise,
            clock_hz: unit::MASTER_CLOCK_HZ * libm::exp2(cents / 1200.0),
            ramp,
            triangle: lfo.triangle,
            cutoff_lfo: lfo.cutoff,
            cutoff: self.cutoff.next(volts(patch.cutoff)),
            bend_octaves: 4.5 * self.bend * self.bend_to_cutoff,
            feedback: panel::resonance_feedback(volts(patch.resonance)),
        };
        let due = self.mux.next();
        let mut sum = [0.0; FACTOR];
        for (slot, voice) in self.voices.iter_mut().enumerate() {
            voice.next(&shared, due == Some(slot), &mut sum);
        }

        let voices = self.decimator.next(sum) * VOICE_SUM_GAIN;
        let mut signal = self.sum_coupling.high(voices);
        if patch.hpf > 0 {
            signal = self.hpf[patch.hpf].high(signal);
        }
        let level = vca::level_gain(self.level.next(volts(patch.vca_level)));
        let signal = self.level_coupling.high(signal) * level;
        let [l, r] = self.chorus.next(signal, patch.chorus);
        [
            self.output_coupling[0].high(l) * VOLUME,
            self.output_coupling[1].high(r) * VOLUME,
        ]
    }

    fn scan_panel(&mut self, dt: f64) {
        self.panel_clock -= dt;
        if self.panel_clock > 0.0 {
            return;
        }
        self.panel_clock += PANEL_LOOP_S;
        let p = self.patch;
        if p == self.scanned {
            return;
        }
        self.scanned = p;
        self.steps = EnvelopeSteps::new(&panel::envelope_times(&p), self.sample_rate);
        for voice in &mut self.voices {
            voice.tune(p.range);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_voice_is_refreshed_in_every_frame() {
        let mut mux = Multiplexer::new(44_100.0);
        let frames = 1000;
        let mut count = [0; MUX_SLOTS];
        for _ in 0..(44_100.0 * MUX_FRAME_S * f64::from(frames)) as usize {
            if let Some(slot) = mux.next() {
                count[slot] += 1;
            }
        }
        assert!(
            count.iter().all(|n| (frames - 2..=frames + 2).contains(n)),
            "{count:?}"
        );
    }
}
