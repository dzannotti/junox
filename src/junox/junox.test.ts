import { expect, test } from "vitest";
import { arpeggioPattern } from "./arpeggiator.ts";
import Chorus, { CELLS, DelayLine, INPUT_FILTER, InputFilter, OUTPUT_FILTER } from "./chorus.ts";
import DCO, { type Mix, smoothStep } from "./dco.ts";
import { decimationTaps, FACTOR } from "./decimator.ts";
import { divisorOf } from "./divider.ts";
import ADSREnvelope, { ATTACK_TARGET } from "./envelope.ts";
import Junox, { MUX_SLOTS, Multiplexer } from "./junox.ts";
import KeyAssigner, { DEFAULT_PERFORMANCE, type Performance } from "./keyassigner.ts";
import LFO from "./lfo.ts";
import Noise from "./noise.ts";
import {
  codeToAttack,
  codeToDecay,
  paramToPWM,
  sliderToArpeggioRate,
  sliderToAttack,
  sliderToDecay,
} from "./params.ts";
import patches, { type Patch, setParam } from "./patches.ts";
import { fastTanh } from "./utils.ts";
import VCF from "./vcf.ts";

const RATE = 44_100;
const decibels = (ratio: number): number => 20 * Math.log10(ratio);

function gainAt(hz: number, rate: number, next: (x: number) => number): number {
  const size = Math.round(rate / 2);
  let re = 0;
  let im = 0;
  for (let i = 0; i < 2 * size; i++) {
    const angle = (2 * Math.PI * hz * i) / rate;
    const y = next(Math.sin(angle));
    if (i < size) continue;
    re += y * Math.sin(angle);
    im += y * Math.cos(angle);
  }
  return decibels((2 * Math.hypot(re, im)) / size);
}

function dominantHz(sound: Float32Array, rate: number): number {
  let best = 0;
  let pitch = 0;
  const mean = sound.reduce((sum, x) => sum + x, 0) / sound.length;
  for (let lag = Math.floor(rate / 1000); lag < rate / 60; lag++) {
    let match = 0;
    for (let i = 0; i + lag < sound.length; i++)
      match += (sound[i] - mean) * (sound[i + lag] - mean);
    match /= sound.length - lag;
    if (match > best * 1.01) {
      best = match;
      pitch = rate / lag;
    }
  }
  return pitch;
}

function play(synth: Junox, seconds: number): [Float32Array, Float32Array] {
  const left = new Float32Array(Math.round(seconds * RATE));
  const right = new Float32Array(left.length);
  synth.render(left, right);
  return [left, right];
}

const peakOf = (sound: Float32Array): number =>
  sound.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);

test("the master clock at 1.90281 MHz gives A4 = 442 Hz", () => {
  expect(1_902_810 / divisorOf(69)).toBeCloseTo(442, 2);
});

test("the divider makes the bass 2.7 cents flat against A4", () => {
  const cents = 1200 * Math.log2((divisorOf(69) * 2 ** (33 / 12)) / divisorOf(36));
  expect(cents).toBeCloseTo(-2.72, 1);
});

test("the fast tanh stays within 100 dB of the true curve", () => {
  for (let i = -8000; i < 8000; i++) {
    expect(Math.abs(fastTanh(i / 1000) - Math.tanh(i / 1000))).toBeLessThan(1e-5);
  }
});

test("the attack and decay sliders write the codes of the factory patches", () => {
  for (const [slider, code] of [
    [0, 31],
    [2, 120],
    [3, 141],
    [4, 162],
    [6, 195],
  ]) {
    expect(Math.abs(sliderToAttack(slider) - code)).toBeLessThanOrEqual(16);
  }
  for (const [slider, code] of [
    [0, 0],
    [2, 99],
    [3, 135],
    [5, 180],
    [8, 225],
  ]) {
    expect(Math.abs(sliderToDecay(slider) - code)).toBeLessThanOrEqual(16);
  }
});

test("the envelope codes cover 1 ms to 12 s", () => {
  const toPeak = Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1));
  expect(codeToAttack(0) * toPeak).toBeLessThan(1e-3);
  expect(codeToAttack(255) * toPeak).toBeGreaterThan(3);
  expect(codeToAttack(255) * toPeak).toBeLessThan(3.5);
  expect(codeToDecay(0)).toBeLessThan(1e-3);
  expect(Math.abs(codeToDecay(255) * Math.log(10) - 12)).toBeLessThan(0.5);
});

