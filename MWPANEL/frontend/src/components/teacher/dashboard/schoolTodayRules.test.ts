import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { chooseTodaySchoolEvent } from './schoolTodayRules';

describe('chooseTodaySchoolEvent', () => {
  it('oculta días vacíos y elige un único evento por prioridad', () => {
    const now = dayjs('2026-09-04T10:00:00');
    expect(chooseTodaySchoolEvent([], now)).toBeNull();
    const selected = chooseTodaySchoolEvent([
      { id: '1', title: 'Actividad', startDate: '2026-09-04T09:00:00', type: 'activity' },
      { id: '2', title: 'Salida al museo', startDate: '2026-09-04T11:00:00', type: 'excursion' },
      { id: '3', title: 'Reunión', startDate: '2026-09-05T09:00:00', type: 'meeting' },
    ], now);
    expect(selected?.id).toBe('2');
  });
});
