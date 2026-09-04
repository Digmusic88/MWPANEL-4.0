import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  AcademicSession,
  TeachingGroupListItem,
} from '@/services/academicOrganizationService';
import AcademicScheduleBoard, {
  AcademicBoardClassroom,
  AcademicBoardTimeSlot,
  academicScheduleKeyboardCoordinates,
  buildAcademicTimelineScale,
  layoutAcademicSessions,
} from '../AcademicScheduleBoard';
import { getSubjectColor } from '@/utils/subjectColors';

const timeSlots: AcademicBoardTimeSlot[] = [
  {
    id: 'slot-first',
    name: 'Primera hora',
    startTime: '08:00:00',
    endTime: '09:00:00',
    order: 1,
    isActive: true,
  },
  {
    id: 'slot-break',
    name: 'Recreo',
    startTime: '09:00:00',
    endTime: '09:30:00',
    order: 2,
    isBreak: true,
    isActive: true,
  },
];

const classrooms: AcademicBoardClassroom[] = [
  { id: 'room-north', name: 'Aula Norte' },
  { id: 'room-south', name: 'Aula Sur' },
];

const group = (
  id: string,
  name: string,
  subjectId: string,
  subjectName: string
): TeachingGroupListItem => ({
  id,
  name,
  subjectId,
  subjectName,
  courseName: '5.º Primaria',
  academicYearId: 'year-1',
  status: 'active',
  version: 1,
  validFrom: '2026-09-01',
  validTo: '2027-06-30',
  teachers: [
    { id: `teacher-${id}`, displayName: `Docente ${name}`, role: 'primary' },
  ],
  studentCount: 12,
  sessionCount: 1,
});

const groups = [
  group('group-maths', '5.º A', 'subject-maths', 'Matemáticas'),
  group('group-language', '5.º B', 'subject-language', 'Lengua'),
];

const session = (
  id: string,
  subjectAssignmentId: string,
  groupName: string,
  subjectName: string,
  overrides: Partial<AcademicSession> = {}
): AcademicSession => ({
  id,
  subjectAssignmentId,
  academicYearId: 'year-1',
  classroomId: 'room-north',
  classroomName: 'Aula Norte',
  timeSlotId: 'slot-first',
  startTime: '08:00:00',
  endTime: '08:40:00',
  dayOfWeek: 1,
  startDate: '2026-09-01',
  endDate: '2027-06-30',
  recurrenceType: 'weekly',
  status: 'active',
  version: 1,
  groupName,
  subjectName,
  ...overrides,
});

const simultaneousSessions = [
  session('session-maths', 'group-maths', '5.º A', 'Matemáticas'),
  session('session-language', 'group-language', '5.º B', 'Lengua', {
    endTime: '08:45:00',
  }),
];

const renderBoard = (
  overrides: Partial<React.ComponentProps<typeof AcademicScheduleBoard>> = {}
) => {
  const props: React.ComponentProps<typeof AcademicScheduleBoard> = {
    mode: 'week',
    sessions: simultaneousSessions,
    groups,
    timeSlots,
    classrooms,
    canCreate: true,
    canEditSession: () => true,
    onCreate: vi.fn(),
    onMove: vi.fn(),
    onEdit: vi.fn(),
    onOpenGroup: vi.fn(),
    onChangeTeacher: vi.fn(),
    onArchive: vi.fn(),
    ...overrides,
  };
  return { ...render(<AcademicScheduleBoard {...props} />), props };
};

