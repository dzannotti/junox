import Chorus from "./chorus.ts";
import {
  BEND_DOWN_CENTS,
  BEND_UP_CENTS,
  MASTER_CLOCK_HZ,
  PITCH_LFO_DOWN_CENTS,
  PITCH_LFO_UP_CENTS,
  RAMP_OCTAVES_PER_OCTAVE,
} from "./constants.ts";
import Decimator, { FACTOR } from "./decimator.ts";
import { stepFor } from "./envelope.ts";
import HighPassFilter from "./hpf.ts";
import KeyAssigner, { DEFAULT_PERFORMANCE, type Performance } from "./keyassigner.ts";
import LFO from "./lfo.ts";
import Noise from "./noise.ts";
import OnePoleFilter from "./onepolefilter.ts";
import {
  codeToLFOAttack,
  codeToLFODelay,
  codeToVolts,
  PANEL_LOOP_S,
  positionToHPF,
  sliderToBend,
  voltsToDepth,
  voltsToLFOFreq,
  voltsToResonance,
  voltsToSub,
} from "./params.ts";
import { type ParamName, type ParamValue, type Patch, setParam } from "./patches.ts";
import { clamp } from "./utils.ts";
import { levelGain } from "./vca.ts";
import Voice, { type Shared } from "./voice.ts";

const POLYPHONY = 6;
const MUX_FRAME_S = 0.797e-3;
export const MUX_SLOTS = 8;

