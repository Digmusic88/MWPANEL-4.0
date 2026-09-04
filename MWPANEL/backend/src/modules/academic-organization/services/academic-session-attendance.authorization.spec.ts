import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { SessionAttendanceStatus } from '../dto/academic-session-attendance.dto';
import { AcademicSessionAttendanceService } from './academic-session-attendance.service';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const GROUP_ID = '22222222-2222-4222-8222-222222222222';
const YEAR_ID = '33333333-3333-4333-8333-333333333333';
const TEACHER_USER_ID = '44444444-4444-4444-8444-444444444444';
const PRIMARY_TEACHER_ID = '55555555-5555-4555-8555-555555555555';
const STUDENT_USER_ID = '66666666-6666-4666-8666-666666666666';
const FAMILY_USER_ID = '77777777-7777-4777-8777-777777777777';
const STUDENT_A = '88888888-8888-4888-8888-888888888888';
const STUDENT_B = '99999999-9999-4999-8999-999999999999';
const ATTENDANCE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const ADMIN = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  role: UserRole.ADMIN,
};
const TEACHER = { id: TEACHER_USER_ID, role: UserRole.TEACHER };
const STUDENT = { id: STUDENT_USER_ID, role: UserRole.STUDENT };
const FAMILY = { id: FAMILY_USER_ID, role: UserRole.FAMILY };

function context(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: SESSION_ID,
    subjectAssignmentId: GROUP_ID,
    academicYearId: YEAR_ID,
    primaryTeacherId: PRIMARY_TEACHER_ID,
    organizationStatus: 'active',
    groupVersion: 1,
    sessionVersion: 1,
    groupValidFrom: '2026-09-01',
    groupValidTo: '2027-06-30',
    sessionStatus: 'active',
    isActive: true,
    yearArchived: false,
    yearCurrent: true,
    groupName: 'Grupo seguro',
    subjectName: 'Materia',
    classroomId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    classroomName: 'Aula',
    startTime: '09:00:00',
    endTime: '10:00:00',
    ...overrides,
  };
}

interface HarnessOptions {
  context?: Record<string, unknown>;
  contextMissing?: boolean;
  teacherAuthorized?: boolean;
  actorStudentId?: string | null;
  familyLinked?: boolean;
  roster?: any[];
  linkedGroupCount?: number;
  tutoredGroupCount?: number;
}

