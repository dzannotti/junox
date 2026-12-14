import { bender, initialValues, rows } from "./panel.js";

const SAMPLE_RATE = 48000;
const LOWEST_KEY = 36;
const HIGHEST_KEY = 96;
const TYPED_KEYS = "KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon".split(" ");
const TYPED_BASE = 60;
const BEND = 24;

const status = document.querySelector("#status");
const keyboard = document.querySelector("#keyboard");
const patches = document.querySelector("#patch");
const volume = document.querySelector("#volume");
const values = [...initialValues];
const held = new Set();
let node;
let gain;
let scope;

const send = (...message) => node?.port.postMessage(message);

const turn = (id, value) => {
  values[id] = value;
  if (id < BEND) patches.value = "";
  send("set", id, value);
};

let starting;
const start = () => (starting ??= launch());

async function launch() {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
  const [response] = await Promise.all([fetch("junox.wasm"), context.audioWorklet.addModule("worklet.js")]);
  if (!response.ok) throw new Error("junox.wasm is missing: run ./build.sh");
  const processorOptions = { wasm: await response.arrayBuffer(), seed: 1, controls: values };
  node = new AudioWorkletNode(context, "junox", { numberOfInputs: 0, outputChannelCount: [2], processorOptions });
  node.port.onmessage = ({ data }) => data.forEach(show);
  node.onprocessorerror = () => (status.textContent = "The audio engine stopped. Reload the page.");
  gain = new GainNode(context, { gain: Number(volume.value) });
  scope = new AnalyserNode(context, { fftSize: 2048 });
  node.connect(gain).connect(context.destination);
  node.connect(scope);
  await context.resume();
  status.textContent = `Running at ${context.sampleRate / 1000} kHz`;
}

function show(value, id) {
  values[id] = value;
  const input = document.querySelector(`[data-control="${id}"]`);
  if (input?.type === "checkbox") input.checked = value === 1;
  else if (input) input.value = value;
  else document.querySelectorAll(`[name="control-${id}"]`)[value].checked = true;
}

async function loadBank() {
  const response = await fetch("factory.txt");
  if (!response.ok) throw new Error("The factory patches did not load.");
  const banks = new Map();
  for (const line of (await response.text()).trim().split("\n")) {
    const [, place, feet, memory, name] = line.match(/^(\S+) (\S+) (\S+) (.+)$/);
    const bank = place[0];
    if (!banks.has(bank)) {
      banks.set(bank, Object.assign(document.createElement("optgroup"), { label: `Factory ${bank}` }));
    }
    const option = new Option(`${place.slice(1)} ${name}`, place);
    option.dataset.feet = feet;
    option.dataset.memory = memory;
    banks.get(bank).append(option);
  }
  patches.append(...banks.values());
}