test("pulse width modulation never closes the pulse", () => {
  for (const source of ["manual", "lfo", "env"] as const) {
    expect(paramToPWM(1, source, 1, 1)).toBeGreaterThan(0.03);
  }
});

test("the noise has unit variance and no offset", () => {
  const noise = new Noise(1);
  const count = 400_000;
  let sum = 0;
  let square = 0;
  for (let i = 0; i < count; i++) {
    const x = noise.render();
    sum += x;
    square += x * x;
  }
  expect(Math.abs(sum / count)).toBeLessThan(0.01);
  expect(Math.abs(square / count - 1)).toBeLessThan(0.01);
});

test("the decimator passes audio and rejects what folds into it", () => {
  const taps = decimationTaps(RATE);
  const gain = (hz: number): number => {
    const angle = (2 * Math.PI * hz) / (RATE * FACTOR);
    const re = taps.reduce((sum, tap, i) => sum + tap * Math.cos(angle * i), 0);
    const im = taps.reduce((sum, tap, i) => sum + tap * Math.sin(angle * i), 0);
    return decibels(Math.hypot(re, im));
  };
  for (const hz of [100, 10_000, 20_000]) expect(Math.abs(gain(hz))).toBeLessThan(0.01);
  for (const hz of [24_100, 30_000, 44_100, 80_000]) expect(gain(hz)).toBeLessThan(-98);
});

test("the attack reaches its peak at the circuit time, and a new key continues from the level", () => {
  const env = new ADSREnvelope({
    attack: 0.1,
    decay: 0.2,
    sustain: 0.5,
    release: 0.3,
    sampleRate: RATE,
  });
  const next = (): number => {
    env.tick();
    return env.out;
  };
  env.noteOn();
  let samples = 0;
  while (next() < 1) samples++;
  const expected = 0.1 * Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1)) * RATE;
  expect(Math.abs(samples - expected)).toBeLessThan(2);
  for (let i = 0; i < RATE; i++) next();
  env.noteOff();
  const before = next();
  env.noteOn();
  expect(next()).toBeGreaterThan(before);
  expect(before).toBeGreaterThan(0.4);
});

test("the LFO fades in after its delay, and at once when the player triggers it", () => {
  const firstSound = (trigger: "trigger" | "triggerByHand"): number => {
    const lfo = new LFO({ sampleRate: RATE });
    lfo.setRate(5);
    lfo.setDelay(0.5, 0.2);
    lfo[trigger]();
    for (let i = 0; i < RATE; i++) {
      lfo.render(true);
      if (Math.abs(lfo.cutoff) > 0.01) return i / RATE;
    }
    return Number.POSITIVE_INFINITY;
  };
  expect(firstSound("trigger")).toBeGreaterThan(0.5);
  expect(firstSound("trigger")).toBeLessThan(0.6);
  expect(firstSound("triggerByHand")).toBeLessThan(0.1);
});

test("the oscillator period is not rounded to whole samples", () => {
  const dco = new DCO();
  const mix: Mix = { saw: 1, pulse: 0, sub: 0 };
  let resets = 0;
  let last = 0;
  dco.tick(1 / 100.37);
  for (let i = 0; i < 100_420; i++) {
    const x = dco.render(mix);
    if (x > -0.5 && last <= -0.5) resets++;
    last = x;
  }
  expect(resets).toBe(1000);
});

test("the band-limited step rises smoothly from 0 to 1", () => {
  const steps = Array.from({ length: 401 }, (_, i) => smoothStep((i - 200) / 100));
  expect([steps[0], steps[200], steps[400]]).toEqual([0, 0.5, 1]);
  for (let i = 1; i < steps.length; i++) {
    expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]);
    expect(steps[i] - steps[i - 1]).toBeLessThan(0.007);
  }
});

test("the sub oscillator is locked one octave down", () => {
  const dco = new DCO();
  const mix: Mix = { saw: 0, pulse: 0, sub: 1 };
  dco.tick(0.01);
  const sound = Array.from({ length: 4000 }, () => dco.render(mix));
  for (let i = 1000; i < 3800; i++) {
    expect(sound[i + 200]).toBeCloseTo(sound[i], 9);
    expect(sound[i] + sound[i + 100]).toBeCloseTo(-1, 9);
  }
});

test("a silent oscillator keeps its phase and its sub state", () => {
  const mix: Mix = { saw: 1, pulse: 1, sub: 1 };
  const running = new DCO();
  const skipped = new DCO();
  for (const dco of [running, skipped]) dco.tick(0.0123);
  for (let i = 0; i < 777; i++) running.render(mix);
  skipped.skip(777);
  expect(skipped.phase).toBeCloseTo(running.phase, 9);
  expect([skipped.isSubLow, skipped.isPulseLow]).toEqual([running.isSubLow, running.isPulseLow]);
});

