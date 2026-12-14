import type { Bend } from "../engine/engine.ts";
import { DEFAULT_PATCH, type Patch } from "../engine/patch.ts";
import type { Message, StartOptions } from "./worklet.ts";
import workletUrl from "./worklet.ts?worker&url";

const SAMPLE_RATE = 48_000;
const VOLUME_GLIDE_S = 0.01;

export class Synth {
  patch: Patch = DEFAULT_PATCH;
  bend: Bend = { position: 0, toPitch: 0, toCutoff: 0 };
  readonly #context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
  readonly #volume = new GainNode(this.#context);
  readonly #scope = new AnalyserNode(this.#context, { fftSize: 2048 });
  #node: AudioWorkletNode | undefined;
  #loading: Promise<void> | undefined;

  constructor(onFailure: () => void) {
    this.#volume.connect(this.#context.destination);
    this.#onFailure = onFailure;
  }

  readonly #onFailure: () => void;

  async start(): Promise<void> {
    this.#loading ??= this.#load();
    await Promise.all([this.#loading, this.#context.resume()]);
  }

  async #load(): Promise<void> {
    await this.#context.audioWorklet.addModule(workletUrl);
    const processorOptions: StartOptions = { patch: this.patch, bend: this.bend };
    this.#node = new AudioWorkletNode(this.#context, "junox", {
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions,
    });
    this.#node.onprocessorerror = this.#onFailure;
    this.#node.connect(this.#volume);
    this.#node.connect(this.#scope);
  }

  setPatch(patch: Patch): void {
    this.patch = patch;
    this.#send({ type: "patch", patch });
  }

  setBend(bend: Bend): void {
    this.bend = bend;
    this.#send({ type: "bend", bend });
  }

  noteOn(key: number): void {
    this.#send({ type: "noteOn", key });
  }

  noteOff(key: number): void {
    this.#send({ type: "noteOff", key });
  }

  setVolume(volume: number): void {
    this.#volume.gain.setTargetAtTime(volume, this.#context.currentTime, VOLUME_GLIDE_S);
  }

  readWave(wave: Float32Array<ArrayBuffer>): void {
    this.#scope.getFloatTimeDomainData(wave);
  }

  record(onDone: (sound: Blob) => void): MediaRecorder {
    const stream = new MediaStreamAudioDestinationNode(this.#context);
    this.#volume.connect(stream);
    const recorder = new MediaRecorder(stream.stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    recorder.onstop = () => {
      this.#volume.disconnect(stream);
      onDone(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    return recorder;
  }

  #send(message: Message): void {
    this.#node?.port.postMessage(message);
  }
}