patches.addEventListener("change", async () => {
  const { feet, memory } = patches.selectedOptions[0].dataset;
  if (!memory) return;
  patches.blur();
  try {
    await start();
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  send("recall", Number(feet), memory.match(/../g).map((byte) => parseInt(byte, 16)));
});

loadBank().catch((error) => (status.textContent = error.message));

const keyElement = (key) => keyboard.querySelector(`[data-key="${key}"]`);

async function press(key) {
  if (held.has(key)) return;
  held.add(key);
  keyElement(key)?.classList.add("down");
  try {
    await start();
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  if (held.has(key)) send("note_on", key);
}

function release(key) {
  if (!held.delete(key)) return;
  keyElement(key)?.classList.remove("down");
  send("note_off", key);
}

function buildSlider({ id, name, value, min, max, step, spring }) {
  const label = document.createElement("label");
  label.className = "slider";
  const input = Object.assign(document.createElement("input"), { type: "range", min, max, step, value });
  input.dataset.control = id;
  if (step === 1) input.style.setProperty("--marks", max - min);
  input.addEventListener("input", () => turn(id, input.valueAsNumber));
  if (spring) {
    const centre = () => {
      input.value = 0;
      turn(id, 0);
    };
    input.addEventListener("pointerup", centre);
    input.addEventListener("pointercancel", centre);
    input.addEventListener("blur", centre);
  }
  label.append(name, input);
  return label;
}

function buildButton(name, properties, colour = "dark") {
  const label = document.createElement("label");
  label.className = `button ${colour}`;
  const input = Object.assign(document.createElement("input"), properties);
  label.append(name, input);
  return { label, input };
}

function buildToggle({ id, name, value, colour }) {
  const { label, input } = buildButton(name, { type: "checkbox", checked: value === 1 }, colour);
  input.dataset.control = id;
  input.addEventListener("change", () => turn(id, Number(input.checked)));
  return label;
}

function buildChoice({ id, name, value, options, colours = [], stacked }) {
  const group = document.createElement("fieldset");
  group.setAttribute("aria-label", name);
  group.classList.toggle("stacked", Boolean(stacked));
  options.forEach((option, position) => {
    const properties = { type: "radio", name: `control-${id}`, checked: position === value };
    const { label, input } = buildButton(option, properties, colours[position]);
    input.addEventListener("change", () => turn(id, position));
    group.append(label);
  });
  return group;
}

function buildControl(control) {
  if (control.options) return buildChoice(control);
  return control.toggle ? buildToggle(control) : buildSlider(control);
}

function buildSection({ name, controls }) {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = name;
  const row = document.createElement("div");
  row.append(...controls.map(buildControl));
  section.append(heading, row);
  return section;
}

for (const sections of rows) {
  const row = document.createElement("div");
  row.append(...sections.map(buildSection));
  document.querySelector("#panel").append(row);
}
document.querySelector("#bender").append(buildSection(bender));

const screen = document.querySelector("#scope");
const pen = screen.getContext("2d");
const wave = new Float32Array(2048);

function draw() {
  requestAnimationFrame(draw);
  const { width, height } = screen;
  scope?.getFloatTimeDomainData(wave);
  const shown = wave.length / 2;
  const rise = wave.findIndex((level, at) => at > 0 && at < shown && wave[at - 1] < 0 && level >= 0);
  const from = Math.max(0, rise);
  pen.clearRect(0, 0, width, height);
  pen.strokeStyle = getComputedStyle(screen).color;
  pen.lineWidth = 3;
  pen.beginPath();
  for (let at = 0; at < shown; at++) {
    const level = Math.max(-1, Math.min(1, wave[from + at]));
    pen.lineTo((at / (shown - 1)) * width, (0.5 - level * 0.46) * height);
  }
  pen.stroke();
}
draw();

for (let key = LOWEST_KEY; key <= HIGHEST_KEY; key++) {
  const element = document.createElement("div");
  element.dataset.key = key;
  element.className = [1, 3, 6, 8, 10].includes(key % 12) ? "black" : "white";
  keyboard.append(element);
}

const pointers = new Map();
const keyAt = ({ clientX, clientY }) => {
  const key = document.elementFromPoint(clientX, clientY)?.dataset.key;
  return key && Number(key);
};

function slide(event) {
  const before = pointers.get(event.pointerId);
  const now = keyAt(event);
  if (before === now) return;
  if (before) release(before);
  if (now) press(now);
  pointers.set(event.pointerId, now);
}

keyboard.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  slide(event);
});
addEventListener("pointermove", (event) => pointers.has(event.pointerId) && slide(event));
for (const end of ["pointerup", "pointercancel"]) {
  addEventListener(end, ({ pointerId }) => {
    const key = pointers.get(pointerId);
    if (key) release(key);
    pointers.delete(pointerId);
  });
}

const typedKey = ({ code }) => {
  const position = TYPED_KEYS.indexOf(code);
  return position < 0 ? undefined : TYPED_BASE + position;
};
addEventListener("keydown", (event) => {
  const key = typedKey(event);
  if (key && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) press(key);
});
addEventListener("keyup", (event) => {
  const key = typedKey(event);
  if (key) release(key);
});
addEventListener("blur", () => [...held].forEach(release));
volume.addEventListener("input", () => gain?.gain.setTargetAtTime(volume.valueAsNumber, gain.context.currentTime, 0.01));

function onMidi({ data: [kind, first, second] }) {
  const message = kind & 0xf0;
  if (message === 0x90 && second > 0) press(first);
  else if (message === 0x80 || message === 0x90) release(first);
  else if (message === 0xe0) turn(BEND, Math.max(-1, (first + 128 * second - 8192) / 8191));
}

document.querySelector("#midi").addEventListener("click", async ({ target }) => {
  if (!navigator.requestMIDIAccess) {
    status.textContent = "This browser has no Web MIDI.";
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    const listen = () => access.inputs.forEach((input) => (input.onmidimessage = onMidi));
    access.onstatechange = listen;
    listen();
    target.textContent = "MIDI on";
  } catch {
    status.textContent = "MIDI access was refused.";
  }
});
