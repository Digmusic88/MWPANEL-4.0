import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import {
  TeachingAssignmentStatus,
  TeachingGroupStatus,
} from '../academic-organization.types';
import { AcademicLifecycleService } from './academic-lifecycle.service';

describe('AcademicLifecycleService invariants', () => {
  function commands() {
    return {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue(undefined),
      enqueue: jest.fn().mockResolvedValue(undefined),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
  }

  it('rechaza al editar una autorización los grupos base de otro curso', async () => {
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([{ courseId: 'course-5' }])
        .mockResolvedValueOnce([{ count: 0 }]),
    } as any;
    const service = new AcademicLifecycleService(
      {} as any,
      commands(),
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      (service as any).assertAssignmentScopeReferences(
        manager,
        'year-1',
        'subject-5',
        {
          classGroupIds: ['group-course-4'],
          timeSlotIds: [],
          classroomIds: [],
        }
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.query.mock.calls[2][0]).toContain('class_group_courses');
  });

  it('edita canCreateGroups usando la forma real de UPDATE de PostgreSQL y audita atómicamente', async () => {
    const commandSupport = commands();
    const current = {
      id: 'ta-1',
      academicYearId: 'year-1',
      subjectId: 'subject-1',
      teacherId: 'teacher-1',
      teacherUserId: 'teacher-user',
      status: TeachingAssignmentStatus.ACTIVE,
      version: 1,
      validFrom: '2026-07-01',
      validTo: '2027-06-30',
      yearStartDate: '2026-07-01',
      yearEndDate: '2027-06-30',
      yearArchived: false,
      canCreateGroups: false,
      canManageMemberships: true,
      canManageSchedule: false,
    };
    const scopes = {
      classGroupIds: ['class-group-1'],
      timeSlotIds: [],
      classroomIds: [],
    };
    const updated = { ...current, canCreateGroups: true, version: 2 };
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM teaching_assignments ta')) return [current];
        if (sql.includes('ARRAY(SELECT "classGroupId"')) return [scopes];
        if (sql.includes('count(*)::int AS count FROM class_groups')) {
          return [{ count: 1 }];
        }
        if (sql.includes('SELECT "courseId" FROM subjects')) {
          return [{ courseId: null }];
        }
        if (sql.includes('SELECT id FROM subject_assignments')) return [];
        if (sql.includes('FROM subject_assignment_class_groups')) return [];
        if (sql.includes('UPDATE teaching_assignments')) {
          return [[updated], 1];
        }
        if (sql.includes('DELETE FROM teaching_assignment_')) return [[], 0];
        if (sql.includes('INSERT INTO teaching_assignment_class_groups')) {
          return [[], 1];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commandSupport,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.updateTeachingAssignment(
        { id: 'admin-user', role: UserRole.ADMIN },
        'ta-1',
        {
          expectedVersion: 1,
          reason: 'Habilitar creación de grupos docentes',
          canCreateGroups: true,
        },
        'idem-update-1'
      )
    ).resolves.toEqual(
      expect.objectContaining({
        id: 'ta-1',
        canCreateGroups: true,
        version: 2,
        correlationId: 'correlation-1',
      })
    );
    expect(commandSupport.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        action: 'updated',
        entityId: 'ta-1',
        previousValue: expect.objectContaining({
          validFrom: '2026-07-01',
          canCreateGroups: false,
          version: 1,
        }),
        newValue: expect.objectContaining({
          validFrom: '2026-07-01',
          canCreateGroups: true,
          version: 2,
        }),
      })
    );
    expect(commandSupport.enqueue).toHaveBeenCalledTimes(1);
    expect(commandSupport.completeIdempotent).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ id: 'idem-1' }),
      expect.objectContaining({ canCreateGroups: true, version: 2 })
    );
  });

  it('rechaza en el servicio a un docente antes de abrir la transacción de edición', async () => {
    const dataSource = { transaction: jest.fn() } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commands(),
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.updateTeachingAssignment(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'ta-1',
        {
          expectedVersion: 1,
          reason: 'Intento sin privilegios administrativos',
          canCreateGroups: true,
        },
        'idem-update-forbidden'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('no suspende una autorización con grupos o sesiones todavía activos', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM teaching_assignments ta')) {
          return [
            {
              id: 'ta-1',
              version: 3,
              status: TeachingAssignmentStatus.ACTIVE,
              academicYearId: 'year-1',
              teacherUserId: 'teacher-user',
            },
          ];
        }
        if (sql.includes('SELECT id FROM subject_assignments'))
          return [{ id: 'group-1' }];
        if (sql.includes('count(DISTINCT sa.id) FILTER')) {
          return [{ activeGroups: 1, activeSessions: 1 }];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commands(),
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.transitionTeachingAssignment(
        { id: 'admin-user', role: UserRole.ADMIN },
        'ta-1',
        TeachingAssignmentStatus.SUSPENDED,
        { expectedVersion: 3, reason: 'Cierre administrativo planificado' },
        'idem-suspend-1'
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'TEACHING_ASSIGNMENT_HAS_ACTIVE_DEPENDENCIES',
      }),
    });
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('UPDATE teaching_assignments')
      )
    ).toBe(false);
  });

  it('solo permite archivar grupos previamente finalizados', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (
          sql.includes('FROM subject_assignments sa') &&
          sql.includes('organizationVersion')
        ) {
          return [
            {
              id: 'group-1',
              organizationStatus: TeachingGroupStatus.DRAFT,
              organizationVersion: 2,
              academicYearId: 'year-1',
            },
          ];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commands(),
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.transitionGroup(
        { id: 'admin-user', role: UserRole.ADMIN },
        'group-1',
        TeachingGroupStatus.ARCHIVED,
        { expectedVersion: 2, reason: 'Archivo administrativo definitivo' },
        'idem-archive-1'
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('UPDATE subject_assignments')
      )
    ).toBe(false);
  });

  it('elimina de forma atómica una asignación sin grupos y conserva la auditoría', async () => {
    const commandSupport = commands();
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM teaching_assignments ta')) {
          return [
            {
              id: 'ta-1',
              version: 2,
              status: TeachingAssignmentStatus.DRAFT,
              academicYearId: 'year-1',
              teacherUserId: 'teacher-user',
              validFrom: '2026-09-01',
              validTo: '2027-06-30',
            },
          ];
        }
        if (sql.includes('SELECT id FROM subject_assignments')) return [];
        if (sql.includes('ARRAY(SELECT "classGroupId"')) {
          return [{ classGroupIds: [], timeSlotIds: [], classroomIds: [] }];
        }
        if (sql.includes('DELETE FROM teaching_assignments'))
          return [{ id: 'ta-1' }];
        if (sql.includes('DELETE FROM teaching_assignment_')) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commandSupport,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.deleteTeachingAssignment(
        { id: 'admin-user', role: UserRole.ADMIN },
        'ta-1',
        { expectedVersion: 2, reason: 'Asignación creada por error y sin uso' },
        'idem-delete-1'
      )
    ).resolves.toEqual(
      expect.objectContaining({
        id: 'ta-1',
        status: 'deleted',
        version: 3,
        correlationId: 'correlation-1',
      })
    );
    expect(commandSupport.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ action: 'deleted', entityId: 'ta-1' })
    );
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('DELETE FROM teaching_assignments')
      )
    ).toBe(true);
  });

  it('impide eliminar una asignación con cualquier grupo histórico vinculado', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM teaching_assignments ta')) {
          return [
            {
              id: 'ta-1',
              version: 2,
              status: TeachingAssignmentStatus.ARCHIVED,
              academicYearId: 'year-1',
              teacherUserId: 'teacher-user',
            },
          ];
        }
        if (sql.includes('SELECT id FROM subject_assignments'))
          return [{ id: 'group-1' }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      commands(),
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.deleteTeachingAssignment(
        { id: 'admin-user', role: UserRole.ADMIN },
        'ta-1',
        {
          expectedVersion: 2,
          reason: 'Intento de eliminar una asignación con historial',
        },
        'idem-delete-2'
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'TEACHING_ASSIGNMENT_DELETE_HAS_DEPENDENCIES',
      }),
    });
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('DELETE FROM teaching_assignments')
      )
    ).toBe(false);
  });
});
