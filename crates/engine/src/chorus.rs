use std::f64::consts::PI;

use crate::noise::Rng;
use crate::onepole::OnePole;
use crate::patch::ChorusMode;
use crate::unit;

const CELLS: usize = 128;
const DRY_GAIN: f64 = 100.0 / 47.0;
const CLIP_LINEAR_VOLTS: f64 = 2.2;
const CLIP_FULL_VOLTS: f64 = 2.65;
const FLAT_NOISE_VOLTS: f64 = 1.3e-4;
const TRANSFER_NOISE_VOLTS: f64 = 4.1e-4;

#[derive(Clone, Copy)]
struct Complex {
    re: f64,
    im: f64,
}

const fn c(re: f64, im: f64) -> Complex {
    Complex { re, im }
}

impl Complex {
    fn mul(self, o: Self) -> Self {
        c(
            self.re * o.re - self.im * o.im,
            self.re * o.im + self.im * o.re,
        )
    }

    fn div(self, o: Self) -> Self {
        let n = o.re * o.re + o.im * o.im;
        c(
            (self.re * o.re + self.im * o.im) / n,
            (self.im * o.re - self.re * o.im) / n,
        )
    }

    fn add(self, o: Self) -> Self {
        c(self.re + o.re, self.im + o.im)
    }

    fn scale(self, k: f64) -> Self {
        c(self.re * k, self.im * k)
    }

    fn exp(self, t: f64) -> Self {
        let size = libm::exp(self.re * t);
        if self.im == 0.0 {
            return c(size, 0.0);
        }
        c(size * libm::cos(self.im * t), size * libm::sin(self.im * t))
    }
}

const INPUT_FILTER: [(Complex, Complex); 3] = [
    (c(-55_432.4, 25_152.0), c(-125_921.8, 720.1)),
    (c(-25_252.5, 60_113.0), c(4_339.8, 22_058.2)),
    (c(-45_454.5, 0.0), c(243_164.0, 0.0)),
];

const OUTPUT_FILTER: [(Complex, Complex); 4] = [
    (c(-33_818.1, 0.0), c(140_957.8, 0.0)),
    (c(-64_565.9, 0.0), c(-292_809.3, 0.0)),
    (c(-80_691.9, 0.0), c(148_186.0, 0.0)),
    (c(-25_252.5, 60_113.0), c(1_832.7, 17_372.3)),
];

fn weight(pole: Complex) -> f64 {
    if pole.im == 0.0 { 1.0 } else { 2.0 }
}

struct InputFilter {
    decay: [Complex; 3],
    gain: [Complex; 3],
    state: [Complex; 3],
}

impl InputFilter {
    fn new(dt: f64) -> Self {
        Self {
            decay: INPUT_FILTER.map(|(p, _)| p.exp(dt)),
            gain: INPUT_FILTER.map(|(p, r)| r.scale(dt * weight(p))),
            state: [c(0.0, 0.0); 3],
        }
    }

    fn push(&mut self, x: f64) {
        for m in 0..3 {
            self.state[m] = self.state[m].mul(self.decay[m]).add(self.gain[m].scale(x));
        }
    }

    fn at(&self, offset: f64) -> f64 {
        (0..3)
            .map(|m| self.state[m].mul(INPUT_FILTER[m].0.exp(offset)).re)
            .sum()
    }
}

struct Line {
    cells: [f64; CELLS],
    index: usize,
    held: f64,
    last_noise: f64,
    next_tick: f64,
    decay: [Complex; 4],
    step_gain: [Complex; 4],
    state: [Complex; 4],
}

impl Line {
    fn new(dt: f64) -> Self {
        Self {
            cells: [0.0; CELLS],
            index: 0,
            held: 0.0,
            last_noise: 0.0,
            next_tick: 0.0,
            decay: OUTPUT_FILTER.map(|(p, _)| p.exp(dt)),
            step_gain: OUTPUT_FILTER.map(|(p, r)| r.div(p).scale(weight(p))),
            state: [c(0.0, 0.0); 4],
        }
    }

    fn next(
        &mut self,
        input: &InputFilter,
        delay: f64,
        dt: f64,
        noise: &mut Option<&mut Rng>,
    ) -> f64 {
        for m in 0..4 {
            self.state[m] = self.state[m].mul(self.decay[m]);
        }
        while self.next_tick < dt {
            let offset = self.next_tick;
            let hiss = noise.as_mut().map_or(0.0, |rng| {
                let transfer = rng.gaussian();
                let change = transfer - self.last_noise;
                self.last_noise = transfer;
                FLAT_NOISE_VOLTS * rng.gaussian() + TRANSFER_NOISE_VOLTS * change
            });
            let out = self.cells[self.index] + hiss;
            self.cells[self.index] = saturate(input.at(offset));
            self.index = (self.index + 1) % CELLS;
            let step = out - self.held;
            self.held = out;
            for m in 0..4 {
                let response = OUTPUT_FILTER[m].0.exp(dt - offset).mul(self.step_gain[m]);
                self.state[m] = self.state[m].add(response.scale(step));
            }
            self.next_tick += delay / CELLS as f64;
        }
        self.next_tick -= dt;
        self.held + self.state.iter().map(|s| s.re).sum::<f64>()
    }
}

