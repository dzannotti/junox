export const ATTACK_TARGET = 1.75;
const SUSTAIN_FULL_SCALE = 0.97;
const GATE_ATTACK_S = 0.95e-3;
const GATE_RELEASE_S = 2.6e-3;
const GATE_RELEASE_TARGET = -0.11;

export const stepFor = (tau: number, sampleRate: number): number =>
  -Math.expm1(-1 / (tau * sampleRate));

export interface ADSR {
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

export default class ADSREnvelope {
  out = 0;
  readonly #sampleRate: number;
  #state: "attack" | "decay" | "release" = "release";
  #attack = 0;
  #decay = 0;
  #sustain = 0;
  #release = 0;

  constructor({ sampleRate, ...times }: ADSR & { sampleRate: number }) {
    this.#sampleRate = sampleRate;
    this.setTimes(times);
  }

  setTimes({ attack, decay, sustain, release }: ADSR): void {
    this.#attack = stepFor(attack, this.#sampleRate);
    this.#decay = stepFor(decay, this.#sampleRate);
    this.#sustain = sustain * SUSTAIN_FULL_SCALE;
    this.#release = stepFor(release, this.#sampleRate);
  }

  noteOn(): void {
    this.#state = "attack";
  }

  noteOff(): void {
    this.#state = "release";
  }

  tick(): void {
    if (this.#state === "attack") {
      this.out += (ATTACK_TARGET - this.out) * this.#attack;
      if (this.out >= 1) {
        this.out = 1;
        this.#state = "decay";
      }
    } else if (this.#state === "decay") {
      this.out += (this.#sustain - this.out) * this.#decay;
    } else {
      this.out -= this.out * this.#release;
    }
  }
}

export class GateEnvelope {
  out = 0;
  #isOpen = false;
  readonly #attack: number;
  readonly #release: number;

  constructor({ sampleRate }: { sampleRate: number }) {
    this.#attack = stepFor(GATE_ATTACK_S, sampleRate);
    this.#release = stepFor(GATE_RELEASE_S, sampleRate);
  }

  noteOn(): void {
    this.#isOpen = true;
  }

  noteOff(): void {
    this.#isOpen = false;
  }

  tick(): void {
    this.out = this.#isOpen
      ? this.out + (1 - this.out) * this.#attack
      : Math.max(0, this.out + (GATE_RELEASE_TARGET - this.out) * this.#release);
  }
}
