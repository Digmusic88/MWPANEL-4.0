import { TasksService } from './tasks.service';

function createQueryBuilder() {
  const qb: any = {};
  [
    'leftJoinAndSelect',
    'innerJoinAndSelect',
    'where',
    'andWhere',
    'setParameter',
    'orderBy',
    'take',
    'skip',
    'limit',
  ].forEach(method => {
    qb[method] = jest.fn().mockReturnValue(qb);
  });
  qb.getManyAndCount = jest.fn().mockResolvedValue([[], 0]);
  qb.getMany = jest.fn().mockResolvedValue([]);
  return qb;
}

function buildService(currentAcademicYearId: string | null = 'year-current') {
  const qb = createQueryBuilder();
  const service = Object.create(TasksService.prototype) as any;

  service.currentAcademicYearService = {
    getCurrentId: jest.fn().mockResolvedValue(currentAcademicYearId),
  };
  service.teachersRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }),
  };
  service.tasksRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(qb),
    find: jest.fn().mockResolvedValue([]),
  };
  service.submissionsRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(qb),
  };
  service.dataSource = {
    query: jest.fn().mockResolvedValue([{ id: 'group-1' }]),
  };
  service.resolveStudentIdFromUserId = jest
    .fn()
    .mockResolvedValue('student-1');

  return { service, qb };
}

describe('TasksService — visibilidad por curso académico', () => {
  it('limita el listado docente al curso actual por defecto', async () => {
    const { service, qb } = buildService();

    await service.findAllByTeacher('user-1', {});

    expect(qb.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-current' },
    );
  });

  it('conserva la consulta histórica explícita del listado docente', async () => {
    const { service, qb } = buildService();

    await service.findAllByTeacher('user-1', {
      academicYearId: 'year-history',
    });

    expect(service.currentAcademicYearService.getCurrentId).not.toHaveBeenCalled();
    expect(qb.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-history' },
    );
  });

  it('cierra de forma segura el listado docente si no hay curso actual', async () => {
    const { service } = buildService(null);

    await expect(service.findAllByTeacher('user-1', {})).resolves.toEqual({
      tasks: [],
      total: 0,
    });
    expect(service.tasksRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('limita las estadísticas docentes al curso actual', async () => {
    const { service, qb } = buildService();

    await service.getTeacherStatistics('user-1');

    expect(qb.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-current' },
    );
  });

  it('devuelve estadísticas docentes vacías si no hay curso actual', async () => {
    const { service } = buildService(null);

    const result = await service.getTeacherStatistics('user-1');

    expect(result.totalTasks).toBe(0);
    expect(result.totalSubmissions).toBe(0);
    expect(service.tasksRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('limita las estadísticas del alumno y su próxima entrega al curso actual', async () => {
    const { service, qb } = buildService();

    await service.getStudentStatistics('user-1');

    expect(qb.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-current' },
    );
  });

  it('devuelve estadísticas del alumno vacías si no hay curso actual', async () => {
    const { service } = buildService(null);

    await expect(service.getStudentStatistics('user-1')).resolves.toEqual({
      totalAssigned: 0,
      submitted: 0,
      pending: 0,
      graded: 0,
      lateSubmissions: 0,
      averageGrade: 0,
      submissionRate: 0,
      nextDueDate: null,
    });
    expect(service.submissionsRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('limita el widget pendiente al curso actual', async () => {
    const { service, qb } = buildService();

    await service.getStudentPendingTasksWidget('user-1');

    expect(qb.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-current' },
    );
  });

  it('no consulta grupos ni tareas del widget si no hay curso actual', async () => {
    const { service } = buildService(null);

    await expect(
      service.getStudentPendingTasksWidget('user-1'),
    ).resolves.toEqual([]);
    expect(service.dataSource.query).not.toHaveBeenCalled();
    expect(service.tasksRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('limita próximos vencimientos y falla cerrado sin curso actual', async () => {
    const current = buildService();
    await current.service.getUpcomingDeadlines('teacher-1');
    expect(current.service.tasksRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          teacherId: 'teacher-1',
          academicYearId: 'year-current',
        }),
      }),
    );

    const withoutCurrent = buildService(null);
    await expect(
      withoutCurrent.service.getUpcomingDeadlines('teacher-1'),
    ).resolves.toEqual([]);
    expect(withoutCurrent.service.tasksRepository.find).not.toHaveBeenCalled();
  });
});
