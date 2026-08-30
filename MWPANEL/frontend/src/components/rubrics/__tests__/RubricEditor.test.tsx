import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RubricEditor from '../RubricEditor';

vi.mock('@services/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() } }));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('../../../hooks/useRubrics', () => ({
  useRubrics: () => ({
    createRubric: vi.fn(), updateRubric: vi.fn(), fetchRubric: vi.fn().mockResolvedValue(null),
    generateColors: vi.fn(() => []), loading: false,
  }),
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const EXISTING_RUBRIC = {
  id: 'rub-1', name: 'Rúbrica de redacción', description: 'desc', status: 'active' as const,
  isTemplate: false, isActive: true, isVisibleToFamilies: false, criteriaCount: 2, levelsCount: 3, maxScore: 10,
  teacherId: 't1', subjectAssignmentId: 'sa-1',
  criteria: [
    { id: 'crit-1', name: 'Ortografía', description: 'd1', order: 1, weight: 0.5, isActive: true },
    { id: 'crit-2', name: 'Argumentación', description: 'd2', order: 2, weight: 0.5, isActive: true },
  ],
  levels: [
    { id: 'lvl-1', name: 'Bajo', order: 1, scoreValue: 0, color: '#f00', isActive: true },
    { id: 'lvl-2', name: 'Medio', order: 2, scoreValue: 5, color: '#ff0', isActive: true },
    { id: 'lvl-3', name: 'Alto', order: 3, scoreValue: 10, color: '#0f0', isActive: true },
  ],
  cells: [
    { id: 'cell-1', criterionId: 'crit-1', levelId: 'lvl-1', content: 'Bajo' },
  ],
};

const SUBJECT_ASSIGNMENTS = [{ id: 'sa-1', subject: { id: 'sub-1', name: 'Lengua', code: 'LEN' } }];

describe('RubricEditor — botón Saberes por criterio', () => {
  it('al editar una rúbrica ya guardada, cada criterio existente muestra el botón Saberes', () => {
    render(
      <RubricEditor
        visible
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        editingRubric={EXISTING_RUBRIC as any}
        subjectAssignments={SUBJECT_ASSIGNMENTS}
      />,
    );
    expect(screen.getAllByRole('button', { name: /^Saberes$/i })).toHaveLength(2);
  });

  it('al crear una rúbrica nueva (sin guardar), NO se muestra el botón Saberes', () => {
    render(
      <RubricEditor
        visible
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        editingRubric={null}
        subjectAssignments={SUBJECT_ASSIGNMENTS}
      />,
    );
    expect(screen.queryByRole('button', { name: /^Saberes$/i })).not.toBeInTheDocument();
  });
});