fn saturate(x: f64) -> f64 {
    let size = x.abs();
    if size <= CLIP_LINEAR_VOLTS {
        return x;
    }
    let span = 2.0 * (CLIP_FULL_VOLTS - CLIP_LINEAR_VOLTS);
    let over = ((size - CLIP_LINEAR_VOLTS) / span).min(1.0);
    (CLIP_LINEAR_VOLTS + span * (over - 0.5 * over * over)).copysign(x)
}

pub struct Chorus {
    dt: f64,
    phase: f64,
    coupling: OnePole,
    returns: [OnePole; 2],
    input: InputFilter,
    lines: [Line; 2],
    rng: Rng,
    pub hiss: bool,
}

impl Chorus {
    pub fn new(sample_rate: f64, phase: f64, seed: u64) -> Self {
        let dt = 1.0 / sample_rate;
        Self {
            dt,
            phase,
            coupling: OnePole::new(14.6, sample_rate),
            returns: [OnePole::new(11.3, sample_rate); 2],
            input: InputFilter::new(dt),
            lines: [Line::new(dt), Line::new(dt)],
            rng: Rng::new(seed),
            hiss: true,
        }
    }

    pub fn next(&mut self, dry: f64, mode: ChorusMode) -> [f64; 2] {
        let delays = self.delays(mode);
        let mut out = [dry * DRY_GAIN; 2];
        if mode == ChorusMode::Off {
            return out;
        }
        let coupled = self.coupling.high(dry);
        for (side, out) in out.iter_mut().enumerate() {
            let mut noise = if self.hiss { Some(&mut self.rng) } else { None };
            let wet = self.lines[side].next(&self.input, delays[side], self.dt, &mut noise);
            let wet = self.returns[side].high(wet);
            *out += wet * unit::CHORUS_WET_GAIN[side] * DRY_GAIN;
        }
        self.input.push(coupled);
        out
    }

    fn delays(&mut self, mode: ChorusMode) -> [f64; 2] {
        let rate = match mode {
            ChorusMode::Off | ChorusMode::I => unit::CHORUS_RATE_I_HZ,
            ChorusMode::II => unit::CHORUS_RATE_II_HZ,
            ChorusMode::Both => unit::CHORUS_RATE_BOTH_HZ,
        };
        self.phase += rate * self.dt;
        self.phase -= libm::floor(self.phase);
        if mode == ChorusMode::Both {
            let a = 2.0 * PI * self.phase;
            let lfo = libm::cos(a) - libm::cos(3.0 * a) / 27.0;
            return [0, 1]
                .map(|i| unit::CHORUS_VIBRATO_CENTRE_S[i] + unit::CHORUS_VIBRATO_DEPTH_S[i] * lfo);
        }
        let rise = unit::CHORUS_RISE_FRACTION;
        let triangle = if self.phase < rise {
            2.0 * self.phase / rise - 1.0
        } else {
            1.0 - 2.0 * (self.phase - rise) / (1.0 - rise)
        };
        [0, 1].map(|i| unit::CHORUS_CENTRE_S[i] + unit::CHORUS_SWEEP_DEPTH_S[i] * triangle)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 44_100.0;
    const DELAY: f64 = 3.4e-3;

    fn circuit_gain_db(hz: f64) -> f64 {
        let at = |poles: &[(Complex, Complex)]| -> f64 {
            poles
                .iter()
                .map(|(p, _)| {
                    let w = 2.0 * PI * hz;
                    let size = p.re.hypot(p.im);
                    let one = size / p.re.hypot(w - p.im);
                    if p.im == 0.0 {
                        one
                    } else {
                        one * size / p.re.hypot(w + p.im)
                    }
                })
                .product()
        };
        let hold = PI * hz * DELAY / CELLS as f64;
        20.0 * (at(&INPUT_FILTER) * at(&OUTPUT_FILTER) * hold.sin() / hold).log10()
    }

    #[test]
    fn static_line_has_the_response_of_the_circuit() {
        for hz in [1000.0, 5000.0, 8000.0] {
            let mut input = InputFilter::new(1.0 / RATE);
            let mut line = Line::new(1.0 / RATE);
            let (mut re, mut im) = (0.0, 0.0);
            let n = RATE as usize;
            for i in 0..2 * n {
                let a = 2.0 * PI * hz * i as f64 / RATE;
                let y = line.next(&input, DELAY, 1.0 / RATE, &mut None);
                input.push(a.sin());
                if i >= n {
                    re += y * a.sin();
                    im += y * a.cos();
                }
            }
            let got = 20.0 * (re.hypot(im) * 2.0 / n as f64).log10();
            assert!(
                (got - circuit_gain_db(hz)).abs() < 0.05,
                "{hz}: {got} {}",
                circuit_gain_db(hz)
            );
        }
    }
}
