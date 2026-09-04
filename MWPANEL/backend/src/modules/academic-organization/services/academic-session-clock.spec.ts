import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  academicClockMinutes,
  isAcademicClockIntervalCovered,
  normalizeAcademicClockTime,
} from '../academic-clock-time.util';
import { AcademicConflictEngineService } from './academic-conflict-engine.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';
import { AcademicSessionCommandService } from './academic-session-command.service';

describe('canonical academic session clock', () => {
  function queryService(query: jest.Mock = jest.fn()) {
    return new AcademicScheduleQueryService(
      { manager: { query } } as any,
      new AcademicConflictEngineService()
    );
  }

  it('normaliza HH:mm y deja los valores inválidos para que el DTO los rechace', () => {
    expect(normalizeAcademicClockTime('08:05')).toBe('08:05:00');
    expect(normalizeAcademicClockTime('08:05:00')).toBe('08:05:00');
    expect(normalizeAcademicClockTime('08:05:37')).toBe('08:05:37');
    expect(() => academicClockMinutes('08:05:37')).toThrow(RangeError);
  });

  it('rechaza segundos no nulos en el intervalo canónico y en el motor de conflictos', async () => {
    await expect(
      queryService().resolveSessionClock({
        startTime: '08:05:30',
        endTime: '08:45:30',
      })
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(() =>
      new AcademicConflictEngineService().validatePattern({
        sessionId: 'seconds',
        subjectAssignmentId: 'group-1',
        academicYearId: 'year-1',
        dayOfWeek: 1,
        startDate: '2026-09-01',
        endDate: '2026-09-30',
        startTime: '08:05:30',
        endTime: '08:45:30',
        timezone: 'Europe/Madrid',
        recurrenceType: 'weekly' as any,
        recurrenceAnchorDate: '2026-09-01',
        occurrenceDate: null,
        weekParity: null,
        classroomId: 'room-1',
        teacherIds: [],
        studentIds: [],
      })
    ).toThrow(BadRequestException);
  });

  it.each([
    ['08:05', '08:45', 40],
    ['09:00', '09:45', 45],
    ['10:00', '10:30', 30],
    ['11:00', '12:00', 60],
  ])('admite una sesión libre %s-%s de %i minutos', async (start, end) => {
    await expect(
      queryService().resolveSessionClock({ startTime: start, endTime: end })
    ).resolves.toEqual({
      startTime: `${start}:00`,
      endTime: `${end}:00`,
      timeSlotId: null,
    });
  });

  it('mantiene el contrato legacy derivando ambas horas de la franja', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        id: 'slot-1',
        startTime: '09:00:00',
        endTime: '10:00:00',
        isActive: true,
      },
    ]);
    await expect(
      queryService(query).resolveSessionClock({ timeSlotId: 'slot-1' })
    ).resolves.toEqual({
      startTime: '09:00:00',
      endTime: '10:00:00',
      timeSlotId: 'slot-1',
    });
  });

  it('acepta inicio libre contenido por el ancla sin fijar su duración', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        id: 'slot-1',
        startTime: '08:00:00',
        endTime: '08:30:00',
        isActive: true,
      },
    ]);
    await expect(
      queryService(query).resolveSessionClock({
        timeSlotId: 'slot-1',
        startTime: '08:05',
        endTime: '08:45',
      })
    ).resolves.toEqual({
      startTime: '08:05:00',
      endTime: '08:45:00',
      timeSlotId: 'slot-1',
    });
  });

  it.each([
    ['09:00', '09:00'],
    ['09:15', '09:00'],
    ['09:00', '09:14'],
    ['00:00', '12:01'],
  ])('rechaza el intervalo inseguro %s-%s', async (startTime, endTime) => {
    await expect(
      queryService().resolveSessionClock({ startTime, endTime })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige el par completo de horas', async () => {
    await expect(
      queryService().resolveSessionClock({ startTime: '09:00' })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cubre intervalos a través de franjas contiguas pero no a través de huecos', () => {
    expect(
      isAcademicClockIntervalCovered('09:10', '10:10', [
        { startTime: '09:00', endTime: '09:30' },
        { startTime: '09:30', endTime: '10:00' },
        { startTime: '10:00', endTime: '10:30' },
      ])
    ).toBe(true);
    expect(
      isAcademicClockIntervalCovered('09:10', '10:10', [
        { startTime: '09:00', endTime: '09:30' },
        { startTime: '10:00', endTime: '10:30' },
      ])
    ).toBe(false);
  });

  function commandService(manager: { query: jest.Mock }) {
    return new AcademicSessionCommandService(
      { manager } as any,
      {} as any,
      {} as any,
      {} as any
    );
  }

  it('incluye el intervalo canónico en el hash de previsualización', () => {
    const service = commandService({ query: jest.fn() });
    const dto: any = {
      subjectAssignmentId: 'group-1',
      academicYearId: 'year-1',
      classroomId: 'room-1',
      dayOfWeek: 1,
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      recurrenceType: 'weekly',
    };
    const impact = (startTime: string, endTime: string) => ({
      groupVersion: 1,
      conflicts: [],
      blockingCount: 0,
      authorizedCount: 0,
      affected: {},
      candidate: { startTime, endTime },
    });
    const first = (service as any).toPublicImpact(
      dto,
      impact('09:00:00', '09:40:00')
    );
    const second = (service as any).toPublicImpact(
      dto,
      impact('09:00:00', '09:45:00')
    );
    expect(first.previewHash).not.toBe(second.previewHash);
  });

  function authorizationManager(
    slots: Array<{
      timeSlotId: string;
      startTime: string;
      endTime: string;
      isActive: boolean;
    }>
  ) {
    return {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM teaching_assignments')) return [{ id: 'ta-1' }];
        if (sql.includes('FROM teaching_assignment_time_slots')) return slots;
        if (sql.includes('FROM teaching_assignment_classrooms')) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
  }

  it.each([
    ['09:05:00', '09:45:00'],
    ['09:00:00', '10:00:00'],
  ])(
    'autoriza el intervalo libre %s-%s cubierto por el scope',
    async (startTime, endTime) => {
      const manager = authorizationManager([
        {
          timeSlotId: 'slot-a',
          startTime: '09:00:00',
          endTime: '09:30:00',
          isActive: true,
        },
        {
          timeSlotId: 'slot-b',
          startTime: '09:30:00',
          endTime: '10:00:00',
          isActive: true,
        },
      ]);
      await expect(
        commandService(manager).assertAuthorizedScheduleResources(
          manager,
          'ta-1',
          {
            timeSlotId: null,
            classroomId: 'room-1',
            startTime,
            endTime,
          }
        )
      ).resolves.toBeUndefined();
    }
  );

  it('rechaza un timeSlotId manipulado aunque el intervalo esté cubierto', async () => {
    const manager = authorizationManager([
      {
        timeSlotId: 'slot-authorized',
        startTime: '09:00:00',
        endTime: '10:00:00',
        isActive: true,
      },
    ]);
    await expect(
      commandService(manager).assertAuthorizedScheduleResources(
        manager,
        'ta-1',
        {
          timeSlotId: 'slot-manipulated',
          classroomId: 'room-1',
          startTime: '09:00:00',
          endTime: '09:45:00',
        }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rechaza un intervalo libre que cruza un hueco del scope', async () => {
    const manager = authorizationManager([
      {
        timeSlotId: 'slot-a',
        startTime: '09:00:00',
        endTime: '09:30:00',
        isActive: true,
      },
      {
        timeSlotId: 'slot-b',
        startTime: '09:45:00',
        endTime: '10:15:00',
        isActive: true,
      },
    ]);
    await expect(
      commandService(manager).assertAuthorizedScheduleResources(
        manager,
        'ta-1',
        {
          timeSlotId: null,
          classroomId: 'room-1',
          startTime: '09:00:00',
          endTime: '10:00:00',
        }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
