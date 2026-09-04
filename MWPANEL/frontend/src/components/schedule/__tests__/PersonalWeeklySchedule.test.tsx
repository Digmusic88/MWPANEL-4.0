import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PersonalWeeklySchedule from '../PersonalWeeklySchedule';

const sessions = [
  {
    id: 'session-1',
    dayOfWeek: 1,
    startTime: '09:10:00',
    endTime: '09:50:00',
    classroom: { name: 'Aula 6' },
    subjectAssignment: {
      subject: {
        id: 'subject-1',
        name: 'Conocimiento del Medio',
        code: 'CM-6P',
        color: '#55784C',
      },
    },
  },
];

describe('PersonalWeeklySchedule', () => {
  it('draws the real time interval with the canonical subject colour', () => {
    const onSelect = vi.fn();
    render(
      <PersonalWeeklySchedule
        sessions={sessions}
        getLabel={() => 'Conocimiento del Medio · 6º de Primaria'}
        onSelect={onSelect}
      />
    );

    expect(
      screen.getByRole('table', { name: 'Horario semanal' })
    ).toBeInTheDocument();
    expect(screen.getByText('09:10–09:50')).toBeInTheDocument();
    const classButton = screen.getByRole('button', {
      name: /Abrir Conocimiento del Medio · 6º de Primaria, Lunes, 09:10/,
    });
    expect(classButton).toHaveStyle({ borderLeft: '5px solid #55784C' });

    fireEvent.click(classButton);
    expect(onSelect).toHaveBeenCalledWith(sessions[0]);
  });

  it('does not use colour as the only identifier', () => {
    render(
      <PersonalWeeklySchedule
        sessions={sessions}
        getLabel={() => 'Conocimiento del Medio · 6º de Primaria'}
        onSelect={() => undefined}
      />
    );

    expect(
      screen.getAllByText('Conocimiento del Medio').length
    ).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Aula 6/ })).toBeInTheDocument();
  });
});
