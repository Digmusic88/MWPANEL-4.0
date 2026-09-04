import { NotFoundException } from '@nestjs/common';
import { TeachersService } from './teachers.service';

describe('TeachersService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true, profile: { firstName: 'F', lastName: 'L' } } });
  const inactive = (id: string) => ({ id, user: { isActive: false, profile: { firstName: 'F', lastName: 'L' } } });
  const teacherFixture = () => ({
    id: 't1',
    specialties: [],
    employeeNumber: 'E1',
    user: { id: 'u1', email: 'x@x.com', role: 'teacher', isActive: true, profile: {}, lastLoginAt: null },
    subjects: [],
    subjectAssignments: [],
    tutoredClasses: [
      { id: 'cg1', name: 'Grupo 1', section: 'A', students: [active('a1'), inactive('a2')] },
    ],
    updatedAt: new Date(),
  });

  it('getTeacherDashboard cuenta y lista solo alumnos activos', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };

    const dashboard = await service.getTeacherDashboard('u1');

    expect(dashboard.summary.totalStudents).toBe(1);
    expect(dashboard.classes[0].students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getTeacherOverview cuenta solo alumnos activos en kpis.totalStudents', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };
    service.usersRepository = { findOne: jest.fn() };
    service.currentAcademicYearService = {
      getCurrentId: jest.fn().mockResolvedValue('year-current'),
      getCurrentName: jest.fn().mockResolvedValue('2026-2027'),
    };
    service.teachersRepository.manager = {
      query: jest.fn()
        .mockResolvedValueOnce([{
          totalClasses: 2,
          totalStudents: 1,
          totalSubjects: 1,
          weeklyHours: '3.17',
        }])
        .mockResolvedValueOnce([{ n: 0 }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]),
    };

    const overview = await service.getTeacherOverview('u1');

    expect(overview.kpis.totalStudents).toBe(1);
    expect(overview.kpis).toEqual({
      totalClasses: 2,
      totalStudents: 1,
      totalSubjects: 1,
      weeklyHours: 3.17,
    });
    expect(overview.academicYear).toBe('2026-2027');
    const metricsSql = service.teachersRepository.manager.query.mock.calls[0][0];
    expect(metricsSql).toContain('sa."academicYearId" = $2');
    expect(metricsSql).toContain('subject_group_memberships');
    expect(metricsSql).toContain('schedule_sessions');
  });

  it('findByUserId devuelve tutoredClasses con solo alumnos activos', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };
    service.currentAcademicYearService = {
      getCurrentId: jest.fn().mockResolvedValue('year-current'),
    };

    const teacher = await service.findByUserId('u1');

    expect(teacher.tutoredClasses[0].students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getTeacherStatistics cuenta solo alumnos activos en totalStudents', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };

    const stats = await service.getTeacherStatistics('u1');

    expect(stats.totalStudents).toBe(1);
  });

  it('findByUserId sigue lanzando NotFoundException si no hay profesor', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(null) };

    await expect(service.findByUserId('u1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