describe('AcademicScheduleBoard', () => {
  it('aplica al bloque el color canónico fijado en la asignatura', () => {
    const subjectColor = '#B45F3A';
    renderBoard({
      sessions: [simultaneousSessions[0]],
      groups: [{ ...groups[0], subjectColor }],
    });

    const block = screen.getByRole('article', {
      name: /Matemáticas · 5.º Primaria/,
    });
    const palette = getSubjectColor('Matemáticas', subjectColor);
    expect(block).toHaveAttribute('data-subject-color', subjectColor);
    expect(block).toHaveAttribute('data-subject-color-source', 'configured');
    expect(block).toHaveStyle({
      borderLeftColor: palette.border,
      backgroundColor: palette.background,
      color: palette.text,
    });
  });

  it('representa horas y duraciones reales con altura proporcional y carriles', () => {
    const { container } = renderBoard();
    const region = screen.getByRole('region', {
      name: 'Rejilla flexible del horario semanal',
    });
    expect(
      within(region).getByRole('grid', {
        name: 'Horario semanal por días y horas exactas',
      })
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('columnheader', { name: 'Lunes' })
    ).toBeInTheDocument();

    const maths = screen.getByRole('article', {
      name: /Matemáticas · 5.º Primaria.*08:00–08:40, 40 minutos.*Aula Norte/,
    });
    const language = screen.getByRole('article', {
      name: /Lengua · 5.º Primaria.*08:00–08:45, 45 minutos.*Aula Norte/,
    });
    expect(maths).toHaveStyle({ top: '20px', height: '96px' });
    expect(language).toHaveStyle({ top: '20px', height: '108px' });
    expect(maths.getAttribute('style')).toContain('width: calc(50% - 4px)');
    expect(language.getAttribute('style')).toContain('width: calc(50% - 4px)');
    expect(
      container.querySelectorAll('.academic-schedule-guide').length
    ).toBeGreaterThan(0);
    expect(screen.queryByText('5.º A')).not.toBeInTheDocument();
    expect(screen.queryByText('5.º B')).not.toBeInTheDocument();
  });

  it('crea por aula con un inicio exacto y una duración inicial independiente', async () => {
    const user = userEvent.setup();
    const { props } = renderBoard({ mode: 'rooms', sessions: [] });
    const region = screen.getByRole('region', {
      name: 'Rejilla flexible del horario por aulas',
    });
    await user.click(
      within(region).getByRole('button', {
        name: 'Crear clase completa el martes a las 08:00 en Aula Sur',
      })
    );
    expect(props.onCreate).toHaveBeenCalledWith({
      dayOfWeek: 2,
      startTime: '08:00',
      endTime: '09:00',
      timeSlotId: 'slot-first',
      classroomId: 'room-south',
    });
  });

  it('muestra por defecto las aulas ocupadas aunque no estén entre las cuatro primeras', () => {
    const sixRooms: AcademicBoardClassroom[] = Array.from(
      { length: 6 },
      (_, index) => ({ id: `room-${index + 1}`, name: `Aula ${index + 1}` })
    );
    const aulaSixSession = session(
      'session-aula-6',
      'group-maths',
      '5.º A',
      'Matemáticas',
      { classroomId: 'room-6', classroomName: 'Aula 6' }
    );

    renderBoard({
      mode: 'rooms',
      sessions: [aulaSixSession],
      classrooms: sixRooms,
    });

    const region = screen.getByRole('region', {
      name: 'Rejilla flexible del horario por aulas',
    });
    expect(
      within(region).getByRole('columnheader', { name: 'Lunes, Aula 6' })
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('article', {
        name: /Matemáticas · 5.º Primaria.*Aula 6/,
      })
    ).toBeInTheDocument();
    expect(
      within(region).queryByRole('columnheader', { name: 'Lunes, Aula 1' })
    ).not.toBeInTheDocument();
  });

  it('mantiene todo el centro del control de alta fuera de las zonas de cinco minutos', async () => {
    const user = userEvent.setup();
    const { props } = renderBoard({ mode: 'week', sessions: [] });
    const button = screen.getByRole('button', {
      name: 'Crear clase completa el lunes a las 08:30',
    });

    expect(button).toHaveClass('academic-schedule-add-button');
    expect(button).toHaveStyle({ top: '94px' });
    expect(button.closest('.academic-schedule-drop-zone')).toBeNull();

    await user.click(button);
    expect(props.onCreate).toHaveBeenCalledWith({
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '09:30',
      timeSlotId: undefined,
      classroomId: undefined,
    });
  });

  it('expone edición, cambio docente y archivo desde un menú inequívoco', async () => {
    const { props } = renderBoard({ sessions: [simultaneousSessions[0]] });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Más acciones para Matemáticas · 5.º Primaria',
      })
    );
    fireEvent.click(
      await screen.findByRole('menuitem', {
        name: /Cambiar hora, duración o aula/,
      })
    );
    expect(props.onEdit).toHaveBeenCalledWith(simultaneousSessions[0]);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Más acciones para Matemáticas · 5.º Primaria',
      })
    );
    fireEvent.click(
      await screen.findByRole('menuitem', {
        name: /Cambiar profesor principal/,
      })
    );
    expect(props.onChangeTeacher).toHaveBeenCalledWith(groups[0]);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Más acciones para Matemáticas · 5.º Primaria',
      })
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: /Quitar/ }));
    await waitFor(() =>
      expect(props.onArchive).toHaveBeenCalledWith(simultaneousSessions[0])
    );
  });

  it('mantiene consulta contextual y oculta controles de edición en solo lectura', () => {
    const { props } = renderBoard({
      sessions: [simultaneousSessions[0]],
      canCreate: false,
      canEditSession: () => false,
    });

    expect(
      screen.getByText(/altura y posición de cada bloque/)
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Abrir ficha del grupo Matemáticas · 5.º Primaria',
      })
    );
    expect(props.onOpenGroup).toHaveBeenCalledWith(groups[0]);
    expect(
      screen.queryByRole('button', { name: /Mover Matemáticas/ })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('slider', { name: /Matemáticas/ })
    ).not.toBeInTheDocument();
  });

  it('no ofrece crear dentro de un recreo', () => {
    renderBoard({ mode: 'rooms', sessions: [] });
    expect(
      screen.queryByRole('button', { name: /Crear clase completa.*09:00/ })
    ).not.toBeInTheDocument();
  });

  it('deja margen completo al primer y último tick y amplía el rango desde las franjas', () => {
    const configuredRange: AcademicBoardTimeSlot[] = [
      {
        id: 'slot-morning',
        name: 'Jornada lectiva',
        startTime: '09:00:00',
        endTime: '13:00:00',
        order: 1,
        isActive: true,
      },
    ];
    const { props, rerender } = renderBoard({
      sessions: [],
      timeSlots: configuredRange,
    });

    const region = screen.getByRole('region', {
      name: 'Rejilla flexible del horario semanal',
    });
    expect(region).toHaveClass('academic-schedule-scroll--page-height');
    const firstGutter = screen.getByRole('rowheader', {
      name: '09:00–13:00',
    });
    const firstTick = within(firstGutter).getByText('09:00');
    const lastTick = within(firstGutter).getByText('13:00');
    expect(firstTick).toHaveStyle({ top: '20px' });
    expect(
      Number.parseFloat(firstGutter.style.height) -
        Number.parseFloat(lastTick.style.top)
    ).toBe(20);

    rerender(
      <AcademicScheduleBoard
        {...props}
        sessions={[]}
        timeSlots={[
          {
            ...configuredRange[0],
            endTime: '14:00:00',
          },
        ]}
      />
    );

    const extendedGutter = screen.getByRole('rowheader', {
      name: '09:00–14:00',
    });
    expect(within(extendedGutter).getByText('14:00')).toBeInTheDocument();
    expect(
      Number.parseFloat(extendedGutter.style.height) -
        Number.parseFloat(within(extendedGutter).getByText('14:00').style.top)
    ).toBe(20);
  });

  it('redimensiona cinco minutos con teclado y conserva el resto de la colocación', () => {
    const { props } = renderBoard({ sessions: [simultaneousSessions[0]] });
    const slider = screen.getByRole('slider', {
      name: 'Ajustar duración de Matemáticas · 5.º Primaria. 40 minutos',
    });
    fireEvent.keyDown(slider, { key: 'ArrowDown' });
    expect(props.onMove).toHaveBeenCalledWith(simultaneousSessions[0], {
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '08:45',
      timeSlotId: 'slot-first',
      classroomId: 'room-north',
    });
    expect(
      screen.getByRole('button', { name: /Mover Matemáticas · 5.º Primaria/ })
    ).toHaveStyle({ touchAction: 'none' });
  });

  it('mantiene lectura legacy cuando solo llega la relación de franja', () => {
    const legacy = session('legacy', 'group-maths', '5.º A', 'Matemáticas', {
      startTime: undefined,
      endTime: undefined,
      timeSlot: {
        id: 'slot-first',
        name: 'Primera hora',
        startTime: '08:00:00',
        endTime: '09:00:00',
      },
    });
    renderBoard({ sessions: [legacy] });
    expect(
      screen.getByRole('article', { name: /08:00–09:00, 60 minutos/ })
    ).toBeInTheDocument();
  });

  it('pega clases consecutivas y conserva proporcionalmente una pausa real', () => {
    const first = session('first', 'group-maths', '5.º A', 'Matemáticas', {
      startTime: '16:30:00',
      endTime: '17:30:00',
    });
    const second = session('second', 'group-language', '5.º B', 'Lengua', {
      startTime: '17:30:00',
      endTime: '18:30:00',
    });
    const afterPause = session(
      'after-pause',
      'group-maths',
      '5.º A tarde',
      'Matemáticas',
      { startTime: '19:00:00', endTime: '20:00:00' }
    );
    renderBoard({ sessions: [first, second, afterPause] });

    const firstBlock = screen.getByRole('article', {
      name: /Matemáticas · 5.º Primaria\. 16:30–17:30/,
    });
    const secondBlock = screen.getByRole('article', {
      name: /Lengua · 5.º Primaria\. 17:30–18:30/,
    });
    const pausedBlock = screen.getByRole('article', {
      name: /Matemáticas · 5.º Primaria\. 19:00–20:00/,
    });
    const top = (element: HTMLElement) =>
      Number.parseFloat(element.style.top || '0');
    const height = (element: HTMLElement) =>
      Number.parseFloat(element.style.height || '0');

    expect(top(secondBlock)).toBe(top(firstBlock) + height(firstBlock));
    expect(
      top(pausedBlock) - (top(secondBlock) + height(secondBlock))
    ).toBeCloseTo(30 * 1.4, 5);
  });

  it('mueve el foco de arrastre por teclado entre targets temporales', () => {
    const preventDefault = vi.fn();
    const currentRect = {
      top: 0,
      bottom: 6,
      left: 0,
      right: 145,
      width: 145,
      height: 6,
    };
    const rightRect = { ...currentRect, left: 150, right: 295 };
    const downRect = { ...currentRect, top: 7, bottom: 13 };
    const containers = [
      {
        id: 'right',
        data: {
          current: {
            placement: { dayOfWeek: 2, startTime: '08:00', endTime: '08:40' },
          },
        },
      },
      {
        id: 'down',
        data: {
          current: {
            placement: { dayOfWeek: 1, startTime: '08:05', endTime: '08:45' },
          },
        },
      },
    ];
    const context = {
      active: { id: 'academic-session:session-maths' },
      collisionRect: currentRect,
      droppableContainers: { getEnabled: () => containers },
      droppableRects: new Map([
        ['right', rightRect],
        ['down', downRect],
      ]),
      over: { id: 'current' },
    };
    expect(
      academicScheduleKeyboardCoordinates(
        { code: 'ArrowRight', preventDefault } as unknown as KeyboardEvent,
        { context } as any
      )
    ).toEqual({ x: 150, y: 0 });
  });
});

