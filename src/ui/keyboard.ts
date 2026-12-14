const LOWEST_KEY = 36;
const HIGHEST_KEY = 96;
const BLACK_KEYS = [1, 3, 6, 8, 10];
const TYPED_CODES = [..."AWSEDFTGYHUJKOLP".split("").map((letter) => `Key${letter}`), "Semicolon"];
const TYPED_BASE = 60;

export interface Player {
  readonly isHeld: (key: number) => boolean;
  readonly press: (key: number) => void;
  readonly release: (key: number) => void;
  readonly releaseAll: () => void;
}

export function buildKeyboard(
  keyboard: HTMLElement,
  noteOn: (key: number) => void,
  noteOff: (key: number) => void,
): Player {
  const held = new Set<number>();
  const keys = new Map<number, HTMLElement>();
  for (let key = LOWEST_KEY; key <= HIGHEST_KEY; key++) {
    const element = document.createElement("div");
    element.dataset.key = `${key}`;
    element.className = BLACK_KEYS.includes(key % 12) ? "black" : "white";
    keys.set(key, element);
  }
  keyboard.append(...keys.values());

  const press = (key: number): void => {
    if (held.has(key)) return;
    held.add(key);
    keys.get(key)?.classList.add("down");
    noteOn(key);
  };
  const release = (key: number): void => {
    if (!held.delete(key)) return;
    keys.get(key)?.classList.remove("down");
    noteOff(key);
  };
  const releaseAll = (): void => {
    for (const key of [...held]) release(key);
  };

  const pointers = new Map<number, number | undefined>();
  const slide = ({ pointerId, clientX, clientY }: PointerEvent): void => {
    const element = document.elementFromPoint(clientX, clientY);
    const name = element instanceof HTMLElement ? element.dataset.key : undefined;
    const now = name === undefined ? undefined : Number(name);
    const before = pointers.get(pointerId);
    if (now === before) return;
    if (before !== undefined) release(before);
    if (now !== undefined) press(now);
    pointers.set(pointerId, now);
  };
  const lift = ({ pointerId }: PointerEvent): void => {
    const key = pointers.get(pointerId);
    if (key !== undefined) release(key);
    pointers.delete(pointerId);
  };
  keyboard.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    slide(event);
  });
  window.addEventListener("pointermove", (event) => pointers.has(event.pointerId) && slide(event));
  window.addEventListener("pointerup", lift);
  window.addEventListener("pointercancel", lift);
  window.addEventListener("blur", releaseAll);
  return { isHeld: (key) => held.has(key), press, release, releaseAll };
}

export function playFromComputerKeys({ press, release }: Player, octave: () => number): void {
  const typed = new Map<string, number>();
  window.addEventListener("keydown", ({ code, repeat, ctrlKey, metaKey, altKey }) => {
    const position = TYPED_CODES.indexOf(code);
    if (position < 0 || repeat || ctrlKey || metaKey || altKey) return;
    const key = TYPED_BASE + position + 12 * octave();
    typed.set(code, key);
    press(key);
  });
  window.addEventListener("keyup", ({ code }) => {
    const key = typed.get(code);
    if (key !== undefined) release(key);
    typed.delete(code);
  });
}
