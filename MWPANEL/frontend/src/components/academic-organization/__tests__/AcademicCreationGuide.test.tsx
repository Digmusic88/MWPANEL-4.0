import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AcademicCreationGuide from '../AcademicCreationGuide';

const renderGuide = (
  overrides: Partial<React.ComponentProps<typeof AcademicCreationGuide>> = {}
) => {
  const props: React.ComponentProps<typeof AcademicCreationGuide> = {
    academicYearName: '2026-2027',
    assignmentCount: 0,
    groupCount: 0,
    sessionCount: 0,
    unscheduledGroupCount: 0,
    canCreate: true,
    onOpenSchedule: vi.fn(),
    onCreateAssignment: vi.fn(),
    onCreateGroup: vi.fn(),
    onCreateSession: vi.fn(),
    ...overrides,
  };
  return { ...render(<AcademicCreationGuide {...props} />), props };
};

describe('AcademicCreationGuide', () => {
  it('explica las dos rutas y el orden pedagógico de los tres conceptos', () => {
    renderGuide();

    expect(
      screen.getByRole('heading', { name: 'Pasarela de creación académica' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Crear una clase completa desde el horario',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Todo se confirma junto: si una parte no es válida/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/El “motivo administrativo” viene ya rellenado/)
    ).toBeInTheDocument();

    const steps = screen.getAllByRole('listitem');
    expect(steps).toHaveLength(3);
    expect(
      within(steps[0]).getByRole('heading', { name: 'Asignación docente' })
    ).toBeInTheDocument();
    expect(
      within(steps[1]).getByRole('heading', { name: 'Grupo docente' })
    ).toBeInTheDocument();
    expect(
      within(steps[2]).getByRole('heading', { name: 'Sesión' })
    ).toBeInTheDocument();
    steps.forEach(step => {
      expect(
        within(step).getByText('Por qué se llama así')
      ).toBeInTheDocument();
      expect(within(step).getByText('Qué representa')).toBeInTheDocument();
      expect(within(step).getByText('Qué debes completar')).toBeInTheDocument();
      expect(within(step).getByText('Qué habilita')).toBeInTheDocument();
      expect(within(step).getByText('Requisito previo')).toBeInTheDocument();
    });
  });

  it('lleva al horario como ruta recomendada de un curso vacío', () => {
    const { props } = renderGuide();

    expect(
      screen.getByText('El curso todavía no tiene una clase configurada')
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Empezar desde el horario' })
    );
    expect(props.onOpenSchedule).toHaveBeenCalledOnce();
  });

  it('detecta grupos concretos sin sesión aunque ya exista parte del horario', () => {
    const { props } = renderGuide({
      assignmentCount: 2,
      groupCount: 2,
      sessionCount: 1,
      unscheduledGroupCount: 1,
    });

    expect(
      screen.getByText('1 grupo todavía no aparece en el horario')
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Colocar la primera sesión' })
    );
    expect(props.onCreateSession).toHaveBeenCalledOnce();
  });
});
