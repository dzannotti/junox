import { Chorus } from "./chorus.ts";
import { Decimator, FACTOR } from "./decimator.ts";
import { envelopeSteps, stepFor } from "./envelope.ts";
import { Lfo } from "./lfo.ts";
import { Noise } from "./noise.ts";
import { OnePole } from "./one-pole.ts";
import {
  audioTaper,
  lfoFadeSeconds,
  lfoHoldSeconds,
  lfoRateHz,
  PANEL_LOOP_S,
  resonanceFeedback,
  subLevel,
  transistorDepth,
  volts,
} from "./panel.ts";
import type { Patch } from "./patch.ts";
import * as unit from "./unit.ts";
import { levelGain } from "./vca.ts";
import { type Shared, Voice } from "./voice.ts";

const VOICES = 6;
const MUX_FRAME_S = 0.797e-3;
export const MUX_SLOTS = 8;

const SAW_VOLTS = 0.571;
const PULSE_VOLTS = 0.95 * SAW_VOLTS;
const SUB_VOLTS = 0.9 * SAW_VOLTS;
const FULL_SUB = subLevel(5);
const NOISE_RMS_VOLTS = 0.192 * SAW_VOLTS;
const NOISE_POLE_HZ = 4650;
const AUDIBLE_NOISE_SHARE = 0.854;

const BEND_CUTOFF_OCTAVES = 4.5;
const VOICE_SUM_GAIN = 0.1;
const VOLUME = 0.2548;

class Smoothed {
  #value: number;
  readonly #step: number;

  constructor(value: number, tau: number, sampleRate: number) {
    this.#value = value;
    this.#step = stepFor(tau, sampleRate);
  }

  next(target: number): number {
    this.#value += (target - this.#value) * this.#step;
    return this.#value;
  }
}

export class Multiplexer {
  readonly #step: number;
  #slot = MUX_SLOTS - 1;
  #position = 1;

  constructor(sampleRate: number) {
    this.#step = MUX_SLOTS / (MUX_FRAME_S * sampleRate);
  }

  next(): number | undefined {
    this.#position += this.#step;
    if (this.#position < 1) return undefined;
    this.#position -= 1;
    this.#slot = (this.#slot + 1) % MUX_SLOTS;
    return this.#slot;
  }
}

export interface Bend {
  readonly position: number;
  readonly toPitch: number;
  readonly toCutoff: number;
}

export interface EngineOptions {
  readonly seed?: number;
  readonly lfoPhase?: number;
  readonly chorusPhase?: number;
  readonly hasHiss?: boolean;
}

const settingsOf = (patch: Patch, sampleRate: number) => ({
  steps: envelopeSteps(patch, sampleRate),
  lfoHz: lfoRateHz(volts(patch.lfoRate)),
  lfoHold: lfoHoldSeconds(patch.lfoDelay),
  lfoFade: lfoFadeSeconds(patch.lfoDelay),
  feedback: resonanceFeedback(volts(patch.resonance)),
});

export class Engine {
  left = 0;
  right = 0;
  readonly #sampleRate: number;
  readonly #voices: readonly Voice[];
  readonly #lfo: Lfo;
  readonly #mux: Multiplexer;
  readonly #noise: Noise;
  readonly #noiseLow: OnePole;
  readonly #noiseHigh: OnePole;
  readonly #noiseGain: number;
  readonly #sum = new Float64Array(FACTOR);
  readonly #decimator: Decimator;
  readonly #sumCoupling: OnePole;
  readonly #levelCoupling: OnePole;
  readonly #leftCoupling: OnePole;
  readonly #rightCoupling: OnePole;
  readonly #hpf: readonly OnePole[];
  readonly #chorus: Chorus;
  readonly #pitch: Smoothed;
  readonly #cutoff: Smoothed;
  readonly #sub: Smoothed;
  readonly #noiseLevel: Smoothed;
  readonly #dcoLfo: Smoothed;
  readonly #level: Smoothed;
  readonly #shared: Shared;
  #patch: Patch;
  #scanned: Patch;
  #settings: ReturnType<typeof settingsOf>;
  #panelClock = 0;
  #nextVoice = 0;
  #bendCents = 0;
  #bendOctaves = 0;

