import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RubricSelectorModal from '../RubricSelectorModal';
import type { Rubric } from '../../../hooks/useRubrics';

const rubric = (
  id: string,
  name: string,
  assignmentId: string,
  subject: { id: string; name: string },
): Rubric => ({
  id,
  name,
  status: 'active',
  isTemplate: false,
  isActive: true,
  isVisibleToFamilies: false,
  criteriaCount: 2,
  levelsCount: 3,
  maxScore: 100,
  teacherId: 'teacher-1',
  subjectAssignmentId: assignmentId,
  subjectAssignment: { id: assignmentId, subject },
  criteria: [],
  levels: [],
  cells: [],
  createdAt: '2026-09-01T08:00:00.000Z',
  updatedAt: '2026-09-01T08:00:00.000Z',
});

describe('RubricSelectorModal por asignatura', () => {
  it('se abre prefiltrado con la asignatura activa de Test Yourself', async () => {
    render(
      <RubricSelectorModal
        visible
        onCancel={vi.fn()}
        onSelect={vi.fn()}
        currentTeacherId="teacher-1"
        activeSubjectAssignmentId="assignment-math"
        subjectAssignments={[
          { id: 'assignment-math', subject: { id: 'math', name: 'Matemáticas' } },
          { id: 'assignment-language', subject: { id: 'language', name: 'Lengua' } },
        ]}
        rubrics={[
          rubric('rubric-math', 'Resolución de problemas', 'assignment-math', {
            id: 'math',
            name: 'Matemáticas',
          }),
          rubric('rubric-language', 'Expresión escrita', 'assignment-language', {
            id: 'language',
            name: 'Lengua',
          }),
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Resolución de problemas')).toBeInTheDocument();
      expect(screen.queryByText('Expresión escrita')).not.toBeInTheDocument();
    });
    expect(
      document.querySelector('[aria-label="Filtrar rúbricas por asignatura"]'),
    ).toBeInTheDocument();
  });
});
