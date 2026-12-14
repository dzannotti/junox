export const FACTOR = 4;

const PASSBAND_HZ = 20_000;
const ATTENUATION_DB = 100;

function besselI0(x: number): number {
  let term = 1;
  let sum = 1;
  for (let k = 1; k < 60; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
}

export function decimationTaps(outputRate: number): Float64Array {
  const rate = outputRate * FACTOR;
  const stopband = outputRate - PASSBAND_HZ;
  const width = (2 * Math.PI * (stopband - PASSBAND_HZ)) / rate;
  const half = Math.ceil((ATTENUATION_DB - 8) / (2.285 * width) / 2);
  const beta = 0.1102 * (ATTENUATION_DB - 8.7);
  const cutoff = (PASSBAND_HZ + stopband) / rate;
  const taps = Float64Array.from({ length: 2 * half + 1 }, (_, index) => {
    const x = index - half;
    const edge = x / (half + 1);
    const sinc = x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x);
    return sinc * besselI0(beta * Math.sqrt(1 - edge * edge));
  });
  const sum = taps.reduce((total, tap) => total + tap, 0);
  return taps.map((tap) => tap / sum);
}

export default class Decimator {
  readonly #taps: Float64Array;
  readonly #history: Float64Array;
  #at = 0;

  constructor(outputRate: number) {
    this.#taps = decimationTaps(outputRate);
    this.#history = new Float64Array(this.#taps.length * 2);
  }

  render(input: Float64Array): number {
    const taps = this.#taps;
    const history = this.#history;
    const size = taps.length;
    let at = this.#at;
    for (let i = 0; i < FACTOR; i++) {
      history[at] = input[i];
      history[at + size] = input[i];
      at = at + 1 === size ? 0 : at + 1;
    }
    this.#at = at;
    let sum = 0;
    for (let i = 0; i < size; i++) sum += taps[i] * history[at + i];
    return sum;
  }
}
