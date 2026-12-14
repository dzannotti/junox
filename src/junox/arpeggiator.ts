import { HIGHEST_KEY } from "./constants.ts";
import { sliderToArpeggioRate } from "./params.ts";

export type ArpeggioMode = "up" | "upDown" | "down";

export function arpeggioPattern(
  keys: Iterable<number>,
  mode: ArpeggioMode,
  range: number,
): number[] {
  const sorted = [...keys].sort((a, b) => a - b);
  const rising = Array.from({ length: range }, (_, octave) =>
    sorted.map((key) => {
      const highest = Math.max(0, Math.floor((HIGHEST_KEY - key) / 12));
      return key + 12 * Math.min(octave, highest);
    }),
  ).flat();
  if (mode === "up") return rising;
  if (mode === "down") return rising.reverse();
  return [...rising, ...rising.slice(1, -1).reverse()];
}

export default class Arpeggiator {
  readonly #sampleRate: number;
  #pattern: readonly number[] = [];
  #step = 0;
  #index = 0;
  #phase = 1;

  constructor({ sampleRate }: { sampleRate: number }) {
    this.#sampleRate = sampleRate;
  }

  setRate(slider: number): void {
    this.#step = sliderToArpeggioRate(slider) / this.#sampleRate;
  }

  setPattern(pattern: readonly number[]): void {
    this.#pattern = pattern;
  }

  restart(): void {
    this.#index = 0;
    this.#phase = 1;
  }

  tick(): number | undefined {
    if (this.#pattern.length === 0) return undefined;
    this.#phase += this.#step;
    if (this.#phase < 1) return undefined;
    this.#phase -= Math.floor(this.#phase);
    const note = this.#pattern[this.#index % this.#pattern.length];
    this.#index = (this.#index + 1) % this.#pattern.length;
    return note;
  }
}