const FILTER_RATE = RATE * FACTOR;

function filterGain(pole: number, feedback: number, hz: number): number {
  const vcf = new VCF({ cutoff: pole, sampleRate: FILTER_RATE });
  return gainAt(hz, FILTER_RATE, (x) => vcf.render(1e-4 * x, feedback) / 1e-4);
}

test("resonance lowers the filter passband as the circuit does", () => {
  for (const k of [0, 1, 2, 3]) {
    const circuit = decibels((6.8 + 2.093 * k) / (1 + k));
    expect(Math.abs(filterGain(2000, k, 20) - circuit)).toBeLessThan(0.1);
  }
});

test("four equal poles take 12 dB at the pole", () => {
  const drop = filterGain(1000, 0, 10) - filterGain(1000, 0, 1000);
  expect(Math.abs(drop - 12.04)).toBeLessThan(0.25);
});

test("the filter starts to oscillate at a feedback of 4", () => {
  const ringing = (feedback: number): number => {
    const vcf = new VCF({ cutoff: 500, sampleRate: FILTER_RATE });
    vcf.render(0.05, feedback);
    let peak = 0;
    for (let i = 0; i < 3 * FILTER_RATE; i++) {
      const size = Math.abs(vcf.render(0, feedback));
      if (i > 2.9 * FILTER_RATE) peak = Math.max(peak, size);
    }
    return peak;
  };
  expect(ringing(3.9)).toBeLessThan(1e-3);
  expect(ringing(4.1)).toBeGreaterThan(0.1);
});

test("the delay line has the frequency response of its two filters and its hold", () => {
  const delay = 3.4e-3;
  const circuit = (hz: number): number => {
    const w = 2 * Math.PI * hz;
    const filters = [...INPUT_FILTER, ...OUTPUT_FILTER].reduce((gain, { re, im }) => {
      const size = Math.hypot(re, im);
      const one = size / Math.hypot(re, w - im);
      return gain * (im === 0 ? one : (one * size) / Math.hypot(re, w + im));
    }, 1);
    const hold = (Math.PI * hz * delay) / CELLS;
    return decibels((filters * Math.sin(hold)) / hold);
  };
  for (const hz of [1000, 5000, 8000]) {
    const input = new InputFilter(1 / RATE);
    const line = new DelayLine(1 / RATE);
    const gain = gainAt(hz, RATE, (x) => {
      const y = line.render(input, delay);
      input.push(x);
      return y;
    });
    expect(Math.abs(gain - circuit(hz))).toBeLessThan(0.05);
  }
});

test("chorus I sweeps the two sides apart, and off leaves them equal", () => {
  const difference = (mode: 0 | 1): number => {
    const chorus = new Chorus({ sampleRate: RATE });
    chorus.setMode(mode);
    let largest = 0;
    for (let i = 0; i < RATE / 2; i++) {
      chorus.render(Math.sin((2 * Math.PI * 440 * i) / RATE));
      largest = Math.max(largest, Math.abs(chorus.out[0] - chorus.out[1]));
    }
    return largest;
  };
  expect(difference(0)).toBe(0);
  expect(difference(1)).toBeGreaterThan(1);
});

test("the multiplexer refreshes every slot once in each 0.797 ms frame", () => {
  const mux = new Multiplexer(RATE);
  const counts = Array.from({ length: MUX_SLOTS }, () => 0);
  for (let i = 0; i < Math.floor(RATE * 0.797e-3 * 1000); i++) {
    const slot = mux.tick();
    if (slot !== undefined) counts[slot]++;
  }
  for (const count of counts) expect(Math.abs(count - 1000)).toBeLessThanOrEqual(2);
});

test("Strings 2 reads as the panel chart prints it", () => {
  expect(patches.find(({ name }) => name === "A12 Strings 2")).toMatchObject({
    lfo: { autoTrigger: true },
    dco: { range: 1, saw: true, pulse: true, sub: false, pwmSource: "lfo" },
    hpf: 0,
    vcaType: "env",
    chorus: 2,
  });
});

const steadySaw: Patch = {
  ...patches[0],
  dco: { ...patches[0].dco, saw: true, pulse: false, sub: false, lfo: 0, noise: 0 },
  hpf: 0,
  vcf: { ...patches[0].vcf, frequency: 255, resonance: 0, envMod: 0, lfoMod: 0 },
  vcaType: "gate",
  vca: 128,
  chorus: 0,
};

