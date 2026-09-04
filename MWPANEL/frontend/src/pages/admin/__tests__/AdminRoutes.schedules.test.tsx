import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../SchedulesPage', () => ({
  default: () => <div>Configuración de aulas y franjas cargada</div>,
}));

import AdminRoutes from '../AdminRoutes';

describe('AdminRoutes - configuración horaria', () => {
  it('mantiene accesible la ruta administrativa de aulas y franjas', async () => {
    render(
      <MemoryRouter initialEntries={['/schedules?tab=timeSlots']}>
        <AdminRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByText('Configuración de aulas y franjas cargada')
    ).toBeInTheDocument();
  });
});
