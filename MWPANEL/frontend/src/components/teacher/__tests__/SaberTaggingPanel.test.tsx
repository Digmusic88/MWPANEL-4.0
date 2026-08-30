import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaberTaggingPanel from '../SaberTaggingPanel';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const mockGetRubric = vi.fn();
vi.mock('../../../hooks/useTaskRubrics', () => ({
  default: () => ({ getRubric: mockGetRubric }),
}));

const CRITERIA_RES = {
  data: {
    groups: [
      { specificCompetency: { id: 'sc-1', code: 'SC1', name: 'Comp 1' }, criteria: [
        { id: 'crit-1', code: 'C1', description: 'Criterio uno' },
        { id: 'crit-2', code: 'C2', description: 'Criterio dos' },
      ] },
    ],
  },
};

describe('SaberTaggingPanel', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.patch.mockReset();
    apiClient.post.mockReset();
    mockGetRubric.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url.startsWith('/criterion-assessment/applicable')) return Promise.resolve(CRITERIA_RES);
      if (url === '/tasks/task-1') return Promise.resolve({ data: { evaluationCriteria: [{ id: 'crit-1' }] } });
      return Promise.resolve({ data: {} });
    });
  });

  it('precarga los criterios ya etiquetados del trabajo', async () => {
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción sobre el clima" valuationType="score" />,
    );
    await screen.findByText('C1 · Criterio uno');
    expect(screen.getByText('Guardar criterios')).toBeInTheDocument();
  });

  it('sin rúbrica: "Sugerir con IA" manda solo description, sin rubricText', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: { suggestions: [] } });
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción sobre el clima" valuationType="score" />,
    );
    await screen.findByText('C1 · Criterio uno');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(
      '/criterion-knowledge/work-tagging/suggest',
      { subjectAssignmentId: 'sa-1', description: 'Redacción sobre el clima' },
    ));
    expect(mockGetRubric).not.toHaveBeenCalled();
  });

  it('con rúbrica: "Sugerir con IA" obtiene la rúbrica y manda rubricText además de description', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    mockGetRubric.mockResolvedValue({
      id: 'rub-1', name: 'Rúbrica X', description: 'Desc rúbrica', maxScore: 10,
      criteria: [{ id: 'c-1', name: 'Crit A', description: 'Desc A', weight: 1, order: 1 }],
      levels: [], cells: [],
    });
    apiClient.post.mockResolvedValue({ data: { suggestions: [
      { basicKnowledgeId: 'bk-1', code: 'S1', name: 'Saber uno', criterionIds: ['crit-1'], confidence: 0.8 },
    ] } });
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción" valuationType="rubric" rubricId="rub-1" />,
    );
    await screen.findByText('C1 · Criterio uno');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(mockGetRubric).toHaveBeenCalledWith('rub-1'));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(
      '/criterion-knowledge/work-tagging/suggest',
      { subjectAssignmentId: 'sa-1', description: 'Redacción', rubricText: 'Rúbrica X\nDesc rúbrica\nCrit A: Desc A' },
    ));
    await screen.findByText(/Saber uno/);
  });

  it('guardar criterios llama a PATCH con el endpoint correcto según workSource', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.patch.mockResolvedValue({ data: {} });
    render(
      <SaberTaggingPanel workId="act-1" workSource="activity" subjectAssignmentId="sa-1"
        description="d" valuationType="emoji" onSaved={vi.fn()} />,
    );
    await screen.findByRole('button', { name: /Guardar criterios/i });
    await user.click(screen.getByRole('button', { name: /Guardar criterios/i }));
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/activities/act-1', { criterionIds: [] }));
  });
});