test("A4 sounds near 440 Hz, and the range switch moves it by octaves", () => {
  for (const [range, hz] of [
    [0.5, 219.9],
    [1, 439.7],
    [2, 879.4],
  ] as const) {
    const synth = new Junox({
      patch: setParam(steadySaw, "dco.range", range),
      sampleRate: RATE,
    });
    synth.noteOn(69);
    play(synth, 0.2);
    const [left] = play(synth, 0.1);
    expect(Math.abs(dominantHz(left, RATE) / hz - 1), `${range}`).toBeLessThan(0.02);
  }
});

test("a control that moves during a note changes the sound", () => {
  const synth = new Junox({ patch: steadySaw, sampleRate: RATE });
  synth.noteOn(69);
  play(synth, 0.2);
  const open = peakOf(play(synth, 0.1)[0]);
  synth.setValue("vcf.frequency", 0);
  play(synth, 0.3);
  expect(peakOf(play(synth, 0.1)[0])).toBeLessThan(open / 10);
});

test("in manual mode the LFO moves the filter only while the trigger is down", () => {
  let patch = setParam(steadySaw, "lfo.autoTrigger", false);
  patch = setParam(patch, "vcf.frequency", 80);
  for (const name of ["lfo.delay", "vcf.lfoMod"] as const) patch = setParam(patch, name, 255);
  patch = setParam(patch, "lfo.frequency", 150);
  const synth = new Junox({ patch, sampleRate: RATE, hasHiss: false });
  const levelRatio = (): number => {
    play(synth, 1);
    const peaks = Array.from({ length: 20 }, () => peakOf(play(synth, 0.02)[0]));
    return Math.max(...peaks) / Math.min(...peaks);
  };
  synth.noteOn(69);
  expect(levelRatio()).toBeLessThan(1.1);
  synth.lfoTrigger();
  expect(levelRatio()).toBeGreaterThan(2);
  synth.lfoRelease();
  expect(levelRatio()).toBeLessThan(1.1);
});

test("six keys sound together, and a seventh takes over a voice", () => {
  const synth = new Junox({ patch: steadySaw, sampleRate: RATE, hasHiss: false });
  for (const note of [48, 52, 55, 59, 62, 65, 69]) synth.noteOn(note);
  play(synth, 0.2);
  for (const note of [52, 55, 59, 62, 65, 69]) synth.noteOff(note);
  play(synth, 0.5);
  expect(peakOf(play(synth, 0.1)[0])).toBeLessThan(0.01);
});

test("the arpeggio patterns follow the owner's manual", () => {
  const chord = [67, 60, 64];
  expect(arpeggioPattern(chord, "up", 1)).toEqual([60, 64, 67]);
  expect(arpeggioPattern(chord, "up", 2)).toEqual([60, 64, 67, 72, 76, 79]);
  expect(arpeggioPattern(chord, "upDown", 1)).toEqual([60, 64, 67, 64]);
  expect(arpeggioPattern(chord, "down", 2)).toEqual([79, 76, 72, 67, 64, 60]);
  expect(arpeggioPattern([80], "up", 3)).toEqual([80, 92, 92]);
});

test("a chord that spans an octave does not repeat its top note in the next octave", () => {
  const chord = [60, 64, 67, 71, 72];
  const rising = [60, 64, 67, 71, 72, 76, 79, 83, 84];
  expect(arpeggioPattern(chord, "up", 2)).toEqual(rising);
  expect(arpeggioPattern(chord, "upDown", 2)).toEqual([...rising, 83, 79, 76, 72, 71, 67, 64]);
});

test("the arpeggio rate covers the specified 1.5 to 50 steps in a second", () => {
  expect(sliderToArpeggioRate(0)).toBeCloseTo(1.5, 0);
  expect(Math.abs(sliderToArpeggioRate(10) - 50)).toBeLessThan(2);
});

function assignKeys() {
  const sounding = new Set<number>();
  const started: number[] = [];
  const keys = new KeyAssigner({
    sampleRate: RATE,
    onStart: (note) => {
      sounding.add(note);
      started.push(note);
    },
    onStop: (note) => sounding.delete(note),
  });
  const set = (change: Partial<Performance>): void =>
    keys.setPerformance({ ...DEFAULT_PERFORMANCE, ...change });
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * RATE; i++) keys.tick();
  };
  return { keys, set, run, started, sounding: () => [...sounding] };
}

