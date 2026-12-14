const MEAN = 131_070;
const UNIT_VARIANCE = Math.sqrt(3) / 65_536;

export default class Noise {
  #state: number;

  constructor(seed: number) {
    this.#state = seed | 0;
  }

  next(): number {
    this.#state = (this.#state + 0x9e3779b9) | 0;
    let z = this.#state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  }

  render(): number {
    const a = this.next();
    const b = this.next();
    return ((a & 0xffff) + (a >>> 16) + (b & 0xffff) + (b >>> 16) - MEAN) * UNIT_VARIANCE;
  }
}
