export default class OnePoleFilter {
  #alpha = 0;
  #z1 = 0;
  readonly #sampleRate: number;

  constructor({ cutoff, sampleRate }: { cutoff: number; sampleRate: number }) {
    this.#sampleRate = sampleRate;
    this.setCutoff(cutoff);
  }

  setCutoff(cutoff: number): void {
    const g = Math.tan((Math.PI * cutoff) / this.#sampleRate);
    this.#alpha = g / (1 + g);
  }

  render(input: number): number {
    const vn = this.#alpha * (input - this.#z1);
    const out = vn + this.#z1;
    this.#z1 = out + vn;
    return out;
  }
}
