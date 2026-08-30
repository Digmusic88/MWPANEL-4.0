import { describe, expect, it } from 'vitest';
import { calculateRubricGrade } from '../rubricGrade';

describe('calculateRubricGrade', () => {
  it.each([
    { levels: [0, 2, 4], selected: 4 },
    { levels: [0, 5, 10], selected: 10 },
  ])('normaliza $levels a centro 100 y LOMLOE 10', ({ levels, selected }) => {
    const result = calculateRubricGrade({
      criteria: [{ id: 'c1', weight: 25 }, { id: 'c2', weight: 75 }],
      levels: levels.map(scoreValue => ({ id: `l-${scoreValue}`, scoreValue })),
    }, { c1: `l-${selected}`, c2: `l-${selected}` });

    expect(result).toEqual({ centerGrade: 100, lomloeGrade: 10, completedCriteria: 2 });
  });

  it('conserva una selección de nivel cero como calificación completada', () => {
    expect(calculateRubricGrade({
      criteria: [{ id: 'c1', weight: 1 }],
      levels: [{ id: 'zero', scoreValue: 0 }, { id: 'max', scoreValue: 4 }],
    }, { c1: 'zero' })).toEqual({ centerGrade: 0, lomloeGrade: 0, completedCriteria: 1 });
  });
});
