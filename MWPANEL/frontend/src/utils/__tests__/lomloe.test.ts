import { describe, expect, it } from 'vitest';
import { lomloeNumericGrade, normalizeOriginalGrade } from '../lomloe';

describe('normalización proporcional de calificaciones', () => {
  it('conserva 15/20 y calcula centro 75 y LOMLOE 7,5', () => {
    expect(normalizeOriginalGrade(15, 20)).toEqual({
      originalValue: 15,
      originalMax: 20,
      centerGrade: 75,
      lomloeGrade: 7.5,
    });
  });

  it('conserva el cero en ambas proyecciones', () => {
    expect(normalizeOriginalGrade(0, 20)).toMatchObject({ centerGrade: 0, lomloeGrade: 0 });
    expect(lomloeNumericGrade(0)).toBe(0);
  });

  it('rechaza valores fuera de la escala declarada', () => {
    expect(() => normalizeOriginalGrade(21, 20)).toThrow(RangeError);
    expect(() => normalizeOriginalGrade(1, 0)).toThrow(RangeError);
  });
});
