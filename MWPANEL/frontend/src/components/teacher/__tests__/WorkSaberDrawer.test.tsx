import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WorkSaberDrawer from '../WorkSaberDrawer';

// WorkSaberDrawer.tsx imports apiClient via relative path (../../services/apiClient),
// not the @services alias — mock that same relative path here (one level deeper,
// from __tests__/, it's ../../../services/apiClient).
vi.mock('../../../services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});
vi.mock('../../../services/workSaberService', () => ({
  workSaberService: {
    getCell: vi.fn().mockResolvedValue({ saberes: [], marks: {}, subjectAssignmentId: 'sa-1' }),
    bulk: vi.fn(),
  },
}));

const saberTaggingPanelSpy = vi.fn();
vi.mock('../SaberTaggingPanel', () => ({
  default: (props: any) => { saberTaggingPanelSpy(props); return <div data-testid="saber-tagging-panel" />; },
}));

describe('WorkSaberDrawer', () => {
  beforeEach(async () => {
    const apiClient = (await import('../../../services/apiClient')).default as any;
    apiClient.get.mockReset();
    saberTaggingPanelSpy.mockReset();
    apiClient.get.mockResolvedValue({ data: { description: 'Desc del trabajo', valuationType: 'rubric', rubricId: 'rub-9' } });
  });

  it('el botón "Etiquetar criterios ahora" monta SaberTaggingPanel con los props correctos', async () => {
    const user = userEvent.setup();
    render(
      <WorkSaberDrawer
        open
        onClose={vi.fn()}
        work={{ id: 'task-1', source: 'task', name: 'Redacción' }}
        student={{ id: 'stu-1', name: 'Ana' }}
      />,
    );
    await screen.findByText('Etiquetar criterios ahora');
    // NOTE: click via getByRole('button', { name }) rather than getByText — the latter
    // resolves to the antd Button's inner text-wrapping <span>, which under this repo's
    // happy-dom 12.10.3 test environment spuriously computes `pointer-events: none` (a
    // happy-dom CSS-engine bug misapplying antd Button's `&:disabled > *` rule to this
    // enabled button). Same workaround already used by SaberTaggingPanel.test.tsx,
    // TrabajosTab.test.tsx and GradebookWeightsModal.test.tsx in this same suite.
    await user.click(screen.getByRole('button', { name: 'Etiquetar criterios ahora' }));
    await waitFor(() => expect(screen.getByTestId('saber-tagging-panel')).toBeInTheDocument());
    expect(saberTaggingPanelSpy).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'task-1',
      workSource: 'task',
      subjectAssignmentId: 'sa-1',
      description: 'Desc del trabajo',
      valuationType: 'rubric',
      rubricId: 'rub-9',
    }));
  });

  it('si falla la carga del trabajo, muestra "Reintentar" en vez de spinner infinito y no monta SaberTaggingPanel', async () => {
    const apiClient = (await import('../../../services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.get.mockRejectedValue(new Error('network error'));

    const user = userEvent.setup();
    render(
      <WorkSaberDrawer
        open
        onClose={vi.fn()}
        work={{ id: 'task-1', source: 'task', name: 'Redacción' }}
        student={{ id: 'stu-1', name: 'Ana' }}
      />,
    );
    await screen.findByText('Etiquetar criterios ahora');
    await user.click(screen.getByRole('button', { name: 'Etiquetar criterios ahora' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument());
    expect(screen.queryByTestId('saber-tagging-panel')).not.toBeInTheDocument();
    expect(saberTaggingPanelSpy).not.toHaveBeenCalled();
  });

  it('cerrar el Drawer justo tras abrir el etiquetado (work/student pasan a null) no lanza excepción', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <WorkSaberDrawer
        open
        onClose={vi.fn()}
        work={{ id: 'task-1', source: 'task', name: 'Redacción' }}
        student={{ id: 'stu-1', name: 'Ana' }}
      />,
    );
    await screen.findByText('Etiquetar criterios ahora');
    await user.click(screen.getByRole('button', { name: 'Etiquetar criterios ahora' }));
    await waitFor(() => expect(screen.getByTestId('saber-tagging-panel')).toBeInTheDocument());

    // Reproduce el cierre real: el padre pone work/student a null en la MISMA
    // actualización que open=false (WorkSaberDrawer open={!!saberCell}, work={saberCell?.work
    // ?? null}), mientras AntD Drawer sigue renderizando los children durante su
    // transición de cierre (no los desmonta al instante sin destroyOnClose).
    expect(() => rerender(
      <WorkSaberDrawer
        open={false}
        onClose={vi.fn()}
        work={null}
        student={null}
      />,
    )).not.toThrow();
  });
});
