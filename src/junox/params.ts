import { HPF_CORNERS_HZ, VCF_POLE_AT_SLIDER_3_HZ } from "./constants.ts";
import { SAW_VOLTS } from "./dco.ts";
import type { PwmSource } from "./patches.ts";
import { clamp, interpolate, type Points } from "./utils.ts";

export type Knob = (slider: number) => number;

const POT_OHMS = 50e3;
const LOAD_OHMS = 18e3;
const ATTACK_FOOT_OHMS = 1.8e3;
const LFO_FREQ_CODES: Points = [
  [0, 24],
  [2.5, 41],
  [5, 71],
  [7.5, 152],
  [10, 255],
];
const LFO_DELAY_CODES: Points = [
  [0, 255],
  [2, 149],
  [4, 93],
  [6, 57],
  [7, 43],
  [8, 22],
  [9, 7],
  [10, 0],
];

const code = (value: number): number => Math.round(clamp(value, 0, 255));

function loaded(slider: number, footOhms: number): number {
  const x = clamp(slider, 0, 10) / 10;
  const free = (1 - x) * POT_OHMS;
  const upper = (free * LOAD_OHMS) / (free + LOAD_OHMS);
  const lower = x * POT_OHMS + footOhms;
  return code((255 * lower) / (lower + upper));
}

export const sliderToLinear: Knob = (slider) => code(slider * 25.5);
export const sliderToVca: Knob = (slider) => sliderToLinear(slider + 5);
export const sliderToAttack: Knob = (slider) => loaded(slider, ATTACK_FOOT_OHMS);
export const sliderToDecay: Knob = (slider) => loaded(slider, 0);
export const sliderToLFOFreq: Knob = (slider) => code(interpolate(LFO_FREQ_CODES, slider));
export const sliderToLFODelay: Knob = (slider) => code(interpolate(LFO_DELAY_CODES, slider));

export function valueToSlider(target: number, knob: Knob, lowest = 0): number {
  let nearest = lowest;
  for (let tenth = 1; tenth <= 100; tenth++) {
    const slider = (lowest * 10 + tenth) / 10;
    if (Math.abs(knob(slider) - target) < Math.abs(knob(nearest) - target)) nearest = slider;
  }
  return nearest;
}

export const PANEL_LOOP_S = 7.2e-3;

const REFERENCE_VOLTS = 5;
const JUNCTION_VOLTS = 0.58;
const PWM_SQUARE_VOLTS = 6;
const PWM_SPAN_VOLTS = 5.42;
const PWM_CLAMP_VOLTS = 0.39;
const RATE_PER_VOLT = 2;
const SHORTEST_RATE = 1.1e-4;
const ATTACK_S = 3.86;
const DECAY_S = 5.36;
const FASTEST_LFO_HZ = 22.1;
const LFO_JUNCTION_VOLTS = 0.735;
const LFO_KNEE_VOLTS = 0.18;
const ARPEGGIO_POT_OHMS = 1e6;
const ARPEGGIO_FOOT_OHMS = 33e3;
const ARPEGGIO_FARADS = 0.47e-6;
const TAPER_HALF_WAY = 0.18;

const LFO_HOLD_S: Points = [
  [0, 2.5],
  [32, 1.03],
  [72, 0.4],
  [130, 0.055],
  [255, 0.0013],
];
const LFO_FADE_S: Points = [
  [0, 1.32],
  [32, 0.55],
  [72, 0.215],
  [130, 0.06],
  [255, 0.0015],
];

export const codeToVolts = (code: number): number => (REFERENCE_VOLTS * code) / 255;

export const voltsToDepth = (v: number): number =>
  Math.max(0, (v - JUNCTION_VOLTS) / (REFERENCE_VOLTS - JUNCTION_VOLTS));

export function sliderToArpeggioRate(slider: number): number {
  const ohms = ARPEGGIO_FOOT_OHMS + ARPEGGIO_POT_OHMS * sliderToBend(10 - slider);
  return 1 / (1.326 * ohms * ARPEGGIO_FARADS);
}

export const sliderToBend = (slider: number): number =>
  (clamp(slider, 0, 10) / 10) ** -Math.log2(TAPER_HALF_WAY);

const rateFactor = (code: number): number =>
  Math.max(SHORTEST_RATE, Math.exp(-RATE_PER_VOLT * (REFERENCE_VOLTS - codeToVolts(code))));

export const codeToAttack = (code: number): number => ATTACK_S * rateFactor(code);
export const codeToDecay = (code: number): number => DECAY_S * rateFactor(code);
export const codeToSustain = (code: number): number => codeToVolts(code) / REFERENCE_VOLTS;

export const voltsToResonance = (v: number): number => 4.33 * voltsToDepth(v);
export const voltsToCutoff = (v: number): number => 1.36 * (2 * v - 3);
export const cutoffToFrequency = (octaves: number): number =>
  VCF_POLE_AT_SLIDER_3_HZ * 2 ** octaves;

export function paramToPWM(
  depth: number,
  source: PwmSource,
  triangle: number,
  envelope: number,
): number {
  const amount =
    source === "manual" ? 1 : source === "lfo" ? 0.487 * (1 + triangle) : 1.03 * envelope;
  const threshold = PWM_SQUARE_VOLTS - PWM_SPAN_VOLTS * depth * amount;
  return Math.max(threshold, PWM_CLAMP_VOLTS) / SAW_VOLTS;
}

export const voltsToSub = (v: number): number => Math.max(0, (2.52 * v - 0.5) / 12.1);

export function voltsToLFOFreq(v: number): number {
  const drive = LFO_KNEE_VOLTS * Math.log1p(Math.exp((v - LFO_JUNCTION_VOLTS) / LFO_KNEE_VOLTS));
  return (FASTEST_LFO_HZ * drive) / (REFERENCE_VOLTS - LFO_JUNCTION_VOLTS);
}

const logInterpolate = (points: Points, code: number): number =>
  Math.exp(
    interpolate(
      points.map(([at, seconds]) => [at, Math.log(seconds)] as const),
      code,
    ),
  );

export const codeToLFODelay = (code: number): number => logInterpolate(LFO_HOLD_S, code);
export const codeToLFOAttack = (code: number): number => logInterpolate(LFO_FADE_S, code);

export const positionToHPF = (position: number): number => HPF_CORNERS_HZ[position];
