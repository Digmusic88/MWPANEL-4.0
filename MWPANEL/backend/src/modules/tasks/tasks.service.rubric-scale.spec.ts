import { BadRequestException } from '@nestjs/common';
import { TasksService } from './tasks.service';

describe('TasksService rubric scale normalization', () => {
  const calculate = async (rubric: any, selections: any[]) => {
    const service = Object.create(TasksService.prototype) as TasksService;
    return (service as any).calculateRubricGrade(rubric, selections);
  };

  const criteria = [
    { id: 'c1', weight: 1 },
    { id: 'c2', weight: 3 },
  ];

  it.each([
    { scores: [0, 2, 4], selected: 4, configuredMax: 4 },
    { scores: [0, 5, 10], selected: 10, configuredMax: 10 },
  ])('convierte el máximo de la escala $scores a 100', async ({ scores, selected, configuredMax }) => {
    const levels = scores.map(scoreValue => ({ id: `l-${scoreValue}`, scoreValue }));
    const rubric = { maxScore: configuredMax, criteria, levels };
    const selections = criteria.map(criterion => ({
      criterionId: criterion.id,
      levelId: `l-${selected}`,
    }));

    await expect(calculate(rubric, selections)).resolves.toBe(100);
  });

  it('respeta pesos relativos aunque estén expresados como enteros', async () => {
    const rubric = {
      maxScore: 100,
      criteria,
      levels: [{ id: 'zero', scoreValue: 0 }, { id: 'max', scoreValue: 4 }],
    };

    await expect(calculate(rubric, [
      { criterionId: 'c1', levelId: 'zero' },
      { criterionId: 'c2', levelId: 'max' },
    ])).resolves.toBe(75);
  });

  it('rechaza rúbricas sin escala o ponderación válida', async () => {
    await expect(calculate({
      maxScore: 100,
      criteria: [{ id: 'c1', weight: 0 }],
      levels: [{ id: 'l1', scoreValue: 0 }],
    }, [{ criterionId: 'c1', levelId: 'l1' }])).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    {
      selection: [{ criterionId: 'c1', score: 4 }, { criterionId: 'c2', score: 4 }],
      expected: 100,
    },
    {
      selection: [{ criterionId: 'c1', levelId: 'zero' }, { criterionId: 'c2', levelId: 'max' }],
      expected: 75,
    },
  ])('normaliza también la ruta Test Yourself a $expected/100', async ({ selection, expected }) => {
    const service = Object.create(TasksService.prototype) as TasksService;
    (service as any).dataSource = {
      query: jest.fn()
        .mockResolvedValueOnce([{ id: 'zero', scoreValue: 0 }, { id: 'max', scoreValue: 4 }])
        .mockResolvedValueOnce(criteria),
    };

    await expect((service as any).calculateRubricGradeForTestYourself('rubric-1', selection))
      .resolves.toBe(expected);
  });

  it('sincroniza el recordatorio de examen como entrega calificada mediante upsert', async () => {
    const service = Object.create(TasksService.prototype) as TasksService;
    const query = jest.fn().mockResolvedValue([]);
    (service as any).dataSource = { query };

    await (service as any).syncGradedExamSubmission(
      'task-1',
      'student-1',
      0,
      '2026-07-29T12:00:00.000Z',
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT ("taskId", "studentId") DO UPDATE SET'),
      ['task-1', 'student-1', 0, '2026-07-29T12:00:00.000Z'],
    );
    expect(query.mock.calls[0][0]).toContain("status = 'graded'");
    expect(query.mock.calls[0][0]).toContain('"isGraded" = true');
  });
});
