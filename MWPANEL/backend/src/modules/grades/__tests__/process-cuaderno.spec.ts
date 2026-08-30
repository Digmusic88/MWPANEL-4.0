import { CentralizedGradesService } from '../services/centralized-grades.service';
import { GradeComponent } from '../entities/grade-configuration.entity';

const stub: any = {};

const task = (id: string, categoryId: string | null, weight: number | null = null) => ({
  id, maxPoints: 100, rubricId: null, categoryId, weight,
});

const makeService = (rollupService: any) =>
  new CentralizedGradesService(
    stub, stub, stub, stub, stub, stub, stub, stub, stub, stub, stub, // repos (11)
    stub, // examGrade repo (12.º)
    stub, stub, stub, // huggingFaceAIService, gradeReportsService, aiInsightsService
    stub, // dataSource
    stub, // lomloeGradeMode
    rollupService, // GradebookRollupService (18.º, nuevo)
  );

describe('CentralizedGradesService.processCuaderno', () => {
  it('reúne tasks/activities/exams calificados y delega en GradebookRollupService', async () => {
    const computeCuadernoScore = jest.fn().mockResolvedValue({ score: 77, itemCount: 3 });
    const service = makeService({ computeCuadernoScore });

    const sourceData = {
      subjectAssignmentId: 'sa-1',
      tasks: [
        { id: 'ts1', isGraded: true, finalGrade: 80, weight: null, task: task('t1', 'cat-1') },
      ],
      activities: [
        { id: 'aa1', value: '8', assessedAt: new Date('2026-01-01'), weight: null, activity: { id: 'a1', valuationType: 'score', maxScore: 10, categoryId: 'cat-1', weight: null } },
      ],
      exams: [
        { id: 'e1', numericGrade: 90, gradedAt: new Date('2026-01-02'), weight: null, task: task('t2', 'cat-2') },
      ],
    };

    const r = await (service as any).processCuaderno(sourceData);

    expect(computeCuadernoScore).toHaveBeenCalledWith('sa-1', expect.arrayContaining([
      expect.objectContaining({ categoryId: 'cat-1' }),
      expect.objectContaining({ categoryId: 'cat-2' }),
    ]));
    expect(r.score).toBe(77);
    expect(r.count).toBe(3);
    expect(r.ids.sort()).toEqual(['aa1', 'e1', 'ts1'].sort());
  });

  it('excluye ítems sin categoryId (null) del count/ids devueltos, usando el itemCount real del rollup', async () => {
    const computeCuadernoScore = jest.fn().mockResolvedValue({ score: 85, itemCount: 2 });
    const service = makeService({ computeCuadernoScore });

    const sourceData = {
      subjectAssignmentId: 'sa-1',
      tasks: [
        { id: 'ts1', isGraded: true, finalGrade: 80, weight: null, task: task('t1', 'cat-1') },
        { id: 'ts2', isGraded: true, finalGrade: 90, weight: null, task: task('t2', null) },
      ],
      activities: [
        { id: 'aa1', value: '8', assessedAt: new Date('2026-01-01'), weight: null, activity: { id: 'a1', valuationType: 'score', maxScore: 10, categoryId: 'cat-2', weight: null } },
      ],
      exams: [],
    };

    const r = await (service as any).processCuaderno(sourceData);

    expect(r.count).toBe(2);
    expect(r.ids.sort()).toEqual(['aa1', 'ts1'].sort());
    expect(r.ids).not.toContain('ts2');
  });

  it('el switch enruta GradeComponent.CUADERNO a processCuaderno', async () => {
    const computeCuadernoScore = jest.fn().mockResolvedValue({ score: 90, itemCount: 1 });
    const service = makeService({ computeCuadernoScore });

    const sourceData = {
      subjectAssignmentId: 'sa-1',
      tasks: [], activities: [], evaluations: [], rubrics: [], criteria: [],
      exams: [{ id: 'e1', numericGrade: 90, gradedAt: new Date(), weight: null, task: task('t1', 'cat-1') }],
    };
    const configuration: any = {
      weightConfiguration: {
        [GradeComponent.CUADERNO]: { weight: 100, enabled: true, minimumItems: 1, scale: 'numeric_0_100' },
      },
    };

    const bd = await (service as any).processComponent(GradeComponent.CUADERNO, sourceData, configuration);

    expect(bd.component).toBe(GradeComponent.CUADERNO);
    expect(bd.itemCount).toBe(1);
    expect(bd.normalizedScore).toBe(90);
    expect(bd.weightedScore).toBeCloseTo(90, 5); // 90 * 100 / 100
  });

  it('sin ítems calificados en ninguna fuente -> score 0, count 0, no llama al rollup', async () => {
    const computeCuadernoScore = jest.fn();
    const service = makeService({ computeCuadernoScore });
    const r = await (service as any).processCuaderno({
      subjectAssignmentId: 'sa-1', tasks: [], activities: [], exams: [],
    });
    expect(r).toMatchObject({ score: 0, count: 0, ids: [] });
    expect(computeCuadernoScore).not.toHaveBeenCalled();
  });
});
