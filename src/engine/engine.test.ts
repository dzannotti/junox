import { expect, test } from "vitest";
import { PRESETS } from "../ui/patches.ts";
import { CELLS, Chorus, DelayLine, INPUT_FILTER, InputFilter, OUTPUT_FILTER } from "./chorus.ts";
import { CONTROLS, type ControlId } from "./controls.ts";
import { Dco, type Mix, smoothStep } from "./dco.ts";
import { decimationTaps, FACTOR } from "./decimator.ts";
import { divisorOf } from "./divider.ts";
import { Engine, MUX_SLOTS, Multiplexer } from "./engine.ts";
import { ATTACK_TARGET, Envelope, stepFor } from "./envelope.ts";
import * as knobs from "./knobs.ts";
import { Noise } from "./noise.ts";
import { attackSeconds, decaySeconds, narrowFraction } from "./panel.ts";
import { DEFAULT_PATCH, patchFromMemory } from "./patch.ts";
import { tanh } from "./saturation.ts";
import { Vcf } from "./vcf.ts";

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

function play(engine: Engine, seconds: number): [Float32Array, Float32Array] {
  const left = new Float32Array(Math.round(seconds * RATE));
  const right = new Float32Array(left.length);
  engine.render(left, right);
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
    expect(Math.abs(tanh(i / 1000) - Math.tanh(i / 1000))).toBeLessThan(1e-5);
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
    expect(Math.abs(knobs.attack(slider) - code)).toBeLessThanOrEqual(16);
  }
  for (const [slider, code] of [
    [0, 0],
    [2, 99],
    [3, 135],
    [5, 180],
    [8, 225],
  ]) {
    expect(Math.abs(knobs.decay(slider) - code)).toBeLessThanOrEqual(16);
  }
});

test("the envelope codes cover 1 ms to 12 s", () => {
  const toPeak = Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1));
  expect(attackSeconds(0) * toPeak).toBeLessThan(1e-3);
  expect(attackSeconds(255) * toPeak).toBeGreaterThan(3);
  expect(attackSeconds(255) * toPeak).toBeLessThan(3.5);
  expect(decaySeconds(0)).toBeLessThan(1e-3);
  expect(Math.abs(decaySeconds(255) * Math.log(10) - 12)).toBeLessThan(0.5);
});

test("pulse width modulation never closes the pulse", () => {
  for (const source of ["manual", "lfo", "env"] as const) {
    expect(narrowFraction(1, source, 1, 1)).toBeGreaterThan(0.03);
  }
});

test("the noise has unit variance and no offset", () => {
  const noise = new Noise(1);
  const count = 400_000;
  let sum = 0;
  let square = 0;
  for (let i = 0; i < count; i++) {
    const x = noise.gaussian();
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
  const steps = {
    attack: stepFor(0.1, RATE),
    decay: stepFor(0.2, RATE),
    release: stepFor(0.3, RATE),
    sustain: 0.5,
  };
  const envelope = new Envelope();
  envelope.gateOn();
  let samples = 0;
  while (envelope.next(steps) < 1) samples++;
  const expected = 0.1 * Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1)) * RATE;
  expect(Math.abs(samples - expected)).toBeLessThan(2);
  for (let i = 0; i < RATE; i++) envelope.next(steps);
  envelope.gateOff();
  const before = envelope.next(steps);
  envelope.gateOn();
  expect(envelope.next(steps)).toBeGreaterThan(before);
  expect(before).toBeGreaterThan(0.4);
});

test("the oscillator period is not rounded to whole samples", () => {
  const dco = new Dco();
  const mix: Mix = { saw: 1, pulse: 0, sub: 0 };
  let resets = 0;
  let last = 0;
  for (let i = 0; i < 100_420; i++) {
    const x = dco.next(1 / 100.37, mix);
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
  const dco = new Dco();
  const mix: Mix = { saw: 0, pulse: 0, sub: 1 };
  const sound = Array.from({ length: 4000 }, () => dco.next(0.01, mix));
  for (let i = 1000; i < 3800; i++) {
    expect(sound[i + 200]).toBeCloseTo(sound[i], 9);
    expect(sound[i] + sound[i + 100]).toBeCloseTo(-1, 9);
  }
});

test("a silent oscillator keeps its phase and its sub state", () => {
  const mix: Mix = { saw: 1, pulse: 1, sub: 1 };
  const running = new Dco();
  const skipped = new Dco();
  for (let i = 0; i < 777; i++) running.next(0.0123, mix);
  skipped.skip(777 * 0.0123);
  expect(skipped.phase).toBeCloseTo(running.phase, 9);
  expect([skipped.isSubLow, skipped.isPulseLow]).toEqual([running.isSubLow, running.isPulseLow]);
});

const FILTER_RATE = RATE * FACTOR;

function filterGain(pole: number, feedback: number, hz: number): number {
  const vcf = new Vcf();
  vcf.setPole(pole, FILTER_RATE);
  return gainAt(hz, FILTER_RATE, (x) => vcf.next(1e-4 * x, feedback) / 1e-4);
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
    const vcf = new Vcf();
    vcf.setPole(500, FILTER_RATE);
    vcf.next(0.05, feedback);
    let peak = 0;
    for (let i = 0; i < 3 * FILTER_RATE; i++) {
      const size = Math.abs(vcf.next(0, feedback));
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
      const y = line.next(input, delay);
      input.push(x);
      return y;
    });
    expect(Math.abs(gain - circuit(hz))).toBeLessThan(0.05);
  }
});

