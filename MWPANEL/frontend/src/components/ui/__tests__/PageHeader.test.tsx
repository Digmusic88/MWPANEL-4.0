import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PageHeader } from '../PageHeader';

describe('PageHeader', () => {
  it('muestra título, subtítulo y acciones', () => {
    render(<PageHeader title="Gestión" subtitle="Panel" actions={<button>Nuevo</button>} />);
    expect(screen.getByText('Gestión')).toBeInTheDocument();
    expect(screen.getByText('Panel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo' })).toBeInTheDocument();
  });
});