  constructor(sampleRate: number, patch: Patch, options: EngineOptions = {}) {
    const { seed = 1, lfoPhase = 0, chorusPhase = 0, hasHiss = true } = options;
    const seeds = new Noise(seed);
    const oversampled = sampleRate * FACTOR;
    const g = Math.tan((Math.PI * NOISE_POLE_HZ) / oversampled);
    const smoothed = (code: number, tau: number): Smoothed =>
      new Smoothed(volts(code), tau, sampleRate);
    this.#sampleRate = sampleRate;
    this.#patch = patch;
    this.#scanned = patch;
    this.#settings = settingsOf(patch, sampleRate);
    this.#voices = Array.from({ length: VOICES }, () => new Voice(sampleRate, seeds.next()));
    this.#lfo = new Lfo(lfoPhase);
    this.#mux = new Multiplexer(sampleRate);
    this.#noise = new Noise(seeds.next());
    this.#noiseLow = new OnePole(NOISE_POLE_HZ, oversampled);
    this.#noiseHigh = new OnePole(34, oversampled);
    this.#noiseGain = NOISE_RMS_VOLTS * Math.sqrt((1 + g) / g / AUDIBLE_NOISE_SHARE);
    this.#decimator = new Decimator(sampleRate);
    this.#sumCoupling = new OnePole(1, sampleRate);
    this.#levelCoupling = new OnePole(0.48, sampleRate);
    this.#leftCoupling = new OnePole(1.78, sampleRate);
    this.#rightCoupling = new OnePole(1.78, sampleRate);
    this.#hpf = unit.HPF_CORNERS_HZ.map((hz) => new OnePole(hz, sampleRate));
    const hiss = new Noise(seeds.next());
    this.#chorus = new Chorus(sampleRate, { phase: chorusPhase, hiss: hasHiss ? hiss : undefined });
    this.#pitch = new Smoothed(0, 1.1e-3, sampleRate);
    this.#cutoff = smoothed(patch.cutoff, 15.5e-3);
    this.#sub = smoothed(patch.sub, 10e-3);
    this.#noiseLevel = smoothed(patch.noise, 7e-3);
    this.#dcoLfo = smoothed(patch.dcoLfo, 7e-3);
    this.#level = smoothed(patch.vcaLevel, 10e-3);
    this.#shared = {
      patch,
      steps: this.#settings.steps,
      mix: { saw: 0, pulse: 0, sub: 0 },
      noise: new Float64Array(FACTOR),
      clockHz: unit.MASTER_CLOCK_HZ,
      ramp: 1,
      triangle: 0,
      cutoffLfo: 0,
      cutoff: 0,
      bendOctaves: 0,
      feedback: 0,
    };
  }

  setPatch(patch: Patch): void {
    this.#patch = patch;
  }

  setBend({ position, toPitch, toCutoff }: Bend): void {
    const bend = Math.max(-1, Math.min(1, position));
    const reach = bend > 0 ? unit.BEND_UP_CENTS : unit.BEND_DOWN_CENTS;
    this.#bendCents = bend * audioTaper(toPitch) * reach;
    this.#bendOctaves = (BEND_CUTOFF_OCTAVES * bend * toCutoff) / 10;
  }

