import { type Bend, Engine } from "../engine/engine.ts";
import type { Patch } from "../engine/patch.ts";

export type Message =
  | { readonly type: "patch"; readonly patch: Patch }
  | { readonly type: "bend"; readonly bend: Bend }
  | { readonly type: "noteOn"; readonly key: number }
  | { readonly type: "noteOff"; readonly key: number };

export interface StartOptions {
  readonly patch: Patch;
  readonly bend: Bend;
}

class JunoxProcessor extends AudioWorkletProcessor {
  readonly #engine: Engine;

  constructor({ processorOptions }: { processorOptions: StartOptions }) {
    super();
    this.#engine = new Engine(sampleRate, processorOptions.patch);
    this.#engine.setBend(processorOptions.bend);
    this.port.onmessage = ({ data }: MessageEvent<Message>) => this.#receive(data);
  }

  process(_: Float32Array[][], [[left, right]]: Float32Array[][]): boolean {
    this.#engine.render(left, right);
    return true;
  }

  #receive(message: Message): void {
    switch (message.type) {
      case "patch":
        this.#engine.setPatch(message.patch);
        break;
      case "bend":
        this.#engine.setBend(message.bend);
        break;
      case "noteOn":
        this.#engine.noteOn(message.key);
        break;
      case "noteOff":
        this.#engine.noteOff(message.key);
        break;
    }
  }
}

registerProcessor("junox", JunoxProcessor);
