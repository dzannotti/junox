export type PwmSource = "lfo" | "manual" | "env";
export type Feet = 16 | 8 | 4;
export type EnvPolarity = "positive" | "negative";
export type VcaMode = "env" | "gate";
export type ChorusMode = "off" | "I" | "II" | "both";

export interface Patch {
  readonly lfoRate: number;
  readonly lfoDelay: number;
  readonly dcoLfo: number;
  readonly pwm: number;
  readonly pwmSource: PwmSource;
  readonly feet: Feet;
  readonly saw: boolean;
  readonly pulse: boolean;
  readonly sub: number;
  readonly noise: number;
  readonly hpf: number;
  readonly cutoff: number;
  readonly resonance: number;
  readonly vcfEnv: number;
  readonly vcfEnvPolarity: EnvPolarity;
  readonly vcfLfo: number;
  readonly vcfKey: number;
  readonly vcaMode: VcaMode;
  readonly vcaLevel: number;
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
  readonly chorus: ChorusMode;
}

export const DEFAULT_PATCH: Patch = {
  lfoRate: 24,
  lfoDelay: 255,
  dcoLfo: 0,
  pwm: 0,
  pwmSource: "manual",
  feet: 8,
  saw: true,
  pulse: false,
  sub: 0,
  noise: 0,
  hpf: 0,
  cutoff: 255,
  resonance: 0,
  vcfEnv: 0,
  vcfEnvPolarity: "positive",
  vcfLfo: 0,
  vcfKey: 0,
  vcaMode: "gate",
  vcaLevel: 128,
  attack: 12,
  decay: 180,
  sustain: 128,
  release: 180,
  chorus: "off",
};

const PWM_SOURCES: readonly PwmSource[] = ["lfo", "manual", "env", "env"];
const HPF_POSITIONS = [1, 0, 2, 3];
const CHORUS_MODES: readonly ChorusMode[] = ["off", "I", "II", "both"];

const bit = (byte: number, place: number): number => (byte >> place) & 1;

export function patchFromMemory(memory: readonly number[], feet: Feet): Patch {
  const low = memory[16];
  const high = memory[17];
  return {
    vcfEnv: memory[0],
    vcfLfo: memory[1],
    vcfKey: memory[2],
    vcaLevel: memory[3],
    attack: memory[4],
    release: memory[5],
    decay: memory[6],
    sustain: memory[7],
    cutoff: memory[8],
    noise: memory[9],
    sub: bit(high, 3) ? memory[10] : 0,
    resonance: memory[11],
    pwm: memory[12],
    lfoRate: memory[13],
    dcoLfo: memory[14],
    lfoDelay: memory[15],
    feet,
    vcfEnvPolarity: bit(low, 0) ? "negative" : "positive",
    pwmSource: PWM_SOURCES[(low >> 1) & 3],
    hpf: HPF_POSITIONS[(low >> 3) & 3],
    vcaMode: bit(low, 5) ? "env" : "gate",
    pulse: bit(high, 1) === 1,
    saw: bit(high, 2) === 1,
    chorus: CHORUS_MODES[bit(high, 0) + 2 * bit(high, 4)],
  };
}
