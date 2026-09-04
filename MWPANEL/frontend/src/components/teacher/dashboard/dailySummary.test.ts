import { describe, expect, it } from 'vitest';
import { buildTeacherDailySummary } from './dailySummary';

describe('buildTeacherDailySummary', () => {
  it('mantiene el orden de los datos y añade la próxima actividad', () => {
    expect(buildTeacherDailySummary({ classesToday: 5, attendancePending: 2, gradingPending: 4, nextActivity: { subjectName: 'Lengua', startTime: '11:30' } }))
      .toBe('Hoy impartes 5 clases, tienes 2 asistencias pendientes y 4 pruebas por corregir. Próxima actividad: Lengua, a las 11:30.');
  });

  it('resume el estado cuando no existe nada pendiente', () => {
    expect(buildTeacherDailySummary({ classesToday: 3, attendancePending: 0, gradingPending: 0 }))
      .toBe('Hoy tienes 3 clases y todo al día.');
  });
});
