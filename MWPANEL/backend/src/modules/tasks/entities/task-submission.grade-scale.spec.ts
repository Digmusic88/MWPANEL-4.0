import { TaskSubmission } from './task-submission.entity';

describe('TaskSubmission.gradePercentage', () => {
  it('respeta la escala original de una tarea numérica', () => {
    const submission = Object.assign(new TaskSubmission(), {
      finalGrade: 15,
      task: { maxPoints: 20, rubricId: null },
    });
    expect(submission.gradePercentage).toBe(75);
  });

  it('interpreta una calificación por rúbrica como escala central 0-100', () => {
    const submission = Object.assign(new TaskSubmission(), {
      finalGrade: 55,
      task: { maxPoints: 10, rubricId: 'rubric-1' },
    });
    expect(submission.gradePercentage).toBe(55);
  });

  it('admite una nota cero válida', () => {
    const submission = Object.assign(new TaskSubmission(), {
      finalGrade: 0,
      task: { maxPoints: 20, rubricId: null },
    });
    expect(submission.gradePercentage).toBe(0);
  });
});
