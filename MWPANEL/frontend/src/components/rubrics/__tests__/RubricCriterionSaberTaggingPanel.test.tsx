import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RubricCriterionSaberTaggingPanel from '../RubricCriterionSaberTaggingPanel';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const SUBJECTS = { data: [{ id: 'sub-1', name: 'Matemáticas', code: 'MAT' }, { id: 'sub-2', name: 'Lengua', code: 'LEN' }] };
const LINKED = { data: [] };
const SABERES_SUB1 = { data: [{ id: 'k1', code: 'A.1', title: 'Operaciones básicas' }] };
const SABERES_SUB2 = { data: [{ id: 'k2', code: 'B.1', title: 'Comprensión lectora' }] };
const LINKED_SUB1 = { data: [{ id: 'k1', code: 'A.1', title: 'Operaciones básicas' }] };

describe('RubricCriterionSaberTaggingPanel', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.patch.mockReset();
    apiClient.post.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url === '/subjects') return Promise.resolve(SUBJECTS);
      if (url === '/rubric-criterion-knowledge/crit-1') return Promise.resolve(LINKED);
      if (url === '/rubric-criterion-knowledge/subjects/sub-1/basic-knowledge') return Promise.resolve(SABERES_SUB1);
      return Promise.resolve({ data: [] });
    });
  });

  it('con defaultSubjectId, precarga la asignatura y sus saberes candidatos', async () => {
    const user = userEvent.setup();
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" />);
    await screen.findByText('Guardar saberes');
    // AntD Select solo pinta el texto de sus `options` cuando el desplegable está
    // abierto (no hay opciones seleccionadas que se rendericen como chips), así que
    // abrimos el desplegable haciendo click en el contenedor `.ant-select-selector`
    // antes de comprobar que el saber candidato cargado está en la lista.
    const placeholder = screen.getByText('Selecciona los saberes que cubre este criterio');
    const selector = placeholder.closest('.ant-select-selector') as HTMLElement;
    await user.click(selector);
    await waitFor(() => expect(screen.getByText('A.1 · Operaciones básicas')).toBeInTheDocument());
  });

  it('sin defaultSubjectId, el selector de saberes está deshabilitado hasta elegir asignatura', async () => {
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" />);
    await screen.findByText('Guardar saberes');
    expect(screen.getByText('Elige antes una asignatura')).toBeInTheDocument();
  });

  it('guardar llama a PATCH con los saberes seleccionados', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.patch.mockResolvedValue({ data: {} });
    const onSaved = vi.fn();
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" onSaved={onSaved} />);
    await screen.findByText('Guardar saberes');
    await user.click(screen.getByRole('button', { name: /Guardar saberes/i }));
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/rubric-criterion-knowledge/crit-1', { basicKnowledgeIds: [] }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('al cambiar de asignatura, descarta los saberes seleccionados de la asignatura anterior', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockImplementation((url: string) => {
      if (url === '/subjects') return Promise.resolve(SUBJECTS);
      if (url === '/rubric-criterion-knowledge/crit-1') return Promise.resolve(LINKED_SUB1);
      if (url === '/rubric-criterion-knowledge/subjects/sub-1/basic-knowledge') return Promise.resolve(SABERES_SUB1);
      if (url === '/rubric-criterion-knowledge/subjects/sub-2/basic-knowledge') return Promise.resolve(SABERES_SUB2);
      return Promise.resolve({ data: [] });
    });

    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" />);
    await screen.findByText('Guardar saberes');

    // El saber ya vinculado (k1, de sub-1) debe aparecer precargado como chip seleccionado.
    const isSelectionItemContent = (_: string, el: Element | null) =>
      !!el && el.textContent === 'A.1 · Operaciones básicas' && el.classList.contains('ant-select-selection-item-content');
    expect(screen.getByText(isSelectionItemContent)).toBeInTheDocument();

    // Cambiamos de asignatura a sub-2 (Lengua) usando el primer Select (asignatura).
    const subjectSelector = document.querySelectorAll('.ant-select-selector')[0] as HTMLElement;
    await user.click(subjectSelector);
    const sub2Option = await screen.findByText('Lengua (LEN)');
    await user.click(sub2Option);

    // Tras el cambio, los saberes candidatos deben ser ahora los de sub-2...
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/rubric-criterion-knowledge/subjects/sub-2/basic-knowledge'));

    // ...y el saber previamente seleccionado (de sub-1) ya NO debe figurar como chip seleccionado.
    expect(screen.queryByText(isSelectionItemContent)).not.toBeInTheDocument();
  });

  it('sugerir con IA manda subjectId y la descripción del criterio', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: { suggestions: [] } });
    render(
      <RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" criterionDescription="Evalúa la ortografía" />,
    );
    await screen.findByText('Guardar saberes');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/rubric-criterion-knowledge/crit-1/suggest', {
      subjectId: 'sub-1', description: 'Evalúa la ortografía',
    }));
  });
});