test("the arpeggio starts with the key, plays one note at a time, and stops with the key", () => {
  const { keys, set, run, started, sounding } = assignKeys();
  set({ arpeggio: true });
  run(0.3);
  for (const key of [60, 64]) keys.press(key);
  run(0.001);
  expect(sounding()).toEqual([60]);
  run(3.4 / sliderToArpeggioRate(5));
  expect(started).toEqual([60, 64, 60, 64]);
  expect(sounding()).toEqual([64]);
  for (const key of [60, 64]) keys.release(key);
  expect(sounding()).toEqual([]);
});

test("the arpeggio continues from its first note when the rest of the chord arrives", () => {
  for (const [arpeggioMode, expected] of [
    ["up", [60, 64, 67, 60]],
    ["upDown", [60, 64, 67, 64]],
    ["down", [60, 67, 64, 60]],
  ] as const) {
    const { keys, set, run, started } = assignKeys();
    set({ arpeggio: true, arpeggioMode });
    for (const key of [60, 64, 67]) {
      keys.press(key);
      run(0.01);
    }
    run(3 / sliderToArpeggioRate(5));
    expect(started, arpeggioMode).toEqual(expected);
  }
});

test("a change of rate does not turn the arpeggio around", () => {
  const { keys, set, run, started } = assignKeys();
  set({ arpeggio: true, arpeggioMode: "upDown" });
  for (const key of [60, 64, 67, 71]) keys.press(key);
  run(4.5 / sliderToArpeggioRate(5));
  set({ arpeggio: true, arpeggioMode: "upDown", arpeggioRate: 6 });
  run(1.6 / sliderToArpeggioRate(6));
  expect(started.slice(0, 6)).toEqual([60, 64, 67, 71, 67, 64]);
});

test("hold keeps the released keys until it is switched off", () => {
  const { keys, set, sounding } = assignKeys();
  set({ hold: true });
  for (const key of [60, 64]) keys.press(key);
  keys.release(60);
  expect(sounding()).toEqual([60, 64]);
  set({ hold: false });
  expect(sounding()).toEqual([64]);
});

test("no note stays on when the arpeggio or unison is switched during a chord", () => {
  for (const change of [{ arpeggio: true }, { unison: true }, { arpeggio: true, hold: true }]) {
    const { keys, set, run, sounding } = assignKeys();
    for (const key of [60, 64, 67]) keys.press(key);
    set(change);
    run(1);
    set({});
    expect(sounding()).toEqual([60, 64, 67]);
    for (const key of [60, 64, 67]) keys.release(key);
    expect(sounding()).toEqual([]);
  }
});

test("unison plays the newest key and returns to the key before it", () => {
  const { keys, set, started } = assignKeys();
  set({ unison: true });
  for (const key of [60, 64]) keys.press(key);
  keys.release(64);
  expect(started).toEqual([60, 64, 60]);
});

test("unison stacks the six voices on one pitch", () => {
  const peak = (unison: boolean): number => {
    const synth = new Junox({ patch: steadySaw, sampleRate: RATE, hasHiss: false });
    synth.setPerformance({ ...DEFAULT_PERFORMANCE, unison });
    synth.noteOn(57);
    play(synth, 1);
    const [left] = play(synth, 0.1);
    expect(dominantHz(left, RATE)).toBeCloseTo(220, -1);
    synth.noteOff(57);
    play(synth, 1);
    expect(peakOf(play(synth, 0.1)[0])).toBeLessThan(0.01);
    return peakOf(left);
  };
  expect(peak(true) / peak(false)).toBeGreaterThan(3);
});

test("transpose and tune move a note that already sounds", () => {
  const synth = new Junox({ patch: steadySaw, sampleRate: RATE });
  synth.noteOn(57);
  const pitch = (change: Partial<Performance>): number => {
    synth.setPerformance({ ...DEFAULT_PERFORMANCE, ...change });
    play(synth, 0.5);
    return dominantHz(play(synth, 0.1)[0], RATE);
  };
  const normal = pitch({});
  expect(pitch({ transpose: 7 }) / normal).toBeCloseTo(1.5, 1);
  expect(pitch({ tune: 50 })).toBeGreaterThan(normal * 1.02);
});

test("every factory patch sounds and stays in range", { timeout: 120_000 }, () => {
  expect(patches).toHaveLength(112);
  for (const patch of patches) {
    const synth = new Junox({ patch, sampleRate: RATE, hasHiss: false });
    synth.noteOn(60);
    const peak = peakOf(play(synth, 3)[0]);
    expect(peak, patch.name).toBeGreaterThan(0.005);
    expect(peak, patch.name).toBeLessThan(4);
  }
});
