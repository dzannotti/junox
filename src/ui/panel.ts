import type { ParamName, Patch } from "../junox/patches.ts";
import { PARAM_NAMES, type PlayName, positionOf } from "./controls.ts";

interface Fader {
  readonly kind: "fader";
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly isSprung?: boolean;
}

interface Switch {
  readonly kind: "switch";
  readonly id: string;
  readonly name: string;
  readonly colour: string;
}

interface Choice {
  readonly kind: "choice";
  readonly id: string;
  readonly name: string;
  readonly options: readonly string[];
  readonly colours?: readonly string[];
  readonly hasSlide?: boolean;
  readonly hasTitle?: boolean;
}

interface LfoTrigger {
  readonly kind: "lfoTrigger";
  readonly name: string;
}

type Control = Fader | Switch | Choice | LfoTrigger;

interface Section {
  readonly name: string;
  readonly colour: "cream" | "blue" | "red";
  readonly controls: readonly Control[];
}

const fader = <Id extends string>(id: Id, name: string, extra: Partial<Fader> = {}) =>
  ({ kind: "fader", value: 0, min: 0, max: 10, step: 0.1, ...extra, id, name }) as const;

const param = (id: ParamName | PlayName, name: string, extra?: Partial<Fader>): Fader =>
  fader(id, name, extra);

const toggle = (id: ParamName | PlayName, name: string, colour: string): Switch => ({
  kind: "switch",
  id,
  name,
  colour,
});

const choice = (
  id: ParamName | PlayName,
  name: string,
  options: readonly string[],
  extra: Partial<Choice> = {},
): Choice => ({ kind: "choice", id, name, options, ...extra });

const SLIDE = { hasSlide: true };

const ROWS: readonly (readonly Section[])[] = [
  [
    {
      name: "LFO",
      colour: "cream",
      controls: [
        param("lfo.frequency", "Rate"),
        param("lfo.delay", "Delay"),
        choice("lfo.autoTrigger", "LFO trigger mode", ["Auto", "Man"], SLIDE),
        { kind: "lfoTrigger", name: "Trg" },
      ],
    },
    {
      name: "DCO",
      colour: "blue",
      controls: [
        choice("dco.range", "Range", ["16′", "8′", "4′"], {
          colours: ["white", "yellow", "orange"],
        }),
        param("dco.lfo", "LFO"),
        param("dco.pwm", "PWM"),
        choice("dco.pwmSource", "PWM source", ["LFO", "Man", "Env"], SLIDE),
        toggle("dco.pulse", "Pulse", "white"),
        toggle("dco.saw", "Saw", "yellow"),
        toggle("dco.sub", "Sub", "orange"),
        param("dco.subAmount", "Sub"),
        param("dco.noise", "Noise"),
      ],
    },
    { name: "HPF", colour: "red", controls: [param("hpf", "Freq", { max: 3, step: 1 })] },
  ],
  [
    {
      name: "VCF",
      colour: "red",
      controls: [
        param("vcf.frequency", "Freq"),
        param("vcf.resonance", "Res"),
        choice("vcf.modPositive", "Envelope polarity", ["+", "−"], SLIDE),
        param("vcf.envMod", "Env"),
        param("vcf.lfoMod", "LFO"),
        param("vcf.keyMod", "Kybd"),
      ],
    },
    {
      name: "VCA",
      colour: "red",
      controls: [
        choice("vcaType", "VCA mode", ["Env", "Gate"], SLIDE),
        param("vca", "Level", { min: -5, max: 5 }),
      ],
    },
    {
      name: "ENV",
      colour: "red",
      controls: [
        param("env.attack", "A"),
        param("env.decay", "D"),
        param("env.sustain", "S"),
        param("env.release", "R"),
      ],
    },
    {
      name: "Chorus",
      colour: "blue",
      controls: [
        choice("chorus", "Chorus mode", ["Off", "I", "II", "I+II"], {
          colours: ["white", "yellow", "orange", "orange"],
        }),
      ],
    },
  ],
];

const TITLED_SLIDE = { hasSlide: true, hasTitle: true };

const PLAY: readonly (readonly Control[])[] = [
  [
    toggle("arpeggio", "Arpeggio", "orange"),
    choice("arpeggioMode", "Mode", ["Up", "Up/Down", "Down"], TITLED_SLIDE),
    choice("arpeggioRange", "Range", ["1", "2", "3"], TITLED_SLIDE),
    param("arpeggioRate", "Rate", { value: 5 }),
  ],
  [choice("unison", "Key assign", ["Poly", "Unison"], { colours: ["yellow", "orange"] })],
  [toggle("hold", "Hold", "white")],
  [param("tune", "Tune", { min: -50, max: 50, step: 1 })],
];

const BENDER = [
  fader("toPitch", "DCO", { value: 5 }),
  fader("toCutoff", "VCF"),
  fader("position", "Bend", { min: -1, max: 1, step: 0.01, isSprung: true }),
] as const;

type BenderId = (typeof BENDER)[number]["id"];
type Turn<Id> = (id: Id, value: number) => void;
type Trigger = (isDown: boolean) => void;

