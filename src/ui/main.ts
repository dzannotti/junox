import "@fontsource/montserrat/latin-600.css";
import "@fontsource/orbitron/latin-600.css";
import "@fontsource/righteous/latin-400.css";
import "./style.css";
import { CONTROLS } from "../engine/controls.ts";
import { DEFAULT_PATCH } from "../engine/patch.ts";
import { buildKeyboard, playFromComputerKeys } from "./keyboard.ts";
import { connectMidi, isMidiAllowed } from "./midi.ts";
import { buildBender, buildPanel, initialPatch, showPatch } from "./panel.ts";
import { decodePatch, encodePatch, PRESETS } from "./patches.ts";
import { runScope } from "./scope.ts";
import { Synth } from "./synth.ts";

const SHARED = "#patch=";
const BEND_TO_PITCH = 5;
const HIGHEST_OCTAVE = 2;

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`The page has no ${selector}.`);
  return element;
}

const panel = find("#panel", HTMLFormElement);
const presets = find("#patch", HTMLSelectElement);
const status = find("#status", HTMLElement);
const volume = find("#volume", HTMLInputElement);
const midiButton = find("#midi", HTMLButtonElement);
const recordButton = find("#record", HTMLButtonElement);
const octaveLights = find("#octave", HTMLElement);

const say = (text: string): void => {
  status.textContent = text;
};

const synth = new Synth(() => say("The sound engine stopped. Reload the page."));

const start = async (): Promise<void> => {
  const isFirst = status.dataset.running === undefined;
  await synth.start();
  if (isFirst && status.dataset.running === undefined) say("Ready");
  status.dataset.running = "";
};
const tryStart = (): void => {
  start().catch(() => say("This browser cannot run the sound engine."));
};

const player = buildKeyboard(
  find("#keyboard", HTMLElement),
  async (key) => {
    await start();
    if (player.isHeld(key)) synth.noteOn(key);
  },
  (key) => synth.noteOff(key),
);

let octave = 0;
const showOctave = (): void => {
  octaveLights.ariaLabel = `Octave ${octave}`;
  for (const [index, light] of [...octaveLights.children].entries()) {
    light.classList.toggle("lit", index - HIGHEST_OCTAVE === octave);
  }
};
const shiftOctave = (by: number): void => {
  octave = Math.max(-HIGHEST_OCTAVE, Math.min(HIGHEST_OCTAVE, octave + by));
  showOctave();
};
playFromComputerKeys(player, () => octave);
find("#octave-down", HTMLButtonElement).addEventListener("click", () => shiftOctave(-1));
find("#octave-up", HTMLButtonElement).addEventListener("click", () => shiftOctave(1));
showOctave();

buildPanel(panel, (id, value) => {
  presets.value = "";
  synth.setPatch(CONTROLS[id].turn(synth.patch, value));
});
synth.setBend({ position: 0, toPitch: BEND_TO_PITCH, toCutoff: 0 });
buildBender(find("#bed", HTMLElement), (id, value) =>
  synth.setBend({ ...synth.bend, [id]: value }),
);

const shared = location.hash.startsWith(SHARED)
  ? decodePatch(location.hash.slice(SHARED.length))
  : undefined;
synth.setPatch(shared ?? initialPatch(DEFAULT_PATCH));
showPatch(panel, synth.patch);

for (const bank of ["A", "B"]) {
  const group = document.createElement("optgroup");
  group.label = `Bank ${bank}`;
  group.append(
    ...PRESETS.filter(({ place }) => place.startsWith(bank)).map(
      ({ place, name }) => new Option(`${place} ${name}`, place),
    ),
  );
  presets.append(group);
}
presets.addEventListener("change", () => {
  const preset = PRESETS.find(({ place }) => place === presets.value);
  presets.blur();
  if (!preset) return;
  synth.setPatch(preset.patch);
  showPatch(panel, preset.patch);
});

volume.addEventListener("input", () => synth.setVolume(volume.valueAsNumber));
synth.setVolume(volume.valueAsNumber);

find("#panic", HTMLButtonElement).addEventListener("click", () => player.releaseAll());

find("#share", HTMLButtonElement).addEventListener("click", async () => {
  location.hash = SHARED + encodePatch(synth.patch);
  try {
    await navigator.clipboard.writeText(location.href);
    say("The link is on the clipboard");
  } catch {
    say("Copy the link from the address bar");
  }
});

let recorder: MediaRecorder | undefined;
recordButton.addEventListener("click", async () => {
  if (recorder) {
    recorder.stop();
    recorder = undefined;
  } else {
    await start();
    recorder = synth.record((sound) => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(sound);
      link.download = `junox.${sound.type.includes("mp4") ? "m4a" : "webm"}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }
  recordButton.ariaPressed = `${recorder !== undefined}`;
  recordButton.textContent = recorder ? "Stop" : "Record";
});

const useMidi = async (): Promise<void> => {
  if (!navigator.requestMIDIAccess) {
    say("This browser has no Web MIDI");
    return;
  }
  try {
    await connectMidi(
      player,
      (position) => synth.setBend({ ...synth.bend, position }),
      (names) => say(names.length > 0 ? names.join(", ") : "Connect a MIDI keyboard"),
    );
    midiButton.ariaPressed = "true";
  } catch {
    say("The browser refused MIDI access");
  }
};
midiButton.addEventListener("click", useMidi);
isMidiAllowed().then(
  (isAllowed) => {
    if (isAllowed) useMidi();
  },
  () => undefined,
);

window.addEventListener("pointerdown", tryStart, { once: true });
window.addEventListener("keydown", tryStart, { once: true });

runScope(find("#scope", HTMLCanvasElement), (wave) => synth.readWave(wave));
