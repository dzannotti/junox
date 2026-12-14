import Junox, { type Bend } from "./junox/junox.ts";
import type { Performance } from "./junox/keyassigner.ts";
import type { ParamName, ParamValue, Patch } from "./junox/patches.ts";

export type Message =
  | { readonly action: "note-on"; readonly note: number }
  | { readonly action: "note-off"; readonly note: number }
  | { readonly action: "set-param"; readonly name: ParamName; readonly value: ParamValue }
  | { readonly action: "set-patch"; readonly patch: Patch }
  | { readonly action: "set-bend"; readonly bend: Bend }
  | { readonly action: "set-performance"; readonly performance: Performance }
  | { readonly action: "lfo-trigger-on" }
  | { readonly action: "lfo-trigger-off" }
  | { readonly action: "panic" };

class JunoxProcessor extends AudioWorkletProcessor {
  readonly #synth: Junox;
  #busyMs = 0;
  #samples = 0;

  constructor({ processorOptions }: { processorOptions: { patch: Patch } }) {
    super();
    this.#synth = new Junox({ patch: processorOptions.patch, sampleRate, polyphony: 6 });
    this.port.onmessage = ({ data }: MessageEvent<Message>) => this.#handleMessage(data);
  }

  process(_: Float32Array[][], [[outL, outR]]: Float32Array[][]): boolean {
    const start = Date.now();
    this.#synth.render(outL, outR);
    this.#busyMs += Date.now() - start;
    this.#samples += outL.length;
    if (this.#samples >= sampleRate) this.#sendLoad();
    return true;
  }

  #sendLoad(): void {
    this.port.postMessage((this.#busyMs * sampleRate) / (1000 * this.#samples));
    this.#busyMs = 0;
    this.#samples = 0;
  }

  #handleMessage(message: Message): void {
    switch (message.action) {
      case "note-on":
        this.#synth.noteOn(message.note);
        break;
      case "note-off":
        this.#synth.noteOff(message.note);
        break;
      case "set-param":
        this.#synth.setValue(message.name, message.value);
        break;
      case "set-patch":
        this.#synth.setPatch(message.patch);
        break;
      case "set-bend":
        this.#synth.setBend(message.bend);
        break;
      case "set-performance":
        this.#synth.setPerformance(message.performance);
        break;
      case "lfo-trigger-on":
        this.#synth.lfoTrigger();
        break;
      case "lfo-trigger-off":
        this.#synth.lfoRelease();
        break;
      case "panic":
        this.#synth.panic();
        break;
    }
  }
}

registerProcessor("junox-synth", JunoxProcessor);
