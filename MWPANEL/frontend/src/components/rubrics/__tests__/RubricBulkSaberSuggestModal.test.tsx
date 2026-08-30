import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RubricBulkSaberSuggestModal from '../RubricBulkSaberSuggestModal';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } };
});

const api = () => (import('@services/apiClient')).then((m) => m.default as any);

describe('RubricBulkSaberSuggestModal', () => {
  beforeEach(async () => {
    const a = await api();
    a.get.mockReset(); a.post.mockReset(); a.put.mockReset();
    a.get.mockImplementation((url: string) => {
      if (url.includes('/subjects-with-knowledge')) return Promise.resolve({ data: [{ id: 'SUBJ1', name: 'Lengua', count: 90 }] });
      if (url.includes('/basic-knowledge')) return Promise.resolve({ data: [{ id: 'K1', code: 'D.1', title: 'Saber 1' }, { id: 'K2', code: 'D.2', title: 'Saber 2' }] });
      return Promise.resolve({ data: [] });
    });
    a.post.mockResolvedValue({ data: { criteria: [
      { rubricCriterionId: 'RC1', name: 'Ortografía', alreadyLinked: [], suggestions: [{ basicKnowledgeId: 'K1', name: 'Saber 1', confidence: 0.9 }] },
    ] } });
    a.put.mockResolvedValue({ data: { saved: 1 } });
  });

  it('sugerir con IA puebla las secciones y guardar todo envía los links correctos', async () => {
    const user = userEvent.setup();
    const a = await api();
    render(<RubricBulkSaberSuggestModal open rubricId="RUB1" defaultSubjectId="SUBJ1" isAdmin onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Sugerir saberes de todas las secciones con IA/i }));
    await waitFor(() => expect(screen.getByText('Ortografía')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /Guardar todo/i }));
    await waitFor(() => expect(a.put).toHaveBeenCalledWith(
      '/rubric-criterion-knowledge/rubrics/RUB1',
      { links: [{ rubricCriterionId: 'RC1', basicKnowledgeIds: ['K1'] }], weights: [] },
    ));
  });
});
