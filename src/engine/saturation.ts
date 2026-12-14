const FRACTION_LIMIT = 5;

export function tanh(x: number): number {
  if (x > FRACTION_LIMIT || x < -FRACTION_LIMIT) return Math.tanh(x);
  const a = x * x;
  const above = 2027025 + a * (270270 + a * (6930 + 36 * a));
  const below = 2027025 + a * (945945 + a * (51975 + a * (630 + a)));
  return (x * above) / below;
}
