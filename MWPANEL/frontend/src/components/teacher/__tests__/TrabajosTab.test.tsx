import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TrabajosTab from '../TrabajosTab';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({
  showSessionExpiredModal: vi.fn(),
}));
vi.mock('antd', async importOriginal => {
  const mod = await importOriginal<typeof import('antd')>();
  return {
    ...mod,
    message: {
      loading: vi.fn(() => vi.fn()),
      success: vi.fn(),
      warning: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    },
  };
});
vi.mock('../SaberTaggingPanel', () => ({
  default: (props: any) => (
    <div
      data-testid='saber-panel'
      data-work-id={props.workId}
      data-assignment-id={props.subjectAssignmentId}
    >
      Guardar criterios
    </div>
  ),
}));

const tasksPayload = {
  data: {
    total: 2,
    tasks: [
      {
        id: 't1',
        title: 'Ficha fracciones',
        status: 'published',
        valuationType: 'score',
        dueDate: '2026-06-20T10:00:00.000Z',
        submissions: [{ status: 'submitted' }, { status: 'not_submitted' }],
        subjectAssignment: {
          id: 'sa-1',
          subject: { id: 'sub-1', name: 'Matemáticas', code: 'MAT' },
          classGroup: { id: 'cg-1', name: '3º A' },
        },
      },
      {
        id: 't2',
        title: 'Redacción',
        status: 'draft',
        valuationType: 'rubric',
        dueDate: '2026-06-25T10:00:00.000Z',
        submissions: [],
        subjectAssignment: {
          id: 'sa-2',
          subject: { id: 'sub-2', name: 'Lengua', code: 'LEN' },
          classGroup: { id: 'cg-1', name: '3º A' },
        },
      },
    ],
  },
};

const assignmentsPayload = {
  data: [
    {
      id: 'sa-1',
      subject: { id: 'sub-1', name: 'Matemáticas', code: 'MAT' },
      classGroup: { id: 'cg-1', name: '3º A' },
    },
    {
      id: 'sa-2',
      subject: { id: 'sub-2', name: 'Lengua', code: 'LEN' },
      classGroup: { id: 'cg-1', name: '3º A' },
    },
  ],
};

describe('TrabajosTab', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url.startsWith('/tasks/teacher/my-tasks'))
        return Promise.resolve(tasksPayload);
      if (url === '/activities/teacher/subject-assignments')
        return Promise.resolve(assignmentsPayload);
      if (url.startsWith('/criterion-assessment/applicable'))
        return Promise.resolve({ data: { groups: [] } });
      if (url === '/tasks/t2')
        return Promise.resolve({ data: { evaluationCriteria: [] } });
      return Promise.resolve({ data: [] });
    });
  });

  it('sin selección inicial, pinta tareas de TODAS las asignaturas y no filtra el fetch por subjectAssignmentId', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    render(<TrabajosTab />);
    expect(await screen.findByText('Ficha fracciones')).toBeInTheDocument();
    expect(screen.getByText('Redacción')).toBeInTheDocument();
    const tasksCall = apiClient.get.mock.calls.find((c: any[]) =>
      c[0].startsWith('/tasks/teacher/my-tasks')
    );
    expect(tasksCall![0]).not.toContain('subjectAssignmentId');
  });

  it('con initialSubjectAssignmentId, la tabla arranca ya filtrada a esa asignatura', async () => {
    render(<TrabajosTab initialSubjectAssignmentId='sa-1' />);
    expect(await screen.findByText('Ficha fracciones')).toBeInTheDocument();
    expect(screen.queryByText('Redacción')).not.toBeInTheDocument();
  });

  it('la columna Asignatura muestra el tag correcto por fila', async () => {
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    expect(screen.getByText('Matemáticas · 3º A')).toBeInTheDocument();
    expect(screen.getByText('Lengua · 3º A')).toBeInTheDocument();
  });

  it('el filtro de cabecera por asignatura reduce la tabla a una sola', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    await screen.findByText('Redacción');
    // Clicking the placeholder text directly fails in this test environment
    // (happy-dom): the placeholder <span> has `pointer-events: none`, which
    // @testing-library/user-event correctly refuses to click. The established
    // pattern in this codebase (see CreateWorkModal.test.tsx) is to click the
    // AntD `.ant-select-selector` wrapper instead, which is the actual
    // clickable/focusable element that opens the dropdown.
    const subjectSelect = screen
      .getByText('Todas las asignaturas')
      .closest('.ant-select')!;
    await user.click(subjectSelect.querySelector('.ant-select-selector')!);
    await screen.findByRole('listbox');
    // AntD's rc-virtual-list renders a second, hidden "TEST_OR_SSR" measurement
    // listbox alongside the real one in this test environment; its option text
    // content is the raw option *value* ("sa-2"), not the label, so
    // `within(listbox).getByText(...)` on the (wrong) listbox returned by
    // findByRole('listbox') never matches the label text. Verified by logging
    // both `listbox.innerHTML` (shows value-only text) and
    // `.ant-select-item-option-content` elements (shows the real labels) —
    // the latter is the established pattern already used in
    // CreateWorkModal.test.tsx for the same AntD/happy-dom quirk.
    const option = Array.from(
      document.querySelectorAll('.ant-select-item-option-content')
    ).find(el => el.textContent === 'Lengua · 3º A')!;
    await user.click(option);
    await waitFor(() =>
      expect(screen.queryByText('Ficha fracciones')).not.toBeInTheDocument()
    );
    expect(screen.getByText('Redacción')).toBeInTheDocument();
  });

  it('el botón Editar de una fila abre el modal de edición con el título precargado', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    const row = (await screen.findByText('Ficha fracciones')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Editar/i }));
    await waitFor(() =>
      expect(screen.getByText('Editar tarea')).toBeInTheDocument()
    );
  }, 15_000);

  it('la fila con status draft muestra el botón Publicar', async () => {
    render(<TrabajosTab />);
    const row = (await screen.findByText('Redacción')).closest('tr')!;
    expect(
      within(row).getByRole('button', { name: /Publicar/i })
    ).toBeInTheDocument();
  });

  it('la fila con status published NO muestra el botón Publicar, muestra Cerrar', async () => {
    render(<TrabajosTab />);
    const row = (await screen.findByText('Ficha fracciones')).closest('tr')!;
    expect(
      within(row).queryByRole('button', { name: /^Publicar$/i })
    ).not.toBeInTheDocument();
    expect(
      within(row).getByRole('button', { name: /Cerrar/i })
    ).toBeInTheDocument();
  });

  it('el botón Nueva tarea abre CreateWorkModal', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    await user.click(screen.getByRole('button', { name: /Nueva tarea/i }));
    // "Crear trabajo" aparece dos veces (título del modal + okText del botón),
    // así que getByText es ambiguo aquí; getAllByText evita el falso timeout.
    await waitFor(() =>
      expect(screen.getAllByText('Crear trabajo').length).toBeGreaterThan(0)
    );
  }, 15000);

  it('el botón Saberes de una fila abre el panel de etiquetado con los props correctos', async () => {
    render(<TrabajosTab />);
    const row = (await screen.findByText('Redacción')).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /Saberes/i }));
    const panel = await screen.findByTestId('saber-panel');
    expect(panel).toHaveAttribute('data-work-id', 't2');
    expect(panel).toHaveAttribute('data-assignment-id', 'sa-2');
  });
});
