import React from 'react';
import dayjs from 'dayjs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'teacher-1', role: 'teacher' } }),
}));

vi.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isMobile: false, isTablet: false }),
}));

vi.mock('@services/apiClient', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('antd', async () => {
  const actual = await vi.importActual<typeof import('antd')>('antd');
  return {
    ...actual,
    Calendar: ({ onSelect }: { onSelect: (date: dayjs.Dayjs) => void }) => (
      <button type="button" onClick={() => onSelect(dayjs('2026-09-08'))}>
        Seleccionar día de prueba
      </button>
    ),
  };
});

import CalendarPage from './CalendarPage';

describe('CalendarPage interaction', () => {
  it('seleccionar un día no abre la creación; el botón explícito sí', async () => {
    render(<CalendarPage />);

    await waitFor(() => expect(screen.getByText('Seleccionar día de prueba')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Seleccionar día de prueba'));
    expect(screen.queryByText('Crear Nuevo Evento')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /crear evento/i }));
    expect(await screen.findByText('Crear Nuevo Evento')).toBeInTheDocument();
  });
});
