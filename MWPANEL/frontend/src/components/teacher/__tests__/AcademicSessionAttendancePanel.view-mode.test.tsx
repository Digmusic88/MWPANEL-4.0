import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AcademicSessionAttendancePanel from '../AcademicSessionAttendancePanel';

const { get, sessions } = vi.hoisted(() => ({
  get: vi.fn(),
  sessions: vi.fn(),
}));

vi.mock('../../../services/apiClient', () => ({
  default: { get, post: vi.fn() },
}));

vi.mock('../../../services/academicOrganizationService', () => ({
  academicOrganizationService: { sessions },
}));

const SESSION_ONE = {
  id: 'session-1',
  status: 'active',
  dayOfWeek: 1,
  startTime: '09:00:00',
};
const SESSION_TWO = {
  id: 'session-2',
  status: 'active',
  dayOfWeek: 2,
  startTime: '10:00:00',
};

const roster = (canEdit: boolean) => ({
  session: {
    id: 'session-2',
    groupVersion: 1,
    sessionVersion: 1,
    groupName: 'Grupo de Lengua',
    subjectName: 'Lengua',
    classroomName: 'Aula 2',
    occurrenceDate: '2026-09-01',
    startTime: '10:00:00',
    endTime: '11:00:00',
  },
  records: [
    {
      studentId: 'student-1',
      firstName: 'Ana',
      lastName: 'Alumna',
      status: 'justified_absence',
      justification: 'Cita médica acreditada',
    },
  ],
  total: 1,
  canEdit,
});

describe('AcademicSessionAttendancePanel permissions', () => {
  beforeEach(() => {
    get.mockReset();
    sessions.mockReset();
    sessions.mockResolvedValue([SESSION_ONE, SESSION_TWO]);
  });

  it('abre la sesión exacta del horario y deja al docente no tutor en consulta', async () => {
    get.mockResolvedValue({ data: roster(false) });

    render(
      <AcademicSessionAttendancePanel
        academicYearId='year-1'
        subjectAssignmentId='assignment-1'
        initialSessionId='session-2'
        initialOccurrenceDate='2026-09-01'
      />
    );

    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/academic-organization/sessions/session-2/attendance',
        { params: { occurrenceDate: '2026-09-01' } }
      )
    );
    expect(
      await screen.findByText('Consulta de asistencia')
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByLabelText('Estado de Ana')
        .some(element => element.hasAttribute('disabled'))
    ).toBe(true);
    expect(screen.getByLabelText('Observación de Ana')).toBeDisabled();
    expect(
      screen.getByDisplayValue('Cita médica acreditada')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Guardar lote con histórico')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Todos presentes')).not.toBeInTheDocument();
  });

  it('habilita los controles cuando el servidor confirma la tutoría completa', async () => {
    get.mockResolvedValue({ data: roster(true) });

    render(
      <AcademicSessionAttendancePanel
        academicYearId='year-1'
        subjectAssignmentId='assignment-1'
        initialSessionId='session-2'
        initialOccurrenceDate='2026-09-01'
      />
    );

    expect(
      await screen.findByText(
        'Guardar lote con histórico',
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByLabelText('Estado de Ana')
        .some(element => element.hasAttribute('disabled'))
    ).toBe(false);
    expect(screen.getByLabelText('Observación de Ana')).not.toBeDisabled();
  });
});