function harness(options: HarnessOptions = {}) {
  let inserted = 0;
  const defaultRoster = [
    { studentId: STUDENT_A, firstName: 'Ana', lastName: 'Alumno' },
    { studentId: STUDENT_B, firstName: 'Bruno', lastName: 'Alumno' },
  ];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM schedule_sessions ss')) {
      return options.contextMissing ? [] : [context(options.context)];
    }
    if (
      sql.includes('FROM teachers t') &&
      sql.includes('effective_exception')
    ) {
      return options.teacherAuthorized === false
        ? []
        : [{ id: PRIMARY_TEACHER_ID }];
    }
    if (sql.includes('WITH linked_groups AS')) {
      return [
        {
          linkedGroupCount: options.linkedGroupCount ?? 1,
          tutoredGroupCount: options.tutoredGroupCount ?? 1,
        },
      ];
    }
    if (sql.includes('SELECT id FROM teachers WHERE'))
      return [{ id: PRIMARY_TEACHER_ID }];
    if (sql.includes('SELECT id FROM students WHERE')) {
      const id =
        options.actorStudentId === undefined
          ? STUDENT_A
          : options.actorStudentId;
      return id ? [{ id }] : [];
    }
    if (
      sql.includes('FROM family_students fs') &&
      sql.includes('JOIN families f')
    ) {
      return options.familyLinked === false ? [] : [{ linked: 1 }];
    }
    if (sql.includes('"occurrenceStartTime" AS "startTime"')) return [];
    if (sql.includes('FROM subject_group_memberships membership')) {
      const available =
        options.roster === undefined ? defaultRoster : options.roster;
      const filter = params[4] as string[] | undefined;
      return filter
        ? available.filter(row => filter.includes(row.studentId))
        : available;
    }
    if (
      sql.includes('FROM attendance_session_records') &&
      sql.includes('FOR UPDATE')
    )
      return [];
    if (sql.includes('INSERT INTO attendance_session_records')) {
      inserted += 1;
      return [
        {
          id: ATTENDANCE_ID,
          studentId: (params[0] as string) || STUDENT_A,
          status: params[10] || SessionAttendanceStatus.PRESENT,
          justification: null,
          arrivalTime: null,
          departureTime: null,
          occurrenceStartTime: '09:00:00',
          occurrenceEndTime: '10:00:00',
          occurrenceClassroomId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          occurrenceTimezone: 'Europe/Madrid',
          responsibleTeacherIds: [PRIMARY_TEACHER_ID],
          markedByUserId: ADMIN.id,
          responsibleTeacherId: PRIMARY_TEACHER_ID,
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
      .mockReturnValue('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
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
        classroomId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        teacherIds: [PRIMARY_TEACHER_ID],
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

describe('AcademicSessionAttendanceService authorization/IDOR', () => {
  it('aplica docentes canónicos con vigencia, fallback legacy exclusivo y sustitución efectiva', async () => {
    const { service, query } = harness();

    await service.getRoster(TEACHER, SESSION_ID, '2026-09-01');

    const accessCall = query.mock.calls.find(([sql]) =>
      sql.includes('effective_exception')
    );
    expect(accessCall).toBeDefined();
    const [sql, params] = accessCall!;
    expect(sql).toContain('effective_exception."replacementTeacherId" = t.id');
    expect(sql).toContain(
      'replacement_exception."replacementTeacherId" IS NOT NULL'
    );
    expect(sql).toContain('FROM subject_group_teachers canonical_teacher');
    expect(sql).toContain('canonical_teacher."subjectAssignmentId" = $3');
    expect(params).toEqual([
      TEACHER_USER_ID,
      PRIMARY_TEACHER_ID,
      GROUP_ID,
      '2026-09-01',
      SESSION_ID,
    ]);
  });

  it('deniega una sesión manipulada a un profesor ajeno antes de resolver su calendario o roster', async () => {
    const { service, schedules, query } = harness({ teacherAuthorized: false });

    await expect(
      service.getRoster(TEACHER, SESSION_ID, '2026-09-01')
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('FROM subject_group_memberships membership')
      )
    ).toBe(false);
  });

  it.each([TEACHER, STUDENT, FAMILY])(
    'normaliza una sesión inexistente a 403 para el perfil acotado %s',
    async actor => {
      const { service, schedules } = harness({ contextMissing: true });
      await expect(
        service.getRoster(
          actor,
          SESSION_ID,
          '2026-09-01',
          actor.role === UserRole.FAMILY ? STUDENT_A : undefined
        )
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    }
  );

  it('mantiene el 404 administrativo para diagnosticar una sesión inexistente', async () => {
    const { service } = harness({ contextMissing: true });
    await expect(
      service.getRoster(ADMIN, SESSION_ID, '2026-09-01')
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('tampoco revela existencia al profesor por la API de escritura', async () => {
    const { service, commands } = harness({ contextMissing: true });
    await expect(
      service.save(
        TEACHER,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro sobre sesión manipulada',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idem-missing-session'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('impide que un alumno sustituya su studentId por el de otro alumno', async () => {
    const { service, schedules, query } = harness();

    await expect(
      service.getRoster(STUDENT, SESSION_ID, '2026-09-01', STUDENT_B)
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('FROM subject_group_memberships membership')
      )
    ).toBe(false);
  });

  it('no revela el calendario de una sesión a un alumno sin pertenencia efectiva', async () => {
    const { service, schedules } = harness({ roster: [] });

    await expect(
      service.getRoster(STUDENT, SESSION_ID, '2026-09-01')
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
  });

  it('limita la lectura del alumno a su propia fila, grupo y curso académico', async () => {
    const { service, query } = harness();

    const result = await service.getRoster(STUDENT, SESSION_ID, '2026-09-01');

    expect(result.records.map((row: any) => row.studentId)).toEqual([
      STUDENT_A,
    ]);
    expect(result.canEdit).toBe(false);
    const rosterCall = query.mock.calls.find(([sql]) =>
      sql.includes('FROM subject_group_memberships membership')
    )!;
    expect(rosterCall[0]).toContain('membership."academicYearId" = $4');
    expect(rosterCall[0]).toContain('record."subjectAssignmentId" = $1');
    expect(rosterCall[0]).toContain('record."academicYearId" = $4');
    expect(rosterCall[1]).toEqual([
      GROUP_ID,
      '2026-09-01',
      SESSION_ID,
      YEAR_ID,
      [STUDENT_A],
    ]);
  });

  it('limita una familia al hijo legalmente vinculado y nunca devuelve el roster completo', async () => {
    const { service, query } = harness();

    const result = await service.getRoster(
      FAMILY,
      SESSION_ID,
      '2026-09-01',
      STUDENT_B
    );

    expect(result.records.map((row: any) => row.studentId)).toEqual([
      STUDENT_B,
    ]);
    const rosterCall = query.mock.calls.find(([sql]) =>
      sql.includes('FROM subject_group_memberships membership')
    )!;
    expect(rosterCall[1][4]).toEqual([STUDENT_B]);
  });

  it('deniega a una familia un alumno no vinculado antes de consultar ocurrencia o roster', async () => {
    const { service, schedules, query } = harness({ familyLinked: false });

    await expect(
      service.getRoster(FAMILY, SESSION_ID, '2026-09-01', STUDENT_B)
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('FROM subject_group_memberships membership')
      )
    ).toBe(false);
  });

  it('exige que una familia seleccione explícitamente un hijo', async () => {
    const { service } = harness();
    await expect(
      service.getRoster(FAMILY, SESSION_ID, '2026-09-01')
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([UserRole.STUDENT, UserRole.FAMILY])(
    'deniega escritura de asistencia al rol %s incluso invocando el servicio directamente',
    async role => {
      const { service, dataSource } = harness();
      await expect(
        service.save(
          { id: STUDENT_USER_ID, role },
          SESSION_ID,
          {
            occurrenceDate: '2026-09-01',
            expectedSessionVersion: 1,
            expectedGroupVersion: 1,
            reason: 'Intento no autorizado',
            records: [
              { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
            ],
          },
          'idem-unauthorized'
        )
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    }
  );

  it('impide que un profesor escriba asistencia para alumnado ajeno al grupo en la fecha', async () => {
    const { service, commands, query } = harness({ roster: [] });

    await expect(
      service.save(
        TEACHER,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario seguro',
          records: [
            { studentId: STUDENT_B, status: SessionAttendanceStatus.ABSENT },
          ],
        },
        'idem-teacher-idor'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO attendance_session_records')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('permite al docente de la materia consultar motivos, pero no editar si no tutoriza todos los grupos base', async () => {
    const { service, query } = harness({
      linkedGroupCount: 2,
      tutoredGroupCount: 1,
      roster: [
        {
          studentId: STUDENT_A,
          status: SessionAttendanceStatus.JUSTIFIED_ABSENCE,
          justification: 'Cita médica acreditada',
        },
      ],
    });

    const result = await service.getRoster(TEACHER, SESSION_ID, '2026-09-01');

    expect(result.canEdit).toBe(false);
    expect(result.records[0].justification).toBe('Cita médica acreditada');
    const tutorCall = query.mock.calls.find(([sql]) =>
      sql.includes('WITH linked_groups AS')
    );
    expect(tutorCall?.[0]).toContain('subject_assignment_class_groups');
    expect(tutorCall?.[0]).toContain('assignment."classGroupId"');
    expect(tutorCall?.[0]).toContain('linked_group."academicYearId" = $3');
    expect(tutorCall?.[1]).toEqual([TEACHER_USER_ID, GROUP_ID, YEAR_ID]);
  });

  it('deniega en servidor la escritura del docente no tutor sin crear registros parciales', async () => {
    const { service, commands, query } = harness({
      linkedGroupCount: 1,
      tutoredGroupCount: 0,
    });

    await expect(
      service.save(
        TEACHER,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Intento de corrección como docente no tutor',
          records: [
            {
              studentId: STUDENT_A,
              status: SessionAttendanceStatus.ABSENT,
            },
          ],
        },
        'idem-non-tutor'
      )
    ).rejects.toThrow(/solo el tutor/i);

    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO attendance_session_records')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('mantiene solo lectura cuando el grupo docente no tiene trazabilidad de grupo base', async () => {
    const { service } = harness({
      linkedGroupCount: 0,
      tutoredGroupCount: 0,
    });

    const result = await service.getRoster(TEACHER, SESSION_ID, '2026-09-01');

    expect(result.canEdit).toBe(false);
  });

  it('permite escribir al docente que tutoriza todos los grupos base vinculados', async () => {
    const { service, commands } = harness({
      linkedGroupCount: 2,
      tutoredGroupCount: 2,
      roster: [{ studentId: STUDENT_A }],
    });

    await expect(
      service.save(
        TEACHER,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Registro ordinario realizado por el tutor',
          records: [
            {
              studentId: STUDENT_A,
              status: SessionAttendanceStatus.PRESENT,
            },
          ],
        },
        'idem-tutor'
      )
    ).resolves.toMatchObject({ sessionId: SESSION_ID });

    expect(commands.appendAudit).toHaveBeenCalledTimes(1);
  });

  it('impide cualquier escritura en un curso archivado, también a administración', async () => {
    const { service, schedules, commands } = harness({
      context: { yearArchived: true },
    });

    await expect(
      service.save(
        ADMIN,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Corrección sobre curso cerrado',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idem-archived'
      )
    ).rejects.toBeInstanceOf(ConflictException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('impide al profesor escribir en un curso que ya no es el vigente', async () => {
    const { service, schedules } = harness({ context: { yearCurrent: false } });

    await expect(
      service.save(
        TEACHER,
        SESSION_ID,
        {
          occurrenceDate: '2026-09-01',
          expectedSessionVersion: 1,
          expectedGroupVersion: 1,
          reason: 'Corrección histórica docente',
          records: [
            { studentId: STUDENT_A, status: SessionAttendanceStatus.PRESENT },
          ],
        },
        'idem-old-year'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.resolveSessionOccurrence).not.toHaveBeenCalled();
  });

  it('mantiene la lectura histórica propia pero marca como no editable un curso archivado', async () => {
    const { service } = harness({ context: { yearArchived: true } });

    const result = await service.getRoster(STUDENT, SESSION_ID, '2026-09-01');

    expect(result.records.map((row: any) => row.studentId)).toEqual([
      STUDENT_A,
    ]);
    expect(result.canEdit).toBe(false);
  });

  it('no notifica al titular legacy desplazado cuando ya existen docentes canónicos', async () => {
    const { service, query } = harness();

    await service.save(
      ADMIN,
      SESSION_ID,
      {
        occurrenceDate: '2026-09-01',
        expectedSessionVersion: 1,
        expectedGroupVersion: 1,
        reason: 'Ausencia registrada con aviso',
        records: [
          { studentId: STUDENT_A, status: SessionAttendanceStatus.ABSENT },
        ],
      },
      'idem-notification-scope'
    );

    const recipientCall = query.mock.calls.find(([sql]) =>
      sql.includes('SELECT DISTINCT recipient_id')
    )!;
    expect(recipientCall[0]).toContain(
      'FROM subject_group_teachers canonical_teacher'
    );
    expect(recipientCall[0]).toContain(
      'canonical_teacher."subjectAssignmentId" = $2'
    );
  });
});
