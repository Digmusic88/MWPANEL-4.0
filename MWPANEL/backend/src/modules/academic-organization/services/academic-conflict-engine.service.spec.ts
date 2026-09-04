import {
  AcademicRecurrenceType,
  ConflictResourceType,
} from '../academic-organization.types';
import {
  AcademicConflictEngineService,
  EffectiveSchedulePattern,
} from './academic-conflict-engine.service';

describe('AcademicConflictEngineService', () => {
  const engine = new AcademicConflictEngineService();
  const pattern = (
    overrides: Partial<EffectiveSchedulePattern> = {}
  ): EffectiveSchedulePattern => ({
    sessionId: 'session-candidate',
    subjectAssignmentId: 'group-candidate',
    academicYearId: 'year-1',
    dayOfWeek: 1,
    startDate: '2026-09-07',
    endDate: '2026-09-28',
    startTime: '10:00:00',
    endTime: '11:00:00',
    recurrenceType: AcademicRecurrenceType.WEEKLY,
    recurrenceAnchorDate: null,
    occurrenceDate: null,
    weekParity: null,
    classroomId: 'classroom-candidate',
    teacherIds: ['teacher-1'],
    studentIds: [],
    ...overrides,
  });

  it('detecta solapamientos parciales y permite sesiones consecutivas', () => {
    const partial = pattern({
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-existing',
      startTime: '10:30:00',
      endTime: '11:30:00',
      classroomId: 'classroom-existing',
    });
    const partialConflicts = engine.detectConflicts(pattern(), [partial]);
    expect(partialConflicts).toHaveLength(4);
    expect(partialConflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: ConflictResourceType.TEACHER,
          resourceId: 'teacher-1',
          blocking: true,
        }),
      ])
    );

    const consecutive = {
      ...partial,
      startTime: '11:00:00',
      endTime: '12:00:00',
    };
    expect(engine.detectConflicts(pattern(), [consecutive])).toHaveLength(0);
  });

  it('interpreta el ancla como una semana A común y separa A de B', () => {
    const candidate = pattern({
      recurrenceType: AcademicRecurrenceType.ALTERNATING,
      recurrenceAnchorDate: '2026-09-07',
      weekParity: 'A',
    });
    const weekB = pattern({
      sessionId: 'session-b',
      subjectAssignmentId: 'group-b',
      recurrenceType: AcademicRecurrenceType.ALTERNATING,
      recurrenceAnchorDate: '2026-09-07',
      weekParity: 'B',
      classroomId: 'classroom-b',
    });
    expect(engine.detectConflicts(candidate, [weekB])).toHaveLength(0);
    expect(
      engine.detectConflicts(candidate, [{ ...weekB, weekParity: 'A' }])
    ).not.toHaveLength(0);
  });

  it('respeta cancelaciones y ventanas efectivas de recursos', () => {
    const candidate = pattern({
      endDate: '2026-09-07',
      cancelledDates: ['2026-09-07'],
    });
    const existing = pattern({
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-existing',
      endDate: '2026-09-07',
      classroomId: 'classroom-existing',
    });
    expect(engine.detectConflicts(candidate, [existing])).toHaveLength(0);

    const notYetAssigned = pattern({
      endDate: '2026-09-07',
      teacherIds: [],
      teacherWindows: [
        { id: 'teacher-1', effectiveFrom: '2026-09-08', effectiveTo: null },
      ],
    });
    expect(engine.detectConflicts(notYetAssigned, [existing])).toHaveLength(0);
  });

  it('cancela por completo las ocurrencias de festivos/no lectivos aunque exista un override', () => {
    const candidate = pattern({
      endDate: '2026-09-07',
      nonTeachingDates: ['2026-09-07'],
      occurrenceOverrides: [
        {
          date: '2026-09-07',
          startTime: '10:15:00',
          endTime: '11:15:00',
        },
      ],
    });
    const existing = pattern({
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-existing',
      endDate: '2026-09-07',
      startTime: '10:30:00',
      endTime: '11:30:00',
      classroomId: 'classroom-existing',
    });

    expect(engine.detectConflicts(candidate, [existing])).toHaveLength(0);

    const explicitAdministrativeOccurrence = {
      ...candidate,
      occurrenceOverrides: [
        {
          date: '2026-09-07',
          startTime: '10:15:00',
          endTime: '11:15:00',
          createsOccurrence: true,
          allowOnNonTeachingDay: true,
        },
      ],
    };
    expect(
      engine.detectConflicts(explicitAdministrativeOccurrence, [existing])
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: ConflictResourceType.TEACHER,
          overlapDate: '2026-09-07',
        }),
      ])
    );
  });

  it('expone al registro de asistencia exactamente la misma ocurrencia efectiva', () => {
    const cancelled = pattern({
      endDate: '2026-09-07',
      cancelledDates: ['2026-09-07'],
    });
    expect(engine.resolveOccurrencesOn(cancelled, '2026-09-07')).toEqual([]);

    const rescheduled = pattern({
      endDate: '2026-09-07',
      cancelledDates: ['2026-09-07'],
      occurrenceOverrides: [
        {
          date: '2026-09-08',
          startTime: '12:00:00',
          endTime: '13:00:00',
          createsOccurrence: true,
        },
      ],
    });
    expect(engine.resolveOccurrencesOn(rescheduled, '2026-09-08')).toEqual([
      expect.objectContaining({
        date: '2026-09-08',
        startTime: '12:00:00',
        endTime: '13:00:00',
      }),
    ]);
  });

  it('no convierte un cambio parcial de aula o docente en una clase inexistente', () => {
    const monday = pattern({
      endDate: '2026-09-14',
      occurrenceOverrides: [
        {
          date: '2026-09-08',
          classroomId: 'room-override',
        },
      ],
    });

    expect(engine.resolveOccurrencesOn(monday, '2026-09-08')).toEqual([]);
  });

  it('conserva ocurrencias añadidas distintas y hace visible una fecha ambigua', () => {
    const ambiguous = pattern({
      endDate: '2026-09-14',
      occurrenceOverrides: [
        {
          date: '2026-09-08',
          startTime: '09:00:00',
          endTime: '10:00:00',
          createsOccurrence: true,
        },
        {
          date: '2026-09-08',
          startTime: '12:00:00',
          endTime: '13:00:00',
          createsOccurrence: true,
        },
      ],
    });

    expect(engine.resolveOccurrencesOn(ambiguous, '2026-09-08')).toEqual([
      expect.objectContaining({ startTime: '09:00:00', endTime: '10:00:00' }),
      expect.objectContaining({ startTime: '12:00:00', endTime: '13:00:00' }),
    ]);
  });

  it('rechaza fechas de calendario normalizadas silenciosamente por JavaScript', () => {
    expect(() => engine.resolveOccurrencesOn(pattern(), '2026-02-30')).toThrow(
      /fecha inválida/i
    );
  });

  it('mantiene visible el conflicto pero deja de bloquearlo con una excepción exacta', () => {
    const existing = pattern({
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-existing',
      endDate: '2026-09-07',
      classroomId: 'classroom-existing',
    });
    const conflicts = engine.detectConflicts(
      pattern({ endDate: '2026-09-07' }),
      [existing],
      [
        {
          id: 'exception-1',
          resourceType: ConflictResourceType.TEACHER,
          resourceId: 'teacher-1',
          subjectAssignmentId: 'group-candidate',
          conflictingSubjectAssignmentId: 'group-existing',
          validFrom: '2026-09-07',
          validTo: '2026-09-07',
        },
      ]
    );
    expect(conflicts).toEqual([
      expect.objectContaining({
        authorized: true,
        blocking: false,
        exceptionId: 'exception-1',
      }),
    ]);
  });

  it('admite recurrencia semanal sin ancla, pero exige ancla y paridad en alternas', () => {
    expect(() => engine.validatePattern(pattern())).not.toThrow();
    expect(() =>
      engine.validatePattern(
        pattern({
          recurrenceType: AcademicRecurrenceType.ALTERNATING,
          recurrenceAnchorDate: null,
          weekParity: 'A',
        })
      )
    ).toThrow(/anclaje/i);
  });
});
