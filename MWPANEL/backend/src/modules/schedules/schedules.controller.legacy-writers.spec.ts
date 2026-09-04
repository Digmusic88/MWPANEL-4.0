import { GoneException } from '@nestjs/common';
import { SchedulesController } from './schedules.controller';
import { UserRole } from '../users/entities/user.entity';

describe('SchedulesController legacy session writers', () => {
  let schedulesService: Record<string, jest.Mock>;
  let controller: SchedulesController;

  beforeEach(() => {
    schedulesService = {
      createScheduleSession: jest.fn(),
      updateScheduleSession: jest.fn(),
      removeScheduleSession: jest.fn(),
      findAllScheduleSessions: jest
        .fn()
        .mockResolvedValue([{ id: 'session-read' }]),
    };
    controller = new SchedulesController(
      schedulesService as any,
      {} as any,
      {} as any,
      {} as any
    );
  });

  async function expectRetiredWriter(invoke: () => unknown): Promise<void> {
    let thrown: unknown;
    try {
      await Promise.resolve().then(invoke);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(GoneException);
    const exception = thrown as GoneException;
    expect(exception.getStatus()).toBe(410);
    expect(exception.getResponse()).toEqual(
      expect.objectContaining({
        statusCode: 410,
        code: 'LEGACY_SCHEDULE_WRITER_RETIRED',
        canonicalRoute: '/admin/academic-organization',
        canonicalApi: '/academic-organization/sessions',
        message: expect.any(String),
      })
    );
  }

  it.each([
    {
      name: 'POST sessions',
      invoke: () => controller.createScheduleSession({} as any),
    },
    {
      name: 'PATCH sessions/:id',
      invoke: () => controller.updateScheduleSession('session-1', {} as any),
    },
    {
      name: 'DELETE sessions/:id',
      invoke: () => controller.removeScheduleSession('session-1'),
    },
  ])(
    '$name devuelve 410 sin ejecutar la mutación legacy',
    async ({ invoke }) => {
      await expectRetiredWriter(invoke);

      expect(schedulesService.createScheduleSession).not.toHaveBeenCalled();
      expect(schedulesService.updateScheduleSession).not.toHaveBeenCalled();
      expect(schedulesService.removeScheduleSession).not.toHaveBeenCalled();
    }
  );

  it('mantiene compatible la lectura administrativa de sesiones', async () => {
    await expect(
      controller.findAllScheduleSessions({
        user: { role: UserRole.ADMIN, sub: 'admin-user' },
      })
    ).resolves.toEqual([{ id: 'session-read' }]);

    expect(schedulesService.findAllScheduleSessions).toHaveBeenCalledTimes(1);
  });
});
