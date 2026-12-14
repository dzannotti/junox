import { clamp } from "./utils.ts";

export const SAW_VOLTS = 12;

export interface Mix {
  saw: number;
  pulse: number;
  sub: number;
}

export function smoothStep(x: number): number {
  const distance = Math.abs(x);
  if (distance >= 2) return x < 0 ? 0 : 1;
  const u = 2 - distance;
  const cube = distance * distance * distance;
  const tail =
    distance >= 1
      ? (u * u * u * u) / 24
      : 0.5 - (distance * 2) / 3 + cube / 3 - (cube * distance) / 8;
  return x < 0 ? tail : 1 - tail;
}

export default class DCO {
  phase = 0;
  isPulseLow = false;
  isSubLow = false;
  #increment = 0;
  #pwm = 0.5;
  #naive = 0;
  #naiveNext = 0;
  #residual0 = 0;
  #residual1 = 0;
  #residual2 = 0;
  #residual3 = 0;
  #older = 0;
  #middle = 0;

  restart(): void {
    if (this.phase < 0.5) this.isSubLow = !this.isSubLow;
    this.phase = 0.5;
    this.isPulseLow = this.phase >= this.#pwm;
  }

  setPwm(pwm: number, mix: Mix): void {
    this.#pwm = pwm;
    const isLow = this.phase >= pwm;
    if (isLow === this.isPulseLow) return;
    this.isPulseLow = isLow;
    this.#step(isLow ? -mix.pulse : mix.pulse, 0);
  }

  skip(samples: number): void {
    const cycles = this.#increment * samples;
    const end = this.phase + cycles;
    const toggles = Math.floor(end + 0.5) - Math.floor(this.phase + 0.5);
    if (toggles % 2 === 1) this.isSubLow = !this.isSubLow;
    this.phase = end - Math.floor(end);
    this.isPulseLow = this.phase >= this.#pwm;
  }

  tick(cyclesPerSample: number): void {
    this.#increment = cyclesPerSample;
  }

  render(mix: Mix): number {
    const increment = this.#increment;
    let remaining = increment;
    for (;;) {
      const half = this.phase < 0.5 ? 0.5 : 1;
      const compare = this.isPulseLow ? 1 : this.#pwm;
      const target = Math.min(half, compare);
      if (this.phase + remaining < target) {
        this.phase += remaining;
        break;
      }
      remaining -= target - this.phase;
      const age = clamp(remaining / increment, 0, 1);
      this.phase = target;
      if (target === 0.5) {
        this.isSubLow = !this.isSubLow;
        this.#step(this.isSubLow ? -mix.sub : mix.sub, age);
      }
      if (target === this.#pwm && !this.isPulseLow) {
        this.isPulseLow = true;
        this.#step(-mix.pulse, age);
      }
      if (target === 1) {
        this.phase = 0;
        const pulse = this.isPulseLow ? mix.pulse : 0;
        this.isPulseLow = false;
        this.#step(mix.saw + pulse, age);
      }
    }
    const smooth = this.#naive + this.#residual0;
    this.#naive = this.#naiveNext;
    this.#naiveNext =
      -this.phase * mix.saw - (this.isPulseLow ? mix.pulse : 0) - (this.isSubLow ? mix.sub : 0);
    this.#residual0 = this.#residual1;
    this.#residual1 = this.#residual2;
    this.#residual2 = this.#residual3;
    this.#residual3 = 0;
    return this.#restoreTreble(smooth);
  }

  #restoreTreble(x: number): number {
    const older = this.#older;
    const middle = this.#middle;
    this.#older = middle;
    this.#middle = x;
    return middle + (2 * middle - older - x) / 6;
  }

  #step(height: number, age: number): void {
    if (height === 0) return;
    this.#residual0 += height * smoothStep(age - 2);
    this.#residual1 += height * (smoothStep(age - 1) - (age >= 1 ? 1 : 0));
    this.#residual2 += height * (smoothStep(age) - 1);
    this.#residual3 += height * (smoothStep(age + 1) - 1);
  }
}
