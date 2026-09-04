import { TeachersController } from './teachers.controller';

describe('TeachersController profile honesty', () => {
  it('no deriva horarios ficticios de las asignaciones', async () => {
    const teacher: any = {
      id: 'teacher-1',
      employeeNumber: 'EMP-1',
      specialties: [],
      tutoredClasses: [],
      subjects: [],
      subjectAssignments: [{ id: 'assignment-1', weeklyHours: 5 }],
      user: { isActive: true, profile: {} },
    };
    const teachersService: any = {
      findByUserId: jest.fn().mockResolvedValue(teacher),
      getTeacherOverview: jest.fn().mockResolvedValue({
        academicYear: '2026-2027',
        kpis: { weeklyHours: 5, classes: 1, students: 0, subjects: 1 },
      }),
    };
    const controller = new TeachersController(teachersService, {} as any, {} as any);

    const result = await controller.getMe({ user: { sub: 'user-1' } });

    expect(teachersService.findByUserId).toHaveBeenCalledWith('user-1');
    expect(result).not.toHaveProperty('schedules');
    expect(result.statistics.weeklyHours).toBe(5);
  });
});
