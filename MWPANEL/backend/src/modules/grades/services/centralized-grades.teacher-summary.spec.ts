import { CentralizedGradesService } from './centralized-grades.service';
import { GradePeriod } from '../entities/centralized-grade.entity';

describe('CentralizedGradesService teacher summary', () => {
  const makeService = (rows: any[], uniqueStudents: number) => {
    const query = jest.fn()
      .mockResolvedValueOnce(rows)
      .mockResolvedValueOnce([{ count: uniqueStudents }]);
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    Object.assign(service as any, {
      centralizedGradeRepository: { query },
      logger: { log: jest.fn(), error: jest.fn() },
    });
    return { service, query };
  };

  it('mantiene asignaturas sin notas y usa la matrícula real del curso actual', async () => {
    const { service, query } = makeService([{
      id: null,
      final_grade: null,
      student_id: null,
      subject_id: 'subject-1',
      subject_name: 'Matemáticas',
      subject_code: 'MAT',
      subject_assignment_id: 'assignment-1',
      class_group_name: 'Grupo 1',
      roster_student_count: '13',
    }], 13);

    const result = await service.getTeacherGradesSummary('teacher-1', GradePeriod.CONTINUOUS);

    expect(result.totalStudents).toBe(13);
    expect(result.subjectSummaries[0].studentCount).toBe(13);
    expect(result.overallAverage).toBeNull();
    expect(result.isEmpty).toBe(true);
    expect(query.mock.calls[0][0]).toContain('ay."isCurrent" = true');
    expect(query.mock.calls[0][0]).toContain('subject_assignment_students');
  });

  it('conserva un cero como calificación existente, no como ausencia', async () => {
    const { service } = makeService([{
      id: 'grade-1',
      final_grade: 0,
      student_id: 'student-1',
      subject_id: 'subject-1',
      subject_name: 'Matemáticas',
      subject_code: 'MAT',
      subject_assignment_id: 'assignment-1',
      class_group_name: 'Grupo 1',
      roster_student_count: '1',
    }], 1);

    const result = await service.getTeacherGradesSummary('teacher-1', GradePeriod.CONTINUOUS);

    expect(result.overallAverage).toBe(0);
    expect(result.subjectSummaries[0].averageGrade).toBe(0);
    expect(result.subjectSummaries[0].passingRate).toBe(0);
    expect(result.isEmpty).toBe(false);
  });
});

