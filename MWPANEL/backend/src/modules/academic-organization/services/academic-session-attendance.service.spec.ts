import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AcademicSessionAttendanceService } from './academic-session-attendance.service';
import { SessionAttendanceStatus } from '../dto/academic-session-attendance.dto';

const ADMIN = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', role: 'admin' };
const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const GROUP_ID = '22222222-2222-4222-8222-222222222222';
const YEAR_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_A = '44444444-4444-4444-8444-444444444444';
const STUDENT_B = '55555555-5555-4555-8555-555555555555';

function context() {
  return {
    sessionId: SESSION_ID,
    subjectAssignmentId: GROUP_ID,
    academicYearId: YEAR_ID,
    primaryTeacherId: '66666666-6666-4666-8666-666666666666',
    organizationStatus: 'active',
    groupVersion: 1,
    sessionVersion: 1,
    groupValidFrom: '2026-09-01',
    groupValidTo: '2027-06-30',
    sessionStatus: 'active',
    isActive: true,
    yearArchived: false,
    yearCurrent: true,
    groupName: 'Grupo de prueba',
    subjectName: 'Materia',
    classroomId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    classroomName: 'Aula',
    startTime: '09:00:00',
    endTime: '10:00:00',
  };
}

function buildService(
  options: {
    existing?: any[];
    roster?: any[];
    context?: any;
    snapshots?: any[];
  } = {}
) {
  let inserted = 0;
  const query = jest.fn(async (sql: string, params?: any[]) => {
    if (sql.includes('FROM schedule_sessions ss')) {
      return [{ ...context(), ...options.context }];
    }
    if (
      sql.includes('SELECT DISTINCT') &&
      sql.includes('"occurrenceStartTime" AS "startTime"')
    ) {
      return options.snapshots || [];
    }
    if (sql.includes('FROM subject_group_memberships membership')) {
      return (
        options.roster || [
          { studentId: STUDENT_A, firstName: 'A', lastName: 'Alumno' },
          { studentId: STUDENT_B, firstName: 'B', lastName: 'Alumno' },
        ]
      );
    }
    if (
      sql.includes('FROM attendance_session_records') &&
      sql.includes('FOR UPDATE')
    ) {
      return options.existing || [];
    }
    if (sql.includes('UPDATE attendance_session_records')) {
      const previous = options.existing?.[0];
      return previous
        ? [
            {
              ...previous,
              status: params?.[2],
              justification: params?.[3],
              arrivalTime: params?.[4],
              departureTime: params?.[5],
              version: Number(previous.version) + 1,
              markedAt: new Date(),
            },
          ]
        : [];
    }
    if (sql.includes('INSERT INTO attendance_session_records')) {
      inserted += 1;
      return [
        {
          id: `77777777-7777-4777-8777-77777777777${inserted}`,
          studentId: inserted === 1 ? STUDENT_A : STUDENT_B,
          status: SessionAttendanceStatus.PRESENT,
          justification: null,
          arrivalTime: null,
          departureTime: null,
          occurrenceStartTime: '09:00:00',
          occurrenceEndTime: '10:00:00',
          occurrenceClassroomId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
          occurrenceTimezone: 'Europe/Madrid',
          responsibleTeacherIds: ['66666666-6666-4666-8666-666666666666'],
          markedByUserId: ADMIN.id,
          responsibleTeacherId: '66666666-6666-4666-8666-666666666666',
          version: 1,
          markedAt: new Date(),
        },
      ];
    }
    if (sql.includes('SELECT DISTINCT recipient_id')) return [{ id: ADMIN.id }];
    return [];
  });
  const manager = { query } as any;
  const dataSource = {
    manager,
    transaction: jest.fn(async (work: any) => work(manager)),
  } as any;
  const commands = {
    beginIdempotent: jest.fn().mockResolvedValue({ id: 'idem' }),
    lockResources: jest.fn().mockResolvedValue(undefined),
    newCorrelationId: jest
      .fn()
      .mockReturnValue('88888888-8888-4888-8888-888888888888'),
    appendAudit: jest.fn().mockResolvedValue('audit'),
    enqueue: jest.fn().mockResolvedValue('outbox'),
    completeIdempotent: jest.fn().mockResolvedValue(undefined),
  } as any;
  const schedules = {
    resolveSessionOccurrence: jest.fn().mockResolvedValue({
      pattern: { timezone: 'Europe/Madrid' },
      occurrence: {
        date: '2026-09-01',
        startTime: '09:00:00',
        endTime: '10:00:00',
        classroomId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        teacherIds: ['66666666-6666-4666-8666-666666666666'],
        studentIds: [STUDENT_A, STUDENT_B],
      },
    }),
  } as any;
  return {
    service: new AcademicSessionAttendanceService(
      dataSource,
      commands,
      schedules
    ),
    dataSource,
    commands,
    schedules,
    query,
  };
}

