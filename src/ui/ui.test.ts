import { expect, test } from "vitest";
import patches from "../junox/patches.ts";
import { PARAM_NAMES, positionOf } from "./controls.ts";
import { receiveMidi } from "./midi.ts";
import { decodePatch, encodePatch } from "./share.ts";

test("a patch link brings back the position of every control", () => {
  for (const patch of patches) {
    const shared = decodePatch(encodePatch(patch));
    if (!shared) throw new Error(`${patch.name} did not decode`);
    for (const name of PARAM_NAMES) {
      expect(positionOf(shared, name), `${patch.name} ${name}`).toBe(positionOf(patch, name));
    }
  }
});

test("a damaged patch link is refused", () => {
  const code = encodePatch(patches[0]);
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