  noteOn(key: number): void {
    if (!this.#voices.some(({ isHeld }) => isHeld)) this.#lfo.restartDelay();
    let index = this.#voices.findIndex((voice) => voice.key === key);
    if (index < 0) {
      index = this.#freeVoice();
      this.#nextVoice = (index + 1) % VOICES;
    }
    this.#voices[index].noteOn(key, this.#patch.feet);
  }

  noteOff(key: number): void {
    for (const voice of this.#voices) {
      if (voice.key === key && voice.isHeld) voice.noteOff();
    }
  }

  render(left: Float32Array, right: Float32Array): void {
    for (let i = 0; i < left.length; i++) {
      this.next();
      left[i] = this.left;
      right[i] = this.right;
    }
  }

  next(): void {
    this.#scanPanel();
    const patch = this.#scanned;
    this.#share(patch);
    const sum = this.#sum.fill(0);
    const due = this.#mux.next();
    for (let i = 0; i < VOICES; i++) this.#voices[i].addTo(sum, this.#shared, due === i);

    let signal = this.#sumCoupling.high(this.#decimator.next(sum) * VOICE_SUM_GAIN);
    if (patch.hpf > 0) signal = this.#hpf[patch.hpf].high(signal);
    const level = levelGain(this.#level.next(volts(patch.vcaLevel)));
    this.#chorus.next(this.#levelCoupling.high(signal) * level, patch.chorus);
    this.left = this.#leftCoupling.high(this.#chorus.left) * VOLUME;
    this.right = this.#rightCoupling.high(this.#chorus.right) * VOLUME;
  }

  #freeVoice(): number {
    for (let i = 0; i < VOICES; i++) {
      const index = (this.#nextVoice + i) % VOICES;
      if (!this.#voices[index].isHeld) return index;
    }
    return this.#nextVoice;
  }

  #scanPanel(): void {
    this.#panelClock -= 1 / this.#sampleRate;
    if (this.#panelClock > 0) return;
    this.#panelClock += PANEL_LOOP_S;
    if (this.#patch === this.#scanned) return;
    this.#scanned = this.#patch;
    this.#settings = settingsOf(this.#patch, this.#sampleRate);
    for (const voice of this.#voices) voice.tune(this.#patch.feet);
  }

  #share(patch: Patch): void {
    const shared = this.#shared;
    const settings = this.#settings;
    const lfo = this.#lfo;
    lfo.next(settings.lfoHz, settings.lfoHold, settings.lfoFade, 1 / this.#sampleRate);
    const depth = transistorDepth(this.#dcoLfo.next(volts(patch.dcoLfo)));
    const reach = lfo.pitch > 0 ? unit.PITCH_LFO_UP_CENTS : unit.PITCH_LFO_DOWN_CENTS;
    const octaves = this.#pitch.next(depth * lfo.pitch * reach + this.#bendCents) / 1200;

    shared.patch = patch;
    shared.steps = settings.steps;
    shared.feedback = settings.feedback;
    shared.clockHz = unit.MASTER_CLOCK_HZ * 2 ** octaves;
    shared.ramp = 2 ** (unit.RAMP_OCTAVES_PER_OCTAVE * octaves);
    shared.triangle = lfo.triangle;
    shared.cutoffLfo = lfo.cutoff;
    shared.cutoff = this.#cutoff.next(volts(patch.cutoff));
    shared.bendOctaves = this.#bendOctaves;
    shared.mix.saw = patch.saw ? SAW_VOLTS * shared.ramp : 0;
    shared.mix.pulse = patch.pulse ? PULSE_VOLTS : 0;
    shared.mix.sub = (SUB_VOLTS * subLevel(this.#sub.next(volts(patch.sub)))) / FULL_SUB;
    this.#makeNoise(transistorDepth(this.#noiseLevel.next(volts(patch.noise))));
  }

  #makeNoise(level: number): void {
    const { noise } = this.#shared;
    if (level === 0) {
      noise.fill(0);
      return;
    }
    for (let i = 0; i < FACTOR; i++) {
      const white = this.#noiseGain * this.#noise.gaussian();
      noise[i] = level * this.#noiseHigh.high(this.#noiseLow.low(white));
    }
  }
}
