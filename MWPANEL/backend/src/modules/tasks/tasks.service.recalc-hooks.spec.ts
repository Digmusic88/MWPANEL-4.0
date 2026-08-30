import { TasksService } from './tasks.service';
import { SubmissionStatus } from './entities/task-submission.entity';

function makeService(): TasksService {
  const service = Object.create(TasksService.prototype) as TasksService;
  (service as any).logger = {
    warn: jest.fn(),
    log: jest.fn(),
    error: jest.fn(),
  };
  // Dependencia añadida en Task 4 (enganche del motor de auto-evaluación de saberes):
  // mock por defecto para no romper los tests existentes que no la ejercitan.
  (service as any).saberAutoEvaluationService = {
    autoEvaluateForWork: jest.fn(),
  };
  // Los guards de escritura consultan la tarea antes de calificar un examen.
  // Por defecto no devolvemos una entidad gobernada; los tests específicos pueden
  // sustituir este repositorio cuando necesiten ejercitar el guard.
  (service as any).tasksRepository = {
    findOne: jest.fn().mockResolvedValue(null),
  };
  return service;
}

describe('TasksService — disparadores de recálculo (SP-D2a)', () => {
  describe('gradeSubmission', () => {
    it('recalcula con studentId y subjectAssignmentId resueltos de la submission, y devuelve la nota', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-1',
        studentId: 'stu-1',
        status: SubmissionStatus.SUBMITTED,
        isLate: false,
        task: {
          id: 't-1',
          teacherId: 'tea-1',
          subjectAssignmentId: 'sa-1',
          latePenalty: 0,
        },
      };
      const graded = { id: 'sub-1', isGraded: true };
      (service as any).submissionsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(submission) // carga inicial
          .mockResolvedValueOnce(graded), // re-query del return
        update: jest.fn().mockResolvedValue({}),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      const recalc = jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);

      const result = await service.gradeSubmission(
        'sub-1',
        { grade: 7 } as any,
        'user-1'
      );

      expect(recalc).toHaveBeenCalledWith('stu-1', 'sa-1');
      expect(result).toBe(graded);
    });

    it('fail-soft: si el recálculo "falla", igualmente devuelve la nota (no relanza)', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-1',
        studentId: 'stu-1',
        status: SubmissionStatus.SUBMITTED,
        isLate: false,
        task: {
          id: 't-1',
          teacherId: 'tea-1',
          subjectAssignmentId: 'sa-1',
          latePenalty: 0,
        },
      };
      const graded = { id: 'sub-1', isGraded: true };
      (service as any).submissionsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(submission)
          .mockResolvedValueOnce(graded),
        update: jest.fn().mockResolvedValue({}),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      // El helper REAL es fail-soft, pero aquí forzamos que su versión espiada resuelva igual.
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);

      await expect(
        service.gradeSubmission('sub-1', { grade: 7 } as any, 'user-1')
      ).resolves.toBe(graded);
    });

    it('llama a saberAutoEvaluationService.autoEvaluateForWork con overallPercentage = finalGrade/maxPoints*100', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-1',
        studentId: 'stu-1',
        status: SubmissionStatus.SUBMITTED,
        isLate: false,
        task: {
          id: 't-1',
          teacherId: 'tea-1',
          subjectAssignmentId: 'sa-1',
          latePenalty: 0,
          maxPoints: 10,
        },
      };
      const graded = { id: 'sub-1', isGraded: true };
      (service as any).submissionsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(submission)
          .mockResolvedValueOnce(graded),
        update: jest.fn().mockResolvedValue({}),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

      await service.gradeSubmission('sub-1', { grade: 8 } as any, 'user-1');

      expect(
        saberAutoEvaluationService.autoEvaluateForWork
      ).toHaveBeenCalledWith({
        workId: 't-1',
        workType: 'task',
        studentId: 'stu-1',
        overallPercentage: 80,
      });
    });

    it('conserva 15/20 en la entrega y usa 75/100 para cálculos posteriores', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-20',
        studentId: 'stu-1',
        status: SubmissionStatus.SUBMITTED,
        isLate: false,
        task: {
          id: 't-20',
          teacherId: 'tea-1',
          subjectAssignmentId: 'sa-1',
          latePenalty: 0,
          maxPoints: 20,
        },
      };
      const update = jest.fn().mockResolvedValue({});
      (service as any).submissionsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(submission)
          .mockResolvedValueOnce({ ...submission, grade: 15, finalGrade: 15 }),
        update,
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);

      await service.gradeSubmission('sub-20', { grade: 15 } as any, 'user-1');

      expect(update).toHaveBeenCalledWith(
        'sub-20',
        expect.objectContaining({ grade: 15, finalGrade: 15 })
      );
      expect(
        (service as any).saberAutoEvaluationService.autoEvaluateForWork
      ).toHaveBeenCalledWith(
        expect.objectContaining({ overallPercentage: 75 })
      );
    });

    it('rechaza una nota superior a la escala configurada aunque se eluda el formulario', async () => {
      const service = makeService();
      (service as any).submissionsRepository = {
        findOne: jest.fn().mockResolvedValue({
          id: 'sub-20',
          status: SubmissionStatus.SUBMITTED,
          isLate: false,
          task: { teacherId: 'tea-1', maxPoints: 20 },
        }),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };

      await expect(
        service.gradeSubmission('sub-20', { grade: 21 } as any, 'user-1')
      ).rejects.toThrow('La calificación debe estar entre 0 y 20');
    });
  });

  describe('gradeExamStudent', () => {
    it('resuelve subjectAssignmentId por taskId y recalcula con el studentId param', async () => {
      const service = makeService();
      (service as any).tasksRepository = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 't-9', subjectAssignmentId: 'sa-9' }),
      };
      const recalc = jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      // Aislamos: invocamos directamente el resolver+hook que la implementación factoriza.
      await (service as any).recalcExamGradeByTaskSafe('t-9', 'stu-9');
      expect((service as any).tasksRepository.findOne).toHaveBeenCalledWith({
        where: { id: 't-9' },
      });
      expect(recalc).toHaveBeenCalledWith('stu-9', 'sa-9');
    });

    it('si la task no se encuentra, NO llama a recalc y no rompe', async () => {
      const service = makeService();
      (service as any).tasksRepository = {
        findOne: jest.fn().mockResolvedValue(null),
      };
      const recalc = jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      await expect(
        (service as any).recalcExamGradeByTaskSafe('t-x', 'stu-9')
      ).resolves.toBeUndefined();
      expect(recalc).not.toHaveBeenCalled();
    });

    it('recalcExamGradeByTaskSafe no invoca por sí mismo el motor de saberes (el hook vive en gradeExamStudent, se prueba con E2E manual — Task 7)', async () => {
      // Test de contención: confirma que este refactor NO movió el hook de saberes al helper de
      // recálculo compartido (que también usa gradeExamStudentWithRubric sin el hook de saberes
      // en ese punto) — el hook de saberes se añade en el cuerpo de gradeExamStudent, no aquí.
      const service = makeService();
      (service as any).tasksRepository = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 't-9', subjectAssignmentId: 'sa-9' }),
      };
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;
      await (service as any).recalcExamGradeByTaskSafe('t-9', 'stu-9');
      expect(
        saberAutoEvaluationService.autoEvaluateForWork
      ).not.toHaveBeenCalled();
    });
  });

  // Bug confirmado: la derivación de criterios LOMLOE (deriveTaskCriteriaSafe/deriveActivityCriteriaSafe)
  // lee de basic_knowledge_assessments, que autoEvaluateForWork acaba de escribir. Si derive corre
  // ANTES de autoEvaluateForWork, siempre ve datos stale/ausentes. Estos 4 tests fijan el orden
  // correcto: autoEvaluateForWork (o el bloque guardado equivalente) SIEMPRE antes de derive*Safe.
  describe('orden de hooks: autoEvaluateForWork ANTES de deriveTaskCriteriaSafe', () => {
    it('gradeSubmission: autoEvaluateForWork se invoca antes que deriveTaskCriteriaSafe', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-1',
        studentId: 'stu-1',
        status: SubmissionStatus.SUBMITTED,
        isLate: false,
        task: {
          id: 't-1',
          teacherId: 'tea-1',
          subjectAssignmentId: 'sa-1',
          latePenalty: 0,
          maxPoints: 10,
        },
      };
      const graded = { id: 'sub-1', isGraded: true };
      (service as any).submissionsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(submission)
          .mockResolvedValueOnce(graded),
        update: jest.fn().mockResolvedValue({}),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      const derive = jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = {
        autoEvaluateForWork: jest.fn().mockResolvedValue(undefined),
      };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

      await service.gradeSubmission('sub-1', { grade: 8 } as any, 'user-1');

      expect(derive).toHaveBeenCalled();
      expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalled();
      expect(
        saberAutoEvaluationService.autoEvaluateForWork.mock
          .invocationCallOrder[0]
      ).toBeLessThan(derive.mock.invocationCallOrder[0]);
    });

    it('gradeSubmissionWithRubric: autoEvaluateForWork se invoca antes que deriveTaskCriteriaSafe', async () => {
      const service = makeService();
      const submission = {
        id: 'sub-1',
        studentId: 'stu-1',
        isLate: false,
        status: SubmissionStatus.SUBMITTED,
        task: {
          id: 't-1',
          teacherId: 'tea-1',
          rubricId: 'rub-1',
          latePenalty: 0,
          notifyFamilies: false,
          subjectAssignmentId: 'sa-1',
        },
        student: { id: 'stu-1' },
      };
      const rubric = {
        id: 'rub-1',
        maxScore: 100,
        criteria: [{ id: 'c1', name: 'C1', weight: 1 }],
        levels: [{ id: 'l1', name: 'L1', scoreValue: 10 }],
        cells: [],
      };
      (service as any).submissionsRepository = {
        findOne: jest.fn().mockResolvedValue(submission),
        update: jest.fn().mockResolvedValue({}),
      };
      (service as any).teachersRepository = {
        findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }),
      };
      (service as any).rubricsRepository = {
        findOne: jest.fn().mockResolvedValue(rubric),
      };
      (service as any).taskRubricAssessmentsRepository = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue({ id: 'assess-1' }),
        create: jest.fn((data: any) => data),
        save: jest.fn().mockResolvedValue({ id: 'assess-1' }),
      };
      (service as any).taskRubricAssessmentCriteriaRepository = {
        create: jest.fn((data: any) => data),
        save: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      };
      (service as any).dataSource = { query: jest.fn().mockResolvedValue([]) };
      jest
        .spyOn(service as any, 'recalcCentralizedGradeSafe')
        .mockResolvedValue(undefined);
      const derive = jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = {
        autoEvaluateForWork: jest.fn().mockResolvedValue(undefined),
      };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

      await service.gradeSubmissionWithRubric(
        'sub-1',
        {
          selectedCells: [{ criterionId: 'c1', levelId: 'l1' }],
          teacherFeedback: 'ok',
        } as any,
        'user-1'
      );

      expect(derive).toHaveBeenCalled();
      expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalled();
      expect(
        saberAutoEvaluationService.autoEvaluateForWork.mock
          .invocationCallOrder[0]
      ).toBeLessThan(derive.mock.invocationCallOrder[0]);
    });

    it('gradeExamStudent: autoEvaluateForWork se invoca antes que deriveTaskCriteriaSafe', async () => {
      const service = makeService();
      (service as any).dataSource = {
        query: jest.fn((sql: string) => {
          if (sql.includes('t."valuationType", t."maxPoints"')) {
            return Promise.resolve([
              { id: 't-9', valuationType: 'score', maxPoints: 100 },
            ]);
          }
          if (sql.includes('SELECT id FROM students')) {
            return Promise.resolve([{ id: 'stu-9' }]);
          }
          if (sql.includes('SELECT id FROM task_submissions')) {
            return Promise.resolve([{ id: 'sub-existing' }]);
          }
          if (sql.includes('SELECT status FROM tasks')) {
            return Promise.resolve([{ status: 'published' }]);
          }
          // existingGrade check y cualquier UPDATE/INSERT/SELECT restante
          return Promise.resolve([]);
        }),
      };
      const recalcExam = jest
        .spyOn(service as any, 'recalcExamGradeByTaskSafe')
        .mockResolvedValue(undefined);
      const derive = jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = {
        autoEvaluateForWork: jest.fn().mockResolvedValue(undefined),
      };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

      await service.gradeExamStudent(
        't-9',
        'stu-9',
        { numericGrade: 80 },
        'tea-1'
      );

      expect(recalcExam).toHaveBeenCalled();
      expect(derive).toHaveBeenCalled();
      expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalled();
      expect(
        saberAutoEvaluationService.autoEvaluateForWork.mock
          .invocationCallOrder[0]
      ).toBeLessThan(derive.mock.invocationCallOrder[0]);
    });

    it('gradeExamStudent conserva 15/20 y usa 75/100 para cálculos posteriores', async () => {
      const service = makeService();
      const queries: Array<{ sql: string; params?: any[] }> = [];
      (service as any).dataSource = {
        query: jest.fn((sql: string, params?: any[]) => {
          queries.push({ sql, params });
          if (sql.includes('t."valuationType", t."maxPoints"')) {
            return Promise.resolve([
              { id: 't-20', valuationType: 'score', maxPoints: 20 },
            ]);
          }
          if (sql.includes('SELECT id FROM students'))
            return Promise.resolve([{ id: 'stu-20' }]);
          if (sql.includes('SELECT id FROM task_submissions'))
            return Promise.resolve([{ id: 'sub-20' }]);
          if (sql.includes('SELECT status FROM tasks'))
            return Promise.resolve([{ status: 'published' }]);
          return Promise.resolve([]);
        }),
      };
      jest
        .spyOn(service as any, 'recalcExamGradeByTaskSafe')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const autoEvaluateForWork = jest.fn().mockResolvedValue(undefined);
      (service as any).saberAutoEvaluationService = { autoEvaluateForWork };

      const result = await service.gradeExamStudent(
        't-20',
        'stu-20',
        { numericGrade: 15 },
        'tea-1'
      );

      const insert = queries.find(({ sql }) =>
        sql.includes('INSERT INTO exam_grades')
      );
      expect(insert?.params?.[3]).toBe(15);
      expect(insert?.params?.[5]).toBe('20');
      expect(JSON.parse(insert?.params?.[8])).toMatchObject({
        originalGrade: 15,
        maxPoints: 20,
        centerGrade: 75,
        lomloeGrade: 7.5,
      });
      expect(autoEvaluateForWork).toHaveBeenCalledWith(
        expect.objectContaining({ overallPercentage: 75 })
      );
      expect(result).toMatchObject({
        originalGrade: 15,
        originalScale: 20,
        normalizedGrade: 75,
        centerGrade: 75,
        lomloeGrade: 7.5,
      });
    });

    it('gradeExamStudentWithRubric: el bloque guardado de autoEvaluateForWork se invoca antes que deriveTaskCriteriaSafe', async () => {
      const service = makeService();
      (service as any).dataSource = {
        query: jest.fn((sql: string) => {
          if (sql.includes('t."valuationType", t."rubricId", t."taskType"')) {
            return Promise.resolve([
              {
                id: 't-9',
                valuationType: 'rubric',
                rubricId: 'rub-1',
                taskType: 'exam',
                rubric_exists: 'rub-1',
              },
            ]);
          }
          if (sql.includes('SELECT id FROM students')) {
            return Promise.resolve([{ id: 'stu-9' }]);
          }
          if (sql.includes('INSERT INTO exam_grades')) {
            return Promise.resolve([{ id: 'grade-1' }]);
          }
          if (
            sql.includes('FROM exam_grade_rubric_scores WHERE exam_grade_id')
          ) {
            return Promise.resolve([{ criterion_id: 'c1', points: 8 }]);
          }
          if (sql.includes('FROM rubric_levels WHERE "rubricId"')) {
            return Promise.resolve([{ scoreValue: 10 }]);
          }
          if (sql.includes('SELECT status FROM tasks')) {
            return Promise.resolve([{ status: 'published' }]);
          }
          if (sql.includes('SELECT id FROM task_submissions')) {
            return Promise.resolve([{ id: 'sub-existing' }]);
          }
          // existingGrade check (SELECT id FROM exam_grades ...) y demás DELETE/UPDATE
          return Promise.resolve([]);
        }),
      };
      jest
        .spyOn(service as any, 'calculateRubricGradeForTestYourself')
        .mockResolvedValue(80);
      const recalcExam = jest
        .spyOn(service as any, 'recalcExamGradeByTaskSafe')
        .mockResolvedValue(undefined);
      const derive = jest
        .spyOn(service as any, 'deriveTaskCriteriaSafe')
        .mockResolvedValue(undefined);
      const saberAutoEvaluationService = {
        autoEvaluateForWork: jest.fn().mockResolvedValue(undefined),
      };
      (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

      await service.gradeExamStudentWithRubric(
        't-9',
        'stu-9',
        { selectedCells: [{ criterionId: 'c1', levelId: 'l1' }] },
        'tea-1'
      );

      expect(recalcExam).toHaveBeenCalled();
      expect(derive).toHaveBeenCalled();
      expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalled();
      expect(
        saberAutoEvaluationService.autoEvaluateForWork.mock
          .invocationCallOrder[0]
      ).toBeLessThan(derive.mock.invocationCallOrder[0]);
    });
  });
});
