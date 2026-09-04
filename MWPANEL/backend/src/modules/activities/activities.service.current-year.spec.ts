import { ActivitiesService } from './activities.service';

describe('ActivitiesService teacher assignments academic-year visibility', () => {
  const build = (options?: { currentYearId?: string | null; role?: string }) => {
    const assignments = {
      find: jest.fn().mockResolvedValue([]),
    };
    const current = {
      getCurrentId: jest
        .fn()
        .mockResolvedValue(options?.currentYearId === undefined ? 'year-current' : options.currentYearId),
    };
    const users = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1', role: options?.role || 'teacher' }),
    };
    const service: any = Object.create(ActivitiesService.prototype);
    service.subjectAssignmentsRepository = assignments;
    service.currentAcademicYearService = current;
    service.usersRepository = users;
    service.getTeacherIdFromUserId = jest.fn().mockResolvedValue('teacher-1');
    return { service: service as ActivitiesService, assignments, current };
  };

  it('el cuaderno docente usa solo el año actual cuando no se solicita histórico', async () => {
    const { service, assignments, current } = build();

    await service.getTeacherSubjectAssignments('teacher-1');

    expect(current.getCurrentId).toHaveBeenCalledTimes(1);
    expect(assignments.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teacher: { id: 'teacher-1' },
          academicYear: { id: 'year-current' },
        },
      }),
    );
  });

  it('permite consultar un año histórico solo cuando se pasa explícitamente', async () => {
    const { service, assignments, current } = build();

    await service.getTeacherSubjectAssignments('teacher-1', 'year-history');

    expect(current.getCurrentId).not.toHaveBeenCalled();
    expect(assignments.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teacher: { id: 'teacher-1' },
          academicYear: { id: 'year-history' },
        },
      }),
    );
  });

  it('no mezcla todos los cursos si no existe un año actual configurado', async () => {
    const { service, assignments } = build({ currentYearId: null });

    await expect(
      service.getTeacherSubjectAssignments('teacher-1'),
    ).resolves.toEqual([]);
    expect(assignments.find).not.toHaveBeenCalled();
  });

  it('aplica el mismo alcance de año al cuaderno abierto por administración', async () => {
    const { service, assignments } = build({ role: 'admin' });

    await service.getTeacherSubjectAssignmentsByUserId('admin-1');

    expect(assignments.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { academicYear: { id: 'year-current' } },
      }),
    );
  });
});
