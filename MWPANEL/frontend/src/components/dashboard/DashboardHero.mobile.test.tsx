import React from 'react';
import { act, render, screen } from '@testing-library/react';
import DashboardHero from './DashboardHero';

describe('DashboardHero mobile greeting', () => {
  it('reduce solo en móvil un saludo largo y recupera el estilo normal en escritorio', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    render(
      <DashboardHero
        name="Alejandro Fernández de la Concepción"
        roleLabel="Profesor"
        description="Resumen del día"
        variant="teacher"
      />,
    );

    const title = screen.getByRole('heading', { level: 1 });
    expect(Number.parseFloat(title.style.fontSize)).toBeLessThanOrEqual(25);

    act(() => {
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));
    });
    expect(title.style.fontSize).toBe('');
  });
});
