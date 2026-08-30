// src/components/ui/__tests__/Page.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Page } from '../Page';

describe('Page', () => {
  it('renderiza su contenido', () => {
    render(<Page><div>Contenido</div></Page>);
    expect(screen.getByText('Contenido')).toBeInTheDocument();
  });

  it('aplica maxWidth cuando se pasa', () => {
    const { container } = render(<Page maxWidth={900}><span>x</span></Page>);
    expect((container.firstChild as HTMLElement).style.maxWidth).toBe('900px');
  });
});
