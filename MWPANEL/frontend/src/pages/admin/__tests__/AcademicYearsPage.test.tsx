import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AcademicYearsPage from '../AcademicYearsPage';
import { MemoryRouter } from 'react-router-dom';

// Mock apiClient — the page calls apiClient.get('/academic-years') directly
vi.mock('../../../services/apiClient', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

// Mock AcademicYearContext used by the page
vi.mock('../../../contexts/AcademicYearContext', () => ({
  useAcademicYear: () => ({
    refetchCurrent: vi.fn().mockResolvedValue(undefined),
    refetchAll: vi.fn().mockResolvedValue(undefined),
  }),
}));

// Mock SessionExpiredModal imported transitively through apiClient
vi.mock('../../../components/common/SessionExpiredModal', () => ({
  showSessionExpiredModal: vi.fn(),
}));

const sampleYears = [
  {
    id: '1',
    name: '2025-2026',
    startDate: '2025-09-01',
    endDate: '2026-06-30',
    isCurrent: true,
    isArchived: false,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  {
    id: '2',
    name: '2024-2025',
    startDate: '2024-09-01',
    endDate: '2025-06-30',
    isCurrent: false,
    isArchived: true,
    archivedAt: '2025-09-01T00:00:00.000Z',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2025-09-01T00:00:00.000Z',
  },
  {
    id: '3',
    name: '2026-2027',
    startDate: '2026-09-01',
    endDate: '2027-06-30',
    isCurrent: false,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

describe('AcademicYearsPage', () => {
  const renderPage = () => render(<MemoryRouter><AcademicYearsPage /></MemoryRouter>);
  beforeEach(async () => {
    vi.clearAllMocks();
    const apiClient = (await import('../../../services/apiClient')).default as any;
    apiClient.get.mockResolvedValue({ data: sampleYears });
    apiClient.put.mockResolvedValue({
      data: { archived: true, expediente: { students: 1, records: 4 } },
    });
  });

  it('muestra el badge "Actual" para el año isCurrent', async () => {
    renderPage();
    expect(await screen.findByText('Actual')).toBeInTheDocument();
  });

  it('distingue el archivo temporal del cierre académico definitivo', async () => {
    renderPage();
    expect(await screen.findByText('Archivado temporal')).toBeInTheDocument();
  });

  it('el botón Archivar del año isCurrent está deshabilitado', async () => {
    renderPage();
    // Wait for the table to render
    await screen.findByText('Actual');

    // The Archivar button for isCurrent=true should be disabled
    // It renders as a Button with disabled=true; query all disabled buttons
    const disabledButtons = document.querySelectorAll('button[disabled]');
    expect(disabledButtons.length).toBeGreaterThan(0);
  });

  it('ofrece cerrar un curso anterior sin borrar su histórico', async () => {
    renderPage();
    const apiClient = (await import('../../../services/apiClient')).default as any;

    const draftStatus = await screen.findByText('Borrador');
    const draftRow = draftStatus.closest('tr') || draftStatus.closest('.ant-card');
    expect(draftRow).not.toBeNull();
    fireEvent.click(within(draftRow as HTMLElement).getByText('Cerrar'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Cerrar y archivar' }),
    );

    await waitFor(() =>
      expect(apiClient.put).toHaveBeenCalledWith('/academic-years/3/close', { reason: 'Cierre ordinario del curso académico 2026-2027 confirmado por administración' }),
    );
  });

  it('permite desarchivar expresamente un curso histórico', async () => {
    renderPage();
    const apiClient = (await import('../../../services/apiClient')).default as any;

    const unarchiveButtons = await screen.findAllByRole('button', {
      name: /Desarchivar/,
    });
    const unarchiveTrigger = unarchiveButtons.find(
      button => button.textContent?.trim() === 'Desarchivar',
    );
    expect(unarchiveTrigger).toBeDefined();
    fireEvent.click(unarchiveTrigger!);
    const confirmButtons = await screen.findAllByRole('button', {
      name: /Desarchivar/,
    });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() =>
      expect(apiClient.put).toHaveBeenCalledWith('/academic-years/2/unarchive'),
    );
  });
});
