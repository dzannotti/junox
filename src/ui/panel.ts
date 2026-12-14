import { CONTROLS, type ControlId } from "../engine/controls.ts";
import type { Patch } from "../engine/patch.ts";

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
  readonly value: number;
  readonly colour: string;
}

interface Choice {
  readonly kind: "choice";
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly options: readonly string[];
  readonly colours?: readonly string[];
  readonly isStacked?: boolean;
}

type Control = Fader | Switch | Choice;

interface Section {
  readonly name: string;
  readonly controls: readonly Control[];
}

const fader = <Id extends string>(
  id: Id,
  name: string,
  value: number,
  extra: Partial<Fader> = {},
) => ({ kind: "fader", min: 0, max: 10, step: 0.1, ...extra, id, name, value }) as const;

const toggle = (id: ControlId, name: string, value: number, colour: string): Switch => ({
  kind: "switch",
  id,
  name,
  value,
  colour,
});

const choice = (
  id: ControlId,
  name: string,
  value: number,
  options: readonly string[],
  extra: Partial<Choice> = {},
): Choice => ({ kind: "choice", id, name, value, options, ...extra });

const ROWS: readonly (readonly Section[])[] = [
  [
    { name: "LFO", controls: [fader("lfoRate", "Rate", 5), fader("lfoDelay", "Delay", 0)] },
    {
      name: "DCO",
      controls: [
        choice("feet", "Range", 1, ["16′", "8′", "4′"]),
        fader("dcoLfo", "LFO", 0),
        fader("pwm", "PWM", 5),
        choice("pwmSource", "PWM source", 0, ["LFO", "Man", "Env"], { isStacked: true }),
        toggle("pulse", "Pulse", 1, "white"),
        toggle("saw", "Saw", 1, "yellow"),
        fader("sub", "Sub", 3),
        fader("noise", "Noise", 0),
      ],
    },
    { name: "HPF", controls: [fader("hpf", "Freq", 0, { max: 3, step: 1 })] },
  ],
  [
    {
      name: "VCF",
      controls: [
        fader("cutoff", "Freq", 5),
        fader("resonance", "Res", 2),
        choice("vcfEnvPolarity", "Envelope polarity", 0, ["+", "−"], { isStacked: true }),
        fader("vcfEnv", "Env", 4),
        fader("vcfLfo", "LFO", 0),
        fader("vcfKey", "Kybd", 5),
      ],
    },
    {
      name: "VCA",
      controls: [
        choice("vcaMode", "Mode", 0, ["Env", "Gate"], { isStacked: true }),
        fader("vcaLevel", "Level", 0, { min: -5, max: 5 }),
      ],
    },
    {
      name: "ENV",
      controls: [
        fader("attack", "A", 1),
        fader("decay", "D", 5),
        fader("sustain", "S", 6),
        fader("release", "R", 5),
      ],
    },
    {
      name: "Chorus",
      controls: [
        choice("chorus", "Mode", 1, ["Off", "I", "II", "I+II"], {
          colours: ["white", "yellow", "orange", "orange"],
        }),
      ],
    },
  ],
];

const BENDER = [
  fader("toPitch", "DCO", 5),
  fader("toCutoff", "VCF", 0),
  fader("position", "Bend", 0, { min: -1, max: 1, step: 0.01, isSprung: true }),
] as const;

type BenderId = (typeof BENDER)[number]["id"];
type Turn<Id> = (id: Id, value: number) => void;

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

interface ButtonInput {
  readonly type: "radio" | "checkbox";
  readonly name: string;
  readonly checked: boolean;
  readonly value?: string;
}

function buildButton(
  name: string,
  colour: string | undefined,
  { type, name: field, checked, value = "on" }: ButtonInput,
  onChange: (isChecked: boolean) => void,
): HTMLElement {
  const label = document.createElement("label");
  label.className = `button ${colour ?? ""}`;
  const input = document.createElement("input");
  input.type = type;
  input.name = field;
  input.value = value;
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  label.append(name, input);
  return label;
}

function buildChoice(control: Choice, turn: Turn<string>): HTMLElement {
  const { id, name, value, options, colours, isStacked } = control;
  const group = document.createElement("fieldset");
  group.ariaLabel = name;
  group.classList.toggle("stacked", isStacked === true);
  group.append(
    ...options.map((option, position) =>
      buildButton(
        option,
        colours?.[position],
        { type: "radio", name: id, value: `${position}`, checked: position === value },
        () => turn(id, position),
      ),
    ),
  );
  return group;
}

function buildControl(control: Control, turn: Turn<string>): HTMLElement {
  switch (control.kind) {
    case "fader":
      return buildFader(control, turn);
    case "choice":
      return buildChoice(control, turn);
    case "switch": {
      const { id, name, value, colour } = control;
      return buildButton(
        name,
        colour,
        { type: "checkbox", name: id, checked: value === 1 },
        (isChecked) => turn(id, Number(isChecked)),
      );
    }
  }
}

function buildSection({ name, controls }: Section, turn: Turn<string>): HTMLElement {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = name;
  const row = document.createElement("div");
  row.append(...controls.map((control) => buildControl(control, turn)));
  section.append(heading, row);
  return section;
}

export function buildPanel(panel: HTMLFormElement, turn: Turn<ControlId>): void {
  for (const sections of ROWS) {
    const row = document.createElement("div");
    row.append(
      ...sections.map((section) =>
        buildSection(section, (id, value) => turn(id as ControlId, value)),
      ),
    );
    panel.append(row);
  }
}

export function buildBender(place: HTMLElement, turn: Turn<BenderId>): void {
  const section = { name: "Bender", controls: BENDER };
  place.prepend(buildSection(section, (id, value) => turn(id as BenderId, value)));
}

export const initialPatch = (patch: Patch): Patch =>
  ROWS.flat()
    .flatMap(({ controls }) => controls)
    .reduce((current, { id, value }) => CONTROLS[id as ControlId].turn(current, value), patch);

export function showPatch(panel: HTMLFormElement, patch: Patch): void {
  for (const [id, control] of Object.entries(CONTROLS)) {
    const input = panel.elements.namedItem(id);
    const position = control.position(patch);
    if (input instanceof HTMLInputElement && input.type === "checkbox") {
      input.checked = position === 1;
    } else if (input instanceof HTMLInputElement || input instanceof RadioNodeList) {
      input.value = `${position}`;
    }
  }
}
