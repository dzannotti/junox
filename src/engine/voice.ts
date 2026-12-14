import { Dco, type Mix } from "./dco.ts";
import { FACTOR } from "./decimator.ts";
import { divisorOf } from "./divider.ts";
import { Envelope, type EnvelopeSteps, GateEnvelope } from "./envelope.ts";
import { Noise } from "./noise.ts";
import { OnePole } from "./one-pole.ts";
import { cutoffOctaves, narrowFraction, poleHz, transistorDepth, volts } from "./panel.ts";
import type { Feet, Patch } from "./patch.ts";
import { PWM_COMPARATOR_LAG_S, PWM_COMPARATOR_OFFSET } from "./unit.ts";
import { amplify, envelopeGain } from "./vca.ts";
import { rings, Vcf } from "./vcf.ts";

const THERMAL_NOISE_VOLTS = 50e-6;
const KEY_CENTRE = 60;
const TUNING_NOTE = 69;
const ENV_DEPTH_OCTAVES = 11.9;
const LFO_DEPTH_OCTAVES = 3.3;
const ENV_DRIVE = 0.1205 * 7.4;
const ENV_FULL = Math.tanh(ENV_DRIVE);
const TRANSPOSE: Record<Feet, number> = { 16: -12, 8: 0, 4: 12 };

export interface Shared {
  patch: Patch;
  steps: EnvelopeSteps;
  readonly mix: Mix;
  readonly noise: Float64Array;
  clockHz: number;
  ramp: number;
  triangle: number;
  cutoffLfo: number;
  cutoff: number;
  bendOctaves: number;
  feedback: number;
}

export class Voice {
  key: number | undefined;
  isHeld = false;
  readonly #rate: number;
  readonly #dco = new Dco();
  readonly #vcf = new Vcf();
  readonly #envelope = new Envelope();
  readonly #gate: GateEnvelope;
  readonly #thermal: Noise;
  readonly #mixerCoupling: OnePole;
  readonly #vcaCoupling: OnePole;
  #divisor = divisorOf(TUNING_NOTE);
  #note = TUNING_NOTE;
  #gain = 0;

  constructor(sampleRate: number, seed: number) {
    this.#rate = sampleRate * FACTOR;
    this.#vcf.setPole(poleHz(0), this.#rate);
    this.#gate = new GateEnvelope(sampleRate);
    this.#thermal = new Noise(seed);
    this.#mixerCoupling = new OnePole(1.2, this.#rate);
    this.#vcaCoupling = new OnePole(2.4, this.#rate);
  }

  noteOn(key: number, feet: Feet): void {
    const before = this.#divisor;
    this.key = key;
    this.isHeld = true;
    this.tune(feet);
    if (this.#divisor !== before) this.#dco.restart();
    this.#envelope.gateOn();
    this.#gate.isOpen = true;
  }

  noteOff(): void {
    this.isHeld = false;
    this.#envelope.gateOff();
    this.#gate.isOpen = false;
  }

  tune(feet: Feet): void {
    if (this.key === undefined) return;
    this.#note = this.key + TRANSPOSE[feet];
    this.#divisor = divisorOf(this.#note);
  }

  addTo(out: Float64Array, shared: Shared, isRefreshed: boolean): void {
    const envelope = this.#envelope.next(shared.steps);
    const gate = this.#gate.next();
    const target = shared.patch.vcaMode === "env" ? envelopeGain(envelope) : gate;
    const increment = shared.clockHz / this.#divisor / this.#rate;
    if (target === 0 && this.#gain === 0 && !rings(shared.feedback)) {
      this.#dco.skip(increment * FACTOR);
      this.#vcf.reset();
      return;
    }
    if (isRefreshed) this.#refresh(shared, envelope);
    const ramp = (target - this.#gain) / FACTOR;
    let gain = this.#gain;
    for (let i = 0; i < FACTOR; i++) {
      gain += ramp;
      const thermal = THERMAL_NOISE_VOLTS * this.#thermal.gaussian();
      const mixed = this.#dco.next(increment, shared.mix) + shared.noise[i] + thermal;
      const filtered = this.#vcf.next(this.#mixerCoupling.high(mixed), shared.feedback);
      out[i] -= amplify(this.#vcaCoupling.high(filtered), gain);
    }
    this.#gain = target;
  }

  #refresh(shared: Shared, envelope: number): void {
    const { patch } = shared;
    const lag = (PWM_COMPARATOR_LAG_S * shared.clockHz) / this.#divisor;
    const width = narrowFraction(
      transistorDepth(volts(patch.pwm)),
      patch.pwmSource,
      shared.triangle,
      envelope,
    );
    this.#dco.setThreshold((width + PWM_COMPARATOR_OFFSET) / shared.ramp + lag, shared.mix);
    const sign = patch.vcfEnvPolarity === "positive" ? 1 : -1;
    const octaves =
      cutoffOctaves(shared.cutoff) +
      (sign *
        ENV_DEPTH_OCTAVES *
        transistorDepth(volts(patch.vcfEnv)) *
        Math.tanh(ENV_DRIVE * envelope)) /
        ENV_FULL +
      LFO_DEPTH_OCTAVES * transistorDepth(volts(patch.vcfLfo)) * shared.cutoffLfo +
      (transistorDepth(volts(patch.vcfKey)) * (this.#note - KEY_CENTRE)) / 12 +
      shared.bendOctaves;
    this.#vcf.setPole(poleHz(octaves), this.#rate);
  }
}
