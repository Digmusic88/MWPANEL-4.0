import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import {
  AcademicRecurrenceType,
  TeachingAssignmentStatus,
  TeachingGroupStatus,
} from '../academic-organization.types';
import { AcademicOrganizationController } from '../academic-organization.controller';
import { AcademicConflictEngineService } from './academic-conflict-engine.service';
import { AcademicLifecycleService } from './academic-lifecycle.service';

describe('AcademicLifecycleService primary teacher change', () => {
  const actor = { id: 'admin-user', role: UserRole.ADMIN };
  const group = {
    id: 'group-1',
    name: 'Matemáticas 1º A',
    subjectId: 'subject-1',
    teacherId: 'teacher-old',
    academicYearId: 'year-1',
    teachingAssignmentId: 'assignment-old',
    organizationStatus: TeachingGroupStatus.ACTIVE,
    organizationVersion: 4,
    validFrom: '2026-09-01',
    validTo: '2026-09-30',
    weeklyHours: 4,
    yearStartDate: '2026-09-01',
    yearEndDate: '2027-06-30',
    yearArchived: false,
    authorizationStatus: TeachingAssignmentStatus.ACTIVE,
    authorizationValidFrom: '2026-09-01',
    authorizationValidTo: '2027-06-30',
    authorizationTeacherUserId: 'teacher-old-user',
    canCreateGroups: true,
  };
  const target = {
    id: 'assignment-new',
    teacherId: 'teacher-new',
    teacherUserId: 'teacher-new-user',
    teacherActive: true,
    subjectId: 'subject-1',
    academicYearId: 'year-1',
    status: TeachingAssignmentStatus.ACTIVE,
    validFrom: '2026-09-01',
    validTo: '2027-06-30',
    yearStartDate: '2026-09-01',
    yearEndDate: '2027-06-30',
    yearArchived: false,
  };
  const currentPrimary = {
    id: 'primary-old',
    subjectAssignmentId: 'group-1',
    teacherId: 'teacher-old',
    teacherUserId: 'teacher-old-user',
    role: 'primary',
    effectiveFrom: '2026-09-01',
    effectiveTo: null,
    status: 'active',
    createdAt: new Date('2026-09-01T00:00:00.000Z'),
  };
  const targetPattern = {
    sessionId: 'session-target',
    subjectAssignmentId: 'group-1',
    academicYearId: 'year-1',
    dayOfWeek: 2,
    startDate: '2026-09-01',
    endDate: '2026-09-01',
    startTime: '09:00',
    endTime: '10:00',
    recurrenceType: AcademicRecurrenceType.ONE_OFF,
    occurrenceDate: '2026-09-01',
    classroomId: 'room-1',
    teacherIds: [],
    studentIds: [],
    teacherWindows: [
      {
        id: 'teacher-old',
        effectiveFrom: '2026-09-01',
        effectiveTo: null,
      },
    ],
  };

  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-09-01T10:00:00.000Z'));
  });

  afterAll(() => jest.useRealTimers());

  function commandSupport() {
    return {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'request-hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue(undefined),
      enqueue: jest.fn().mockResolvedValue('outbox-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
  }

  function manager(targetRow: any = target) {
    return {
      query: jest.fn(async (sql: string) => {
        if (
          sql.includes('FROM subject_assignments sa') &&
          sql.includes('authorization_teacher')
        ) {
          return [{ ...group }];
        }
        if (sql.includes('FROM teaching_assignments ta'))
          return [{ ...targetRow }];
        if (
          sql.includes('FROM subject_group_teachers sgt') &&
          sql.includes("sgt.role = 'primary'")
        ) {
          return [{ ...currentPrimary }];
        }
        if (sql.includes('ARRAY(SELECT "classGroupId"')) {
          return [{ classGroupIds: [], timeSlotIds: [], classroomIds: [] }];
        }
        if (sql.includes('FROM subject_assignment_class_groups')) return [];
        if (sql.includes('FROM academic_conflict_exceptions')) return [];
        if (
          sql.includes('FROM subject_group_memberships m') &&
          sql.includes('count(DISTINCT')
        ) {
          return [{ students: 3, families: 2 }];
        }
        if (sql.includes('SELECT id FROM (')) {
          return [{ id: 'teacher-old-user' }, { id: 'student-user' }];
        }
        if (sql.includes('UPDATE subject_group_teachers')) {
          return [{ ...currentPrimary, status: 'revoked', effectiveTo: null }];
        }
        if (sql.includes('INSERT INTO subject_group_teachers')) {
          return [
            {
              id: 'primary-new',
              subjectAssignmentId: 'group-1',
              teacherId: 'teacher-new',
              role: 'primary',
              effectiveFrom: '2026-09-01',
              effectiveTo: null,
              status: 'active',
            },
          ];
        }
        if (sql.includes('UPDATE subject_assignments')) {
          return [
            {
              id: 'group-1',
              teacherId: 'teacher-new',
              teachingAssignmentId: 'assignment-new',
              organizationVersion: 5,
            },
          ];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
  }

  function fixture(patterns: any[], targetRow: any = target) {
    const queryManager = manager(targetRow);
    const commands = commandSupport();
    const dataSource = {
      manager: queryManager,
      transaction: jest.fn(async (work: any) => work(queryManager)),
    } as any;
    const schedules = {
      loadPatterns: jest.fn().mockResolvedValue(patterns),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commands,
      {} as any,
      schedules,
      new AcademicConflictEngineService()
    );
    return { service, queryManager, commands, dataSource, schedules };
  }

  it('restringe tanto la previsualización como la confirmación a administración', async () => {
    const { service, queryManager } = fixture([targetPattern]);
    const teacher = { id: 'teacher-user', role: UserRole.TEACHER };

    await expect(
      service.previewPrimaryTeacherChange(teacher, 'group-1', {
        targetTeachingAssignmentId: 'assignment-new',
        effectiveFrom: '2026-09-01',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.confirmPrimaryTeacherChange(
        teacher,
        'group-1',
        {
          targetTeachingAssignmentId: 'assignment-new',
          effectiveFrom: '2026-09-01',
          expectedVersion: 4,
          previewHash: 'a'.repeat(64),
          reason: 'Reasignación administrativa justificada',
        },
        'idem-primary-1'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(queryManager.query).not.toHaveBeenCalled();
  });

  it('publica ambos endpoints exclusivamente para el rol ADMIN', () => {
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype.previewPrimaryTeacherChange
      )
    ).toEqual([UserRole.ADMIN]);
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype.confirmPrimaryTeacherChange
      )
    ).toEqual([UserRole.ADMIN]);
  });

  it('rechaza una autorización de destino de otra asignatura antes de calcular el horario', async () => {
    const { service, schedules } = fixture([targetPattern], {
      ...target,
      subjectId: 'another-subject',
    });

    await expect(
      service.previewPrimaryTeacherChange(actor, 'group-1', {
        targetTeachingAssignmentId: 'assignment-new',
        effectiveFrom: '2026-09-01',
      })
    ).rejects.toThrow('otra asignatura');
    expect(schedules.loadPatterns).not.toHaveBeenCalled();
  });

  it.each([
    [
      'contiguas',
      [
        { timeSlotId: 'slot-a', startTime: '09:00:00', endTime: '09:30:00' },
        { timeSlotId: 'slot-b', startTime: '09:30:00', endTime: '10:00:00' },
      ],
      false,
    ],
    [
      'con hueco',
      [
        { timeSlotId: 'slot-a', startTime: '09:00:00', endTime: '09:30:00' },
        { timeSlotId: 'slot-b', startTime: '09:45:00', endTime: '10:15:00' },
      ],
      true,
    ],
  ])(
    'valida las horas canónicas contra franjas %s al cambiar profesor principal',
    async (_label, slots, shouldReject) => {
      const { service } = fixture([targetPattern]);
      const executor = {
        query: jest.fn(async (sql: string) => {
          if (sql.includes('ARRAY(SELECT "classGroupId"')) {
            return [
              {
                classGroupIds: [],
                timeSlotIds: ['slot-a', 'slot-b'],
                classroomIds: [],
              },
            ];
          }
          if (sql.includes('FROM subject_assignment_class_groups')) return [];
          if (sql.includes('FROM schedule_sessions ss')) {
            return [
              {
                timeSlotId: null,
                startTime: '09:05:00',
                endTime: '09:55:00',
              },
            ];
          }
          if (sql.includes('FROM time_slots')) return slots;
          throw new Error(`SQL inesperado: ${sql}`);
        }),
      } as any;

      const operation = (
        service as any
      ).assertPrimaryTeachingAssignmentCompatible(
        executor,
        group,
        currentPrimary,
        target,
        '2026-09-01'
      );
      if (shouldReject) {
        await expect(operation).rejects.toThrow(
          'no cubre todos los intervalos'
        );
      } else {
        await expect(operation).resolves.toBeUndefined();
      }
    }
  );

  it('previsualiza con hash estable y detecta el solapamiento del profesor destino', async () => {
    const conflictingPattern = {
      ...targetPattern,
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-2',
      classroomId: 'room-2',
      startTime: '09:30',
      endTime: '10:30',
      teacherWindows: [
        {
          id: 'teacher-new',
          effectiveFrom: '2026-09-01',
          effectiveTo: null,
        },
      ],
    };
    const { service, schedules } = fixture([targetPattern, conflictingPattern]);

    const first = await service.previewPrimaryTeacherChange(actor, 'group-1', {
      targetTeachingAssignmentId: 'assignment-new',
      effectiveFrom: '2026-09-01',
    });
    schedules.loadPatterns.mockResolvedValueOnce([
      conflictingPattern,
      targetPattern,
    ]);
    const second = await service.previewPrimaryTeacherChange(actor, 'group-1', {
      targetTeachingAssignmentId: 'assignment-new',
      effectiveFrom: '2026-09-01',
    });

    expect(first).toEqual(
      expect.objectContaining({
        expectedVersion: 4,
        blockingCount: 1,
        affected: expect.objectContaining({
          sessions: 1,
          students: 3,
          families: 2,
        }),
        previewHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    );
    expect(first.conflicts[0]).toEqual(
      expect.objectContaining({
        type: 'teacher',
        resourceId: 'teacher-new',
        overlapDate: '2026-09-01',
        blocking: true,
      })
    );
    expect(second.previewHash).toBe(first.previewHash);
  });

  it('confirma bajo idempotencia, conserva el vínculo anterior y actualiza la proyección vigente', async () => {
    const { service, queryManager, commands, schedules } = fixture([
      targetPattern,
    ]);
    const preview = await service.previewPrimaryTeacherChange(
      actor,
      'group-1',
      {
        targetTeachingAssignmentId: 'assignment-new',
        effectiveFrom: '2026-09-01',
      }
    );

    const result = await service.confirmPrimaryTeacherChange(
      actor,
      'group-1',
      {
        targetTeachingAssignmentId: 'assignment-new',
        effectiveFrom: '2026-09-01',
        expectedVersion: 4,
        previewHash: preview.previewHash,
        reason: 'Reasignación administrativa justificada',
      },
      'idem-primary-success'
    );

    expect(result).toEqual(
      expect.objectContaining({
        groupId: 'group-1',
        teacherId: 'teacher-new',
        teachingAssignmentId: 'assignment-new',
        organizationVersion: 5,
        correlationId: 'correlation-1',
      })
    );
    expect(commands.lockResources).toHaveBeenCalledWith(
      queryManager,
      expect.arrayContaining([
        'group:group-1',
        'teacher:teacher-old',
        'teacher:teacher-new',
        'teaching-assignment:assignment-new',
      ])
    );
    expect(
      queryManager.query.mock.calls.some(
        ([sql]: [string]) =>
          sql.includes('UPDATE subject_group_teachers') &&
          sql.includes("role = 'primary'")
      )
    ).toBe(true);
    expect(
      queryManager.query.mock.calls.some(
        ([sql, params]: [string, any[]]) =>
          sql.includes('UPDATE subject_assignments') &&
          params[1] === 'teacher-new' &&
          params[2] === 'assignment-new' &&
          params[3] === 4
      )
    ).toBe(true);
    expect(commands.appendAudit).toHaveBeenCalledWith(
      queryManager,
      expect.objectContaining({
        action: 'primary_teacher_changed',
        previousValue: expect.objectContaining({ teacherId: 'teacher-old' }),
        newValue: expect.objectContaining({ teacherId: 'teacher-new' }),
      })
    );
    expect(commands.enqueue).toHaveBeenCalledWith(
      queryManager,
      expect.objectContaining({
        eventType: 'academic.group.primary_teacher_changed',
      })
    );
    expect(commands.completeIdempotent).toHaveBeenCalled();
    expect(schedules.loadPatterns).toHaveBeenCalledTimes(2);
  });

  it('rechaza un hash obsoleto antes de cerrar o crear vínculos docentes', async () => {
    const { service, queryManager, commands } = fixture([targetPattern]);

    await expect(
      service.confirmPrimaryTeacherChange(
        actor,
        'group-1',
        {
          targetTeachingAssignmentId: 'assignment-new',
          effectiveFrom: '2026-09-01',
          expectedVersion: 4,
          previewHash: '0'.repeat(64),
          reason: 'Reasignación administrativa justificada',
        },
        'idem-primary-stale'
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'STALE_PRIMARY_TEACHER_PREVIEW',
      }),
    });
    expect(
      queryManager.query.mock.calls.some(
        ([sql]: [string]) =>
          sql.includes('UPDATE subject_group_teachers') ||
          sql.includes('INSERT INTO subject_group_teachers')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
    expect(commands.enqueue).not.toHaveBeenCalled();
  });

  it('revalida y bloquea una colisión horaria sin ejecutar mutaciones parciales', async () => {
    const conflictingPattern = {
      ...targetPattern,
      sessionId: 'session-existing',
      subjectAssignmentId: 'group-2',
      classroomId: 'room-2',
      teacherWindows: [
        {
          id: 'teacher-new',
          effectiveFrom: '2026-09-01',
          effectiveTo: null,
        },
      ],
    };
    const { service, queryManager, commands } = fixture([
      targetPattern,
      conflictingPattern,
    ]);
    const preview = await service.previewPrimaryTeacherChange(
      actor,
      'group-1',
      {
        targetTeachingAssignmentId: 'assignment-new',
        effectiveFrom: '2026-09-01',
      }
    );

    await expect(
      service.confirmPrimaryTeacherChange(
        actor,
        'group-1',
        {
          targetTeachingAssignmentId: 'assignment-new',
          effectiveFrom: '2026-09-01',
          expectedVersion: 4,
          previewHash: preview.previewHash,
          reason: 'Reasignación administrativa justificada',
        },
        'idem-primary-conflict'
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'ACADEMIC_GROUP_TEACHER_CONFLICT',
      }),
    });
    expect(
      queryManager.query.mock.calls.some(
        ([sql]: [string]) =>
          sql.includes('UPDATE subject_group_teachers') ||
          sql.includes('INSERT INTO subject_group_teachers')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
    expect(commands.enqueue).not.toHaveBeenCalled();
  });
});
