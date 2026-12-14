import * as params from "../junox/params.ts";
import type { Performance } from "../junox/keyassigner.ts";
import type { ParamName, ParamValue, Patch } from "../junox/patches.ts";

interface Control {
  readonly toValue: (position: number) => ParamValue | undefined;
  readonly toPosition: (value: ParamValue) => number;
}

const slider = (knob = params.sliderToLinear, lowest = 0): Control => ({
  toValue: knob,
  toPosition: (value) => params.valueToSlider(Number(value), knob, lowest),
});

const choice = (...options: readonly ParamValue[]): Control => ({
  toValue: (position) => options[position],
  toPosition: (value) => options.indexOf(value),
});

export const CONTROLS: Readonly<Record<ParamName, Control>> = {
  "lfo.frequency": slider(params.sliderToLFOFreq),
  "lfo.delay": slider(params.sliderToLFODelay),
  "lfo.autoTrigger": choice(true, false),
  "dco.range": choice(0.5, 1, 2),
  "dco.lfo": slider(),
  "dco.pwm": slider(),
  "dco.pwmSource": choice("lfo", "manual", "env"),
  "dco.pulse": choice(false, true),
  "dco.saw": choice(false, true),
  "dco.sub": choice(false, true),
  "dco.subAmount": slider(),
  "dco.noise": slider(),
  hpf: choice(0, 1, 2, 3),
  "vcf.frequency": slider(),
  "vcf.resonance": slider(),
  "vcf.modPositive": choice(true, false),
  "vcf.envMod": slider(),
  "vcf.lfoMod": slider(),
  "vcf.keyMod": slider(),
  vcaType: choice("env", "gate"),
  vca: slider(params.sliderToVca, -5),
  "env.attack": slider(params.sliderToAttack),
  "env.decay": slider(params.sliderToDecay),
  "env.sustain": slider(),
  "env.release": slider(params.sliderToDecay),
  chorus: choice(0, 1, 2, 3),
};

export type PlayName = Exclude<keyof Performance, "transpose">;

const ARPEGGIO_MODES = ["up", "upDown", "down"] as const;

export const PLAY_CONTROLS: Readonly<Record<PlayName, (position: number) => Partial<Performance>>> =
  {
    hold: (position) => ({ hold: position === 1 }),
    unison: (position) => ({ unison: position === 1 }),
    tune: (position) => ({ tune: position }),
    arpeggio: (position) => ({ arpeggio: position === 1 }),
    arpeggioMode: (position) => ({ arpeggioMode: ARPEGGIO_MODES[position] }),
    arpeggioRange: (position) => ({ arpeggioRange: position + 1 }),
    arpeggioRate: (position) => ({ arpeggioRate: position }),
  };

export const PARAM_NAMES = Object.keys(CONTROLS) as ParamName[];

export function positionOf(patch: Patch, name: ParamName): number {
  const [section, field] = name.split(".") as [keyof Patch, string | undefined];
  const value = patch[section];
  return CONTROLS[name].toPosition(
    typeof value === "object" ? (value as Record<string, ParamValue>)[field ?? ""] : value,
  );
}
