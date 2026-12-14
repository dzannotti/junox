import { CHORUS_RATES_HZ, CHORUS_RISE_FRACTION, CHORUS_SIDES } from "./constants.ts";
import HighPassFilter from "./hpf.ts";
import type Noise from "./noise.ts";
import type { ChorusMode } from "./patches.ts";
import { TWOPI } from "./utils.ts";

export const CELLS = 128;
const DRY_GAIN = 100 / 47;
const CLIP_LINEAR_VOLTS = 2.2;
const CLIP_SPAN_VOLTS = 2 * (2.65 - CLIP_LINEAR_VOLTS);
const FLAT_NOISE_VOLTS = 1.3e-4;
const TRANSFER_NOISE_VOLTS = 4.1e-4;

interface Pole {
  readonly re: number;
  readonly im: number;
  readonly residueRe: number;
  readonly residueIm: number;
}

export const INPUT_FILTER: readonly Pole[] = [
  { re: -55_432.4, im: 25_152, residueRe: -125_921.8, residueIm: 720.1 },
  { re: -25_252.5, im: 60_113, residueRe: 4_339.8, residueIm: 22_058.2 },
  { re: -45_454.5, im: 0, residueRe: 243_164, residueIm: 0 },
];

export const OUTPUT_FILTER: readonly Pole[] = [
  { re: -33_818.1, im: 0, residueRe: 140_957.8, residueIm: 0 },
  { re: -64_565.9, im: 0, residueRe: -292_809.3, residueIm: 0 },
  { re: -80_691.9, im: 0, residueRe: 148_186, residueIm: 0 },
  { re: -25_252.5, im: 60_113, residueRe: 1_832.7, residueIm: 17_372.3 },
];

class Mode {
  re = 0;
  im = 0;
  readonly #pole: Pole;
  readonly #decayRe: number;
  readonly #decayIm: number;
  readonly #gainRe: number;
  readonly #gainIm: number;

  constructor(pole: Pole, gainRe: number, gainIm: number, dt: number) {
    const size = Math.exp(pole.re * dt);
    this.#pole = pole;
    this.#decayRe = size * Math.cos(pole.im * dt);
    this.#decayIm = size * Math.sin(pole.im * dt);
    this.#gainRe = gainRe;
    this.#gainIm = gainIm;
  }

  decay(): void {
    const re = this.re * this.#decayRe - this.im * this.#decayIm;
    this.im = this.re * this.#decayIm + this.im * this.#decayRe;
    this.re = re;
  }

  add(x: number): void {
    this.re += this.#gainRe * x;
    this.im += this.#gainIm * x;
  }

