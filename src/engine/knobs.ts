import { interpolate, type Points } from "./interpolate.ts";

export type Knob = (slider: number) => number;

const POT_OHMS = 50e3;
const LOAD_OHMS = 18e3;
const ATTACK_FOOT_OHMS = 1.8e3;
const LFO_RATE: Points = [
  [0, 24],
  [2.5, 41],
  [5, 71],
  [7.5, 152],
  [10, 255],
];
const LFO_DELAY: Points = [
  [0, 255],
  [2, 149],
  [4, 93],
  [6, 57],
  [7, 43],
  [8, 22],
  [9, 7],
  [10, 0],
];

const code = (value: number): number => Math.round(Math.max(0, Math.min(255, value)));

function loaded(slider: number, footOhms: number): number {
  const x = Math.max(0, Math.min(10, slider)) / 10;
  const free = (1 - x) * POT_OHMS;
  const upper = (free * LOAD_OHMS) / (free + LOAD_OHMS);
  const lower = x * POT_OHMS + footOhms;
  return code((255 * lower) / (lower + upper));
}

export const linear: Knob = (slider) => code(slider * 25.5);
export const centred: Knob = (slider) => linear(slider + 5);
export const attack: Knob = (slider) => loaded(slider, ATTACK_FOOT_OHMS);
export const decay: Knob = (slider) => loaded(slider, 0);
export const lfoRate: Knob = (slider) => code(interpolate(LFO_RATE, slider));
export const lfoDelay: Knob = (slider) => code(interpolate(LFO_DELAY, slider));

export function sliderFor(target: number, knob: Knob, lowest = 0): number {
  let nearest = lowest;
  for (let tenth = 1; tenth <= 100; tenth++) {
    const slider = (lowest * 10 + tenth) / 10;
    if (Math.abs(knob(slider) - target) < Math.abs(knob(nearest) - target)) nearest = slider;
  }
  return nearest;
}
