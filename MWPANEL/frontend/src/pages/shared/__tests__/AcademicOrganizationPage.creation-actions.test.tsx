import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import dayjs from 'dayjs';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGetMock, organizationServiceMock, authState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  authState: {
    user: { id: 'admin-1', role: 'admin' },
  },
  organizationServiceMock: {
    summary: vi.fn(),
    teachingAssignments: vi.fn(),
    groups: vi.fn(),
    sessions: vi.fn(),
    calendar: vi.fn(),
    transferRequests: vi.fn(),
    membershipMigrationIssues: vi.fn(),
    createClassFromTimetable: vi.fn(),
    studentPool: vi.fn(),
    previewMembership: vi.fn(),
    confirmMembership: vi.fn(),
    previewBatchMembership: vi.fn(),
    confirmBatchMembership: vi.fn(),
  },
}));

vi.mock('@/services/apiClient', () => ({
  default: { get: apiGetMock },
}));

vi.mock('@/services/academicOrganizationService', () => ({
  academicOrganizationService: organizationServiceMock,
  academicMutationProblem: () => ({
    kind: 'unknown',
    message: 'Error de prueba',
  }),
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector(authState),
}));

vi.mock('@/hooks/useAcademicUpdateRevision', () => ({
  useAcademicUpdateRevision: () => 0,
}));

vi.mock('@/components/academic-organization/AcademicScheduleBoard', () => ({
  default: ({ onCreate }: { onCreate: (placement: unknown) => void }) => (
    <button
      type='button'
      onClick={() =>
        onCreate({
          classroomId: 'room-1',
          timeSlotId: 'slot-1',
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '09:45',
        })
      }
    >
      Añadir clase de prueba
    </button>
  ),
}));

import AcademicOrganizationPage, {
  ACADEMIC_STUDENT_POOL_PREVIEW_Z_INDEX,
  ACADEMIC_STUDENT_POOL_Z_INDEX,
  academicClassSessionOverlapError,
  academicMembershipDateWindow,
  summarizeAcademicClassSessions,
} from '../AcademicOrganizationPage';

const currentYear = {
  id: 'year-2026',
  name: '2026-2027',
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  isCurrent: true,
  isArchived: false,
};

const LocationProbe = () => {
  const location = useLocation();
  return (
    <output data-testid='current-location'>
      {location.pathname}
      {location.search}
    </output>
  );
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/admin/academic-organization']}>
      <AcademicOrganizationPage />
      <LocationProbe />
    </MemoryRouter>
  );

const waitForPageReady = async () => {
  await waitFor(() =>
    expect(document.querySelector('[aria-busy="true"]')).not.toBeInTheDocument()
  );
};

const provideClassCreationCatalogs = () => {
  apiGetMock.mockImplementation((url: string) => {
    if (url === '/academic-years')
      return Promise.resolve({ data: [currentYear] });
    if (url === '/schedules/time-slots')
      return Promise.resolve({
        data: [
          {
            id: 'slot-1',
            name: 'Primera hora',
            startTime: '09:00',
            endTime: '09:45',
            isActive: true,
          },
        ],
      });
    if (url === '/schedules/classrooms')
      return Promise.resolve({
        data: [{ id: 'room-1', name: 'Aula 6.º A', isActive: true }],
      });
    if (url === '/class-groups')
      return Promise.resolve({
        data: [
          {
            id: 'base-group-1',
            name: '6.º A',
            academicYearId: currentYear.id,
            courses: [{ id: 'course-6', name: '6.º Primaria' }],
          },
        ],
      });
    if (url === '/subjects')
      return Promise.resolve({
        data: [
          {
            id: 'subject-1',
            name: 'Matemáticas',
            courseId: 'course-6',
            course: { id: 'course-6', name: '6.º Primaria' },
          },
        ],
      });
    if (url === '/teachers')
      return Promise.resolve({
        data: [{ id: 'teacher-1', displayName: 'Diego León' }],
      });
    return Promise.resolve({ data: [] });
  });
};

