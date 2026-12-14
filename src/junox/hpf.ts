import OnePoleFilter from "./onepolefilter.ts";

export default class HighPassFilter {
  readonly #lowPass: OnePoleFilter;

  constructor(options: { cutoff: number; sampleRate: number }) {
    this.#lowPass = new OnePoleFilter(options);
  }

  setCutoff(cutoff: number): void {
    this.#lowPass.setCutoff(cutoff);
  }

  render(input: number): number {
    return input - this.#lowPass.render(input);
  }
}
