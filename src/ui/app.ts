import { type Audio, recordSound } from "../audio.ts";
import { HIGHEST_KEY } from "../junox/constants.ts";
import type { Bend } from "../junox/junox.ts";
import { DEFAULT_PERFORMANCE, type Performance } from "../junox/keyassigner.ts";
import patches, { type Patch, setParam } from "../junox/patches.ts";
import { clamp } from "../junox/utils.ts";
import { CONTROLS, PLAY_CONTROLS } from "./controls.ts";
import { buildKeyboard, type Player, playFromComputerKeys } from "./keyboard.ts";
import { connectMidi, isMidiAllowed } from "./midi.ts";
import { buildBender, buildPanel, buildPlay, showPatch } from "./panel.ts";
import { runScope } from "./scope.ts";
import { encodePatch, SHARED } from "./share.ts";

const HIGHEST_OCTAVE = 2;
const NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const VOLUME_GLIDE_S = 0.01;

export function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`The page has no ${selector}.`);
  return element;
}

export const say = (text: string): void => {
  find("#status", HTMLElement).textContent = text;
};

const onClick = (selector: string, action: () => void): void =>
  find(selector, HTMLButtonElement).addEventListener("click", action);

function runOctave(player: Player): void {
  const lights = find("#octave", HTMLElement);
  let octave = 0;
  const shift = (by: number): void => {
    octave = clamp(octave + by, -HIGHEST_OCTAVE, HIGHEST_OCTAVE);
    lights.ariaLabel = `Octave ${octave}`;
    for (const [index, light] of [...lights.children].entries()) {
      light.classList.toggle("lit", index - HIGHEST_OCTAVE === octave);
    }
  };
  playFromComputerKeys(player, () => octave);
  onClick("#octave-down", () => shift(-1));
  onClick("#octave-up", () => shift(1));
  shift(0);
}

function runPerformance({ synth }: Audio): (key: number) => boolean {
  const button = find("#transpose", HTMLButtonElement);
  let performance = DEFAULT_PERFORMANCE;
  let isWaitingForKey = false;
  const change = (part: Partial<Performance>): void => {
    performance = { ...performance, ...part };
    synth.setPerformance(performance);
  };
  const showTranspose = (): void => {
    button.classList.toggle("waiting", isWaitingForKey);
    button.ariaPressed = `${performance.transpose !== 0}`;
  };

  buildPlay(find("#play", HTMLElement), (name, position) => change(PLAY_CONTROLS[name](position)));
  onClick("#transpose", () => {
    isWaitingForKey = !isWaitingForKey;
    showTranspose();
    say(isWaitingForKey ? "Press the key to transpose to" : "Ready");
  });
  return (key) => {
    if (!isWaitingForKey) return false;
    isWaitingForKey = false;
    change({ transpose: key === HIGHEST_KEY ? 12 : key % 12 });
    showTranspose();
    say(performance.transpose === 0 ? "Normal key" : `In the key of ${NOTE_NAMES[key % 12]}`);
    return true;
  };
}

function runPatches({ synth }: Audio, first: Patch): void {
  const panel = find("#panel", HTMLFormElement);
  const selector = find("#patch", HTMLSelectElement);
  let patch = first;

  buildPanel(
    panel,
    (name, position) => {
      const value = CONTROLS[name].toValue(position);
      if (value === undefined) return;
      patch = setParam(patch, name, value);
      synth.setParam(name, value);
      selector.value = "";
    },
    (isDown) => (isDown ? synth.lfoTrigger() : synth.lfoRelease()),
  );
  showPatch(panel, patch);

  for (const bank of ["A", "B"]) {
    const group = document.createElement("optgroup");
    group.label = `Bank ${bank}`;
    for (const [index, { name }] of patches.entries()) {
      if (name.startsWith(bank)) group.append(new Option(name, `${index}`));
    }
    selector.append(group);
  }
  selector.value = `${patches.indexOf(patch)}`;
  if (selector.selectedIndex < 0) selector.value = "";
  selector.addEventListener("change", () => {
    selector.blur();
    if (selector.value === "") return;
    patch = patches[Number(selector.value)];
    synth.setPatch(patch);
    showPatch(panel, patch);
  });

  onClick("#share", async () => {
    location.hash = SHARED + encodePatch(patch);
    try {
      await navigator.clipboard.writeText(location.href);
      say("The link is on the clipboard");
    } catch {
      say("Copy the link from the address bar");
    }
  });
}

function runMidi({ context }: Audio, player: Player, bend: (position: number) => void): void {
  const start = async (): Promise<void> => {
    if (!navigator.requestMIDIAccess) {
      say("This browser has no Web MIDI");
      return;
    }
    try {
      await connectMidi(player, bend, (names) => {
        const inputs = names.join(", ") || "Connect a MIDI keyboard";
        say(context.state === "running" ? inputs : `${inputs}. Click to start`);
      });
      find("#midi", HTMLButtonElement).ariaPressed = "true";
    } catch {
      say("The browser refused MIDI access");
    }
  };
  onClick("#midi", start);
  isMidiAllowed().then(
    (isAllowed) => {
      if (isAllowed) start();
    },
    () => undefined,
  );
}

function download(sound: Blob): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(sound);
  link.download = `junox.${sound.type.includes("mp4") ? "m4a" : "webm"}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function runRecorder(audio: Audio): void {
  const button = find("#record", HTMLButtonElement);
  let recorder: MediaRecorder | undefined;
  onClick("#record", () => {
    if (recorder) {
      recorder.stop();
      recorder = undefined;
    } else {
      recorder = recordSound(audio, download);
    }
    button.ariaPressed = `${recorder !== undefined}`;
  });
}

export function runApp(audio: Audio, patch: Patch): void {
  const { context, synth, volume, analyser } = audio;
  const transposeTo = runPerformance(audio);
  const player = buildKeyboard(
    find("#keyboard", HTMLElement),
    (key) => {
      if (!transposeTo(key)) synth.noteOn(key);
    },
    (key) => synth.noteOff(key),
  );
  let bend: Bend = { position: 0, toPitch: 5, toCutoff: 0 };
  const changeBend = (change: Partial<Bend>): void => {
    bend = { ...bend, ...change };
    synth.setBend(bend);
  };

  runPatches(audio, patch);
  runOctave(player);
  runMidi(audio, player, (position) => changeBend({ position }));
  runRecorder(audio);
  runScope(find("#scope", HTMLCanvasElement), analyser);
  buildBender(find("#bed", HTMLElement), (id, value) => changeBend({ [id]: value }));
  onClick("#panic", () => {
    player.releaseAll();
    synth.panic();
  });

  const slider = find("#volume", HTMLInputElement);
  slider.addEventListener("input", () =>
    volume.gain.setTargetAtTime(slider.valueAsNumber, context.currentTime, VOLUME_GLIDE_S),
  );
  context.addEventListener("statechange", () => {
    if (context.state === "running") say("Ready");
  });
  const load = find("#load", HTMLElement);
  synth.onLoad((share) => {
    load.textContent = `CPU ${Math.round(100 * share)}%`;
  });
  synth.onprocessorerror = () => say("The sound engine stopped. Reload the page");
}