describe('AcademicSessionAttendanceService', () => {
  it('rechaza alumnado duplicado antes de abrir una transacción', async () => {
    const { service, dataSource } = buildService();
    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario de asistencia',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
            { studentId: STUDENT_A, status: SessionAttendanceStatus.ABSENT },
          ],
        },
        'idempotency-duplicate'
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('guarda el lote completo en una sola transacción, con auditoría por alumno y un outbox', async () => {
    const { service, dataSource, commands, query } = buildService();
    const result = await service.save(
      ADMIN,
      SESSION_ID,
      {
        occurrenceDate: '2026-09-01',
        expectedSessionVersion: 1,
        expectedGroupVersion: 1,
        reason: 'Registro ordinario de la sesión lectiva',
        records: [
          { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          { studentId: STUDENT_B, status: SessionAttendanceStatus.PRESENT },
        ],
      },
      'idempotency-session-attendance'
    );

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(result.records).toHaveLength(2);
    expect(commands.appendAudit).toHaveBeenCalledTimes(2);
    expect(commands.enqueue).toHaveBeenCalledTimes(1);
    expect(commands.completeIdempotent).toHaveBeenCalledTimes(1);
    expect(
      query.mock.calls.filter(([sql]) =>
        sql.includes('INSERT INTO attendance_session_records')
      )
    ).toHaveLength(2);
  });

  it('mantiene editable el último día del grupo cuando PostgreSQL devuelve DATE como Date', async () => {
    const { service } = buildService({
      context: {
        groupValidFrom: new Date('2026-06-30T22:00:00.000Z'),
        groupValidTo: new Date('2026-08-31T22:00:00.000Z'),
      },
    });

    const result = await service.getRoster(ADMIN, SESSION_ID, '2026-09-01');

    expect(result.canEdit).toBe(true);
    expect(result.session.occurrenceDate).toBe('2026-09-01');
  });

  it('no sobrescribe un registro existente sin la versión que vio el usuario', async () => {
    const previous = {
      id: '99999999-9999-4999-8999-999999999999',
      studentId: STUDENT_A,
      status: SessionAttendanceStatus.ABSENT,
      justification: null,
      arrivalTime: null,
      departureTime: null,
      version: 2,
    };
    const { service, commands } = buildService({ existing: [previous] });
    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Corrección revisada de la asistencia',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idempotency-stale-attendance'
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(commands.appendAudit).not.toHaveBeenCalled();
    expect(commands.completeIdempotent).not.toHaveBeenCalled();
  });

  it('rechaza una pantalla obsoleta si cambió la sesión o el grupo', async () => {
    const { service, schedules, query, commands } = buildService({
      context: { sessionVersion: 3, groupVersion: 4 },
    });
    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 2,
          expectedGroupVersion: 4,
          reason: 'Registro ordinario de asistencia',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idempotency-stale-session'
      )
    ).rejects.toThrow(/horario o el grupo cambiaron/i);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO attendance_session_records')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('valida horas y justificaciones contra la ocurrencia efectiva', async () => {
    const { service, commands } = buildService();
    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario de asistencia',
          records: [
            {
              studentId: STUDENT_A,
              status: SessionAttendanceStatus.LATE,
              arrivalTime: '08:55',
            },
          ],
        },
        'idempotency-invalid-time'
      )
    ).rejects.toThrow(/hora de llegada/i);
    expect(commands.appendAudit).not.toHaveBeenCalled();

    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario de asistencia',
          records: [
            {
              studentId: STUDENT_A,
              status: SessionAttendanceStatus.LATE,
              arrivalTime: '10:00',
            },
          ],
        },
        'idempotency-arrival-at-end'
      )
    ).rejects.toThrow(/hora de llegada/i);

    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario de asistencia',
          records: [
            {
              studentId: STUDENT_A,
              status: SessionAttendanceStatus.JUSTIFIED_ABSENCE,
            },
          ],
        },
        'idempotency-missing-justification'
      )
    ).rejects.toThrow(/justificación/i);
  });

  it('reproduce una operación idempotente sin volver a bloquear ni escribir', async () => {
    const { service, commands, query } = buildService();
    const replay = {
      sessionId: SESSION_ID,
      records: [{ id: 'record-existing' }],
    };
    commands.beginIdempotent.mockResolvedValue({ id: 'idem', replay });

    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario de asistencia',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idempotency-replay'
      )
    ).resolves.toEqual(replay);

    expect(commands.lockResources).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('attendance_session_records')
      )
    ).toBe(false);
  });

  it('avisa también al corregir una ausencia previa a presente', async () => {
    const previous = {
      id: '99999999-9999-4999-8999-999999999999',
      studentId: STUDENT_A,
      status: SessionAttendanceStatus.ABSENT,
      justification: null,
      arrivalTime: null,
      departureTime: null,
      version: 2,
    };
    const { service, query } = buildService({ existing: [previous] });

    await service.save(
      ADMIN,
      SESSION_ID,
      {
        occurrenceDate: '2026-09-01',
        expectedSessionVersion: 1,
        expectedGroupVersion: 1,
        reason: 'Corrección confirmada de la asistencia',
        records: [
          {
            studentId: STUDENT_A,
            status: SessionAttendanceStatus.PRESENT,
            expectedVersion: 2,
          },
        ],
      },
      'idempotency-corrected-present'
    );

    const recipientCall = query.mock.calls.find(([sql]) =>
      sql.includes('SELECT DISTINCT recipient_id')
    );
    expect(recipientCall?.[1]?.[3]).toEqual([STUDENT_A]);
    const correctionSql = query.mock.calls
      .map(([sql]) => sql)
      .find(sql => sql.includes('UPDATE attendance_session_records'));
    expect(correctionSql).not.toContain('"responsibleTeacherId" =');
  });

  it('lee el snapshot histórico aunque el horario actual ya no reconstruya la ocurrencia', async () => {
    const snapshot = {
      startTime: '09:00:00',
      endTime: '10:00:00',
      classroomId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      classroomName: 'Aula histórica',
      timezone: 'Europe/Madrid',
      teacherIds: ['66666666-6666-4666-8666-666666666666'],
    };
    const { service, schedules, query } = buildService({
      snapshots: [snapshot],
      roster: [
        { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
      ],
      context: {
        sessionStatus: 'archived',
        isActive: false,
        classroomId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
        classroomName: 'Aula actual',
      },
    });

    const result = await service.getRoster(ADMIN, SESSION_ID, '2026-09-01');

    expect(result.session).toEqual(
      expect.objectContaining({
        startTime: '09:00:00',
        endTime: '10:00:00',
        classroomId: snapshot.classroomId,
        classroomName: 'Aula histórica',
        responsibleTeacherIds: snapshot.teacherIds,
      })
    );
    expect(result.canEdit).toBe(false);
    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    const rosterSql = query.mock.calls
      .map(([sql]) => sql)
      .find(sql => sql.includes('FROM subject_group_memberships membership'));
    expect(rosterSql).not.toContain(
      'JOIN users student_user ON student_user.id = student."userId" AND'
    );
  });

  it('no expone metadatos de sesión a un alumno que no pertenecía al grupo', async () => {
    const { service, query } = buildService({ roster: [] });
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM schedule_sessions ss')) return [context()];
      if (sql.includes('SELECT id FROM students')) return [{ id: STUDENT_A }];
      if (sql.includes('FROM subject_group_memberships membership')) return [];
      return [];
    });
    await expect(
      service.getRoster(
        { id: 'student-user', role: 'student' },
        SESSION_ID,
        '2026-09-01'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
