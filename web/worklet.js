class Junox extends AudioWorkletProcessor {
  constructor({ processorOptions: { wasm, seed, controls } }) {
    super();
    const module = new WebAssembly.Module(wasm);
    this.synth = new WebAssembly.Instance(module, {}).exports;
    this.synth.junox_start(sampleRate, seed);
    controls.forEach((value, control) => this.synth.junox_set(control, value));
    this.port.onmessage = ({ data: [word, ...values] }) =>
      word === "recall" ? this.recall(...values) : this.synth[`junox_${word}`](...values);
  }

  recall(feet, memory) {
    memory.forEach((byte, address) => this.synth.junox_memory(address, byte));
    this.synth.junox_recall(feet);
    this.port.postMessage(Array.from({ length: 24 }, (_, control) => this.synth.junox_get(control)));
  }

  process(_, [output]) {
    const frames = output[0].length;
    this.synth.junox_render(frames);
    const { buffer } = this.synth.memory;
    output.forEach((channel, side) => channel.set(new Float32Array(buffer, this.synth.junox_block(side), frames)));
    return true;
  }
}

registerProcessor("junox", Junox);
