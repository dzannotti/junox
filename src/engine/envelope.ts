import { attackSeconds, decaySeconds, sustainLevel } from "./panel.ts";
import type { Patch } from "./patch.ts";

export const ATTACK_TARGET = 1.75;
const SUSTAIN_FULL_SCALE = 0.97;
const GATE_ATTACK_S = 0.95e-3;
const GATE_RELEASE_S = 2.6e-3;
const GATE_RELEASE_TARGET = -0.11;

export interface EnvelopeSteps {
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

export const stepFor = (tau: number, sampleRate: number): number =>
  -Math.expm1(-1 / (tau * sampleRate));

export const envelopeSteps = (patch: Patch, sampleRate: number): EnvelopeSteps => ({
  attack: stepFor(attackSeconds(patch.attack), sampleRate),
  decay: stepFor(decaySeconds(patch.decay), sampleRate),
  sustain: sustainLevel(patch.sustain) * SUSTAIN_FULL_SCALE,
  release: stepFor(decaySeconds(patch.release), sampleRate),
});

export class Envelope {
  #stage: "attack" | "decay" | "release" = "release";
  #level = 0;

  gateOn(): void {
    this.#stage = "attack";
  }

  gateOff(): void {
    this.#stage = "release";
  }

  next(steps: EnvelopeSteps): number {
    if (this.#stage === "attack") {
      this.#level += (ATTACK_TARGET - this.#level) * steps.attack;
      if (this.#level >= 1) {
        this.#level = 1;
        this.#stage = "decay";
      }
    } else if (this.#stage === "decay") {
      this.#level += (steps.sustain - this.#level) * steps.decay;
    } else {
      this.#level -= this.#level * steps.release;
    }
    return this.#level;
  }
}

export class GateEnvelope {
  isOpen = false;
  #level = 0;
  readonly #rise: number;
  readonly #fall: number;

  constructor(sampleRate: number) {
    this.#rise = stepFor(GATE_ATTACK_S, sampleRate);
    this.#fall = stepFor(GATE_RELEASE_S, sampleRate);
  }

  next(): number {
    this.#level = this.isOpen
      ? this.#level + (1 - this.#level) * this.#rise
      : Math.max(0, this.#level + (GATE_RELEASE_TARGET - this.#level) * this.#fall);
    return this.#level;
  }
}
