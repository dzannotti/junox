import text from "./patches.txt?raw";

export type Range = 0.5 | 1 | 2;
export type PwmSource = "lfo" | "manual" | "env";
export type VcaType = "env" | "gate";
export type ChorusMode = 0 | 1 | 2 | 3;

export interface Patch {
  readonly name: string;
  readonly lfo: {
    readonly frequency: number;
    readonly delay: number;
    readonly autoTrigger: boolean;
  };
  readonly dco: {
    readonly range: Range;
    readonly lfo: number;
    readonly pwm: number;
    readonly pwmSource: PwmSource;
    readonly pulse: boolean;
    readonly saw: boolean;
    readonly sub: boolean;
    readonly subAmount: number;
    readonly noise: number;
  };
  readonly hpf: number;
  readonly vcf: {
    readonly frequency: number;
    readonly resonance: number;
    readonly envMod: number;
    readonly modPositive: boolean;
    readonly lfoMod: number;
    readonly keyMod: number;
  };
  readonly vcaType: VcaType;
  readonly vca: number;
  readonly env: {
    readonly attack: number;
    readonly decay: number;
    readonly sustain: number;
    readonly release: number;
  };
  readonly chorus: ChorusMode;
}

type Settings = Omit<Patch, "name">;

export type ParamName = {
  [S in keyof Settings]: Settings[S] extends object ? `${S}.${keyof Settings[S] & string}` : S;
}[keyof Settings];

export type ParamValue = string | number | boolean;

export function setParam(patch: Patch, name: ParamName, value: ParamValue): Patch {
  const [section, field] = name.split(".") as [keyof Settings, string | undefined];
  if (field === undefined) return { ...patch, [section]: value };
  return { ...patch, [section]: { ...(patch[section] as object), [field]: value } };
}

const PWM_SOURCES: readonly PwmSource[] = ["lfo", "manual", "env", "env"];
const HPF_POSITIONS = [1, 0, 2, 3];

const bit = (byte: number, place: number): number => (byte >> place) & 1;

export function parsePatch(line: string): Patch {
  const [number, feet, memory, ...name] = line.split(" ");
  const bytes = Array.from({ length: memory.length / 2 }, (_, index) =>
    Number.parseInt(memory.slice(2 * index, 2 * index + 2), 16),
  );
  const [low, high] = bytes.slice(16);
  return {
    name: `${number} ${name.join(" ")}`,
    lfo: { frequency: bytes[13], delay: bytes[15], autoTrigger: !bit(low, 7) },
    dco: {
      range: (8 / Number(feet)) as Range,
      lfo: bytes[14],
      pwm: bytes[12],
      pwmSource: PWM_SOURCES[(low >> 1) & 3],
      pulse: bit(high, 1) === 1,
      saw: bit(high, 2) === 1,
      sub: bit(high, 3) === 1,
      subAmount: bytes[10],
      noise: bytes[9],
    },
    hpf: HPF_POSITIONS[(low >> 3) & 3],
    vcf: {
      frequency: bytes[8],
      resonance: bytes[11],
      envMod: bytes[0],
      modPositive: !bit(low, 0),
      lfoMod: bytes[1],
      keyMod: bytes[2],
    },
    vcaType: bit(low, 5) ? "env" : "gate",
    vca: bytes[3],
    env: { attack: bytes[4], decay: bytes[6], sustain: bytes[7], release: bytes[5] },
    chorus: (bit(high, 0) + 2 * bit(high, 4)) as ChorusMode,
  };
}

const patches: readonly Patch[] = text.trim().split("\n").map(parsePatch);

export default patches;
