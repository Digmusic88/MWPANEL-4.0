import { GoneException } from '@nestjs/common';
import { SchedulesService } from './schedules.service';

describe('SchedulesService retired session writers', () => {
  const repository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const service = new SchedulesService(
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['createScheduleSession', () => service.createScheduleSession({} as any)],
    ['updateScheduleSession', () => service.updateScheduleSession('session-1', {} as any)],
    ['removeScheduleSession', () => service.removeScheduleSession('session-1')],
  ])('retira %s antes de tocar repositorios', async (_name, invoke) => {
    let thrown: unknown;
    try {
      await invoke();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GoneException);
    expect((thrown as GoneException).getResponse()).toEqual(expect.objectContaining({
      statusCode: 410,
      code: 'LEGACY_SCHEDULE_WRITER_RETIRED',
      canonicalRoute: '/admin/academic-organization',
      canonicalApi: '/academic-organization/sessions',
    }));
    expect(repository.findOne).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
    expect(repository.remove).not.toHaveBeenCalled();
  });
});
