export type Points = readonly (readonly [number, number])[];

export function interpolate(points: Points, x: number): number {
  const inner = points.slice(1, -1).filter(([at]) => at <= x).length;
  const [x0, y0] = points[inner];
  const [x1, y1] = points[inner + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
