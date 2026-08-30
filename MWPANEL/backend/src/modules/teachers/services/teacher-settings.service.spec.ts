import { TeacherSettingsService } from './teacher-settings.service';

describe('TeacherSettingsService', () => {
  const makeService = (existingRow: any = null) => {
    const repo = {
      findOne: jest.fn().mockResolvedValue(existingRow),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn((row: any) => Promise.resolve(row)),
    };
    return { repo, service: new TeacherSettingsService(repo as any) };
  };

  it('devuelve los valores por defecto cuando no hay fila guardada', async () => {
    const { service } = makeService(null);
    const settings = await service.getSettings('teacher-1');

    expect(settings.notifications.emailNotifications).toBe(true);
    expect(settings.calendar.defaultView).toBe('week');
    expect(settings.officeHours.enabled).toBe(false);
    expect(settings.evaluation.defaultMaxPoints).toBe(10);
  });

  it('fusiona los valores guardados sobre los valores por defecto', async () => {
    const { service } = makeService({
      teacherId: 'teacher-1',
      settings: { notifications: { emailNotifications: false } },
    });
    const settings = await service.getSettings('teacher-1');

    // Overridden field respected...
    expect(settings.notifications.emailNotifications).toBe(false);
    // ...but sibling fields not touched by the partial save keep their default.
    expect(settings.notifications.smsNotifications).toBe(false);
    expect(settings.notifications.taskSubmissions).toBe(true);
    // Slices never saved at all still come back with full defaults.
    expect(settings.calendar.defaultView).toBe('week');
  });

  it('crea una fila nueva con upsert cuando el profesor no tiene settings aun', async () => {
    const { repo, service } = makeService(null);

    await service.updateSettings('teacher-1', { notifications: { smsNotifications: true } as any });

    expect(repo.create).toHaveBeenCalledWith({
      teacherId: 'teacher-1',
      settings: { notifications: { smsNotifications: true } },
    });
    expect(repo.save).toHaveBeenCalled();
  });

  it('un PATCH parcial de una pestana no borra los datos guardados de otra pestana', async () => {
    const existingRow = {
      teacherId: 'teacher-1',
      settings: {
        notifications: { emailNotifications: false, smsNotifications: true },
        calendar: { defaultView: 'day' },
      },
    };
    const { repo, service } = makeService(existingRow);

    const result = await service.updateSettings('teacher-1', {
      evaluation: { defaultMaxPoints: 20 } as any,
    });

    // The saved row keeps notifications/calendar untouched and adds evaluation.
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({
          notifications: { emailNotifications: false, smsNotifications: true },
          calendar: { defaultView: 'day' },
          evaluation: { defaultMaxPoints: 20 },
        }),
      }),
    );

    // The returned (merged-with-defaults) view still has everything.
    expect(result.notifications.emailNotifications).toBe(false);
    expect(result.notifications.smsNotifications).toBe(true);
    expect(result.calendar.defaultView).toBe('day');
    expect(result.evaluation.defaultMaxPoints).toBe(20);
    expect(result.evaluation.allowLateSubmissions).toBe(true);
  });

  it('un PATCH parcial dentro de la misma pestana solo actualiza los campos enviados', async () => {
    const existingRow = {
      teacherId: 'teacher-1',
      settings: {
        notifications: {
          emailNotifications: false,
          smsNotifications: true,
          parentMessages: false,
        },
      },
    };
    const { repo, service } = makeService(existingRow);

    await service.updateSettings('teacher-1', {
      notifications: { smsNotifications: false } as any,
    });

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({
          notifications: {
            emailNotifications: false,
            smsNotifications: false,
            parentMessages: false,
          },
        }),
      }),
    );
  });
});
