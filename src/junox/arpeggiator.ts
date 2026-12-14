import { HIGHEST_KEY } from "./constants.ts";
import { sliderToArpeggioRate } from "./params.ts";

export type ArpeggioMode = "up" | "upDown" | "down";

function foldIntoKeyboard(note: number): number {
  const octavesAbove = Math.max(0, Math.ceil((note - HIGHEST_KEY) / 12));
  return note - 12 * octavesAbove;
}

export function arpeggioPattern(
  keys: Iterable<number>,
  mode: ArpeggioMode,
  range: number,
): number[] {
  const octaves = Array.from({ length: range }, (_, octave) => 12 * octave);
  const notes = new Set([...keys].flatMap((key) => octaves.map((octave) => key + octave)));
  const rising = [...notes].sort((a, b) => a - b).map(foldIntoKeyboard);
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
  #last: number | undefined;

  constructor({ sampleRate }: { sampleRate: number }) {
    this.#sampleRate = sampleRate;
  }

  setRate(slider: number): void {
    this.#step = sliderToArpeggioRate(slider) / this.#sampleRate;
  }

  setPattern(pattern: readonly number[]): void {
    if (pattern.join() === this.#pattern.join()) return;
    this.#pattern = pattern;
    if (this.#last !== undefined) this.#index = pattern.indexOf(this.#last) + 1;
  }

  restart(): void {
    this.#index = 0;
    this.#phase = 1;
    this.#last = undefined;
  }

  tick(): number | undefined {
    if (this.#pattern.length === 0) return undefined;
    this.#phase += this.#step;
    if (this.#phase < 1) return undefined;
    this.#phase -= Math.floor(this.#phase);
    this.#index %= this.#pattern.length;
    this.#last = this.#pattern[this.#index];
    this.#index++;
    return this.#last;
  }
}
