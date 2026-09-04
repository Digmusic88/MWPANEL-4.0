import { describe, expect, it } from 'vitest';
import { resolveTeacherGradebookAssignmentId } from '../TeacherGradebookPage';

describe('TeacherGradebookPage schedule context', () => {
  const assignments = [{ id: 'assignment-1' }, { id: 'assignment-2' }];

  it('preselecciona la asignatura autorizada recibida desde el horario', () => {
    expect(
      resolveTeacherGradebookAssignmentId(assignments, 'assignment-2')
    ).toBe('assignment-2');
  });

  it('no confía en un identificador manipulado y vuelve a una asignatura disponible', () => {
    expect(
      resolveTeacherGradebookAssignmentId(assignments, 'assignment-foreign')
    ).toBe('assignment-1');
  });
});
