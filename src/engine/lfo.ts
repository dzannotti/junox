type Stage = "hold" | "fade" | "open";

export class Lfo {
  triangle = 0;
  pitch = 0;
  cutoff = 0;
  #phase: number;
  #stage: Stage = "open";
  #progress = 0;

  constructor(phase: number) {
    this.#phase = phase;
  }

  restartDelay(): void {
    this.#stage = "hold";
    this.#progress = 0;
  }

  next(rateHz: number, hold: number, fade: number, dt: number): void {
    this.#phase += rateHz * dt;
    this.#phase -= Math.floor(this.#phase);
    this.triangle = 1 - 4 * Math.abs(this.#phase - 0.5);
    const depth = this.#depth(hold, fade, dt);
    const rounded = Math.tanh(1.9 * this.triangle) / 0.956;
    this.pitch = (depth * Math.tanh(0.72 * rounded)) / 0.617;
    this.cutoff = depth * rounded;
  }

  #depth(hold: number, fade: number, dt: number): number {
    if (this.#stage === "open") return 1;
    if (this.#stage === "hold") {
      if (this.#progress < hold) {
        this.#progress += dt;
      } else {
        this.#stage = "fade";
        this.#progress = 0;
      }
      return 0;
    }
    this.#progress += dt / Math.max(fade, dt);
    if (this.#progress >= 1) this.#stage = "open";
    return Math.min(1, this.#progress);
  }
}