describe('CentralizedGradesService assignment roster', () => {
  it('une grupo legacy, grupos múltiples y alumnado explícito sin duplicados', async () => {
    const where = jest.fn().mockReturnThis();
    const getMany = jest.fn().mockResolvedValue([
      { id: 'student-shared' },
      { id: 'student-grouped' },
    ]);
    const innerJoin = jest.fn().mockReturnThis();
    const leftJoinAndSelect = jest.fn().mockReturnThis();
    const andWhere = jest.fn().mockReturnThis();
    const createQueryBuilder = jest.fn().mockReturnValue({ innerJoin, leftJoinAndSelect, where, andWhere, getMany });
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    Object.assign(service as any, {
      subjectAssignmentRepository: {
        findOne: jest.fn().mockResolvedValue({
          classGroup: { id: 'group-legacy' },
          classGroups: [{ id: 'group-legacy' }, { id: 'group-flexible' }],
          students: [
            { id: 'student-direct', user: { isActive: true } },
            { id: 'student-shared', user: { isActive: true } },
          ],
        }),
      },
      studentRepository: { createQueryBuilder },
      logger: { log: jest.fn(), error: jest.fn() },
    });

    const students = await service.getStudentsForSubjectAssignment('assignment-1');

    expect(students.map(student => student.id).sort()).toEqual([
      'student-direct',
      'student-grouped',
      'student-shared',
    ]);
    expect(where).toHaveBeenCalledWith(
      'classGroup.id IN (:...groupIds)',
      { groupIds: ['group-legacy', 'group-flexible'] },
    );
  });

  it('admite asignaciones compuestas únicamente por alumnado explícito', async () => {
    const createQueryBuilder = jest.fn();
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    Object.assign(service as any, {
      subjectAssignmentRepository: {
        findOne: jest.fn().mockResolvedValue({
          classGroup: null,
          classGroups: [],
          students: [{ id: 'student-direct', user: { isActive: true } }],
        }),
      },
      studentRepository: { createQueryBuilder },
      logger: { log: jest.fn(), error: jest.fn() },
    });

    await expect(service.getStudentsForSubjectAssignment('assignment-1'))
      .resolves.toEqual([{ id: 'student-direct', user: { isActive: true } }]);
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });

  it('el cálculo masivo reutiliza la matrícula flexible y excluye cuentas inactivas', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    const getStudentsForSubjectAssignment = jest.fn().mockResolvedValue([
      { id: 'active-1', user: { isActive: true } },
      { id: 'inactive-1', user: { isActive: false } },
      { id: 'active-2', user: { isActive: true } },
    ]);
    const calculateCentralizedGrade = jest.fn().mockImplementation(({ studentId }) => Promise.resolve({
      centralizedGrade: { getFamilySummary: () => ({ studentId }) },
    }));
    Object.assign(service as any, {
      getStudentsForSubjectAssignment,
      calculateCentralizedGrade,
      logger: { log: jest.fn(), error: jest.fn() },
    });

    const result = await service.bulkCalculateGrades({
      subjectAssignmentId: 'assignment-1',
      period: GradePeriod.CONTINUOUS,
    }, 'user-1');

    expect(getStudentsForSubjectAssignment).toHaveBeenCalledWith('assignment-1');
    expect(calculateCentralizedGrade.mock.calls.map(([request]) => request.studentId))
      .toEqual(['active-1', 'active-2']);
    expect(result).toHaveLength(2);
  });

  it('rechaza identificadores explícitos ajenos a la asignación', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    const calculateCentralizedGrade = jest.fn();
    Object.assign(service as any, {
      getStudentsForSubjectAssignment: jest.fn().mockResolvedValue([
        { id: 'enrolled-1', user: { isActive: true } },
      ]),
      calculateCentralizedGrade,
      logger: { log: jest.fn(), error: jest.fn() },
    });

    await expect(service.bulkCalculateGrades({
      subjectAssignmentId: 'assignment-1',
      studentIds: ['enrolled-1', 'outsider-1'],
    }, 'user-1')).rejects.toThrow('no pertenecen a la asignación');
    expect(calculateCentralizedGrade).not.toHaveBeenCalled();
  });

  it('el cálculo individual rechaza alumnado ajeno antes de leer sus notas', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    const getGradeConfiguration = jest.fn();
    Object.assign(service as any, {
      getStudentsForSubjectAssignment: jest.fn().mockResolvedValue([
        { id: 'enrolled-1', user: { isActive: true } },
      ]),
      getGradeConfiguration,
      logger: { log: jest.fn(), error: jest.fn() },
    });

    await expect(service.calculateCentralizedGrade({
      subjectAssignmentId: 'assignment-1',
      studentId: 'outsider-1',
    })).rejects.toThrow('no pertenece a esta asignación');
    expect(getGradeConfiguration).not.toHaveBeenCalled();
  });
});

describe('CentralizedGradesService teacher/student access', () => {
  it('consulta membresía flexible exclusivamente en el curso actual', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    Object.assign(service as any, { subjectAssignmentRepository: { query } });

    await expect(service.verifyTeacherAccess('teacher-1', 'student-1')).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('academic_year."isCurrent" = true'),
      ['teacher-1', 'student-1'],
    );
    expect(query.mock.calls[0][0]).toContain('subject_assignment_class_groups');
    expect(query.mock.calls[0][0]).toContain('subject_assignment_students');
  });

  it('deniega el acceso cuando ninguna asignación vigente contiene al alumno', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
    Object.assign(service as any, {
      subjectAssignmentRepository: { query: jest.fn().mockResolvedValue([]) },
    });

    await expect(service.verifyTeacherAccess('teacher-1', 'student-other')).resolves.toBe(false);
  });
});

describe('CentralizedGradesService grade persistence', () => {
  it.each([NaN, Infinity, -1, 101, null])(
    'no convierte un resultado inválido (%p) en una nota cero',
    async invalidGrade => {
      const findOne = jest.fn();
      const service = Object.create(CentralizedGradesService.prototype) as CentralizedGradesService;
      Object.assign(service as any, {
        centralizedGradeRepository: { findOne },
        logger: { log: jest.fn(), error: jest.fn() },
      });

      await expect((service as any).saveOrUpdateCentralizedGrade({ finalGrade: invalidGrade }))
        .rejects.toThrow('calificación inválida');
      expect(findOne).not.toHaveBeenCalled();
    },
  );
});
