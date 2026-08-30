import { toCenterGrade, toLomloeNumericGrade } from './grade-scale';

describe('grade scale projections', () => {
  it.each([null, undefined, '', 'no-numérica'])(
    'no convierte ausencia de nota (%p) en un cero real',
    (value) => {
      expect(toCenterGrade(value)).toBeNull();
      expect(toLomloeNumericGrade(value)).toBeNull();
    },
  );

  it('deriva 75/100 y 7.5/10 sin mutar el valor de origen', () => {
    const original = 75;
    expect(toCenterGrade(original)).toBe(75);
    expect(toLomloeNumericGrade(original)).toBe(7.5);
    expect(original).toBe(75);
  });

  it('acota proyecciones fuera de rango', () => {
    expect(toCenterGrade(120)).toBe(100);
    expect(toLomloeNumericGrade(-5)).toBe(0);
  });
});