function buildFader(control: Fader, turn: Turn<string>): HTMLElement {
  const { id, name, value, min, max, step, isSprung } = control;
  const label = document.createElement("label");
  label.className = "fader";
  const input = document.createElement("input");
  input.type = "range";
  input.min = `${min}`;
  input.max = `${max}`;
  input.step = `${step}`;
  input.value = `${value}`;
  input.name = id;
  if (step === 1) input.style.setProperty("--marks", `${max - min}`);
  input.addEventListener("input", () => turn(id, input.valueAsNumber));
  if (isSprung) {
    const release = (): void => {
      input.valueAsNumber = value;
      turn(id, value);
    };
    for (const end of ["pointerup", "pointercancel", "blur"]) input.addEventListener(end, release);
  }
  label.append(name, input);
  return label;
}

function buildButton(
  name: string,
  colour: string | undefined,
  field: Pick<HTMLInputElement, "type" | "name" | "value">,
): [HTMLElement, HTMLInputElement] {
  const label = document.createElement("label");
  label.className = `button ${colour ?? ""}`;
  const input = document.createElement("input");
  Object.assign(input, field);
  label.append(name, input);
  return [label, input];
}

function buildChoice(control: Choice, turn: Turn<string>): HTMLElement {
  const { id, name, options, colours, hasSlide, hasTitle } = control;
  const group = document.createElement("fieldset");
  group.ariaLabel = name;
  group.classList.toggle("slide", hasSlide === true);
  if (hasTitle) {
    const title = document.createElement("legend");
    title.textContent = name;
    group.append(title);
  }
  for (const [position, option] of options.entries()) {
    const field = { type: "radio", name: id, value: `${position}` };
    const [button, input] = buildButton(option, colours?.[position], field);
    input.addEventListener("change", () => turn(id, position));
    group.append(button);
  }
  return group;
}

function buildSwitch({ id, name, colour }: Switch, turn: Turn<string>): HTMLElement {
  const [button, input] = buildButton(name, colour, { type: "checkbox", name: id, value: "on" });
  input.addEventListener("change", () => turn(id, Number(input.checked)));
  return button;
}

function buildLfoTrigger({ name }: LfoTrigger, trigger: Trigger): HTMLElement {
  const [button, input] = buildButton(name, undefined, { type: "button", name: "", value: "" });
  input.ariaLabel = "LFO trigger";
  input.addEventListener("pointerdown", ({ pointerId }) => {
    input.setPointerCapture(pointerId);
    trigger(true);
  });
  input.addEventListener("lostpointercapture", () => trigger(false));
  return button;
}

function buildControl(control: Control, turn: Turn<string>, trigger: Trigger): HTMLElement {
  switch (control.kind) {
    case "fader":
      return buildFader(control, turn);
    case "choice":
      return buildChoice(control, turn);
    case "switch":
      return buildSwitch(control, turn);
    case "lfoTrigger":
      return buildLfoTrigger(control, trigger);
  }
}

function buildSection(name: string, colour: string, controls: readonly HTMLElement[]): HTMLElement {
  const section = document.createElement("section");
  section.className = colour;
  const heading = document.createElement("h2");
  heading.textContent = name;
  const row = document.createElement("div");
  row.append(...controls);
  section.append(heading, row);
  return section;
}

export function buildPanel(
  panel: HTMLFormElement,
  turn: Turn<ParamName>,
  triggerLfo: Trigger,
): void {
  const turnParam: Turn<string> = (id, position) => turn(id as ParamName, position);
  for (const sections of ROWS) {
    const row = document.createElement("div");
    for (const { name, colour, controls } of sections) {
      const elements = controls.map((control) => buildControl(control, turnParam, triggerLfo));
      row.append(buildSection(name, colour, elements));
    }
    panel.append(row);
  }
}

export function buildPlay(place: HTMLElement, turn: Turn<PlayName>): void {
  const sections = PLAY.map((controls) => {
    const section = document.createElement("div");
    section.append(
      ...controls.map((control) =>
        buildControl(
          control,
          (id, position) => turn(id as PlayName, position),
          () => undefined,
        ),
      ),
    );
    return section;
  });
  place.prepend(...sections);
  for (const first of place.querySelectorAll('[type="radio"][value="0"]')) {
    if (first instanceof HTMLInputElement) first.checked = true;
  }
}

export function buildBender(place: HTMLElement, turn: Turn<BenderId>): void {
  const faders = BENDER.map((control) =>
    buildFader(control, (id, value) => turn(id as BenderId, value)),
  );
  place.prepend(buildSection("Bender", "plain", faders));
}

export function showPatch(panel: HTMLFormElement, patch: Patch): void {
  for (const name of PARAM_NAMES) {
    const input = panel.elements.namedItem(name);
    const position = positionOf(patch, name);
    if (input instanceof HTMLInputElement && input.type === "checkbox") {
      input.checked = position === 1;
    } else if (input instanceof HTMLInputElement || input instanceof RadioNodeList) {
      input.value = `${position}`;
    }
  }
}
