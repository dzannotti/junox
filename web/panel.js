const slider = (id, name, value, extra = {}) => ({ id, name, value, min: 0, max: 10, step: 0.1, ...extra });
const choice = (id, name, value, options, extra = {}) => ({ id, name, value, options, ...extra });
const toggle = (id, name, value, colour) => ({ id, name, value, colour, toggle: true });

const sources = [
  { name: "LFO", controls: [slider(0, "Rate", 5), slider(1, "Delay", 0)] },
  {
    name: "DCO",
    controls: [
      choice(5, "Range", 1, ["16′", "8′", "4′"]),
      slider(2, "LFO", 0),
      slider(3, "PWM", 5),
      choice(4, "PWM source", 0, ["LFO", "Man", "Env"], { stacked: true }),
      toggle(7, "Pulse", 1, "white"),
      toggle(6, "Saw", 1, "yellow"),
      slider(8, "Sub", 3),
      slider(9, "Noise", 0),
    ],
  },
  { name: "HPF", controls: [slider(10, "Freq", 0, { max: 3, step: 1 })] },
];

const shapers = [
  {
    name: "VCF",
    controls: [
      slider(11, "Freq", 5),
      slider(12, "Res", 2),
      choice(14, "Polarity", 0, ["+", "−"], { stacked: true }),
      slider(13, "Env", 4),
      slider(15, "LFO", 0),
      slider(16, "Kybd", 5),
    ],
  },
  { name: "VCA", controls: [choice(17, "Mode", 0, ["Env", "Gate"], { stacked: true }), slider(18, "Level", 0, { min: -5, max: 5 })] },
  { name: "ENV", controls: [slider(19, "A", 1), slider(20, "D", 5), slider(21, "S", 6), slider(22, "R", 5)] },
  {
    name: "Chorus",
    controls: [choice(23, "Mode", 1, ["Off", "I", "II", "I+II"], { colours: ["white", "yellow", "orange", "orange"] })],
  },
];

export const rows = [sources, shapers];

export const bender = {
  name: "Bender",
  controls: [slider(25, "DCO", 5), slider(26, "VCF", 0), slider(24, "Bend", 0, { min: -1, max: 1, step: 0.01, spring: true })],
};

const controls = [...rows.flat(), bender].flatMap((section) => section.controls);

export const initialValues = controls.reduce((values, { id, value }) => {
  values[id] = value;
  return values;
}, []);
