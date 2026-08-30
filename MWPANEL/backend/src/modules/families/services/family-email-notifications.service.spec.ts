import { FamilyEmailNotificationsService } from './family-email-notifications.service';
import { AlertPriority, AlertType } from '../entities/family-alert.entity';

describe('FamilyEmailNotificationsService quiet hours', () => {
  afterEach(() => jest.useRealTimers());

  it('programa una alerta crítica para cada contacto en vez de descartarla', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T23:00:00+02:00'));
    const service = Object.create(FamilyEmailNotificationsService.prototype) as any;
    service.logger = { log: jest.fn(), warn: jest.fn(), debug: jest.fn(), error: jest.fn() };
    service.alertsRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'alert-1',
        familyId: 'family-1',
        studentId: 'student-1',
        alertType: AlertType.UNJUSTIFIED_ABSENCE,
        priority: AlertPriority.CRITICAL,
        title: 'Ausencia',
        description: 'Ausencia sin justificar',
        createdAt: new Date(),
        family: { primaryContact: { email: 'uno@example.com' }, secondaryContact: { email: 'dos@example.com' } },
        student: { user: { profile: { firstName: 'Ana', lastName: 'Prueba' } } },
      }),
    };
    service.getNotificationPreferences = jest.fn().mockResolvedValue({
      immediateAlerts: true,
      maxEmailsPerDay: 5,
      quietHours: { start: '22:00', end: '08:00' },
      respectQuietHours: true,
      language: 'es',
    });
    service.canSendEmail = jest.fn().mockResolvedValue(true);
    service.getRecipientEmails = jest.fn().mockResolvedValue(['uno@example.com', 'dos@example.com']);
    service.scheduleImmediateAlert = jest.fn().mockResolvedValue(undefined);

    await service.sendImmediateAlert('alert-1');

    expect(service.scheduleImmediateAlert).toHaveBeenCalledTimes(2);
    expect(service.scheduleImmediateAlert.mock.calls[0][2]).toEqual(new Date('2026-07-30T08:00:00+02:00'));
  });
});
