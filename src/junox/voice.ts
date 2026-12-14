import { PWM_COMPARATOR_LAG_S, PWM_COMPARATOR_OFFSET } from "./constants.ts";
import DCO, { type Mix } from "./dco.ts";
import { FACTOR } from "./decimator.ts";
import { divisorOf } from "./divider.ts";
import ADSREnvelope, { GateEnvelope } from "./envelope.ts";
import HighPassFilter from "./hpf.ts";
import Noise from "./noise.ts";
import {
  codeToAttack,
  codeToDecay,
  codeToSustain,
  codeToVolts,
  cutoffToFrequency,
  paramToPWM,
  voltsToCutoff,
  voltsToDepth,
} from "./params.ts";
import type { Patch } from "./patches.ts";
import { amplify, envelopeGain } from "./vca.ts";
import VCF, { rings } from "./vcf.ts";

const THERMAL_NOISE_VOLTS = 50e-6;
const KEY_CENTRE = 60;
const TUNING_NOTE = 69;
const ENV_DEPTH_OCTAVES = 11.9;
const LFO_DEPTH_OCTAVES = 3.3;
const ENV_DRIVE = 0.1205 * 7.4;
const ENV_FULL = Math.tanh(ENV_DRIVE);

export interface Shared {
  readonly mix: Mix;
  readonly noise: Float64Array;
  clock: number;
  ramp: number;
  triangle: number;
  lfo: number;
  cutoff: number;
  bend: number;
  resonance: number;
}

const timesOf = ({ env }: Patch) => ({
  attack: codeToAttack(env.attack),
  decay: codeToDecay(env.decay),
  sustain: codeToSustain(env.sustain),
  release: codeToDecay(env.release),
});

interface VoiceOptions {
  readonly patch: Patch;
  readonly sampleRate: number;
  readonly seed: number;
}

export default class Voice {
  note: number | undefined;
  isHeld = false;
  #patch: Patch;
  readonly #sampleRate: number;
  readonly #dco = new DCO();
  readonly #env: ADSREnvelope;
  readonly #gate: GateEnvelope;
  readonly #vcf: VCF;
  readonly #thermal: Noise;
  readonly #vcfCoupling: HighPassFilter;
  readonly #vcaCoupling: HighPassFilter;
  #pitch = TUNING_NOTE;
  #divisor = divisorOf(TUNING_NOTE);
  #gain = 0;
  #targetGain = 0;
  #isSilent = true;
  #isWaiting = false;
  #transpose = 0;

  constructor({ patch, sampleRate: outputRate, seed }: VoiceOptions) {
    const sampleRate = outputRate * FACTOR;
    this.#patch = patch;
    this.#sampleRate = sampleRate;
    this.#env = new ADSREnvelope({ ...timesOf(patch), sampleRate: outputRate });
    this.#gate = new GateEnvelope({ sampleRate: outputRate });
    this.#vcf = new VCF({ cutoff: cutoffToFrequency(0), sampleRate });
    this.#thermal = new Noise(seed);
    this.#vcfCoupling = new HighPassFilter({ cutoff: 1.2, sampleRate });
    this.#vcaCoupling = new HighPassFilter({ cutoff: 2.4, sampleRate });
  }

  noteOn(note: number): void {
    const before = this.#divisor;
    this.note = note;
    this.isHeld = true;
    this.#tune();
    if (this.#divisor !== before) this.#dco.restart();
    this.#env.noteOn();
    this.#gate.noteOn();
  }

  noteOnInTurn(note: number): void {
    this.note = note;
    this.isHeld = true;
    this.#isWaiting = true;
  }

  setTranspose(transpose: number): void {
    this.#transpose = transpose;
    this.#tune();
  }

  noteOff(): void {
    this.isHeld = false;
    this.#isWaiting = false;
    this.#env.noteOff();
    this.#gate.noteOff();
  }

  updatePatch(patch: Patch): void {
    this.#patch = patch;
    this.#env.setTimes(timesOf(patch));
    this.#tune();
  }

  tick(shared: Shared, isRefreshed: boolean): void {
    if (isRefreshed && this.#isWaiting) this.#takeTurn();
    this.#env.tick();
    this.#gate.tick();
    this.#dco.tick(shared.clock / this.#divisor / this.#sampleRate);
    this.#targetGain = this.#patch.vcaType === "env" ? envelopeGain(this.#env.out) : this.#gate.out;
    this.#isSilent = this.#targetGain === 0 && this.#gain === 0 && !rings(shared.resonance);
    if (this.#isSilent) {
      this.#dco.skip(FACTOR);
      this.#vcf.reset();
    } else if (isRefreshed) {
      this.#updatePwm(shared);
      this.#updateCutoff(shared);
    }
  }

  render(out: Float64Array, { mix, noise, resonance }: Shared): void {
    if (this.#isSilent) return;
    const ramp = (this.#targetGain - this.#gain) / FACTOR;
    let gain = this.#gain;
    for (let i = 0; i < FACTOR; i++) {
      gain += ramp;
      const dco = this.#dco.render(mix) + noise[i] + THERMAL_NOISE_VOLTS * this.#thermal.render();
      const vcf = this.#vcf.render(this.#vcfCoupling.render(dco), resonance);
      out[i] -= amplify(this.#vcaCoupling.render(vcf), gain);
    }
    this.#gain = this.#targetGain;
  }

  #takeTurn(): void {
    this.#isWaiting = false;
    this.#tune();
    this.#dco.restart();
    this.#env.noteOn();
    this.#gate.noteOn();
  }

  #tune(): void {
    if (this.note === undefined) return;
    this.#pitch = this.note + this.#transpose + 12 * Math.log2(this.#patch.dco.range);
    this.#divisor = divisorOf(this.#pitch);
  }

  #updatePwm({ clock, ramp, triangle, mix }: Shared): void {
    const { pwm, pwmSource } = this.#patch.dco;
    const lag = (PWM_COMPARATOR_LAG_S * clock) / this.#divisor;
    const width = paramToPWM(voltsToDepth(codeToVolts(pwm)), pwmSource, triangle, this.#env.out);
    this.#dco.setPwm((width + PWM_COMPARATOR_OFFSET) / ramp + lag, mix);
  }

  #updateCutoff({ cutoff, lfo, bend }: Shared): void {
    const { envMod, modPositive, lfoMod, keyMod } = this.#patch.vcf;
    const direction = modPositive ? 1 : -1;
    const env = (direction * ENV_DEPTH_OCTAVES * Math.tanh(ENV_DRIVE * this.#env.out)) / ENV_FULL;
    const octaves =
      voltsToCutoff(cutoff) +
      env * voltsToDepth(codeToVolts(envMod)) +
      lfo * LFO_DEPTH_OCTAVES * voltsToDepth(codeToVolts(lfoMod)) +
      (voltsToDepth(codeToVolts(keyMod)) * (this.#pitch - KEY_CENTRE)) / 12 +
      bend;
    this.#vcf.setCutoff(cutoffToFrequency(octaves));
  }
}
