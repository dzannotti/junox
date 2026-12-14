import * as knobs from "./knobs.ts";
import type { Patch } from "./patch.ts";

interface Control {
  readonly turn: (patch: Patch, position: number) => Patch;
  readonly position: (patch: Patch) => number;
}

type FieldOf<T> = { [K in keyof Patch]: Patch[K] extends T ? K : never }[keyof Patch];

const slider = (field: FieldOf<number>, knob = knobs.linear, lowest = 0): Control => ({
  turn: (patch, position) => ({ ...patch, [field]: knob(position) }),
  position: (patch) => knobs.sliderFor(patch[field], knob, lowest),
});

const choice = <K extends keyof Patch>(field: K, options: readonly Patch[K][]): Control => ({
  turn: (patch, position) => ({ ...patch, [field]: options[position] }),
  position: (patch) => options.indexOf(patch[field]),
});

const toggle = (field: FieldOf<boolean>): Control => choice(field, [false, true]);

export const CONTROLS = {
  lfoRate: slider("lfoRate", knobs.lfoRate),
  lfoDelay: slider("lfoDelay", knobs.lfoDelay),
  dcoLfo: slider("dcoLfo"),
  pwm: slider("pwm"),
  pwmSource: choice("pwmSource", ["lfo", "manual", "env"]),
  feet: choice("feet", [16, 8, 4]),
  saw: toggle("saw"),
  pulse: toggle("pulse"),
  sub: slider("sub"),
  noise: slider("noise"),
  hpf: choice("hpf", [0, 1, 2, 3]),
  cutoff: slider("cutoff"),
  resonance: slider("resonance"),
  vcfEnv: slider("vcfEnv"),
  vcfEnvPolarity: choice("vcfEnvPolarity", ["positive", "negative"]),
  vcfLfo: slider("vcfLfo"),
  vcfKey: slider("vcfKey"),
  vcaMode: choice("vcaMode", ["env", "gate"]),
  vcaLevel: slider("vcaLevel", knobs.centred, -5),
  attack: slider("attack", knobs.attack),
  decay: slider("decay", knobs.decay),
  sustain: slider("sustain"),
  release: slider("release", knobs.decay),
  chorus: choice("chorus", ["off", "I", "II", "both"]),
} satisfies Record<string, Control>;

export type ControlId = keyof typeof CONTROLS;
