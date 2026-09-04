import { academicDateOnly } from './academic-date.util';

describe('academicDateOnly', () => {
  const originalTimezone = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Europe/Madrid';
  });

  afterAll(() => {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  });

  it('preserva la fecha civil local durante el horario de verano', () => {
    const databaseDate = new Date(2026, 6, 1);

    expect(databaseDate.toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(academicDateOnly(databaseDate)).toBe('2026-07-01');
  });

  it('preserva la fecha civil local al final del curso académico', () => {
    const databaseDate = new Date(2027, 5, 30);

    expect(databaseDate.toISOString()).toBe('2027-06-29T22:00:00.000Z');
    expect(academicDateOnly(databaseDate)).toBe('2027-06-30');
  });

  it('mantiene sin cambios una fecha DATE ya serializada', () => {
    expect(academicDateOnly('2026-07-01')).toBe('2026-07-01');
  });

  it('preserva la fecha civil local durante el horario de invierno', () => {
    const databaseDate = new Date(2027, 0, 15);

    expect(databaseDate.toISOString()).toBe('2027-01-14T23:00:00.000Z');
    expect(academicDateOnly(databaseDate)).toBe('2027-01-15');
  });

  it.each([
    [new Date(2026, 2, 29), '2026-03-29'],
    [new Date(2026, 9, 25), '2026-10-25'],
  ])('preserva el día civil en un cambio DST: %s', (databaseDate, expected) => {
    expect(academicDateOnly(databaseDate)).toBe(expected);
  });

  it('convierte timestamps ISO usando explícitamente Europe/Madrid', () => {
    expect(academicDateOnly('2026-06-30T22:00:00.000Z')).toBe('2026-07-01');
    expect(academicDateOnly('2027-01-14T23:00:00+00:00')).toBe('2027-01-15');
  });

  it.each([
    null,
    undefined,
    new Date('invalid'),
    '2026-02-30',
    '2026-02-30T00:00:00Z',
    '2026-07-01T00:00:00',
    '01/07/2026',
  ])('rechaza fechas nulas, imposibles o ambiguas: %p', value => {
    expect(() => academicDateOnly(value)).toThrow(RangeError);
  });
});