describe('configuración inicial de sesiones de una clase', () => {
  it('acota la fecha efectiva a grupo, curso y hoy para profesorado', () => {
    const group = {
      validFrom: '2026-09-15',
      validTo: '2027-03-31',
    } as Pick<
      Parameters<typeof academicMembershipDateWindow>[0],
      'validFrom' | 'validTo'
    >;
    const year = { startDate: '2026-07-01', endDate: '2027-06-30' };

    expect(
      academicMembershipDateWindow(
        group,
        year,
        false,
        dayjs('2026-09-02')
      )?.defaultDate.format('YYYY-MM-DD')
    ).toBe('2026-09-15');
    expect(
      academicMembershipDateWindow(group, year, false, dayjs('2027-04-01'))
    ).toBeUndefined();
    expect(
      academicMembershipDateWindow(
        group,
        year,
        true,
        dayjs('2027-04-01')
      )?.defaultDate.format('YYYY-MM-DD')
    ).toBe('2027-03-31');
  });

  it('resume todas las sesiones con su duración real, aunque no duren una hora', () => {
    expect(
      summarizeAcademicClassSessions([
        { dayOfWeek: 1, startTime: '09:00', endTime: '09:40' },
        { dayOfWeek: 3, startTime: '10:00', endTime: '10:45' },
        { dayOfWeek: 5, startTime: '11:15', endTime: '12:15' },
      ])
    ).toEqual({
      sessionCount: 3,
      totalMinutes: 145,
      durationLabel: '2 h 25 min',
    });
  });

  it('impide dos bloques iniciales que se solapan el mismo día', () => {
    expect(
      academicClassSessionOverlapError([
        { dayOfWeek: 2, startTime: '09:00', endTime: '09:45' },
        { dayOfWeek: 2, startTime: '09:30', endTime: '10:10' },
      ])
    ).toMatch(/sesiones 1 y 2 se solapan/i);

    expect(
      academicClassSessionOverlapError([
        { dayOfWeek: 2, startTime: '09:00', endTime: '09:45' },
        { dayOfWeek: 2, startTime: '09:45', endTime: '10:30' },
      ])
    ).toBeUndefined();
  });
});

