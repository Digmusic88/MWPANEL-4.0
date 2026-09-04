import { describe, expect, it } from 'vitest';
import { calculateDailyLoad } from './dailyLoadRules';

describe('calculateDailyLoad', () => {
  it('clasifica días tranquilos, medios e intensos con reglas estables', () => {
    expect(calculateDailyLoad({ classesToday: 2, gradingPending: 0, staffTasksPending: 1 }).level).toBe('calm');
    expect(calculateDailyLoad({ classesToday: 4, gradingPending: 1, staffTasksPending: 1 }).level).toBe('medium');
    expect(calculateDailyLoad({ classesToday: 5, gradingPending: 3, staffTasksPending: 2 }).level).toBe('intense');
  });
});
