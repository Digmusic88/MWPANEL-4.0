import { scheduleSessionOccursOnDate } from './schedule-occurrence.util';

const baseSession = {
  startDate: '2026-09-01',
  endDate: '2027-06-30',
  dayOfWeek: 3, // miércoles
  recurrenceType: 'weekly' as const,
  weekParity: null as 'A' | 'B' | null,
  recurrenceAnchorDate: null as string | null,
  occurrenceDate: null as string | null,
};

describe('scheduleSessionOccursOnDate', () => {
  it('ocurre en semanal cuando el día de la semana coincide', () => {
    // 2026-09-02 es miércoles
    expect(scheduleSessionOccursOnDate(baseSession, '2026-09-02')).toBe(true);
  });

  it('no ocurre en semanal si el día de la semana no coincide', () => {
    // 2026-09-03 es jueves
    expect(scheduleSessionOccursOnDate(baseSession, '2026-09-03')).toBe(false);
  });

  it('no ocurre fuera del rango startDate/endDate', () => {
    expect(scheduleSessionOccursOnDate(baseSession, '2026-08-31')).toBe(false);
    expect(scheduleSessionOccursOnDate(baseSession, '2027-07-01')).toBe(false);
  });

  it('one_off solo ocurre en occurrenceDate', () => {
    const oneOff = {
      ...baseSession,
      recurrenceType: 'one_off' as const,
      occurrenceDate: '2026-09-02',
    };
    expect(scheduleSessionOccursOnDate(oneOff, '2026-09-02')).toBe(true);
    expect(scheduleSessionOccursOnDate(oneOff, '2026-09-09')).toBe(false);
  });

  it('alternating respeta la paridad de semanas desde el ancla', () => {
    const alternating = {
      ...baseSession,
      recurrenceType: 'alternating' as const,
      recurrenceAnchorDate: '2026-09-02', // semana 0 = parity A
      weekParity: 'A' as const,
    };
    expect(scheduleSessionOccursOnDate(alternating, '2026-09-02')).toBe(true); // semana 0
    expect(scheduleSessionOccursOnDate(alternating, '2026-09-09')).toBe(false); // semana 1 (B)
    expect(scheduleSessionOccursOnDate(alternating, '2026-09-16')).toBe(true); // semana 2 (A)
  });
});
