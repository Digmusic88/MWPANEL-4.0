import { SaberBackfillService } from './saber-backfill.service';

function makeRepo(rows: any[] = []) {
  return { find: jest.fn(async () => rows), findOne: jest.fn(async () => rows[0] ?? null) } as any;
}

describe('SaberBackfillService.backfillAll', () => {
  function build(opts: {
    submissions?: any[]; taskRubricAssessment?: any; activityAssessments?: any[];
    examRows?: any[]; examRubricRows?: any[];
    autoThrowsOnWorkId?: string;
  }) {
    const autoEvaluateForWork = jest.fn(async (p: any) => {
      if (opts.autoThrowsOnWorkId && p.workId === opts.autoThrowsOnWorkId) throw new Error('boom-fila');
    });
    const rollupForWork = jest.fn(async () => {});
    const saberAutoEvaluationService = { autoEvaluateForWork } as any;
    const criterionRollupService = { rollupForWork } as any;

    // repos
    const submissionsRepo = makeRepo(opts.submissions ?? []);
    const taskRubricAssessmentsRepo = { findOne: jest.fn(async () => opts.taskRubricAssessment ?? null) } as any;
    const taskRubricCriteriaRepo = makeRepo(opts.taskRubricAssessment?.criteria ?? []);
    const activityAssessmentsRepo = makeRepo(opts.activityAssessments ?? []);
    const rubricAssessmentsRepo = makeRepo([]);
    const rubricAssessmentCriteriaRepo = makeRepo([]);
    const rubricsRepo = { findOne: jest.fn(async () => ({ levels: [{ scoreValue: 4 }, { scoreValue: 0 }] })) } as any;

    // dataSource.query: primera llamada = exam_grades, luego por-examen las rubric scores/levels
    const query = jest.fn(async (sql: string) => {
      if (/from exam_grades/i.test(sql)) return opts.examRows ?? [];
      if (/exam_grade_rubric_scores/i.test(sql)) return opts.examRubricRows ?? [];
      if (/rubric_levels/i.test(sql)) return [{ scoreValue: 4 }, { scoreValue: 0 }];
      return [];
    });
    const dataSource = { query } as any;

    const svc = new SaberBackfillService(
      submissionsRepo, taskRubricAssessmentsRepo, taskRubricCriteriaRepo,
      activityAssessmentsRepo, rubricAssessmentsRepo, rubricAssessmentCriteriaRepo,
      rubricsRepo, dataSource, saberAutoEvaluationService, criterionRollupService,
    );
    return { svc, autoEvaluateForWork, rollupForWork };
  }

  it('tarea numérica: llama a autoEvaluateForWork con overallPercentage=finalGrade/maxPoints*100', async () => {
    const { svc, autoEvaluateForWork, rollupForWork } = build({
      submissions: [{
        studentId: 'S1', finalGrade: 8,
        task: { id: 'T1', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date('2025-10-16'),
                evaluationCriteria: [{ id: 'C1' }] },
      }],
    });
    const res = await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T1', workType: 'task', studentId: 'S1', overallPercentage: 80,
    }));
    // rollup DESPUÉS del motor
    expect(autoEvaluateForWork.mock.invocationCallOrder[0]).toBeLessThan(rollupForWork.mock.invocationCallOrder[0]);
    expect(rollupForWork).toHaveBeenCalledWith(expect.objectContaining({
      studentId: 'S1', subjectAssignmentId: 'SA1', criterionIds: ['C1'],
    }));
    expect(res.processed).toBe(1);
    expect(res.errors).toBe(0);
  });

  it('tarea con rúbrica: pasa rubricCriteriaScores y maxLevelScoreValue', async () => {
    const { svc, autoEvaluateForWork } = build({
      submissions: [{
        id: 'SUB1', studentId: 'S1', finalGrade: 8,
        task: { id: 'T1', rubricId: 'R1', maxPoints: 10, subjectAssignmentId: 'SA1',
                assignedDate: new Date('2025-10-16'), evaluationCriteria: [{ id: 'C1' }] },
      }],
      taskRubricAssessment: { id: 'TRA1', percentage: 82.5, criteria: [{ criterionId: 'RC1', score: 3 }] },
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T1', overallPercentage: 82.5,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 3 }], maxLevelScoreValue: 4,
    }));
  });

  it('examen numérico (exam_grades sin rubric scores): overallPercentage=numeric_grade', async () => {
    const { svc, autoEvaluateForWork } = build({
      examRows: [{ id: 'EG1', task_id: 'T9', student_id: 'S9', numeric_grade: 43.75,
                   subject_assignment_id: 'SA9', assigned_date: '2025-10-16', rubric_id: null }],
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T9', workType: 'task', studentId: 'S9', overallPercentage: 43.75,
    }));
  });

  it('actividad emoji: usa overallLevelValue directo (happy→ACHIEVED)', async () => {
    const { svc, autoEvaluateForWork } = build({
      activityAssessments: [{
        activityId: 'A1', studentId: 'S1', value: 'happy',
        activity: { id: 'A1', valuationType: 'emoji', subjectAssignmentId: 'SA1',
                    assignedDate: new Date('2025-10-16'), evaluationCriteria: [{ id: 'C1' }] },
      }],
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'A1', workType: 'activity', studentId: 'S1', overallLevelValue: 'ACHIEVED', overallPercentage: null,
    }));
  });

  it('una fila que lanza incrementa errors y NO aborta el resto', async () => {
    const { svc } = build({
      submissions: [
        { studentId: 'S1', finalGrade: 8, task: { id: 'T-BAD', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date(), evaluationCriteria: [] } },
        { studentId: 'S2', finalGrade: 9, task: { id: 'T-OK', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date(), evaluationCriteria: [] } },
      ],
      autoThrowsOnWorkId: 'T-BAD',
    });
    const res = await svc.backfillAll();
    expect(res.errors).toBe(1);
    expect(res.processed).toBe(1); // la buena sí se procesó
  });
});
