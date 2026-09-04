import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGetMock } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
}));

vi.mock('@services/apiClient', () => ({
  default: { get: apiGetMock, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import SchedulesPage, { scheduleSettingsTab } from '../SchedulesPage';

describe('SchedulesPage como configuración compartida', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGetMock.mockResolvedValue({ data: [] });
  });

  it('abre Franjas Horarias desde el enlace directo y no carga otra lista de sesiones', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/schedules?tab=timeSlots']}>
        <SchedulesPage />
      </MemoryRouter>
    );

    const timeSlotsTab = await screen.findByRole('tab', {
      name: /Franjas Horarias/,
    });
    expect(timeSlotsTab).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(apiGetMock).toHaveBeenCalled());
    expect(apiGetMock).not.toHaveBeenCalledWith('/schedules/sessions');
  });

  it('deriva las clases a la única pasarela de Organización académica', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/schedules?tab=timeSlots']}>
        <SchedulesPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('tab', { name: /Horarios/ }));
    expect(
      await screen.findByText(
        'Las clases se gestionan en Organización académica'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Abrir Organización académica/ })
    ).toBeInTheDocument();
  });

  it('normaliza pestañas desconocidas a Aulas', () => {
    expect(scheduleSettingsTab('timeSlots')).toBe('timeSlots');
    expect(scheduleSettingsTab('sessions')).toBe('sessions');
    expect(scheduleSettingsTab('otra')).toBe('classrooms');
  });
});
