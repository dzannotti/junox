import type { Patch } from "./junox/patches.ts";
import SynthWorkletNode from "./synth.node.ts";
import synthWorklet from "./synth.worklet.ts?worker&url";

const SAMPLE_RATE = 48_000;
const GESTURES = ["pointerdown", "pointerup", "keydown"];

function unlockAudioContext(context: AudioContext): void {
  const unlock = (): void => {
    if (context.state !== "running") context.resume();
  };
  for (const gesture of GESTURES) window.addEventListener(gesture, unlock);
}

export interface Audio {
  readonly context: AudioContext;
  readonly synth: SynthWorkletNode;
  readonly volume: GainNode;
  readonly analyser: AnalyserNode;
}

export async function initAudio(patch: Patch, gain: number): Promise<Audio> {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
  unlockAudioContext(context);
  await context.audioWorklet.addModule(synthWorklet);
  const synth = new SynthWorkletNode(context, patch);
  const volume = new GainNode(context, { gain });
  const analyser = new AnalyserNode(context, { fftSize: 2048 });
  synth.connect(analyser);
  synth.connect(volume).connect(context.destination);
  return { context, synth, volume, analyser };
}

export function recordSound(
  { context, volume }: Audio,
  onDone: (sound: Blob) => void,
): MediaRecorder {
  const stream = new MediaStreamAudioDestinationNode(context);
  volume.connect(stream);
  const recorder = new MediaRecorder(stream.stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = ({ data }) => chunks.push(data);
  recorder.onstop = () => {
    volume.disconnect(stream);
    onDone(new Blob(chunks, { type: recorder.mimeType }));
  };
  recorder.start();
  return recorder;
}
