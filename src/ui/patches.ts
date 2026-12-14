import { CONTROLS, type ControlId } from "../engine/controls.ts";
import { DEFAULT_PATCH, type Feet, type Patch, patchFromMemory } from "../engine/patch.ts";
import text from "./patches.txt?raw";

export interface Preset {
  readonly place: string;
  readonly name: string;
  readonly patch: Patch;
}

export const PRESETS: readonly Preset[] = text
  .trim()
  .split("\n")
  .map((line) => {
    const [place, feet, memory, ...name] = line.split(" ");
    const bytes = Array.from({ length: memory.length / 2 }, (_, index) =>
      Number.parseInt(memory.slice(2 * index, 2 * index + 2), 16),
    );
    return { place, name: name.join(" "), patch: patchFromMemory(bytes, Number(feet) as Feet) };
  });

const IDS = Object.keys(CONTROLS) as ControlId[];

export const encodePatch = (patch: Patch): string =>
  IDS.map((id) => CONTROLS[id].position(patch)).join("_");

export function decodePatch(code: string): Patch | undefined {
  const positions = code.split("_").map(Number);
  if (positions.length !== IDS.length || !positions.every(Number.isFinite)) return undefined;
  const patch = IDS.reduce(
    (current, id, index) => CONTROLS[id].turn(current, positions[index]),
    DEFAULT_PATCH,
  );
  return Object.values(patch).includes(undefined) ? undefined : patch;
}
