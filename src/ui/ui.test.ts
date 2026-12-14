import { expect, test } from "vitest";
import { CONTROLS, type ControlId } from "../engine/controls.ts";
import { receiveMidi } from "./midi.ts";
import { decodePatch, encodePatch, PRESETS } from "./patches.ts";

test("a patch link brings back the position of every control", () => {
  for (const { place, patch } of PRESETS) {
    const shared = decodePatch(encodePatch(patch));
    if (!shared) throw new Error(`${place} did not decode`);
    for (const id of Object.keys(CONTROLS) as ControlId[]) {
      expect(CONTROLS[id].position(shared), `${place} ${id}`).toBe(CONTROLS[id].position(patch));
    }
  }
});

test("a damaged patch link is refused", () => {
  const code = encodePatch(PRESETS[0].patch);
  expect(decodePatch("")).toBeUndefined();
  expect(decodePatch(code.slice(0, code.lastIndexOf("_")))).toBeUndefined();
  expect(decodePatch(code.replace(/^[^_]*/, "x"))).toBeUndefined();
  expect(decodePatch(code.replace(/[^_]*$/, "9"))).toBeUndefined();
});

test("MIDI notes and pitch bend arrive on every channel", () => {
  const events: (string | number)[] = [];
  const player = {
    press: (key: number) => events.push(`+${key}`),
    release: (key: number) => events.push(`-${key}`),
  };
  const bend = (position: number) => events.push(position);
  receiveMidi([0x90, 60, 100], player, bend);
  receiveMidi([0x93, 60, 0], player, bend);
  receiveMidi([0x85, 64, 40], player, bend);
  receiveMidi([0xe0, 0, 0], player, bend);
  receiveMidi([0xe0, 0, 64], player, bend);
  receiveMidi([0xe0, 127, 127], player, bend);
  receiveMidi([0xb0, 1, 127], player, bend);
  expect(events).toEqual(["+60", "-60", "-64", -1, 0, 1]);
});
