import { SAW_VOLTS } from "./dco.ts";
import { interpolate, type Points } from "./interpolate.ts";
import type { PwmSource } from "./patch.ts";
import { VCF_POLE_AT_SLIDER_3_HZ } from "./unit.ts";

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

export const volts = (code: number): number => (REFERENCE_VOLTS * code) / 255;

export const transistorDepth = (v: number): number =>
  Math.max(0, (v - JUNCTION_VOLTS) / (REFERENCE_VOLTS - JUNCTION_VOLTS));

export const audioTaper = (slider: number): number =>
  (Math.max(0, Math.min(10, slider)) / 10) ** -Math.log2(TAPER_HALF_WAY);

const rateFactor = (code: number): number =>
  Math.max(SHORTEST_RATE, Math.exp(-RATE_PER_VOLT * (REFERENCE_VOLTS - volts(code))));

export const attackSeconds = (code: number): number => ATTACK_S * rateFactor(code);
export const decaySeconds = (code: number): number => DECAY_S * rateFactor(code);
export const sustainLevel = (code: number): number => volts(code) / REFERENCE_VOLTS;

export const resonanceFeedback = (v: number): number => 4.33 * transistorDepth(v);
export const cutoffOctaves = (v: number): number => 1.36 * (2 * v - 3);
export const poleHz = (octaves: number): number => VCF_POLE_AT_SLIDER_3_HZ * 2 ** octaves;

export function narrowFraction(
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

export const subLevel = (v: number): number => Math.max(0, (2.52 * v - 0.5) / 12.1);

export function lfoRateHz(v: number): number {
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

export const lfoHoldSeconds = (code: number): number => logInterpolate(LFO_HOLD_S, code);
export const lfoFadeSeconds = (code: number): number => logInterpolate(LFO_FADE_S, code);