const SAW_VOLTS = 0.571;
const PULSE_VOLTS = 0.95 * SAW_VOLTS;
const SUB_VOLTS = 0.9 * SAW_VOLTS;
const FULL_SUB = voltsToSub(5);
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

  render(target: number): number {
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

  tick(): number | undefined {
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

export interface JunoxOptions {
  readonly patch: Patch;
  readonly sampleRate: number;
  readonly polyphony?: number;
  readonly seed?: number;
  readonly lfoPhase?: number;
  readonly chorusPhase?: number;
  readonly hasHiss?: boolean;
}

const subOf = ({ dco }: Patch): number => codeToVolts(dco.sub ? dco.subAmount : 0);

export default class Junox {
  patch: Patch;
  readonly #sampleRate: number;
  readonly #voices: readonly Voice[];
  readonly #keys: KeyAssigner;
  readonly #lfo: LFO;
  readonly #mux: Multiplexer;
  readonly #noise: Noise;
  readonly #noiseLow: OnePoleFilter;
  readonly #noiseHigh: HighPassFilter;
  readonly #noiseGain: number;
  readonly #sum = new Float64Array(FACTOR);
  readonly #decimator: Decimator;
  readonly #sumCoupling: HighPassFilter;
  readonly #hpf: HighPassFilter;
  readonly #vcaCoupling: HighPassFilter;
  readonly #chorus: Chorus;
  readonly #outCoupling: readonly HighPassFilter[];
  readonly #pitch: Smoothed;
  readonly #cutoff: Smoothed;
  readonly #sub: Smoothed;
  readonly #noiseLevel: Smoothed;
  readonly #lfoLevel: Smoothed;
  readonly #vca: Smoothed;
  readonly #shared: Shared = {
    mix: { saw: 0, pulse: 0, sub: 0 },
    noise: new Float64Array(FACTOR),
    clock: MASTER_CLOCK_HZ,
    ramp: 1,
    triangle: 0,
    lfo: 0,
    cutoff: 0,
    bend: 0,
    resonance: 0,
  };
  #scanned: Patch;
  #panelClock = 0;
  #nextVoice = 0;
  #bendCents = 0;
  #performance = DEFAULT_PERFORMANCE;
  #isLfoTriggered = false;

  constructor(options: JunoxOptions) {
    const { patch, sampleRate, polyphony = POLYPHONY, seed = 1, hasHiss = true } = options;
    const oversampled = sampleRate * FACTOR;
    const seeds = new Noise(seed);
    const highPass = (cutoff: number): HighPassFilter => new HighPassFilter({ cutoff, sampleRate });
    const smoothed = (volts: number, tau: number): Smoothed => new Smoothed(volts, tau, sampleRate);
    this.patch = patch;
    this.#scanned = patch;
    this.#sampleRate = sampleRate;
    this.#voices = Array.from(
      { length: polyphony },
      () => new Voice({ patch, sampleRate, seed: seeds.next() }),
    );
    this.#keys = new KeyAssigner({
      sampleRate,
      onStart: (note) => this.#start(note),
      onStop: (note) => this.#stop(note),
    });
    this.#lfo = new LFO({ phase: options.lfoPhase, sampleRate });
    this.#mux = new Multiplexer(sampleRate);
    this.#noise = new Noise(seeds.next());
    this.#noiseLow = new OnePoleFilter({ cutoff: NOISE_POLE_HZ, sampleRate: oversampled });
    this.#noiseHigh = new HighPassFilter({ cutoff: 34, sampleRate: oversampled });
    const g = Math.tan((Math.PI * NOISE_POLE_HZ) / oversampled);
    this.#noiseGain = NOISE_RMS_VOLTS * Math.sqrt((1 + g) / g / AUDIBLE_NOISE_SHARE);
    this.#decimator = new Decimator(sampleRate);
    this.#sumCoupling = highPass(1);
    this.#hpf = highPass(positionToHPF(patch.hpf));
    this.#vcaCoupling = highPass(0.48);
    const hiss = new Noise(seeds.next());
    this.#chorus = new Chorus({
      sampleRate,
      phase: options.chorusPhase,
      hiss: hasHiss ? hiss : undefined,
    });
    this.#outCoupling = [highPass(1.78), highPass(1.78)];
    this.#pitch = smoothed(0, 1.1e-3);
    this.#cutoff = smoothed(codeToVolts(patch.vcf.frequency), 15.5e-3);
    this.#sub = smoothed(subOf(patch), 10e-3);
    this.#noiseLevel = smoothed(codeToVolts(patch.dco.noise), 7e-3);
    this.#lfoLevel = smoothed(codeToVolts(patch.dco.lfo), 7e-3);
    this.#vca = smoothed(codeToVolts(patch.vca), 10e-3);
    this.update();
  }

  noteOn(note: number): void {
    this.#keys.press(note);
  }

  noteOff(note: number): void {
    this.#keys.release(note);
  }

  setPerformance(performance: Performance): void {
    this.#performance = performance;
    this.#keys.setPerformance(performance);
    for (const voice of this.#voices) voice.setTranspose(performance.transpose);
  }

  lfoTrigger(): void {
    this.#lfo.triggerByHand();
    this.#isLfoTriggered = true;
  }

  lfoRelease(): void {
    this.#isLfoTriggered = false;
  }

  setBend({ position, toPitch, toCutoff }: Bend): void {
    const bend = clamp(position, -1, 1);
    this.#bendCents = bend * sliderToBend(toPitch) * (bend > 0 ? BEND_UP_CENTS : BEND_DOWN_CENTS);
    this.#shared.bend = (BEND_CUTOFF_OCTAVES * bend * toCutoff) / 10;
  }

  setPatch(patch: Patch): void {
    this.patch = patch;
  }

  setValue(name: ParamName, value: ParamValue): void {
    this.patch = setParam(this.patch, name, value);
  }

  update(): void {
    const patch = this.patch;
    this.#scanned = patch;
    for (const voice of this.#voices) voice.updatePatch(patch);
    this.#lfo.setRate(voltsToLFOFreq(codeToVolts(patch.lfo.frequency)));
    this.#lfo.setDelay(codeToLFODelay(patch.lfo.delay), codeToLFOAttack(patch.lfo.delay));
    this.#hpf.setCutoff(positionToHPF(patch.hpf));
    this.#chorus.setMode(patch.chorus);
    this.#shared.resonance = voltsToResonance(codeToVolts(patch.vcf.resonance));
  }

  panic(): void {
    this.#keys.clear();
    for (const voice of this.#voices) voice.noteOff();
  }

  render(outL: Float32Array | Float64Array, outR: Float32Array | Float64Array): void {
    for (let i = 0; i < outL.length; i++) {
      this.#tick();
      const sum = this.#sum.fill(0);
      for (let j = 0; j < this.#voices.length; j++) this.#voices[j].render(sum, this.#shared);

      let monoOut = this.#sumCoupling.render(this.#decimator.render(sum) * VOICE_SUM_GAIN);
      if (this.#scanned.hpf > 0) monoOut = this.#hpf.render(monoOut);
      const vca = levelGain(this.#vca.render(codeToVolts(this.#scanned.vca)));
      this.#chorus.render(this.#vcaCoupling.render(monoOut) * vca);
      outL[i] = this.#outCoupling[0].render(this.#chorus.out[0]) * VOLUME;
      outR[i] = this.#outCoupling[1].render(this.#chorus.out[1]) * VOLUME;
    }
  }

  #tick(): void {
    this.#scanPanel();
    this.#keys.tick();
    const { dco, vcf, lfo } = this.#scanned;
    const shared = this.#shared;
    this.#lfo.render(lfo.autoTrigger || this.#isLfoTriggered);
    const depth = voltsToDepth(this.#lfoLevel.render(codeToVolts(dco.lfo)));
    const reach = this.#lfo.pitch > 0 ? PITCH_LFO_UP_CENTS : PITCH_LFO_DOWN_CENTS;
    const cents =
      this.#pitch.render(depth * this.#lfo.pitch * reach + this.#bendCents) +
      this.#performance.tune;

    shared.clock = MASTER_CLOCK_HZ * 2 ** (cents / 1200);
    shared.ramp = 2 ** ((RAMP_OCTAVES_PER_OCTAVE * cents) / 1200);
    shared.triangle = this.#lfo.triangle;
    shared.lfo = this.#lfo.cutoff;
    shared.cutoff = this.#cutoff.render(codeToVolts(vcf.frequency));
    shared.mix.saw = dco.saw ? SAW_VOLTS * shared.ramp : 0;
    shared.mix.pulse = dco.pulse ? PULSE_VOLTS : 0;
    shared.mix.sub = (SUB_VOLTS * voltsToSub(this.#sub.render(subOf(this.#scanned)))) / FULL_SUB;
    this.#renderNoise(voltsToDepth(this.#noiseLevel.render(codeToVolts(dco.noise))));

    const due = this.#mux.tick();
    for (let i = 0; i < this.#voices.length; i++) this.#voices[i].tick(shared, due === i);
  }

  #scanPanel(): void {
    this.#panelClock -= 1 / this.#sampleRate;
    if (this.#panelClock > 0) return;
    this.#panelClock += PANEL_LOOP_S;
    if (this.patch !== this.#scanned) this.update();
  }

  #renderNoise(level: number): void {
    const { noise } = this.#shared;
    if (level === 0) {
      noise.fill(0);
      return;
    }
    for (let i = 0; i < FACTOR; i++) {
      const white = this.#noiseGain * this.#noise.render();
      noise[i] = level * this.#noiseHigh.render(this.#noiseLow.render(white));
    }
  }

  #start(note: number): void {
    const isFirst = !this.#voices.some(({ isHeld }) => isHeld);
    if (isFirst && this.patch.lfo.autoTrigger) this.#lfo.trigger();
    if (this.#performance.unison) {
      for (const voice of this.#voices) voice.noteOnInTurn(note);
      return;
    }
    let index = this.#voices.findIndex((voice) => voice.note === note);
    if (index < 0) {
      index = this.#freeVoice();
      this.#nextVoice = (index + 1) % this.#voices.length;
    }
    this.#voices[index].noteOn(note);
  }

  #stop(note: number): void {
    for (const voice of this.#voices) {
      if (voice.note === note && voice.isHeld) voice.noteOff();
    }
  }

  #freeVoice(): number {
    const count = this.#voices.length;
    for (let i = 0; i < count; i++) {
      const index = (this.#nextVoice + i) % count;
      if (!this.#voices[index].isHeld) return index;
    }
    return this.#nextVoice;
  }
}
