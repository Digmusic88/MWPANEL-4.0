import { UnifiedGradingProductionController } from './unified-grading-production.controller';
import { UserRole } from '../../users/entities/user.entity';

describe('UnifiedGradingProductionController real reports', () => {
  const controller = new UnifiedGradingProductionController(
    {} as any, {} as any, {} as any, {} as any, {} as any,
    {} as any, {} as any, {} as any, {} as any,
  );
  const req = { user: { role: UserRole.ADMIN, id: 'admin-1' } };
  const grades = [
    { id: 'g1', source: 'exam_grades', studentId: 's1', studentName: 'Alumno Uno', subjectId: 'm1', subjectName: 'Lengua', originalValue: 75, enteredValue: 15, enteredScale: 20, createdAt: new Date() },
    { id: 'g2', source: 'task_submissions', studentId: 's2', studentName: 'Alumno Dos', subjectId: 'm1', subjectName: 'Lengua', originalValue: 95, enteredValue: 95, enteredScale: 100, createdAt: new Date() },
  ];

  beforeEach(() => {
    jest.spyOn(controller as any, 'fetchAllExistingGrades').mockResolvedValue(grades);
    jest.spyOn(controller as any, 'scopeGradesForRequest').mockImplementation(async (_req, rows) => rows);
  });

  afterEach(() => jest.restoreAllMocks());

  it('calcula analytics desde filas reales sin totales inventados', async () => {
    const result = await controller.getAnalytics(req);
    expect(result.statistics.totalGrades).toBe(2);
    expect(result.statistics.averageGrade).toBe(85);
    expect(result.statistics.sourceBreakdown).toEqual({ exam_grades: 1, task_submissions: 1 });
  });

  it('conserva nota original, centro y LOMLOE en el informe detallado', async () => {
    const result = await controller.getDetailedReport(req);
    expect(result.data.grades[0]).toMatchObject({
      enteredValue: 15,
      enteredScale: 20,
      centerGrade: 75,
      lomloeGrade: 7.5,
    });
  });

  it('genera CSV con los datos reales y ambas escalas', async () => {
    const result = await controller.getSummaryReport(req, 'csv');
    expect('content' in result).toBe(true);
    if (!('content' in result)) {
      throw new Error('El informe solicitado no se generó en formato CSV');
    }
    expect(result.content).toContain('CenterGrade,OriginalGrade,OriginalScale');
    expect(result.content).toContain('"75","15","20"');
    expect(result.content).not.toContain('Ana García');
  });

  it('proyecta proporcionalmente a LOMLOE sin redondear a enteros', async () => {
    await expect(controller.convertGrade({ value: 75, fromScale: 'standard', toScale: 'numeric_10' }))
      .resolves.toMatchObject({ convertedValue: 7.5 });
    await expect(controller.convertGrade({ value: 0, fromScale: 'standard', toScale: 'numeric_10' }))
      .resolves.toMatchObject({ convertedValue: 0 });
  });

  it('rechaza valores fuera de su escala original', async () => {
    await expect(controller.convertGrade({ value: 15, fromScale: 'numeric_10', toScale: 'standard' }))
      .rejects.toThrow('Valor fuera de la escala');
  });
});

describe('UnifiedGradingProductionController custom scales', () => {
  const existingScale: any = {
    id: 'scale-1',
    name: 'Escala anterior',
    scale_type: 'numeric',
    description: '',
    created_by_id: 'teacher-1',
    is_default: false,
    is_active: true,
    conversion_rules: { formula: 'linear_mapping', min_input: 0, max_input: 20, steps: [] },
  };
  const scaleRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const controller = new UnifiedGradingProductionController(
    {} as any, {} as any, scaleRepository as any, {} as any, {} as any,
    {} as any, {} as any, {} as any, {} as any,
  );
  const input = {
    name: 'Escala 0-20',
    type: 'numeric' as const,
    description: 'Escala propia del centro',
    minValue: 0,
    maxValue: 20,
    steps: [
      { min: 0, max: 9, label: 'Insuficiente' },
      { min: 10, max: 20, label: 'Superado' },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    scaleRepository.findOne.mockResolvedValue({ ...existingScale, conversion_rules: { ...existingScale.conversion_rules } });
    scaleRepository.save.mockImplementation(async (scale) => scale);
  });

  it('permite al creador actualizar la escala original sin convertirla a 0-100', async () => {
    const result = await controller.updateCustomScale(
      'scale-1',
      input,
      { user: { role: UserRole.TEACHER, id: 'teacher-1' } },
    );

    expect(result.scale).toMatchObject({ minValue: 0, maxValue: 20 });
    expect(scaleRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      conversion_rules: expect.objectContaining({ min_input: 0, max_input: 20 }),
    }));
  });

  it('impide que un profesor modifique la escala de otro', async () => {
    await expect(controller.deleteCustomScale(
      'scale-1',
      { user: { role: UserRole.TEACHER, id: 'teacher-2' } },
    )).rejects.toThrow('Solo puedes modificar tus propias escalas');
    expect(scaleRepository.save).not.toHaveBeenCalled();
  });

  it('desactiva la escala sin borrar datos históricos', async () => {
    await controller.deleteCustomScale(
      'scale-1',
      { user: { role: UserRole.ADMIN, id: 'admin-1' } },
    );
    expect(scaleRepository.save).toHaveBeenCalledWith(expect.objectContaining({ is_active: false }));
  });
});

describe('UnifiedGradingProductionController zero-value collection', () => {
  const queryBuilder = (rows: any[]) => ({
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(rows),
  });

  it('incluye una actividad calificada con cero y conserva su escala original', async () => {
    const activityRows = [{
      id: 'assessment-zero',
      value: 0,
      student: { id: 'student-1', user: { profile: { firstName: 'A', lastName: 'B' } } },
      activity: {
        name: 'Actividad cero',
        maxScore: 20,
        subjectAssignment: { subject: { id: 'subject-1', name: 'Materia' } },
      },
      updatedAt: new Date(),
    }];
    const controller = new UnifiedGradingProductionController(
      { createQueryBuilder: () => queryBuilder([]) } as any,
      { createQueryBuilder: () => queryBuilder([]) } as any,
      {} as any,
      { createQueryBuilder: () => queryBuilder(activityRows) } as any,
      { createQueryBuilder: () => queryBuilder([]) } as any,
      {} as any, {} as any, {} as any, {} as any,
    );

    const rows = await (controller as any).fetchAllExistingGrades();
    expect(rows).toEqual([expect.objectContaining({
      source: 'activity_assessments',
      originalValue: 0,
      enteredValue: 0,
      enteredScale: 20,
    })]);
  });
});

describe('UnifiedGradingProductionController health', () => {
  it('comprueba repositorios reales y no anuncia la escritura genérica deshabilitada', async () => {
    const repo = (count: number) => ({ count: jest.fn().mockResolvedValue(count) });
    const tasks = repo(12);
    const centralized = repo(4);
    const scales = repo(2);
    const activities = repo(7);
    const exams = repo(3);
    const controller = new UnifiedGradingProductionController(
      tasks as any,
      centralized as any,
      scales as any,
      activities as any,
      exams as any,
      {} as any, {} as any, {} as any, {} as any,
    );

    const result = await controller.healthCheck();
    expect(result.sources).toEqual({
      taskSubmissions: 12,
      centralizedGrades: 4,
      activityAssessments: 7,
      examGrades: 3,
      customScales: 2,
    });
    expect(scales.count).toHaveBeenCalledWith({ where: { is_active: true } });
    expect(result.endpoints).not.toContain('POST /grades');
  });
});
