import { readFileSync, writeSync } from "node:fs";

const [wasmPath, scorePath, blockText = "128"] = process.argv.slice(2);
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), {});
const synth = instance.exports;
const block = Number(blockText);
const chunks = [];
let frames = 0;
let rendering = 0;

const play = (count) => {
  const started = performance.now();
  for (let left = count; left > 0; ) {
    const size = Math.min(left, block);
    synth.junox_render(size);
    const sides = [0, 1].map((side) => new Float32Array(synth.memory.buffer, synth.junox_block(side), size));
    const out = new Float32Array(2 * size);
    for (let i = 0; i < size; i++) {
      out[2 * i] = sides[0][i];
      out[2 * i + 1] = sides[1][i];
    }
    chunks.push(Buffer.from(out.buffer));
    left -= size;
  }
  rendering += performance.now() - started;
  frames += count;
};

const words = {
  start: (rate, seed) => synth.junox_start(rate, seed),
  set: (control, value) => synth.junox_set(control, value),
  on: (key) => synth.junox_note_on(key),
  off: (key) => synth.junox_note_off(key),
  play,
};

for (const line of readFileSync(scorePath, "utf8").trim().split("\n")) {
  const [word, ...values] = line.split(" ");
  words[word](...values.map(Number));
}

const sound = Buffer.concat(chunks);
for (let at = 0; at < sound.length; ) at += writeSync(1, sound, at);
console.error(`${((100 * rendering) / (frames / 48)).toFixed(1)} % of real time`);
