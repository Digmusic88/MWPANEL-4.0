// src/components/ui/__tests__/ContextualHelp.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ContextualHelp } from '../ContextualHelp';

describe('ContextualHelp', () => {
  it('muestra el título de la ayuda', () => {
    render(<ContextualHelp title="¿Cómo funciona?"><p>Contenido</p></ContextualHelp>);
    expect(screen.getByText('¿Cómo funciona?')).toBeInTheDocument();
  });

  it('con defaultCollapsed muestra el contenido expandido al abrir el panel', () => {
    render(<ContextualHelp title="Ayuda" defaultCollapsed={false}><p>Detalle visible</p></ContextualHelp>);
    expect(screen.getByText('Detalle visible')).toBeInTheDocument();
  });
});
