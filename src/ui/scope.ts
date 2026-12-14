const SAMPLES = 2048;
const SHOWN = SAMPLES / 2;
const HEIGHT_SHARE = 0.46;

export function runScope(
  screen: HTMLCanvasElement,
  readWave: (wave: Float32Array<ArrayBuffer>) => void,
): void {
  const pen = screen.getContext("2d");
  if (!pen) return;
  const wave = new Float32Array(SAMPLES);
  const { width, height } = screen;
  pen.strokeStyle = getComputedStyle(screen).color;
  pen.lineWidth = 3;
  const draw = (): void => {
    requestAnimationFrame(draw);
    readWave(wave);
    const rise = wave.findIndex((level, at) => at < SHOWN && level >= 0 && wave[at - 1] < 0);
    const from = Math.max(0, rise);
    pen.clearRect(0, 0, width, height);
    pen.beginPath();
    for (let at = 0; at < SHOWN; at++) {
      const level = Math.max(-1, Math.min(1, wave[from + at]));
      pen.lineTo((at / (SHOWN - 1)) * width, (0.5 - level * HEIGHT_SHARE) * height);
    }
    pen.stroke();
  };
  draw();
}
