// src/components/ui/__tests__/EmptyState.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { EmptyState } from '../EmptyState';

describe('EmptyState', () => {
  it('muestra el título y la descripción', () => {
    render(<EmptyState title="Sin datos" description="No hay resultados" />);
    expect(screen.getByText('Sin datos')).toBeInTheDocument();
    expect(screen.getByText('No hay resultados')).toBeInTheDocument();
  });

  it('renderiza la acción cuando se pasa', () => {
    render(<EmptyState title="Vacío" action={<button>Crear</button>} />);
    expect(screen.getByRole('button', { name: 'Crear' })).toBeInTheDocument();
  });
});
