import { describe, expect, it } from 'vitest';
import {
  buildSessionAttendancePayload,
  SessionAttendanceResponse,
} from '../AcademicSessionAttendancePanel';

const session: SessionAttendanceResponse['session'] = {
  id: 'session-1',
  groupVersion: 7,
  sessionVersion: 11,
  groupName: 'Grupo A',
  subjectName: 'Matemáticas',
  classroomName: 'Aula 2',
  occurrenceDate: '2026-09-01',
  startTime: '09:00:00',
  endTime: '10:00:00',
};

describe('buildSessionAttendancePayload', () => {
  it('envía las versiones del horario y del grupo leídas con el roster', () => {
    const payload = buildSessionAttendancePayload(
      '2026-09-01',
      '  Registro ordinario de la sesión  ',
      session,
      [{
        id: 'attendance-1',
        studentId: 'student-1',
        status: 'late',
        arrivalTime: '09:07',
        departureTime: '09:40',
        version: 3,
      }],
    );

    expect(payload).toMatchObject({
      occurrenceDate: '2026-09-01',
      expectedSessionVersion: 11,
      expectedGroupVersion: 7,
      reason: 'Registro ordinario de la sesión',
      records: [{
        studentId: 'student-1',
        status: 'late',
        arrivalTime: '09:07',
        departureTime: undefined,
        expectedVersion: 3,
      }],
    });
  });

  it('no inventa una versión de registro al crear una asistencia nueva', () => {
    const payload = buildSessionAttendancePayload(
      '2026-09-01',
      'Registro inicial del docente',
      session,
      [{ studentId: 'student-2', status: 'present' }],
    );

    expect(payload.records[0].expectedVersion).toBeUndefined();
    expect(payload.records[0].status).toBe('present');
  });
});
