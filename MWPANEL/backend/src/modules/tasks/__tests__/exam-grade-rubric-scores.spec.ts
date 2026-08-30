import { TasksService } from '../tasks.service';

describe('TasksService.attachRealRubricScores', () => {
  it('adjunta rubricScores reales a la fila de gradesResult que coincide por exam_grade_id', () => {
    const gradesResult: any[] = [
      { id: 'grade-1', student_id: 's1', rubric_scores: null },
      { id: 'grade-2', student_id: 's2', rubric_scores: null },
    ];
    const rubricScoresRows = [
      { exam_grade_id: 'grade-1', criterion_id: 'crit-a', level_id: 'level-1', points: '8.00' },
      { exam_grade_id: 'grade-1', criterion_id: 'crit-b', level_id: 'level-2', points: '6.00' },
    ];

    (TasksService as any).attachRealRubricScores(gradesResult, rubricScoresRows);

    expect(gradesResult[0].rubricScores).toEqual([
      { criterion_id: 'crit-a', level_id: 'level-1', points: 8 },
      { criterion_id: 'crit-b', level_id: 'level-2', points: 6 },
    ]);
  });

  it('deja rubricScores en null para una calificación sin filas en exam_grade_rubric_scores', () => {
    const gradesResult: any[] = [{ id: 'grade-1', student_id: 's1', rubric_scores: null }];

    (TasksService as any).attachRealRubricScores(gradesResult, []);

    expect(gradesResult[0].rubricScores).toBeNull();
  });

  it('no revienta con una lista de gradesResult vacía', () => {
    const gradesResult: any[] = [];
    expect(() => (TasksService as any).attachRealRubricScores(gradesResult, [])).not.toThrow();
  });
});

describe('TasksService.preserveAuthoredRubricDescriptions', () => {
  it('does not invent a teacher assessment when a rubric cell has no authored text', () => {
    const rows = [{
      criterion_name: 'Comprensión',
      level_name: 'Excelente',
      cell_content: null,
    }];

    const result = TasksService.preserveAuthoredRubricDescriptions(rows);

    expect(result[0].cell_content).toBeNull();
    expect(result[0]).toMatchObject({
      criterion_name: 'Comprensión',
      level_name: 'Excelente',
    });
  });

  it('keeps the exact description authored in the rubric', () => {
    const rows = [{ cell_content: 'Argumenta con dos evidencias.' }];

    expect(TasksService.preserveAuthoredRubricDescriptions(rows)[0].cell_content)
      .toBe('Argumenta con dos evidencias.');
  });
});
