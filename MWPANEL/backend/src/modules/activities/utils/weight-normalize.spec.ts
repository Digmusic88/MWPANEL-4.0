import { normalizeWeightsExact } from './weight-normalize';

describe('normalizeWeightsExact', () => {
  const sum = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) * 10000) / 10000;
  it('suma exactamente 1', () => {
    expect(sum(normalizeWeightsExact([1, 1, 1]))).toBe(1);
    expect(sum(normalizeWeightsExact([2, 3, 5]))).toBe(1);
    expect(sum(normalizeWeightsExact([0.1, 0.2, 0.3, 0.4]))).toBe(1);
  });
  it('todos 0 -> uniforme que suma 1', () => {
    const r = normalizeWeightsExact([0, 0, 0, 0]);
    expect(sum(r)).toBe(1);
    expect(r[0]).toBe(0.25);
  });
  it('un elemento -> [1]', () => { expect(normalizeWeightsExact([5])).toEqual([1]); });
  it('ignora negativos/NaN', () => { expect(sum(normalizeWeightsExact([1, -3, NaN, 1]))).toBe(1); });
  it('vacío -> []', () => { expect(normalizeWeightsExact([])).toEqual([]); });
});
