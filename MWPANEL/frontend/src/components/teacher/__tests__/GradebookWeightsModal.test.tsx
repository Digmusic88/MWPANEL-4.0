import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import GradebookWeightsModal from '../GradebookWeightsModal';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({
  showSessionExpiredModal: vi.fn(),
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return {
    ...mod,
    message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() },
  };
});

const SUBJECT_ID = 'subj-1';
const CONFIG_ID = 'cfg-1';

const configCuaderno = [{
  id: CONFIG_ID,
  weightConfiguration: {
    cuaderno: { weight: 80, enabled: true, minimumItems: 1, scale: 'numeric_0_100' },
    criteria: { weight: 20, enabled: true, minimumItems: 1, scale: 'numeric_0_100' },
  },
}];

const tabs = [
  {
    id: 'tab-1', name: 'Notas', type: 'evaluation' as const, weight: null, sortOrder: 0, isDefault: true, isDeletable: false,
    categories: [
      { id: 'cat-1', name: 'Exámenes', calculationMode: null, weight: '70', sortOrder: 0 },
      { id: 'cat-2', name: 'Trabajos', calculationMode: null, weight: '30', sortOrder: 1 },
    ],
  },
];

describe('GradebookWeightsModal', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.put.mockReset();
    apiClient.patch.mockReset();
  });

  it('si no hay config, muestra el aviso de recalcular primero (sin editor)', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: [] });

    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} onClose={() => {}} />);

    await waitFor(() =>
      expect(apiClient.get).toHaveBeenCalledWith(`/grade-configurations?subjectId=${SUBJECT_ID}`),
    );
    expect(await screen.findByText(/pulsa Recalcular para crearla/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Guardar/i })).not.toBeInTheDocument();
  });

  it('muestra Criterios editable y Cuaderno como el complementario de solo lectura', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: configCuaderno });

    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} onClose={() => {}} />);

    const criteriaInput = await screen.findByLabelText('Criterios (LOMLOE)') as HTMLInputElement;
    expect(criteriaInput.value).toBe('20');
    expect(await screen.findByText(/Cuaderno.*80%/i)).toBeInTheDocument();
  });

  it('guarda con PUT solo cuaderno/criteria cuando cambia Criterios', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: configCuaderno });
    apiClient.put.mockResolvedValue({ data: {} });

    const user = userEvent.setup();
    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} onClose={() => {}} />);

    const criteriaInput = await screen.findByLabelText('Criterios (LOMLOE)');
    fireEvent.change(criteriaInput, { target: { value: '30' } });

    await user.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalledTimes(1));
    const [url, body] = apiClient.put.mock.calls[0];
    expect(url).toBe(`/grade-configurations/${CONFIG_ID}`);
    expect(body.weightConfiguration.criteria.weight).toBe(30);
    expect(body.weightConfiguration.cuaderno.weight).toBe(70);
  });

  it('agrupa el peso por columna por CATEGORÍA real (no por tipo test/task/activity)', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: configCuaderno });

    const columns = [
      { id: 'col-1', source: 'test' as const, name: 'Examen 1', weight: null, categoryId: 'cat-1' },
      { id: 'col-2', source: 'task' as const, name: 'Trabajo 1', weight: null, categoryId: 'cat-2' },
    ];

    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} columns={columns} tabs={tabs} onClose={() => {}} />);

    expect(await screen.findByText('Exámenes')).toBeInTheDocument();
    expect(await screen.findByText('Trabajos')).toBeInTheDocument();
    expect(screen.getByText('Examen 1')).toBeInTheDocument();
    expect(screen.getByText('Trabajo 1')).toBeInTheDocument();
  });

  it('guarda el peso de una CATEGORÍA con PATCH a /gradebook-structure/categories/:id', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: configCuaderno });
    apiClient.patch.mockResolvedValue({ data: {} });

    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} tabs={tabs} onClose={() => {}} />);

    const categoryWeightInput = await screen.findByLabelText('Peso de la categoría Exámenes');
    fireEvent.change(categoryWeightInput, { target: { value: '90' } });
    fireEvent.blur(categoryWeightInput);

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/gradebook-structure/categories/cat-1', { weight: 90 }),
    );
  });

  it('guarda el peso de una PESTAÑA con PATCH a /gradebook-structure/tabs/:id (con 2+ pestañas de evaluación)', async () => {
    // El input de peso de pestaña solo se muestra cuando hay más de 1 pestaña de
    // evaluación (con 1 sola, su peso es trivialmente 100% y no hay nada que editar) —
    // por eso este test usa un fixture de 2 pestañas, a diferencia de `tabs` (1 sola).
    const twoTabs = [
      tabs[0],
      { id: 'tab-2', name: 'Recuperación', type: 'evaluation' as const, weight: null, sortOrder: 1, isDefault: false, isDeletable: true, categories: [] },
    ];
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: configCuaderno });
    apiClient.patch.mockResolvedValue({ data: {} });

    render(<GradebookWeightsModal open subjectId={SUBJECT_ID} tabs={twoTabs} onClose={() => {}} />);

    const tabWeightInput = await screen.findByLabelText('Peso de la pestaña Notas');
    fireEvent.change(tabWeightInput, { target: { value: '100' } });
    fireEvent.blur(tabWeightInput);

    await waitFor(() =>
      expect(apiClient.patch).toHaveBeenCalledWith('/gradebook-structure/tabs/tab-1', { weight: 100 }),
    );
  });
});
