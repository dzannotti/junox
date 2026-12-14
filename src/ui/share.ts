import patches, { type Patch, setParam } from "../junox/patches.ts";
import { CONTROLS, PARAM_NAMES, positionOf } from "./controls.ts";

export const SHARED = "#patch=";

export const encodePatch = (patch: Patch): string =>
  PARAM_NAMES.map((name) => positionOf(patch, name)).join("_");

export function decodePatch(code: string): Patch | undefined {
  const positions = code.split("_").map(Number);
  if (positions.length !== PARAM_NAMES.length || !positions.every(Number.isFinite)) {
    return undefined;
  }
  let patch: Patch = { ...patches[0], name: "" };
  for (const [index, name] of PARAM_NAMES.entries()) {
    const value = CONTROLS[name].toValue(positions[index]);
    if (value === undefined) return undefined;
    patch = setParam(patch, name, value);
  }
  return patch;
}
