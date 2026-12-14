type Stage = "delay" | "attack" | "open";

export default class LFO {
  triangle = 0;
  pitch = 0;
  cutoff = 0;
  readonly #sampleRate: number;
  #phase: number;
  #frequency = 0;
  #delay = 0;
  #attack = 0;
  #stage: Stage = "open";
  #progress = 0;

  constructor({ phase = 0, sampleRate }: { phase?: number; sampleRate: number }) {
    this.#phase = phase;
    this.#sampleRate = sampleRate;
  }

  setRate(frequency: number): void {
    this.#frequency = frequency;
  }

  setDelay(delay: number, attack: number): void {
    this.#delay = delay;
    this.#attack = attack;
  }

  trigger(): void {
    this.#stage = "delay";
    this.#progress = 0;
  }

  triggerByHand(): void {
    this.#stage = "attack";
    this.#progress = 0;
  }

  render(isTriggered: boolean): void {
    this.#phase += this.#frequency / this.#sampleRate;
    this.#phase -= Math.floor(this.#phase);
    this.triangle = 1 - 4 * Math.abs(this.#phase - 0.5);
    const depth = this.#delayEnv() * Number(isTriggered);
    const rounded = Math.tanh(1.9 * this.triangle) / 0.956;
    this.pitch = (depth * Math.tanh(0.72 * rounded)) / 0.617;
    this.cutoff = depth * rounded;
  }

  #delayEnv(): number {
    const dt = 1 / this.#sampleRate;
    if (this.#stage === "open") return 1;
    if (this.#stage === "delay") {
      if (this.#progress < this.#delay) {
        this.#progress += dt;
      } else {
        this.#stage = "attack";
        this.#progress = 0;
      }
      return 0;
    }
    this.#progress += dt / Math.max(this.#attack, dt);
    if (this.#progress >= 1) this.#stage = "open";
    return Math.min(1, this.#progress);
  }
}
