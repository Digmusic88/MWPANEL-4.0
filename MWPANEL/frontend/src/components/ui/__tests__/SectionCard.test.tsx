import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { SectionCard } from '../SectionCard';

describe('SectionCard', () => {
  it('muestra el título y el contenido', () => {
    render(<SectionCard title="Resumen"><p>Cuerpo</p></SectionCard>);
    expect(screen.getByText('Resumen')).toBeInTheDocument();
    expect(screen.getByText('Cuerpo')).toBeInTheDocument();
  });
});
