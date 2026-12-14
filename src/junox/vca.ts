import { fastTanh } from "./utils.ts";

const FULL_SCALE_VOLTS = 47e3 * 0.9 * 189e-6;
const INPUT_DRIVE = 0.0068 / 0.0517;
const THRESHOLD = 0.02;
const KNEE = 0.0025;
const SILENT = 1e-6;
const DB_AT_CENTRE = -6.54 + 4.36 * 2.5;
const DB_PER_VOLT = 3.8;

export function envelopeGain(level: number): number {
  const over = (level - THRESHOLD) / KNEE;
  const bent = over > 40 ? over * KNEE : KNEE * Math.log1p(Math.exp(over));
  const gain = bent / (1 - THRESHOLD);
  return gain < SILENT ? 0 : gain;
}

export const amplify = (volts: number, gain: number): number =>
  FULL_SCALE_VOLTS * gain * fastTanh(INPUT_DRIVE * volts);

export const levelGain = (controlVolts: number): number =>
  10 ** ((DB_AT_CENTRE + DB_PER_VOLT * (controlVolts - 2.5)) / 20);