  addAged(x: number, age: number): void {
    const size = x * Math.exp(this.#pole.re * age);
    if (this.#pole.im === 0) {
      this.re += this.#gainRe * size;
      return;
    }
    const cos = size * Math.cos(this.#pole.im * age);
    const sin = size * Math.sin(this.#pole.im * age);
    this.re += this.#gainRe * cos - this.#gainIm * sin;
    this.im += this.#gainRe * sin + this.#gainIm * cos;
  }

  valueAfter(time: number): number {
    const size = Math.exp(this.#pole.re * time);
    if (this.#pole.im === 0) return this.re * size;
    const angle = this.#pole.im * time;
    return size * (this.re * Math.cos(angle) - this.im * Math.sin(angle));
  }
}

const weight = ({ im }: Pole): number => (im === 0 ? 1 : 2);

export class InputFilter {
  readonly #modes: readonly Mode[];

  constructor(dt: number) {
    this.#modes = INPUT_FILTER.map((pole) => {
      const scale = dt * weight(pole);
      return new Mode(pole, pole.residueRe * scale, pole.residueIm * scale, dt);
    });
  }

  push(x: number): void {
    for (let i = 0; i < this.#modes.length; i++) {
      this.#modes[i].decay();
      this.#modes[i].add(x);
    }
  }

  valueAfter(time: number): number {
    let sum = 0;
    for (let i = 0; i < this.#modes.length; i++) sum += this.#modes[i].valueAfter(time);
    return sum;
  }
}

function saturate(x: number): number {
  const size = Math.abs(x);
  if (size <= CLIP_LINEAR_VOLTS) return x;
  const over = Math.min(1, (size - CLIP_LINEAR_VOLTS) / CLIP_SPAN_VOLTS);
  return Math.sign(x) * (CLIP_LINEAR_VOLTS + CLIP_SPAN_VOLTS * (over - 0.5 * over * over));
}

export class DelayLine {
  readonly #dt: number;
  readonly #hiss: Noise | undefined;
  readonly #cells = new Float64Array(CELLS);
  readonly #modes: readonly Mode[];
  #index = 0;
  #held = 0;
  #lastNoise = 0;
  #nextTick = 0;

  constructor(dt: number, hiss?: Noise) {
    this.#dt = dt;
    this.#hiss = hiss;
    this.#modes = OUTPUT_FILTER.map((pole) => {
      const { re, im, residueRe, residueIm } = pole;
      const scale = weight(pole) / (re * re + im * im);
      const gainRe = (residueRe * re + residueIm * im) * scale;
      const gainIm = (residueIm * re - residueRe * im) * scale;
      return new Mode(pole, gainRe, gainIm, dt);
    });
  }

  render(input: InputFilter, delay: number): number {
    const modes = this.#modes;
    const dt = this.#dt;
    for (let i = 0; i < modes.length; i++) modes[i].decay();
    while (this.#nextTick < dt) {
      const out = this.#cells[this.#index] + this.#noise();
      this.#cells[this.#index] = saturate(input.valueAfter(this.#nextTick));
      this.#index = (this.#index + 1) % CELLS;
      const step = out - this.#held;
      this.#held = out;
      for (let i = 0; i < modes.length; i++) modes[i].addAged(step, dt - this.#nextTick);
      this.#nextTick += delay / CELLS;
    }
    this.#nextTick -= dt;
    let sum = this.#held;
    for (let i = 0; i < modes.length; i++) sum += modes[i].re;
    return sum;
  }

  #noise(): number {
    if (!this.#hiss) return 0;
    const transfer = this.#hiss.render();
    const change = transfer - this.#lastNoise;
    this.#lastNoise = transfer;
    return FLAT_NOISE_VOLTS * this.#hiss.render() + TRANSFER_NOISE_VOLTS * change;
  }
}

interface ChorusOptions {
  readonly sampleRate: number;
  readonly phase?: number;
  readonly hiss?: Noise;
}

export default class Chorus {
  readonly out: [number, number] = [0, 0];
  readonly #sampleRate: number;
  readonly #coupling: HighPassFilter;
  readonly #input: InputFilter;
  readonly #lines: readonly DelayLine[];
  readonly #returns: readonly HighPassFilter[];
  #mode: ChorusMode = 0;
  #phase: number;

  constructor({ sampleRate, phase = 0, hiss }: ChorusOptions) {
    const dt = 1 / sampleRate;
    this.#sampleRate = sampleRate;
    this.#phase = phase;
    this.#coupling = new HighPassFilter({ cutoff: 14.6, sampleRate });
    this.#input = new InputFilter(dt);
    this.#lines = CHORUS_SIDES.map(() => new DelayLine(dt, hiss));
    this.#returns = CHORUS_SIDES.map(() => new HighPassFilter({ cutoff: 11.3, sampleRate }));
  }

  setMode(mode: ChorusMode): void {
    this.#mode = mode;
  }

  render(input: number): void {
    this.#phase += CHORUS_RATES_HZ[this.#mode] / this.#sampleRate;
    this.#phase -= Math.floor(this.#phase);
    const dry = input * DRY_GAIN;
    if (this.#mode === 0) {
      this.out[0] = dry;
      this.out[1] = dry;
      return;
    }
    const coupled = this.#coupling.render(input);
    this.out[0] = dry + this.#wet(0);
    this.out[1] = dry + this.#wet(1);
    this.#input.push(coupled);
  }

  #wet(side: number): number {
    const delayed = this.#lines[side].render(this.#input, this.#delay(side));
    return this.#returns[side].render(delayed) * CHORUS_SIDES[side].wet * DRY_GAIN;
  }

  #delay(side: number): number {
    const { centre, sweep, vibratoCentre, vibrato } = CHORUS_SIDES[side];
    const phase = this.#phase;
    if (this.#mode === 3) {
      const angle = TWOPI * phase;
      return vibratoCentre + vibrato * (Math.cos(angle) - Math.cos(3 * angle) / 27);
    }
    const rise = CHORUS_RISE_FRACTION;
    const triangle = phase < rise ? (2 * phase) / rise - 1 : 1 - (2 * (phase - rise)) / (1 - rise);
    return centre + sweep * triangle;
  }
}
