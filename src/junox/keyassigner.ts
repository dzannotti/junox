import Arpeggiator, { type ArpeggioMode, arpeggioPattern } from "./arpeggiator.ts";

export interface Performance {
  readonly hold: boolean;
  readonly unison: boolean;
  readonly transpose: number;
  readonly tune: number;
  readonly arpeggio: boolean;
  readonly arpeggioMode: ArpeggioMode;
  readonly arpeggioRange: number;
  readonly arpeggioRate: number;
}

export const DEFAULT_PERFORMANCE: Performance = {
  hold: false,
  unison: false,
  transpose: 0,
  tune: 0,
  arpeggio: false,
  arpeggioMode: "up",
  arpeggioRange: 1,
  arpeggioRate: 5,
};

interface KeyAssignerOptions {
  readonly sampleRate: number;
  readonly onStart: (note: number) => void;
  readonly onStop: (note: number) => void;
}

export default class KeyAssigner {
  readonly #onStart: (note: number) => void;
  readonly #onStop: (note: number) => void;
  readonly #arpeggiator: Arpeggiator;
  readonly #pressed = new Set<number>();
  readonly #held = new Set<number>();
  #performance = DEFAULT_PERFORMANCE;
  #playing: number | undefined;

  constructor({ sampleRate, onStart, onStop }: KeyAssignerOptions) {
    this.#onStart = onStart;
    this.#onStop = onStop;
    this.#arpeggiator = new Arpeggiator({ sampleRate });
    this.#arpeggiator.setRate(this.#performance.arpeggioRate);
  }

  press(key: number): void {
    if (this.#held.size === 0) this.#arpeggiator.restart();
    this.#pressed.add(key);
    this.#held.delete(key);
    this.#held.add(key);
    if (this.#performance.arpeggio) this.#updatePattern();
    else this.#onStart(key);
  }

  release(key: number): void {
    this.#pressed.delete(key);
    if (!this.#performance.hold) this.#drop(key);
  }

  setPerformance(performance: Performance): void {
    const before = this.#performance;
    const isRestarted =
      performance.arpeggio !== before.arpeggio || performance.unison !== before.unison;
    if (isRestarted) this.#silence();
    this.#performance = performance;
    if (!performance.hold || performance.arpeggio !== before.arpeggio) {
      for (const key of this.#held) if (!this.#pressed.has(key)) this.#drop(key);
    }
    this.#arpeggiator.setRate(performance.arpeggioRate);
    this.#updatePattern();
    if (!isRestarted) return;
    this.#arpeggiator.restart();
    if (!performance.arpeggio) for (const key of this.#held) this.#onStart(key);
  }

  clear(): void {
    this.#silence();
    this.#pressed.clear();
    this.#held.clear();
    this.#updatePattern();
  }

  tick(): void {
    if (!this.#performance.arpeggio) return;
    const next = this.#arpeggiator.tick();
    if (next === undefined) return;
    this.#onStart(next);
    if (this.#playing !== undefined && this.#playing !== next) this.#onStop(this.#playing);
    this.#playing = next;
  }

  #drop(key: number): void {
    const wasNewest = key === this.#newest();
    if (!this.#held.delete(key)) return;
    if (this.#performance.arpeggio) {
      this.#updatePattern();
      return;
    }
    const newest = this.#newest();
    if (!this.#performance.unison || newest === undefined) this.#onStop(key);
    else if (wasNewest) this.#onStart(newest);
  }

  #newest(): number | undefined {
    return [...this.#held].at(-1);
  }

  #silence(): void {
    for (const key of this.#held) this.#onStop(key);
    this.#stopArpeggio();
  }

  #stopArpeggio(): void {
    if (this.#playing !== undefined) this.#onStop(this.#playing);
    this.#playing = undefined;
  }

  #updatePattern(): void {
    const { arpeggioMode, arpeggioRange } = this.#performance;
    this.#arpeggiator.setPattern(arpeggioPattern(this.#held, arpeggioMode, arpeggioRange));
    if (this.#held.size === 0) this.#stopArpeggio();
  }
}
