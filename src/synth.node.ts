import type { Bend } from "./junox/junox.ts";
import type { Performance } from "./junox/keyassigner.ts";
import type { ParamName, ParamValue, Patch } from "./junox/patches.ts";
import type { Message } from "./synth.worklet.ts";

export default class SynthWorkletNode extends AudioWorkletNode {
  constructor(context: AudioContext, patch: Patch) {
    super(context, "junox-synth", {
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions: { patch },
    });
  }

  onLoad(show: (load: number) => void): void {
    this.port.onmessage = ({ data }: MessageEvent<number>) => show(data);
  }

  noteOn(note: number): void {
    this.#sendMessage({ action: "note-on", note });
  }

  noteOff(note: number): void {
    this.#sendMessage({ action: "note-off", note });
  }

  setParam(name: ParamName, value: ParamValue): void {
    this.#sendMessage({ action: "set-param", name, value });
  }

  setPatch(patch: Patch): void {
    this.#sendMessage({ action: "set-patch", patch });
  }

  setBend(bend: Bend): void {
    this.#sendMessage({ action: "set-bend", bend });
  }

  setPerformance(performance: Performance): void {
    this.#sendMessage({ action: "set-performance", performance });
  }

  lfoTrigger(): void {
    this.#sendMessage({ action: "lfo-trigger-on" });
  }

  lfoRelease(): void {
    this.#sendMessage({ action: "lfo-trigger-off" });
  }

  panic(): void {
    this.#sendMessage({ action: "panic" });
  }

  #sendMessage(message: Message): void {
    this.port.postMessage(message);
  }
}
