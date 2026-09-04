import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { AcademicRecurrenceType } from '../academic-organization.types';
import { AcademicClassCommandService } from './academic-class-command.service';

describe('AcademicClassCommandService', () => {
  const manager = { query: jest.fn() } as any;
  const dto = {
    academicYearId: '11111111-1111-4111-8111-111111111111',
    subjectId: '22222222-2222-4222-8222-222222222222',
    teacherId: '33333333-3333-4333-8333-333333333333',
    baseClassGroupIds: ['44444444-4444-4444-8444-444444444444'],
    groupName: 'Matemáticas · 5.º A',
    classroomId: '55555555-5555-4555-8555-555555555555',
    startTime: '09:00',
    endTime: '09:45',
    dayOfWeek: 1,
    startDate: '2026-09-01',
    endDate: '2027-06-30',
    recurrenceType: AcademicRecurrenceType.WEEKLY,
    timezone: 'Europe/Madrid' as const,
    reason: 'Alta de clase desde el horario semanal',
  };

  const setup = () => {
    const dataSource = {
      transaction: jest.fn(async callback => callback(manager)),
    } as any;
    const organization = {
      createTeachingAssignmentInTransaction: jest.fn().mockResolvedValue({
        id: 'assignment-1',
        version: 1,
      }),
      createGroupInTransaction: jest.fn().mockResolvedValue({
        id: 'group-1',
        organizationVersion: 1,
      }),
    } as any;
    const sessions = {
      preview: jest.fn().mockResolvedValue({
        previewHash: 'a'.repeat(64),
        groupVersion: 1,
        blockingCount: 0,
        conflicts: [],
      }),
      createInTransaction: jest.fn().mockResolvedValue({
        id: 'session-1',
        groupVersion: 2,
      }),
    } as any;
    const commands = {
      beginIdempotent: jest.fn().mockResolvedValue({ id: 'idem-1' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    return {
      dataSource,
      organization,
      sessions,
      commands,
      service: new AcademicClassCommandService(
        dataSource,
        organization,
        sessions,
        commands
      ),
    };
  };

  it('crea autorización, grupo y sesión dentro de la misma transacción', async () => {
    const { service, organization, sessions, commands } = setup();

    const result = await service.create(
      { id: 'admin-1', role: UserRole.ADMIN },
      dto,
      'idempotency-class-1'
    );

    expect(
      organization.createTeachingAssignmentInTransaction
    ).toHaveBeenCalledWith(
      manager,
      { id: 'admin-1', role: UserRole.ADMIN },
      expect.objectContaining({
        status: 'active',
        canCreateGroups: false,
        canManageMemberships: true,
        canManageSchedule: false,
        classGroupIds: dto.baseClassGroupIds,
      }),
      'correlation-1'
    );
    expect(organization.createGroupInTransaction).toHaveBeenCalledWith(
      manager,
      { id: 'admin-1', role: UserRole.ADMIN },
      expect.objectContaining({
        teachingAssignmentId: 'assignment-1',
        weeklyHours: 1,
      }),
      'correlation-1'
    );
    expect(sessions.preview).toHaveBeenCalledWith(
      { id: 'admin-1', role: UserRole.ADMIN },
      expect.objectContaining({ subjectAssignmentId: 'group-1' }),
      manager
    );
    expect(sessions.createInTransaction).toHaveBeenCalledWith(
      manager,
      { id: 'admin-1', role: UserRole.ADMIN },
      expect.objectContaining({
        subjectAssignmentId: 'group-1',
        previewHash: 'a'.repeat(64),
        expectedGroupVersion: 1,
      }),
      'correlation-1'
    );
    expect(commands.completeIdempotent).toHaveBeenCalledTimes(1);
    expect(result).toEqual(
      expect.objectContaining({
        correlationId: 'correlation-1',
        session: expect.objectContaining({ id: 'session-1' }),
        sessions: [expect.objectContaining({ id: 'session-1' })],
      })
    );
  });

  it('crea de forma atómica todas las sesiones y deriva los periodos semanales reales', async () => {
    const { service, organization, sessions, commands } = setup();
    const sessionInputs = [
      {
        classroomId: '55555555-5555-4555-8555-555555555555',
        timeSlotId: '66666666-6666-4666-8666-666666666666',
        startTime: '09:00',
        endTime: '09:45',
        dayOfWeek: 1,
      },
      {
        classroomId: '77777777-7777-4777-8777-777777777777',
        startTime: '10:15',
        endTime: '11:05',
        dayOfWeek: 3,
      },
      {
        classroomId: '55555555-5555-4555-8555-555555555555',
        timeSlotId: '88888888-8888-4888-8888-888888888888',
        startTime: '12:00',
        endTime: '12:40',
        dayOfWeek: 5,
      },
    ];
    sessions.createInTransaction.mockImplementation(
      async (_manager: any, _actor: any, sessionDto: any) => ({
        id: `session-${sessionDto.dayOfWeek}`,
        groupVersion: sessionDto.expectedGroupVersion + 1,
      })
    );

    const result = await service.create(
      { id: 'admin-1', role: UserRole.ADMIN },
      { ...dto, sessions: sessionInputs },
      'idempotency-class-many'
    );

    expect(organization.createGroupInTransaction).toHaveBeenCalledWith(
      manager,
      expect.anything(),
      expect.objectContaining({ weeklyHours: 3 }),
      'correlation-1'
    );
    expect(commands.lockResources).toHaveBeenCalledWith(
      manager,
      expect.arrayContaining([
        'classroom:55555555-5555-4555-8555-555555555555',
        'classroom:77777777-7777-4777-8777-777777777777',
        'time-slot:66666666-6666-4666-8666-666666666666',
        'time-slot:88888888-8888-4888-8888-888888888888',
      ])
    );
    expect(sessions.preview).toHaveBeenCalledTimes(3);
    expect(sessions.createInTransaction).toHaveBeenCalledTimes(3);
    expect(
      sessions.createInTransaction.mock.calls.map(call =>
        Number(call[2].expectedGroupVersion)
      )
    ).toEqual([1, 2, 3]);
    expect(result.sessions).toHaveLength(3);
    expect(result.session).toBe(result.sessions[0]);
    expect(result.group.organizationVersion).toBe(4);
  });

  it('normaliza una sola vez el motivo compartido por toda el alta atómica', async () => {
    const { service, organization, sessions, commands } = setup();

    await service.create(
      { id: 'admin-1', role: UserRole.ADMIN },
      { ...dto, reason: '  Alta de clase desde el horario semanal  ' },
      'idempotency-class-reason'
    );

    expect(commands.beginIdempotent).toHaveBeenCalledWith(
      manager,
      'admin-1',
      'create_academic_class_from_timetable',
      'idempotency-class-reason',
      expect.objectContaining({
        reason: 'Alta de clase desde el horario semanal',
      })
    );
    expect(
      organization.createTeachingAssignmentInTransaction
    ).toHaveBeenCalledWith(
      manager,
      expect.anything(),
      expect.objectContaining({
        reason: 'Alta de clase desde el horario semanal',
      }),
      'correlation-1'
    );
    expect(organization.createGroupInTransaction).toHaveBeenCalledWith(
      manager,
      expect.anything(),
      expect.objectContaining({
        reason: 'Alta de clase desde el horario semanal',
      }),
      'correlation-1'
    );
    expect(sessions.createInTransaction).toHaveBeenCalledWith(
      manager,
      expect.anything(),
      expect.objectContaining({
        reason: 'Alta de clase desde el horario semanal',
      }),
      'correlation-1'
    );
  });

  it('rechaza un motivo vacío tras recortarlo antes de abrir la transacción', async () => {
    const { service, dataSource } = setup();

    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        { ...dto, reason: '            ' },
        'idempotency-class-empty-reason'
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('reproduce el resultado idempotente sin volver a escribir', async () => {
    const { service, organization, sessions, commands } = setup();
    commands.beginIdempotent.mockResolvedValue({
      id: 'idem-1',
      replay: { session: { id: 'session-existing' } },
    });

    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        dto,
        'idempotency-class-1'
      )
    ).resolves.toEqual({ session: { id: 'session-existing' } });
    expect(
      organization.createTeachingAssignmentInTransaction
    ).not.toHaveBeenCalled();
    expect(sessions.createInTransaction).not.toHaveBeenCalled();
  });

  it('no completa la idempotencia si la validación final de horario falla', async () => {
    const { service, sessions, commands } = setup();
    sessions.createInTransaction.mockRejectedValue(
      new Error('ACADEMIC_SCHEDULE_CONFLICT')
    );

    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        dto,
        'idempotency-class-1'
      )
    ).rejects.toThrow('ACADEMIC_SCHEDULE_CONFLICT');
    expect(commands.completeIdempotent).not.toHaveBeenCalled();
  });

  it('revierte todas las escrituras si falla cualquier paso de la operación compuesta', async () => {
    const committed: string[] = [];
    const transactionalManager = { staged: [] as string[] } as any;
    const dataSource = {
      transaction: jest.fn(async callback => {
        transactionalManager.staged = [];
        try {
          const result = await callback(transactionalManager);
          committed.push(...transactionalManager.staged);
          return result;
        } catch (error) {
          transactionalManager.staged = [];
          throw error;
        }
      }),
    } as any;
    const organization = {
      createTeachingAssignmentInTransaction: jest.fn(async manager => {
        manager.staged.push('assignment');
        return { id: 'assignment-1', version: 1 };
      }),
      createGroupInTransaction: jest.fn(async manager => {
        manager.staged.push('group');
        return { id: 'group-1', organizationVersion: 1 };
      }),
    } as any;
    let sessionAttempt = 0;
    const sessions = {
      preview: jest.fn().mockResolvedValue({
        previewHash: 'a'.repeat(64),
        groupVersion: 1,
        blockingCount: 0,
        conflicts: [],
      }),
      createInTransaction: jest.fn(async (manager, _actor, sessionDto) => {
        sessionAttempt += 1;
        manager.staged.push('session');
        if (sessionAttempt === 2)
          throw new Error('Fallo al confirmar la segunda sesión');
        return {
          id: `session-${sessionAttempt}`,
          groupVersion: sessionDto.expectedGroupVersion + 1,
        };
      }),
    } as any;
    const commands = {
      beginIdempotent: jest.fn().mockResolvedValue({ id: 'idem-rollback' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-rollback'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicClassCommandService(
      dataSource,
      organization,
      sessions,
      commands
    );

    await expect(
      service.create(
        { id: 'admin-1', role: UserRole.ADMIN },
        {
          ...dto,
          sessions: [
            {
              classroomId: dto.classroomId,
              startTime: dto.startTime,
              endTime: dto.endTime,
              dayOfWeek: 1,
            },
            {
              classroomId: dto.classroomId,
              startTime: '10:00',
              endTime: '10:45',
              dayOfWeek: 2,
            },
            {
              classroomId: dto.classroomId,
              startTime: '11:00',
              endTime: '11:45',
              dayOfWeek: 3,
            },
          ],
        },
        'idempotency-class-rollback'
      )
    ).rejects.toThrow('Fallo al confirmar la segunda sesión');

    expect(committed).toEqual([]);
    expect(transactionalManager.staged).toEqual([]);
    expect(sessions.createInTransaction).toHaveBeenCalledTimes(2);
    expect(commands.completeIdempotent).not.toHaveBeenCalled();
  });

  it('rechaza cualquier perfil que no sea Administración', async () => {
    const { service } = setup();
    await expect(
      service.create(
        { id: 'teacher-user', role: UserRole.TEACHER },
        dto,
        'idempotency-class-1'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