test("chorus I sweeps the two sides apart, and off leaves them equal", () => {
  const difference = (mode: "off" | "I"): number => {
    const chorus = new Chorus(RATE, { phase: 0 });
    let largest = 0;
    for (let i = 0; i < RATE / 2; i++) {
      chorus.next(Math.sin((2 * Math.PI * 440 * i) / RATE), mode);
      largest = Math.max(largest, Math.abs(chorus.left - chorus.right));
    }
    return largest;
  };
  expect(difference("off")).toBe(0);
  expect(difference("I")).toBeGreaterThan(1);
});

test("the multiplexer refreshes every slot once in each 0.797 ms frame", () => {
  const mux = new Multiplexer(RATE);
  const counts = new Array<number>(MUX_SLOTS).fill(0);
  for (let i = 0; i < Math.floor(RATE * 0.797e-3 * 1000); i++) {
    const slot = mux.next();
    if (slot !== undefined) counts[slot]++;
  }
  for (const count of counts) expect(Math.abs(count - 1000)).toBeLessThanOrEqual(2);
});

test("Strings 2 reads as the panel chart prints it", () => {
  const memory = [0, 0, 255, 73, 162, 167, 0, 255, 177, 0, 0, 0, 149, 59, 0, 255, 40, 150];
  expect(patchFromMemory(memory, 8)).toMatchObject({
    saw: true,
    pulse: true,
    sub: 0,
    hpf: 0,
    pwmSource: "lfo",
    vcaMode: "env",
    chorus: "II",
  });
});

test("every control reads back the position that was set", () => {
  const ids = Object.keys(CONTROLS) as ControlId[];
  for (const id of ids) {
    const positions = id === "vcaLevel" ? [-3, 0, 4] : [0, 1];
    for (const position of positions) {
      const patch = CONTROLS[id].turn(DEFAULT_PATCH, position);
      expect(CONTROLS[id].position(patch), id).toBeCloseTo(position, 5);
    }
  }
});

test("A4 sounds near 440 Hz, and the range switch moves it by octaves", () => {
  for (const [feet, hz] of [
    [16, 219.9],
    [8, 439.7],
    [4, 879.4],
  ] as const) {
    const engine = new Engine(RATE, { ...DEFAULT_PATCH, feet });
    engine.noteOn(69);
    play(engine, 0.2);
    const [left] = play(engine, 0.1);
    expect(Math.abs(dominantHz(left, RATE) / hz - 1), `${feet}`).toBeLessThan(0.02);
  }
});

test("six keys sound together, and a seventh takes over a voice", () => {
  const engine = new Engine(RATE, DEFAULT_PATCH, { hasHiss: false });
  for (const key of [48, 52, 55, 59, 62, 65, 69]) engine.noteOn(key);
  play(engine, 0.2);
  for (const key of [52, 55, 59, 62, 65, 69]) engine.noteOff(key);
  play(engine, 0.5);
  expect(peakOf(play(engine, 0.1)[0])).toBeLessThan(0.01);
});

test("every factory patch sounds and stays in range", { timeout: 120_000 }, () => {
  expect(PRESETS).toHaveLength(112);
  for (const { place, name, patch } of PRESETS) {
    const engine = new Engine(RATE, patch, { hasHiss: false });
    engine.noteOn(60);
    const peak = peakOf(play(engine, 3)[0]);
    expect(peak, `${place} ${name}`).toBeGreaterThan(0.005);
    expect(peak, `${place} ${name}`).toBeLessThan(4);
  }
});
