export const TWOPI = Math.PI * 2;

const FRACTION_LIMIT = 5;

export function fastTanh(x: number): number {
  if (x > FRACTION_LIMIT || x < -FRACTION_LIMIT) return Math.tanh(x);
  const a = x * x;
  const above = 2027025 + a * (270270 + a * (6930 + 36 * a));
  const below = 2027025 + a * (945945 + a * (51975 + a * (630 + a)));
  return (x * above) / below;
}

export const clamp = (value: number, lowest: number, highest: number): number =>
  Math.max(lowest, Math.min(highest, value));

export type Points = readonly (readonly [number, number])[];

export function interpolate(points: Points, x: number): number {
  const inner = points.slice(1, -1).filter(([at]) => at <= x).length;
  const [x0, y0] = points[inner];
  const [x1, y1] = points[inner + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
