export class OnePole {
  readonly #coefficient: number;
  #state = 0;

  constructor(cornerHz: number, sampleRate: number) {
    const g = Math.tan((Math.PI * cornerHz) / sampleRate);
    this.#coefficient = g / (1 + g);
  }

  low(x: number): number {
    const v = this.#coefficient * (x - this.#state);
    const y = v + this.#state;
    this.#state = y + v;
    return y;
  }

  high(x: number): number {
    return x - this.low(x);
  }
}
