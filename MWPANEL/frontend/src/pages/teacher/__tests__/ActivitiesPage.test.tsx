import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ActivitiesPage from '../ActivitiesPage';

// ActivitiesPage.tsx imports apiClient via the @services alias.
vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('../../../hooks/useRubrics', () => ({
  useRubrics: () => ({ rubrics: [], fetchRubrics: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const saberTaggingPanelSpy = vi.fn();
vi.mock('../../../components/teacher/SaberTaggingPanel', () => ({
  default: (props: any) => { saberTaggingPanelSpy(props); return <div data-testid="saber-tagging-panel" />; },
}));

const ACTIVITIES = [
  {
    id: 'act-1', name: 'Actividad de aula', description: 'Trabajo en grupo', assignedDate: '2026-06-20T00:00:00.000Z',
    valuationType: 'emoji', notifyFamilies: true, isActive: true, createdAt: '2026-06-01T00:00:00.000Z',
    classGroup: { id: 'cg-1', name: '3º A' }, assessments: [], subjectAssignmentId: 'sa-7', rubricId: undefined,
  },
];

describe('ActivitiesPage', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    saberTaggingPanelSpy.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      // fetchActivities llama a `/activities?${params}` (querystring vacío incluido
      // cuando no hay filtros), no a `/activities` a secas.
      if (url === '/activities' || url.startsWith('/activities?')) return Promise.resolve({ data: ACTIVITIES });
      if (url === '/activities/summary') return Promise.resolve({ data: {} });
      if (url === '/activities/teacher/subject-assignments' || url === '/subjects/my-assignments') return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
  });

  it('el botón Saberes de una fila abre SaberTaggingPanel con workSource activity y el subjectAssignmentId de la fila', async () => {
    const user = userEvent.setup();
    render(<ActivitiesPage />);
    // viewMode por defecto es 'subjects' (tarjetas por asignatura, sin tabla) —
    // hay que cambiar a la vista "Lista" para que se renderice la tabla con las filas.
    await user.click(screen.getByText('Lista'));
    const row = (await screen.findByText('Actividad de aula')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Saberes/i }));
    await waitFor(() => expect(screen.getByTestId('saber-tagging-panel')).toBeInTheDocument());
    expect(saberTaggingPanelSpy).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'act-1',
      workSource: 'activity',
      subjectAssignmentId: 'sa-7',
      description: 'Trabajo en grupo',
      valuationType: 'emoji',
    }));
  }, 15000);
});
