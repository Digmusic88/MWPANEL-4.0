import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import {
  AcademicRecurrenceType,
  ConflictResourceType,
  ScheduleExceptionType,
} from '../academic-organization.types';
import { AcademicSessionCommandService } from './academic-session-command.service';

describe('AcademicSessionCommandService', () => {
  const dto: any = {
    subjectAssignmentId: 'group-1',
    academicYearId: 'year-1',
    classroomId: 'classroom-1',
    timeSlotId: 'slot-1',
    dayOfWeek: 1,
    startDate: '2026-09-07',
    endDate: '2026-12-21',
    recurrenceType: AcademicRecurrenceType.WEEKLY,
    timezone: 'Europe/Madrid',
    expectedGroupVersion: 3,
    reason: 'Creación planificada del horario docente',
  };

  function fixture(organizationStatus = 'active') {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT DISTINCT "teacherId"'))
          return [{ teacherId: 'teacher-1' }];
        if (sql.includes('SELECT DISTINCT "studentId"'))
          return [{ studentId: 'student-1' }];
        if (sql.includes('SELECT sa."organizationVersion"')) {
          return [
            {
              organizationVersion: 3,
              organizationStatus,
              teachingAssignmentId: null,
              academicYearId: 'year-1',
            },
          ];
        }
        if (sql.includes('INSERT INTO schedule_sessions'))
          return [{ id: 'session-1', version: 1 }];
        if (sql.includes('UPDATE subject_assignments'))
          return [{ organizationVersion: 4 }];
        if (sql.includes('SELECT id FROM (')) return [];
        throw new Error(`SQL inesperado en la prueba: ${sql}`);
      }),
    } as any;
    const dataSource = {
      manager: { query: jest.fn() },
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const impact = {
      groupVersion: 3,
      conflicts: [],
      blockingCount: 0,
      authorizedCount: 0,
      affected: { students: 0, teachers: 0, classrooms: 0 },
      candidate: {
        sessionId: 'candidate',
        subjectAssignmentId: 'group-1',
        academicYearId: 'year-1',
        dayOfWeek: 1,
        startDate: dto.startDate,
        endDate: dto.endDate,
        startTime: '10:00:00',
        endTime: '11:00:00',
        recurrenceType: AcademicRecurrenceType.WEEKLY,
        classroomId: 'classroom-1',
        teacherIds: ['teacher-1'],
        studentIds: ['student-1'],
      },
    };
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'group-1',
        organizationStatus,
        teachingAssignmentId: null,
      }),
      previewSession: jest.fn().mockResolvedValue(impact),
      resolveSessionClock: jest.fn().mockResolvedValue({
        startTime: '10:00:00',
        endTime: '11:00:00',
        timeSlotId: 'slot-1',
      }),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const organization = {
      canManageSchedule: jest.fn().mockResolvedValue(true),
    } as any;
    const service = new AcademicSessionCommandService(
      dataSource,
      schedules,
      organization,
      commands
    );
    return { service, manager, schedules, commands, impact };
  }

  it('bloquea grupo, aula, profesorado y alumnado y revalida con el mismo manager transaccional', async () => {
    const { service, manager, schedules, commands, impact } = fixture();
    const request = {
      ...dto,
      previewHash: (service as any).toPublicImpact(dto, impact).previewHash,
    };
    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        request,
        'idempotency-session-1'
      )
    ).resolves.toEqual(
      expect.objectContaining({ id: 'session-1', groupVersion: 4 })
    );
    expect(commands.lockResources).toHaveBeenCalledWith(
      manager,
      expect.arrayContaining([
        'group:group-1',
        'classroom:classroom-1',
        'academic-year:year-1',
        'teacher:teacher-1',
        'student:student-1',
      ])
    );
    expect(schedules.previewSession).toHaveBeenCalledWith(request, manager);
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('INSERT INTO schedule_sessions')
      )
    ).toBe(true);
  });

  it('normaliza el motivo antes de guardarlo en la sesión y en auditoría', async () => {
    const { service, manager, schedules, commands, impact } = fixture();
    const request = {
      ...dto,
      reason: '  Creación planificada del horario docente  ',
      previewHash: (service as any).toPublicImpact(dto, impact).previewHash,
    };

    await service.create(
      { id: 'admin-1', role: UserRole.ADMIN },
      request,
      'idempotency-session-reason'
    );

    const insertCall = manager.query.mock.calls.find(([sql]: [string]) =>
      sql.includes('INSERT INTO schedule_sessions')
    );
    expect(insertCall?.[1][9]).toBe('Creación planificada del horario docente');
    expect(commands.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        reason: 'Creación planificada del horario docente',
      })
    );
    expect(schedules.previewSession).toHaveBeenCalled();
  });

  it('rechaza un motivo vacío tras recortarlo antes de abrir la transacción', async () => {
    const { service, commands, impact } = fixture();

    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        {
          ...dto,
          reason: '            ',
          previewHash: (service as any).toPublicImpact(dto, impact).previewHash,
        },
        'idempotency-session-empty-reason'
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(commands.beginIdempotent).not.toHaveBeenCalled();
  });

  it.each(['draft', 'finalized', 'archived'])(
    'no crea una sesión activa sobre un grupo %s',
    async organizationStatus => {
      const { service, manager, impact } = fixture(organizationStatus);
      await expect(
        service.create(
          { id: 'admin-1', role: UserRole.ADMIN },
          {
            ...dto,
            previewHash: (service as any).toPublicImpact(dto, impact)
              .previewHash,
          },
          `idempotency-session-${organizationStatus}`
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        manager.query.mock.calls.some(([sql]: [string]) =>
          sql.includes('INSERT INTO schedule_sessions')
        )
      ).toBe(false);
    }
  );

  it('rechaza una zona horaria manipulada antes de abrir una transacción', async () => {
    const { service } = fixture();
    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        { ...dto, timezone: 'Invalid/Timezone' },
        'idempotency-session-2'
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no permite excluir una sesión conflictiva al crear una nueva', async () => {
    const { service, schedules } = fixture();
    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        {
          ...dto,
          previewHash: 'a'.repeat(64),
          excludeSessionId: 'session-conflictiva',
        },
        'idempotency-session-exclusion-bypass'
      )
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(schedules.previewSession).not.toHaveBeenCalled();
  });

  it('no permite excluir una sesión conflictiva en la previsualización de alta', async () => {
    const { service, schedules } = fixture();
    await expect(
      service.preview(
        { id: 'admin-1', role: UserRole.ADMIN },
        { ...dto, excludeSessionId: 'session-conflictiva' }
      )
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(schedules.previewSession).not.toHaveBeenCalled();
  });

  it('rechaza en preview un aula fuera del ámbito sin adquirir bloqueos de escritura', async () => {
    const { service, schedules } = fixture();
    schedules.getGroup.mockResolvedValue({
      id: 'group-1',
      organizationStatus: 'active',
      teachingAssignmentId: 'assignment-1',
    });
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id FROM teaching_assignments')) {
          return [{ id: 'assignment-1' }];
        }
        if (sql.includes('FROM teaching_assignment_time_slots')) return [];
        if (sql.includes('FROM teaching_assignment_classrooms')) {
          return [{ classroomId: 'classroom-authorized' }];
        }
        throw new Error(`SQL inesperado en preview: ${sql}`);
      }),
    } as any;

    await expect(
      service.preview({ id: 'admin-1', role: UserRole.ADMIN }, dto, executor)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(schedules.previewSession).not.toHaveBeenCalled();
    const sql = executor.query.mock.calls.map(([value]) => value).join('\n');
    expect(sql).not.toContain('FOR UPDATE');
    expect(sql).not.toContain('FOR SHARE');
  });

  it('rechaza en preview una franja de anclaje fuera del ámbito autorizado', async () => {
    const { service, schedules } = fixture();
    schedules.getGroup.mockResolvedValue({
      id: 'group-1',
      organizationStatus: 'active',
      teachingAssignmentId: 'assignment-1',
    });
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id FROM teaching_assignments')) {
          return [{ id: 'assignment-1' }];
        }
        if (sql.includes('FROM teaching_assignment_time_slots')) {
          return [
            {
              timeSlotId: 'slot-authorized',
              startTime: '10:00:00',
              endTime: '11:00:00',
              isActive: true,
            },
          ];
        }
        throw new Error(`SQL inesperado en preview: ${sql}`);
      }),
    } as any;

    await expect(
      service.preview({ id: 'admin-1', role: UserRole.ADMIN }, dto, executor)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(schedules.previewSession).not.toHaveBeenCalled();
  });

  it('rechaza en preview un grupo borrador antes de calcular conflictos', async () => {
    const { service, schedules } = fixture('draft');

    await expect(
      service.preview({ id: 'admin-1', role: UserRole.ADMIN }, dto)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(schedules.previewSession).not.toHaveBeenCalled();
  });

  it('inyecta exclusivamente el id de ruta al previsualizar una edición', async () => {
    const { service, schedules } = fixture();
    await service.previewUpdate(
      { id: 'admin-1', role: UserRole.ADMIN },
      'session-editada',
      dto
    );

    expect(schedules.previewSession).toHaveBeenCalledWith(
      expect.objectContaining({ excludeSessionId: 'session-editada' }),
      expect.anything()
    );
  });

  it('reserva la construcción y la previsualización del horario a Administración', async () => {
    const { service, schedules } = fixture();
    const teacher = { id: 'teacher-user-1', role: UserRole.TEACHER };

    await expect(service.preview(teacher, dto)).rejects.toBeInstanceOf(
      ForbiddenException
    );
    await expect(
      service.create(
        teacher,
        { ...dto, previewHash: 'a'.repeat(64) },
        'idempotency-session-teacher'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(schedules.previewSession).not.toHaveBeenCalled();
  });

  it('no permite autorizar un supuesto conflicto contra el mismo grupo', async () => {
    const { service } = fixture();
    await expect(
      service.createConflictException(
        { id: 'admin-1', role: UserRole.ADMIN },
        {
          academicYearId: 'year-1',
          resourceType: ConflictResourceType.TEACHER,
          resourceId: 'teacher-1',
          subjectAssignmentId: 'group-1',
          conflictingSubjectAssignmentId: 'group-1',
          validFrom: '2026-09-07',
          validTo: '2026-09-08',
          reason: 'Justificación administrativa suficiente',
        },
        'idempotency-exception-1'
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un sustituto que no esté activo y asignado al grupo en esa fecha', async () => {
    const { service } = fixture();
    const manager = { query: jest.fn().mockResolvedValue([]) } as any;
    await expect(
      (service as any).assertExceptionResources(
        manager,
        {
          subjectAssignmentId: 'group-1',
          teachingAssignmentId: null,
          classroomId: 'room-1',
          timeSlotId: 'slot-1',
          startTime: '09:00:00',
          endTime: '10:00:00',
        },
        {
          exceptionDate: '2026-09-14',
          type: 'teacher_substitution',
          replacementTeacherId: 'teacher-2',
        },
        null
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    const sql = manager.query.mock.calls[0][0] as string;
    expect(sql).toContain(
      "sgt.role IN ('primary','co_teacher','substitute','support')"
    );
    expect(sql).toContain('sgt."effectiveFrom" <= $3::date');
  });

  it('rechaza un aula alternativa inactiva antes de crear la excepción', async () => {
    const { service } = fixture();
    const manager = { query: jest.fn().mockResolvedValue([]) } as any;
    await expect(
      (service as any).assertExceptionResources(
        manager,
        {
          classroomId: 'room-1',
          timeSlotId: 'slot-1',
          teachingAssignmentId: 'ta-1',
          startTime: '09:00:00',
          endTime: '10:00:00',
        },
        {
          exceptionDate: '2026-09-14',
          type: 'room_override',
          replacementClassroomId: 'room-2',
        },
        null
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.query.mock.calls[0][0]).toContain('FROM classrooms');
  });

  it('bloquea una reprogramación cuyo destino ya contiene una ocurrencia de la misma sesión', async () => {
    const { service, schedules, manager } = fixture();
    const pattern = { sessionId: 'session-1' };
    schedules.loadPatterns = jest.fn().mockResolvedValue([pattern]);
    schedules.countEffectiveOccurrences = jest.fn().mockReturnValue(1);
    const exception = {
      exceptionDate: '2026-09-07',
      replacementDate: '2026-09-14',
      type: ScheduleExceptionType.RESCHEDULE,
      reason: 'Reprogramación administrativa justificada',
    };

    await expect(
      (service as any).assertRescheduleTargetAvailable(
        manager,
        {
          id: 'session-1',
          academicYearId: 'year-1',
          subjectAssignmentId: 'group-1',
        },
        exception
      )
    ).rejects.toThrow(
      'La fecha alternativa ya contiene una ocurrencia efectiva de esta sesión'
    );

    expect(schedules.loadPatterns).toHaveBeenCalledWith(
      'year-1',
      null,
      ['group-1'],
      manager
    );
    expect(schedules.countEffectiveOccurrences).toHaveBeenCalledWith(
      pattern,
      '2026-09-14',
      '2026-09-14'
    );

    // Una adición ONE_OFF mantiene su semántica y no pasa por la regla
    // específica de mover una ocurrencia existente.
    await expect(
      (service as any).assertRescheduleTargetAvailable(
        manager,
        {
          id: 'session-1',
          academicYearId: 'year-1',
          subjectAssignmentId: 'group-1',
        },
        { ...exception, type: ScheduleExceptionType.ONE_OFF }
      )
    ).resolves.toBeUndefined();
    expect(schedules.loadPatterns).toHaveBeenCalledTimes(1);
  });
});
