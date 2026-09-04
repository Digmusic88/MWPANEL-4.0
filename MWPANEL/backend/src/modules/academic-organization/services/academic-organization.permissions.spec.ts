import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { AcademicOrganizationService } from './academic-organization.service';

describe('AcademicOrganizationService permissions', () => {
  it('acepta los límites inclusivos del curso cuando PostgreSQL devuelve objetos Date', async () => {
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          {
            startDate: new Date(2026, 6, 1),
            endDate: new Date(2027, 5, 30),
            isArchived: false,
            teacherUserId: 'teacher-user',
            teacherActive: true,
            subjectExists: true,
            subjectCourseId: null,
          },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'assignment-1' }]),
    } as any;
    const commands = {
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue(undefined),
      enqueue: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicOrganizationService(
      {} as any,
      commands,
      {} as any,
      {} as any
    );

    await expect(
      service.createTeachingAssignmentInTransaction(
        manager,
        { id: 'admin-user', role: UserRole.ADMIN },
        {
          academicYearId: 'year-2026',
          subjectId: 'subject-1',
          teacherId: 'teacher-1',
          classGroupIds: [],
          timeSlotIds: [],
          classroomIds: [],
          validFrom: '2026-07-01',
          validTo: '2027-06-30',
          reason: '  Alta administrativa ordinaria  ',
        }
      )
    ).resolves.toEqual(
      expect.objectContaining({
        id: 'assignment-1',
        correlationId: 'correlation-1',
      })
    );
    expect(commands.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ reason: 'Alta administrativa ordinaria' })
    );
  });

  it.each([
    ['2026-06-30', '2027-06-30'],
    ['2026-07-01', '2027-07-01'],
  ])(
    'rechaza la vigencia %s a %s fuera de un curso devuelto como Date',
    async (validFrom, validTo) => {
      const manager = {
        query: jest.fn().mockResolvedValueOnce([
          {
            startDate: new Date(2026, 6, 1),
            endDate: new Date(2027, 5, 30),
            isArchived: false,
            teacherUserId: 'teacher-user',
            teacherActive: true,
            subjectExists: true,
            subjectCourseId: null,
          },
        ]),
      } as any;
      const service = new AcademicOrganizationService(
        {} as any,
        { lockResources: jest.fn().mockResolvedValue(undefined) } as any,
        {} as any,
        {} as any
      );

      await expect(
        service.createTeachingAssignmentInTransaction(
          manager,
          { id: 'admin-user', role: UserRole.ADMIN },
          {
            academicYearId: 'year-2026',
            subjectId: 'subject-1',
            teacherId: 'teacher-1',
            classGroupIds: [],
            timeSlotIds: [],
            classroomIds: [],
            validFrom,
            validTo,
            reason: 'Alta administrativa ordinaria',
          }
        )
      ).rejects.toThrow(
        'La vigencia debe quedar dentro del periodo autorizado'
      );
    }
  );

  it.each(['suspended', 'ended', 'archived'])(
    'impide crear grupos sobre una asignación %s también a Administración',
    async status => {
      const manager = {
        query: jest.fn().mockResolvedValueOnce([
          {
            id: 'assignment-1',
            status,
            teacherId: 'teacher-1',
            canCreateGroups: true,
            validFrom: '2026-09-01',
            validTo: '2027-06-30',
          },
        ]),
      } as any;
      const service = new AcademicOrganizationService(
        {} as any,
        { lockResources: jest.fn().mockResolvedValue(undefined) } as any,
        {} as any,
        {} as any
      );

      await expect(
        service.createGroupInTransaction(
          manager,
          { id: 'admin-user', role: UserRole.ADMIN },
          {
            teachingAssignmentId: 'assignment-1',
            name: 'Matemáticas A',
            baseClassGroupIds: [],
            validFrom: '2026-09-01',
            validTo: '2027-06-30',
            reason: 'Alta administrativa ordinaria',
          }
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.query).toHaveBeenCalledTimes(1);
    }
  );

  it('mantiene la exigencia de asignación activa para que un profesor cree el grupo', async () => {
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'assignment-1',
            status: 'draft',
            teacherId: 'teacher-1',
            teacherUserId: 'teacher-user',
            canCreateGroups: true,
            validFrom: '2026-09-01',
            validTo: '2027-06-30',
          },
        ])
        .mockResolvedValueOnce([{ id: 'teacher-1' }]),
    } as any;
    const service = new AcademicOrganizationService(
      {} as any,
      { lockResources: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
      {} as any
    );

    await expect(
      service.createGroupInTransaction(
        manager,
        { id: 'teacher-user', role: UserRole.TEACHER },
        {
          teachingAssignmentId: 'assignment-1',
          name: 'Matemáticas A',
          baseClassGroupIds: [],
          validFrom: '2026-09-01',
          validTo: '2027-06-30',
          reason: 'Alta docente ordinaria',
        }
      )
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rechaza grupos base que no pertenecen al curso de la asignatura', async () => {
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          {
            startDate: '2026-09-01',
            endDate: '2027-06-30',
            isArchived: false,
            teacherUserId: 'teacher-user',
            teacherActive: true,
            subjectExists: true,
            subjectCourseId: 'course-5',
          },
        ])
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([{ count: 0 }]),
    } as any;
    const commands = {
      lockResources: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicOrganizationService(
      {} as any,
      commands,
      {} as any,
      {} as any
    );

    await expect(
      service.createTeachingAssignmentInTransaction(
        manager,
        { id: 'admin-user', role: UserRole.ADMIN },
        {
          academicYearId: 'year-1',
          subjectId: 'subject-5',
          teacherId: 'teacher-1',
          classGroupIds: ['group-course-4'],
          timeSlotIds: [],
          classroomIds: [],
          validFrom: '2026-09-01',
          validTo: '2027-06-30',
          reason: 'Alta administrativa comprobada',
        }
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.query.mock.calls[2][0]).toContain('class_group_courses');
    expect(manager.query.mock.calls[2][1]).toEqual([
      ['group-course-4'],
      'year-1',
      'course-5',
    ]);
  });

  it('deniega en el servicio el acceso familiar a un menor no vinculado', async () => {
    const dataSource = {
      query: jest.fn(),
      manager: { query: jest.fn() },
    } as any;
    const familyAccess = {
      canFamilyAccessStudent: jest.fn().mockResolvedValue(false),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      {} as any,
      familyAccess
    );

    await expect(
      service.listGroups(
        { id: 'family-user', role: UserRole.FAMILY },
        { academicYearId: 'year-1', selectedStudentId: 'student-other' }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('devuelve teachingAssignmentId y permisos derivados de la autorización del profesor', async () => {
    const dataSource = {
      manager: { query: jest.fn() },
      query: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'group-1' }])
        .mockResolvedValueOnce([{ total: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'group-1',
            name: 'Matemáticas A',
            teachingAssignmentId: 'teaching-1',
            authorizationTeacherUserId: 'teacher-user',
            canCreateGroups: true,
            canManageMemberships: true,
            canManageSchedule: false,
          },
        ]),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      {} as any,
      { canFamilyAccessStudent: jest.fn() } as any
    );
    const result = await service.listGroups(
      { id: 'teacher-user', role: UserRole.TEACHER },
      { academicYearId: 'year-1' }
    );
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        teachingAssignmentId: 'teaching-1',
        capabilities: {
          createGroups: true,
          manageMemberships: true,
          manageSchedule: false,
        },
        permissions: expect.objectContaining({
          manageMemberships: true,
          manageSchedule: false,
        }),
      })
    );
    const scopeSql = dataSource.query.mock.calls[0][0] as string;
    expect(scopeSql).toContain('sgt."effectiveFrom" <= $3::date');
    expect(scopeSql).toContain(
      'sgt."effectiveTo" IS NULL OR $3::date < sgt."effectiveTo"'
    );
    expect(scopeSql).toContain(
      'COALESCE(sa."validFrom", $3::date) <= $3::date'
    );
    expect(dataSource.query.mock.calls[0][1]).toEqual([
      'year-1',
      'teacher-user',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    ]);
  });

  it('reutiliza la capacidad canManageSchedule para el permiso contextual del titular', async () => {
    const dataSource = {
      manager: { query: jest.fn() },
      query: jest.fn(),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      {} as any,
      { canFamilyAccessStudent: jest.fn() } as any
    );
    const executor = {
      query: jest.fn().mockResolvedValue([{ allowed: 1 }]),
    } as any;
    await expect(
      service.canManageSchedule(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'group-1',
        executor
      )
    ).resolves.toBe(true);
    expect(executor.query.mock.calls[0][0]).toContain(
      'ta."canManageSchedule" = true'
    );
    expect(executor.query.mock.calls[0][0]).toContain(
      'ta."validFrom" <= $3::date'
    );
    expect(executor.query.mock.calls[0][0]).toContain(
      'COALESCE(sa."validFrom", ta."validFrom") <= $3::date'
    );
    expect(executor.query.mock.calls[0][1]).toEqual([
      'group-1',
      'teacher-user',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    ]);
  });

  it('construye la bolsa docente general con todos los alumnos activos del centro', async () => {
    const managerQuery = jest.fn().mockResolvedValueOnce([{ allowed: 1 }]);
    const dataSource = {
      manager: { query: managerQuery },
      query: jest
        .fn()
        .mockResolvedValueOnce([{ total: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'student-1',
            displayName: 'Ana Alumna',
            alreadyMember: false,
          },
        ]),
    } as any;
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'group-1',
        academicYearId: 'year-1',
        validFrom: '2026-09-01',
        validTo: '2027-06-30',
        yearStartDate: '2026-09-01',
        yearEndDate: '2027-06-30',
        organizationStatus: 'active',
        yearArchived: false,
      }),
      previewStudentMembership: jest.fn().mockResolvedValue({ conflicts: [] }),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      schedules,
      { canFamilyAccessStudent: jest.fn() } as any
    );

    const result = await service.getStudentPool(
      { id: 'teacher-user', role: UserRole.TEACHER },
      'group-1',
      { effectiveFrom: '2026-10-15' }
    );

    expect(result.items[0]).toEqual(
      expect.objectContaining({ id: 'student-1', available: true })
    );
    const poolSql = dataSource.query.mock.calls[0][0] as string;
    expect(poolSql).toContain('u."isActive" = true');
    expect(poolSql).not.toContain('teacher_student_access');
    expect(poolSql).not.toContain('class_students scoped_student');
    expect(dataSource.query.mock.calls[0][1]).toEqual([]);
    expect(schedules.previewStudentMembership).toHaveBeenCalledWith(
      'student-1',
      'group-1',
      '2026-10-15'
    );
  });

  it('no enlaza parámetros inexistentes al consultar la bolsa como administrador sin filtros', async () => {
    const dataSource = {
      manager: { query: jest.fn() },
      query: jest
        .fn()
        .mockResolvedValueOnce([{ total: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'student-1',
            displayName: 'Ana Alumna',
            alreadyMember: true,
          },
        ]),
    } as any;
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'group-1',
        academicYearId: 'year-1',
        validFrom: '2026-09-01',
        validTo: '2027-06-30',
        yearStartDate: '2026-09-01',
        yearEndDate: '2027-06-30',
        organizationStatus: 'active',
        yearArchived: false,
      }),
      previewStudentMembership: jest.fn(),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      schedules,
      { canFamilyAccessStudent: jest.fn() } as any
    );

    await expect(
      service.getStudentPool(
        { id: 'admin-user', role: UserRole.ADMIN },
        'group-1',
        {
          query: '',
          effectiveFrom: '2026-09-02',
          limit: 25,
          offset: 0,
        }
      )
    ).resolves.toEqual(
      expect.objectContaining({ total: 1, limit: 25, offset: 0 })
    );

    expect(dataSource.query.mock.calls[0][1]).toEqual([]);
    expect(dataSource.query.mock.calls[1][1]).toEqual(['group-1', 25, 0]);
    expect(schedules.previewStudentMembership).not.toHaveBeenCalled();
  });

  it('devuelve el nombre legible del profesor junto a cada asignación', async () => {
    const dataSource = {
      manager: { query: jest.fn() },
      query: jest
        .fn()
        .mockResolvedValueOnce([{ total: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'assignment-1',
            subjectName: 'Matemáticas',
            teacherDisplayName: 'Ada Lovelace',
          },
        ]),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      {} as any,
      { canFamilyAccessStudent: jest.fn() } as any
    );

    const result = await service.listTeachingAssignments(
      { id: 'admin-user', role: UserRole.ADMIN },
      'year-1'
    );

    expect(result.items[0].teacherDisplayName).toBe('Ada Lovelace');
    const listSql = dataSource.query.mock.calls[1][0] as string;
    expect(listSql).toContain('AS "teacherDisplayName"');
    expect(listSql).toContain('LEFT JOIN user_profiles teacher_profile');
  });

  it('expone el id del vínculo docente separado del teacherId en el contexto', async () => {
    const dataSource = {
      manager: { query: jest.fn() },
      query: jest.fn(async (sql: string) => {
        if (sql.includes('teacher_links')) {
          return [
            {
              id: 'link-1',
              teacherId: 'teacher-1',
              role: 'co_teacher',
              status: 'active',
              version: 7,
            },
          ];
        }
        if (sql.includes('FROM schedule_sessions')) return [];
        if (sql.includes('FROM subject_group_memberships')) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'group-1',
        name: 'Grupo A',
        subjectId: 'subject-1',
        subjectName: 'Materia',
        academicYearId: 'year-1',
        organizationStatus: 'active',
        organizationVersion: 7,
      }),
    } as any;
    const service = new AcademicOrganizationService(
      dataSource,
      {} as any,
      schedules,
      { canFamilyAccessStudent: jest.fn() } as any
    );
    const result = await service.getGroupContext(
      { id: 'admin-user', role: UserRole.ADMIN },
      'group-1'
    );
    expect(result.teachers[0]).toEqual(
      expect.objectContaining({
        id: 'link-1',
        teacherId: 'teacher-1',
        status: 'active',
        version: 7,
      })
    );
    const sql = dataSource.query.mock.calls[0][0] as string;
    expect(sql).toContain('SELECT sgt.id, sgt."teacherId"');
    expect(sql).toContain('NOT EXISTS');
  });
});
