import 'reflect-metadata';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AcademicCalendarController } from './academic-calendar.controller';
import { AcademicCalendarEventType } from './dto/academic-calendar.dto';

describe('AcademicCalendarController', () => {
  const service = {
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    archive: jest.fn(),
  } as any;
  const controller = new AcademicCalendarController(service);

  beforeEach(() => jest.clearAllMocks());

  it('permite lectura solo a administración y profesorado', () => {
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      AcademicCalendarController.prototype.list
    );
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TEACHER]);
    expect(roles).not.toContain(UserRole.STUDENT);
    expect(roles).not.toContain(UserRole.FAMILY);
  });

  it('reserva todas las mutaciones a administración', () => {
    for (const method of ['create', 'update', 'archive'] as const) {
      expect(
        Reflect.getMetadata(
          ROLES_KEY,
          AcademicCalendarController.prototype[method]
        )
      ).toEqual([UserRole.ADMIN]);
    }
  });

  it('propaga actor e idempotencia a la creación', async () => {
    const dto = {
      academicYearId: '11111111-1111-4111-8111-111111111111',
      date: '2026-10-12',
      type: AcademicCalendarEventType.HOLIDAY,
      name: 'Festivo',
      affectsClasses: true,
      reason: 'Alta en el calendario oficial lectivo',
    };
    service.create.mockResolvedValue({ id: 'entry' });
    await expect(
      controller.create(
        { user: { id: 'admin-user', role: UserRole.ADMIN } },
        dto,
        'calendar-idempotency'
      )
    ).resolves.toEqual({ id: 'entry' });
    expect(service.create).toHaveBeenCalledWith(
      { id: 'admin-user', role: UserRole.ADMIN },
      dto,
      'calendar-idempotency'
    );
  });
});
