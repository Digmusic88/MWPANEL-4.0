import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AcademicCalendarEventType } from '../dto/academic-calendar.dto';
import { AcademicCalendarService } from './academic-calendar.service';

const ADMIN = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', role: 'admin' };
const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const ENTRY_ID = '22222222-2222-4222-8222-222222222222';

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: ENTRY_ID,
    academicYearId: YEAR_ID,
    date: '2026-10-12',
    type: AcademicCalendarEventType.HOLIDAY,
    name: 'Día no lectivo',
    description: null,
    affectsClasses: true,
    isActive: true,
    version: 1,
    ...overrides,
  };
}

function buildService(
  options: { current?: any; insert?: any; year?: any } = {}
) {
  const manager = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM academic_years')) {
        return [
          options.year || {
            id: YEAR_ID,
            startDate: '2026-09-01',
            endDate: '2027-06-30',
            isArchived: false,
          },
        ];
      }
      if (sql.includes('FROM academic_calendar WHERE id = $1 FOR UPDATE')) {
        return [options.current || entry()];
      }
      if (sql.includes('SELECT id FROM academic_calendar')) return [];
      if (sql.includes('INSERT INTO academic_calendar'))
        return [options.insert || entry()];
      if (sql.includes('UPDATE academic_calendar'))
        return [entry({ version: 2 })];
      if (sql.includes('SELECT DISTINCT recipient_id'))
        return [{ id: ADMIN.id }];
      return [];
    }),
  } as any;
  const dataSource = {
    manager,
    query: jest.fn().mockResolvedValue([]),
    transaction: jest.fn(async (work: any) => work(manager)),
  } as any;
  const commands = {
    beginIdempotent: jest.fn().mockResolvedValue({ id: 'idem' }),
    completeIdempotent: jest.fn().mockResolvedValue(undefined),
    lockResources: jest.fn().mockResolvedValue(undefined),
    newCorrelationId: jest
      .fn()
      .mockReturnValue('33333333-3333-4333-8333-333333333333'),
    appendAudit: jest.fn().mockResolvedValue('audit'),
    enqueue: jest.fn().mockResolvedValue('outbox'),
  } as any;
  return {
    service: new AcademicCalendarService(dataSource, commands),
    dataSource,
    manager,
    commands,
  };
}

describe('AcademicCalendarService', () => {
  it('impide a alumnado consultar la superficie administrativa del calendario', async () => {
    const { service, dataSource } = buildService();
    await expect(
      service.list({ id: 'student', role: 'student' }, YEAR_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('crea el evento dentro de una transacción con auditoría y outbox post-commit', async () => {
    const { service, dataSource, commands } = buildService();
    const result = await service.create(
      ADMIN,
      {
        academicYearId: YEAR_ID,
        date: '2026-10-12',
        type: AcademicCalendarEventType.HOLIDAY,
        name: 'Día no lectivo',
        affectsClasses: true,
        reason: 'Configuración oficial del calendario lectivo',
      },
      'calendar-create-idempotency'
    );
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(result.id).toBe(ENTRY_ID);
    expect(commands.appendAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        entityType: 'academic_calendar',
        action: 'calendar_entry_created',
      })
    );
    expect(commands.enqueue).toHaveBeenCalledTimes(1);
    expect(commands.completeIdempotent).toHaveBeenCalledTimes(1);
  });

  it('acepta el último día del curso cuando PostgreSQL devuelve DATE como Date', async () => {
    const { service, manager, commands } = buildService({
      year: {
        id: YEAR_ID,
        startDate: new Date('2026-06-30T22:00:00.000Z'),
        endDate: new Date('2027-06-29T22:00:00.000Z'),
        isArchived: false,
      },
      insert: entry({ date: new Date('2027-06-29T22:00:00.000Z') }),
    });

    await expect(
      service.create(
        ADMIN,
        {
          academicYearId: YEAR_ID,
          date: '2027-06-30',
          type: AcademicCalendarEventType.NO_CLASSES,
          name: 'Cierre lectivo',
          affectsClasses: true,
          reason: 'Configuración del último día del calendario lectivo',
        },
        'calendar-last-day-date-object'
      )
    ).resolves.toEqual(expect.objectContaining({ id: ENTRY_ID }));

    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('INSERT INTO academic_calendar')
      )
    ).toBe(true);
    expect(commands.appendAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ effectiveAt: '2027-06-30' })
    );
  });

  it('rechaza una edición obsoleta antes de actualizar', async () => {
    const { service, manager, commands } = buildService({
      current: entry({ version: 3 }),
    });
    await expect(
      service.update(
        ADMIN,
        ENTRY_ID,
        {
          expectedVersion: 2,
          name: 'Nombre actualizado',
          reason: 'Corrección administrativa del evento lectivo',
        },
        'calendar-update-idempotency'
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      manager.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('UPDATE academic_calendar')
      )
    ).toBe(false);
    expect(commands.appendAudit).not.toHaveBeenCalled();
  });

  it('archiva lógicamente y nunca emite DELETE físico', async () => {
    const { service, manager } = buildService();
    const result = await service.archive(
      ADMIN,
      ENTRY_ID,
      {
        expectedVersion: 1,
        reason: 'El evento dejó de formar parte del calendario oficial',
      },
      'calendar-archive-idempotency'
    );
    expect(result.version).toBe(2);
    const sql = manager.query.mock.calls
      .map(([value]: [string]) => value)
      .join('\n');
    expect(sql).toContain('"isActive" = false');
    expect(sql).not.toContain('DELETE FROM academic_calendar');
  });
});
