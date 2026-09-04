import { ForbiddenException } from '@nestjs/common';
import { SchedulesController } from './schedules.controller';
import { UserRole } from '../users/entities/user.entity';

describe('SchedulesController object scope', () => {
  let schedulesService: any;
  let familyAccess: any;
  let teacherAccess: any;
  let academicScheduleQuery: any;
  let controller: SchedulesController;

  beforeEach(() => {
    schedulesService = {
      findAllScheduleSessions: jest.fn().mockResolvedValue([{ id: 'all' }]),
      findScheduleSessionsByTeacher: jest
        .fn()
        .mockResolvedValue([{ id: 'own-session' }]),
      findScheduleSessionsByClassGroup: jest.fn().mockResolvedValue([
        {
          id: 'own-group-session',
          subjectAssignment: { teacher: { id: 'teacher-own' } },
        },
        {
          id: 'foreign-group-session',
          subjectAssignment: { teacher: { id: 'teacher-foreign' } },
        },
      ]),
      findScheduleSessionsByTeacherAndClassroom: jest
        .fn()
        .mockResolvedValue([{ id: 'room-own' }]),
      findScheduleSessionsForStudentId: jest
        .fn()
        .mockResolvedValue([{ id: 'child-session' }]),
      getStudentWeeklyHours: jest
        .fn()
        .mockResolvedValue({ academicYearId: 'year-1', subjects: [] }),
      getScheduleGridRooms: jest.fn().mockResolvedValue({ sessions: [] }),
    };
    familyAccess = {
      canFamilyAccessStudent: jest.fn(
        async (_userId: string, id: string) => id === 'student-child'
      ),
    };
    teacherAccess = {
      canTeacherAccessClassGroup: jest.fn(
        async (_userId: string, id: string) => id === 'group-own'
      ),
      canTeacherAccessStudent: jest.fn(
        async (_userId: string, id: string) => id === 'student-own'
      ),
    };
    academicScheduleQuery = {
      filterCurrentStudentScheduleSessions: jest.fn(
        async (_studentIdentityId: string, sessions: any[]) => sessions
      ),
    };
    controller = new SchedulesController(
      schedulesService,
      familyAccess,
      teacherAccess,
      academicScheduleQuery
    );
  });

  it('el listado y la rejilla docente solo consultan sesiones propias', async () => {
    const req = {
      user: {
        role: UserRole.TEACHER,
        sub: 'teacher-user',
        teacherId: 'teacher-own',
      },
    };
    await expect(controller.findAllScheduleSessions(req)).resolves.toEqual([
      { id: 'own-session' },
    ]);
    expect(schedulesService.findScheduleSessionsByTeacher).toHaveBeenCalledWith(
      'teacher-own'
    );
    expect(schedulesService.findAllScheduleSessions).not.toHaveBeenCalled();

    await controller.getScheduleGridRooms('year-1', req);
    expect(schedulesService.getScheduleGridRooms).toHaveBeenCalledWith(
      'year-1',
      'teacher-own'
    );
  });

  it('rechaza profesor y grupo ajenos por URL directa', async () => {
    const req = {
      user: {
        role: UserRole.TEACHER,
        sub: 'teacher-user',
        teacherId: 'teacher-own',
      },
    };
    await expect(
      controller.findScheduleSessionsByTeacher('teacher-foreign', req)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.findScheduleSessionsByClassGroup('group-foreign', req)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      schedulesService.findScheduleSessionsByClassGroup
    ).not.toHaveBeenCalled();
  });

  it('en un grupo propio solo devuelve sesiones del profesor autenticado', async () => {
    const req = {
      user: {
        role: UserRole.TEACHER,
        sub: 'teacher-user',
        teacherId: 'teacher-own',
      },
    };
    const result = await controller.findScheduleSessionsByClassGroup(
      'group-own',
      req
    );
    expect(result.map((session: any) => session.id)).toEqual([
      'own-group-session',
    ]);
    expect(JSON.stringify(result)).not.toContain('teacher-foreign');
  });

  it('filtra consultas por aula al profesor autenticado', async () => {
    const req = {
      user: {
        role: UserRole.TEACHER,
        sub: 'teacher-user',
        teacherId: 'teacher-own',
      },
    };
    await controller.findScheduleSessionsByClassroom('room-1', req);
    expect(
      schedulesService.findScheduleSessionsByTeacherAndClassroom
    ).toHaveBeenCalledWith('teacher-own', 'room-1');
  });

  it('expone el horario de un hijo vinculado y rechaza otro studentId', async () => {
    const req = { user: { role: UserRole.FAMILY, sub: 'family-user' } };
    await expect(
      controller.findFamilyChildSchedule('student-child', req)
    ).resolves.toEqual([{ id: 'child-session' }]);
    expect(
      academicScheduleQuery.filterCurrentStudentScheduleSessions
    ).toHaveBeenCalledWith('student-child', [{ id: 'child-session' }]);
    await expect(
      controller.findFamilyChildSchedule('student-foreign', req)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      schedulesService.findScheduleSessionsForStudentId
    ).not.toHaveBeenCalledWith('student-foreign');
  });

  it('expone las horas semanales solo para un hijo vinculado', async () => {
    const req = { user: { role: UserRole.FAMILY, sub: 'family-user' } };

    await expect(
      controller.getStudentWeeklyHours('student-child', 'year-1', req)
    ).resolves.toEqual({ academicYearId: 'year-1', subjects: [] });
    expect(schedulesService.getStudentWeeklyHours).toHaveBeenCalledWith(
      'student-child',
      'year-1'
    );

    await expect(
      controller.getStudentWeeklyHours('student-foreign', 'year-1', req)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(schedulesService.getStudentWeeklyHours).not.toHaveBeenCalledWith(
      'student-foreign',
      'year-1'
    );
  });

  it('administración conserva el listado global', async () => {
    await expect(
      controller.findAllScheduleSessions({
        user: { role: UserRole.ADMIN, sub: 'admin' },
      })
    ).resolves.toEqual([{ id: 'all' }]);
  });
});