describe('AcademicOrganizationPage creation actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id: 'admin-1', role: 'admin' };
    apiGetMock.mockImplementation((url: string) => {
      if (url === '/academic-years')
        return Promise.resolve({ data: [currentYear] });
      return Promise.resolve({ data: [] });
    });
    organizationServiceMock.summary.mockResolvedValue({
      academicYearId: currentYear.id,
      counts: {
        teachingAssignments: 0,
        groups: 0,
        activeMemberships: 0,
        sessions: 0,
        pendingTransfers: 0,
        openMigrationIssues: 0,
      },
      warnings: [],
    });
    organizationServiceMock.teachingAssignments.mockResolvedValue([]);
    organizationServiceMock.groups.mockResolvedValue([]);
    organizationServiceMock.sessions.mockResolvedValue([]);
    organizationServiceMock.calendar.mockResolvedValue([]);
    organizationServiceMock.transferRequests.mockResolvedValue([]);
    organizationServiceMock.membershipMigrationIssues.mockResolvedValue([]);
    organizationServiceMock.createClassFromTimetable.mockResolvedValue({
      assignment: { id: 'assignment-new' },
      group: { id: 'group-new' },
      session: { id: 'session-new-1' },
      sessions: [{ id: 'session-new-1' }],
      impact: {},
      impacts: [{}],
      correlationId: 'correlation-new',
    });
  });

  it('muestra la pasarela, explica el orden y abre el horario recomendado', async () => {
    renderPage();
    await waitForPageReady();

    expect(
      screen.getByRole('heading', { name: 'Pasarela de creación académica' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/El orden correcto es 1 → 2 → 3/)
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Empezar desde el horario' })
    );

    const scheduleTab = screen.getByRole('tab', { name: /Horario/ });
    await waitFor(() =>
      expect(scheduleTab).toHaveAttribute('aria-selected', 'true')
    );
    expect(scheduleTab).toHaveFocus();
    expect(
      screen.getByTestId('academic-schedule-view-toggle')
    ).toHaveTextContent('Horario semanal');
  }, 15_000);

  it('abre la clase con una sesión y permite redimensionar o duplicar su planificación', async () => {
    provideClassCreationCatalogs();
    renderPage();
    await waitForPageReady();

    fireEvent.click(
      screen.getByRole('button', { name: 'Empezar desde el horario' })
    );
    fireEvent.click(
      within(
        await screen.findByTestId('academic-schedule-view-toggle')
      ).getByText('Horario semanal')
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Añadir clase de prueba' })
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Nueva clase desde el horario',
    });
    const countInput = within(dialog).getByRole('spinbutton', {
      name: 'Número de sesiones semanales',
    });
    expect(countInput).toHaveValue('1');
    expect(
      within(dialog).getAllByLabelText('Día de la sesión 1')[0]
    ).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText('Hora de inicio de la sesión 1')
    ).toHaveValue('09:00');

    fireEvent.change(countInput, { target: { value: '3' } });
    await waitFor(() => expect(countInput).toHaveValue('3'));
    expect(within(dialog).getByText('Sesión semanal 3')).toBeInTheDocument();

    fireEvent.change(countInput, { target: { value: '1' } });
    await waitFor(() => expect(countInput).toHaveValue('1'));
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Duplicar sesión 1' })
    );
    expect(countInput).toHaveValue('2');
    expect(
      within(dialog).getByRole('button', { name: 'Eliminar sesión 2' })
    ).toBeEnabled();
  }, 20_000);

  it('ofrece la configuración común de aulas y franjas sin salir del flujo administrativo', async () => {
    renderPage();
    await waitForPageReady();

    fireEvent.click(
      screen.getByRole('button', { name: /Configurar aulas y franjas/ })
    );
    await waitFor(() =>
      expect(screen.getByTestId('current-location')).toHaveTextContent(
        '/admin/schedules?tab=timeSlots'
      )
    );
  }, 15_000);

  it('opens the group flow on an empty year and explains its missing prerequisite', async () => {
    renderPage();
    await waitForPageReady();

    const groupButton = await screen.findByRole('button', {
      name: /Crear grupo docente/i,
    });
    await waitFor(() => expect(groupButton).toBeEnabled());
    fireEvent.click(groupButton);

    const dialog = await screen.findByRole('dialog', {
      name: 'Nuevo grupo docente',
    });
    expect(
      within(dialog).getByText(
        'Primero hace falta una asignación docente autorizante'
      )
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Crear grupo' })
    ).toBeDisabled();
    expect(
      within(dialog).getByRole('textbox', { name: 'Motivo administrativo' })
    ).toHaveValue(
      'Alta ordinaria de grupo docente para el curso académico seleccionado'
    );

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Crear asignación docente',
      })
    );
    expect(
      await screen.findByText('Nueva asignación docente')
    ).toBeInTheDocument();
  }, 15_000);

  it('opens the session flow on an empty year and guides the admin to the first step', async () => {
    renderPage();
    await waitForPageReady();

    const sessionButton = await screen.findByRole('button', {
      name: /Crear sesión/i,
    });
    await waitFor(() => expect(sessionButton).toBeEnabled());
    fireEvent.click(sessionButton);

    const dialog = await screen.findByRole('dialog', { name: 'Crear sesión' });
    expect(
      within(dialog).getByText(
        'Primero hacen falta una asignación y un grupo docente'
      )
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Comprobar impacto' })
    ).toBeDisabled();
    expect(
      within(dialog).getByRole('textbox', {
        name: 'Motivo de la planificación',
      })
    ).toHaveValue(
      'Planificación ordinaria de una sesión en el horario académico'
    );

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Crear asignación docente',
      })
    );
    expect(
      await screen.findByText('Nueva asignación docente')
    ).toBeInTheDocument();
  }, 15_000);

  it('prefills an ordinary assignment as active and ready for teacher group and membership work', async () => {
    renderPage();
    await waitForPageReady();

    fireEvent.click(
      screen.getByRole('button', { name: /Crear asignación docente/i })
    );

    const dialog = await screen.findByRole('dialog', {
      name: 'Nueva asignación docente',
    });
    expect(within(dialog).getByText('Activa')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('switch', { name: 'Crear grupos nuevos' })
    ).toBeChecked();
    expect(
      within(dialog).getByRole('switch', {
        name: 'Gestionar alumnado del grupo',
      })
    ).toBeChecked();
    expect(
      within(dialog).getByRole('textbox', { name: 'Motivo administrativo' })
    ).toHaveValue(
      'Alta ordinaria de asignación docente para el curso académico seleccionado'
    );
    expect(
      within(dialog).getByText(
        'Se guarda para la trazabilidad administrativa. Puedes editarlo; no significa que el alta sea excepcional.'
      )
    ).toBeInTheDocument();

    const validityInputs =
      within(dialog).getAllByPlaceholderText(/Start date|End date/);
    expect(validityInputs[0]).toHaveValue('01-07-2026');
    expect(validityInputs[1]).toHaveValue('30-06-2027');
  }, 15_000);

  it('mueve el foco fuera del panel de grupos antes de mostrar el horario', async () => {
    authState.user = { id: 'teacher-1', role: 'teacher' };
    organizationServiceMock.groups.mockResolvedValue([
      {
        id: 'group-1',
        name: 'Matemáticas',
        subjectId: 'subject-1',
        subjectName: 'Matemáticas',
        courseName: '6.º Primaria',
        academicYearId: currentYear.id,
        status: 'active',
        version: 1,
        validFrom: currentYear.startDate,
        validTo: currentYear.endDate,
        teachers: [],
        studentCount: 0,
        sessionCount: 0,
      },
    ]);

    renderPage();
    await waitForPageReady();

    const viewSchedule = await screen.findByRole('button', {
      name: /Consultar horario de Matemáticas/,
    });
    viewSchedule.focus();
    expect(viewSchedule).toHaveFocus();
    fireEvent.click(viewSchedule);

    const scheduleTab = screen.getByRole('tab', { name: /Horario/ });
    await waitFor(() => expect(scheduleTab).toHaveFocus());
    expect(scheduleTab).toHaveAttribute('aria-selected', 'true');
    expect(viewSchedule).not.toHaveFocus();
  }, 15_000);

  it('enfoca la pestaña de incidencias al usar la acción del aviso', async () => {
    organizationServiceMock.summary.mockResolvedValue({
      academicYearId: currentYear.id,
      counts: {
        teachingAssignments: 0,
        groups: 0,
        activeMemberships: 0,
        sessions: 0,
        pendingTransfers: 0,
        openMigrationIssues: 1,
      },
      warnings: [
        {
          code: 'MEMBERSHIP_MIGRATION_ISSUES',
          message: 'Hay incidencias pendientes',
          count: 1,
        },
      ],
    });

    renderPage();
    await waitForPageReady();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar y resolver' }));

    const issuesTab = screen.getByRole('tab', { name: /Incidencias/ });
    await waitFor(() => expect(issuesTab).toHaveFocus());
    expect(issuesTab).toHaveAttribute('aria-selected', 'true');
  }, 15_000);

  it('previsualiza dos alumnos y conserva selección, motivo e idempotencia tras un fallo recuperable', async () => {
    organizationServiceMock.groups.mockResolvedValue([
      {
        id: 'group-pool',
        name: 'Matemáticas A',
        subjectId: 'subject-1',
        subjectName: 'Matemáticas',
        courseName: '6.º Primaria',
        academicYearId: currentYear.id,
        status: 'active',
        version: 7,
        validFrom: currentYear.startDate,
        validTo: currentYear.endDate,
        teachers: [
          { id: 'link-1', displayName: 'Diego León', role: 'primary' },
        ],
        studentCount: 0,
        sessionCount: 1,
      },
    ]);
    organizationServiceMock.studentPool.mockResolvedValue({
      items: [
        {
          id: 'student-1',
          displayName: 'Ana Uno',
          classGroupIds: [],
          alreadyMember: false,
          available: true,
          conflicts: [],
        },
        {
          id: 'student-2',
          displayName: 'Bruno Dos',
          classGroupIds: [],
          alreadyMember: false,
          available: false,
          conflicts: [],
        },
      ],
      total: 2,
    });
    organizationServiceMock.previewBatchMembership.mockResolvedValue({
      previewHash: 'a'.repeat(64),
      targetGroup: { id: 'group-pool', version: 7, name: 'Matemáticas A' },
      items: [
        {
          studentId: 'student-1',
          displayName: 'Ana Uno',
          actionable: true,
          requiresApproval: false,
          conflicts: [],
        },
        {
          studentId: 'student-2',
          displayName: 'Bruno Dos',
          actionable: true,
          requiresApproval: false,
          conflicts: [],
        },
      ],
      summary: { requested: 2, actionable: 2, requiringApproval: 0 },
      requiresApproval: false,
      canConfirm: true,
    });
    const recoverableError = {
      response: { status: 500, data: { message: 'Fallo temporal' } },
    };
    let rejectFirstConfirmation!: (error: unknown) => void;
    organizationServiceMock.confirmBatchMembership
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirstConfirmation = reject;
          })
      )
      .mockRejectedValue(recoverableError);

    renderPage();
    await waitForPageReady();
    fireEvent.click(
      await screen.findByRole('button', { name: /Gestionar alumnado de/ })
    );
    await screen.findByText('Ana Uno');
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar a Ana Uno' })
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar a Bruno Dos' })
    );
    await screen.findByText('2 alumnos seleccionados');
    const reviewBatch = screen.getByRole('button', {
      name: 'Revisar selección conjunta',
    });
    await waitFor(() => expect(reviewBatch).toBeEnabled());
    fireEvent.click(reviewBatch);
    await waitFor(() =>
      expect(
        organizationServiceMock.previewBatchMembership
      ).toHaveBeenCalledTimes(1)
    );

    const batchReady = await screen.findByText(
      'El lote completo se puede confirmar'
    );
    const dialog = batchReady.closest('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.closest('.ant-modal-wrap')).toHaveStyle({
      zIndex: ACADEMIC_STUDENT_POOL_PREVIEW_Z_INDEX,
    });
    expect(document.querySelector('.ant-drawer-open')).toHaveStyle({
      zIndex: ACADEMIC_STUDENT_POOL_Z_INDEX,
    });
    const reason = within(dialog).getByRole('textbox', {
      name: 'Motivo de la incorporación conjunta',
    });
    fireEvent.change(reason, {
      target: { value: 'Alta conjunta tras revisión del centro' },
    });
    const confirm = within(dialog).getByRole('button', {
      name: 'Confirmar lote atómico',
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(
        organizationServiceMock.confirmBatchMembership
      ).toHaveBeenCalledTimes(1)
    );
    await act(async () => {
      rejectFirstConfirmation(recoverableError);
      await Promise.resolve();
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(screen.getByText('2 alumnos seleccionados')).toBeInTheDocument();
    expect(reason).toHaveValue('Alta conjunta tras revisión del centro');
    const firstKey =
      organizationServiceMock.confirmBatchMembership.mock.calls[0][2];

    fireEvent.click(confirm);
    await waitFor(() =>
      expect(
        organizationServiceMock.confirmBatchMembership
      ).toHaveBeenCalledTimes(2)
    );
    expect(
      organizationServiceMock.confirmBatchMembership.mock.calls[1][2]
    ).toBe(firstKey);
  }, 60_000);
});
