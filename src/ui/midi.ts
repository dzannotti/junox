import type { Player } from "./keyboard.ts";

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const PITCH_BEND = 0xe0;
const BEND_CENTRE = 8192;

export function receiveMidi(
  [status, first, second]: ArrayLike<number> & Iterable<number>,
  { press, release }: Pick<Player, "press" | "release">,
  bend: (position: number) => void,
): void {
  const kind = status & 0xf0;
  if (kind === NOTE_ON && second > 0) press(first);
  else if (kind === NOTE_ON || kind === NOTE_OFF) release(first);
  else if (kind === PITCH_BEND) {
    bend(Math.max(-1, (first + 128 * second - BEND_CENTRE) / (BEND_CENTRE - 1)));
  }
}

export async function connectMidi(
  player: Player,
  bend: (position: number) => void,
  onInputs: (names: readonly string[]) => void,
): Promise<void> {
  const access = await navigator.requestMIDIAccess();
  const listen = (): void => {
    const inputs = [...access.inputs.values()].filter(({ state }) => state === "connected");
    for (const input of inputs) {
      input.onmidimessage = ({ data }) => data && receiveMidi(data, player, bend);
    }
    onInputs(inputs.map(({ name }) => name ?? "MIDI input"));
  };
  access.onstatechange = ({ port }) => {
    if (port?.type !== "input") return;
    if (port.state === "disconnected") player.releaseAll();
    listen();
  };
  listen();
}

export async function isMidiAllowed(): Promise<boolean> {
  if (!navigator.requestMIDIAccess) return false;
  const { state } = await navigator.permissions.query({ name: "midi" as PermissionName });
  return state === "granted";
}