describe('escala temporal académica continua', () => {
  it('mantiene huecos reales, alineación entre días y minutos exactos', () => {
    const scale = buildAcademicTimelineScale(8 * 60, 17 * 60, [
      { start: 8 * 60, end: 9 * 60 },
      { start: 16 * 60, end: 17 * 60 },
    ]);
    expect(scale.compressedGaps).toHaveLength(0);
    expect(scale.toPixels(9 * 60)).toBe(72);
    expect(scale.toPixels(16 * 60)).toBe(576);
    expect(scale.height).toBe(648);
    expect(Math.round(scale.fromPixels(84))).toBe(9 * 60 + 10);
  });

  it('deja clases consecutivas en un mismo tramo y calcula carriles por solape', () => {
    const scale = buildAcademicTimelineScale(8 * 60, 10 * 60, [
      { start: 8 * 60, end: 9 * 60 },
      { start: 9 * 60, end: 10 * 60 },
    ]);
    expect(scale.compressedGaps).toHaveLength(0);
    const positioned = layoutAcademicSessions([
      { session: simultaneousSessions[0], start: 480, end: 520 },
      { session: simultaneousSessions[1], start: 500, end: 545 },
    ]);
    expect(positioned.map(item => item.lanes)).toEqual([2, 2]);
    expect(new Set(positioned.map(item => item.lane)).size).toBe(2);
  });
});
