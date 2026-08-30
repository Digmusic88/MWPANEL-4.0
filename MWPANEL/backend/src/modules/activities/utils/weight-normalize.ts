export function normalizeWeightsExact(weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const clean = weights.map((w) => (typeof w === 'number' && isFinite(w) && w > 0 ? w : 0));
  const total = clean.reduce((a, b) => a + b, 0);
  const base = total > 0 ? clean.map((w) => w / total) : clean.map(() => 1 / n);
  const rounded = base.map((w) => Math.round(w * 10000) / 10000);
  const sumFirst = rounded.slice(0, n - 1).reduce((a, b) => a + b, 0);
  rounded[n - 1] = Math.round((1 - sumFirst) * 10000) / 10000;
  return rounded;
}
