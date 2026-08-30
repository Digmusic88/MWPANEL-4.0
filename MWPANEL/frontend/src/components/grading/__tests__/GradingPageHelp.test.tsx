import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { GradingPageHelp } from '../GradingPageHelp';

describe('GradingPageHelp', () => {
  const props = {
    title: 'Test Title',
    whatIs: 'What it is text',
    steps: ['Step one', 'Step two'],
    purpose: 'Purpose text',
    levels: [{ label: '3', color: 'gold', meaning: 'Adecuado' }],
  };

  it('renders title', () => {
    render(<GradingPageHelp {...props} />);
    expect(screen.getByText('Test Title')).toBeTruthy();
  });

  it('renders a step', () => {
    render(<GradingPageHelp {...props} />);
    expect(screen.getByText('Step one')).toBeTruthy();
  });

  it('renders level label', () => {
    render(<GradingPageHelp {...props} />);
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('renders level meaning', () => {
    render(<GradingPageHelp {...props} />);
    expect(screen.getByText('Adecuado')).toBeTruthy();
  });

  it('con defaultCollapsed=true, el panel arranca colapsado (contenido no visible)', () => {
    render(
      <GradingPageHelp
        title="Título de prueba"
        whatIs="Qué es de prueba"
        steps={['Paso 1']}
        purpose="Para qué de prueba"
        defaultCollapsed
      />
    );
    expect(screen.queryByText('Qué es de prueba')).not.toBeInTheDocument();
  });

  it('sin defaultCollapsed (u false), el panel arranca expandido — comportamiento sin cambios', () => {
    render(
      <GradingPageHelp
        title="Título de prueba"
        whatIs="Qué es de prueba"
        steps={['Paso 1']}
        purpose="Para qué de prueba"
      />
    );
    expect(screen.getByText('Qué es de prueba')).toBeInTheDocument();
  });
});
