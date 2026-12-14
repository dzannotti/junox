import { VCF_POLE_CEILING_HZ } from "./constants.ts";
import { clamp, fastTanh } from "./utils.ts";

const PAIR_VOLTS = 0.0517;
const STAGE_DRIVE = 560 / (68_000 + 2 * 560) / PAIR_VOLTS;
const INPUT_NODE_OHMS = 526.2;
const INPUT_DRIVE = INPUT_NODE_OHMS / 10e3 / PAIR_VOLTS;
const INPUT_FEEDBACK_DRIVE = INPUT_NODE_OHMS / 68e3 / PAIR_VOLTS;
const RESONANCE_DRIVE = INPUT_NODE_OHMS / 1004.9;
const RESONANCE_FROM_INPUT = 0.030928 / PAIR_VOLTS;
const RESONANCE_FROM_OUTPUT = 0.014778 / PAIR_VOLTS;
const MATCHED_BELOW_HZ = 12_000;
const RINGS_ABOVE = 3.8;
const MAX_ITERATIONS = 12;
const TOLERANCE_VOLTS = 1e-7;

export const rings = (resonance: number): boolean => resonance > RINGS_ABOVE;

export default class VCF {
  readonly #sampleRate: number;
  #slew = 0;
  #state0 = 0;
  #state1 = 0;
  #state2 = 0;
  #state3 = 0;
  #volts0 = 0;
  #volts1 = 0;
  #volts2 = 0;
  #volts3 = 0;

  constructor({ cutoff, sampleRate }: { cutoff: number; sampleRate: number }) {
    this.#sampleRate = sampleRate;
    this.setCutoff(cutoff);
  }

  setCutoff(cutoff: number): void {
    const pole = clamp(cutoff, 1, VCF_POLE_CEILING_HZ);
    const matched = Math.min(pole, MATCHED_BELOW_HZ);
    this.#slew =
      ((pole / matched) * Math.tan((Math.PI * matched) / this.#sampleRate)) / STAGE_DRIVE;
  }

  reset(): void {
    this.#state0 = this.#state1 = this.#state2 = this.#state3 = 0;
    this.#volts0 = this.#volts1 = this.#volts2 = this.#volts3 = 0;
  }

  render(input: number, resonance: number): number {
    const w = this.#slew;
    const s0 = this.#state0;
    const s1 = this.#state1;
    const s2 = this.#state2;
    const s3 = this.#state3;
    let v0 = this.#volts0;
    let v1 = this.#volts1;
    let v2 = this.#volts2;
    let v3 = this.#volts3;
    const ring = RESONANCE_DRIVE * resonance;

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      const returned = fastTanh(RESONANCE_FROM_INPUT * input - RESONANCE_FROM_OUTPUT * v3);
      const returnedSlope = 1 - returned * returned;
      const current0 = fastTanh(INPUT_DRIVE * input + INPUT_FEEDBACK_DRIVE * v0 + ring * returned);
      const slope0 = w * (1 - current0 * current0);
      const pivot = 1 + slope0 * INPUT_FEEDBACK_DRIVE;
      const loopGain = -slope0 * ring * returnedSlope * RESONANCE_FROM_OUTPUT;
      const error0 = v0 - s0 + w * current0;

      const current1 = fastTanh(STAGE_DRIVE * (v0 + v1));
      const coupling1 = w * (1 - current1 * current1) * STAGE_DRIVE;
      const offset1 = -(v1 - s1 + w * current1) / (1 + coupling1);
      const gain1 = -coupling1 / (1 + coupling1);

      const current2 = fastTanh(STAGE_DRIVE * (v1 + v2));
      const coupling2 = w * (1 - current2 * current2) * STAGE_DRIVE;
      const offset2 = -(v2 - s2 + w * current2 + coupling2 * offset1) / (1 + coupling2);
      const gain2 = (-coupling2 * gain1) / (1 + coupling2);

      const current3 = fastTanh(STAGE_DRIVE * (v2 + v3));
      const coupling3 = w * (1 - current3 * current3) * STAGE_DRIVE;
      const offset3 = -(v3 - s3 + w * current3 + coupling3 * offset2) / (1 + coupling3);
      const gain3 = (-coupling3 * gain2) / (1 + coupling3);

      const change0 = -(error0 + loopGain * offset3) / (pivot + loopGain * gain3);
      const change1 = offset1 + gain1 * change0;
      const change2 = offset2 + gain2 * change0;
      const change3 = offset3 + gain3 * change0;
      v0 += change0;
      v1 += change1;
      v2 += change2;
      v3 += change3;
      if (
        Math.abs(change0) < TOLERANCE_VOLTS &&
        Math.abs(change1) < TOLERANCE_VOLTS &&
        Math.abs(change2) < TOLERANCE_VOLTS &&
        Math.abs(change3) < TOLERANCE_VOLTS
      ) {
        break;
      }
    }

    this.#state0 = 2 * v0 - s0;
    this.#state1 = 2 * v1 - s1;
    this.#state2 = 2 * v2 - s2;
    this.#state3 = 2 * v3 - s3;
    this.#volts0 = v0;
    this.#volts1 = v1;
    this.#volts2 = v2;
    this.#volts3 = v3;
    return v3;
  }
}
