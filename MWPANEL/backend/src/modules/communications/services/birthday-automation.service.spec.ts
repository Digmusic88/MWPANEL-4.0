import { BirthdayAutomationService } from './birthday-automation.service';

describe('BirthdayAutomationService', () => {
  const emailService = {
    processBirthdayAutomations: jest.fn(),
  };
  const notificationService = {
    notifyBirthdayReminder: jest.fn(),
  };
  const queryBuilder = {
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
  };
  const userRepository = {
    createQueryBuilder: jest.fn(() => queryBuilder),
  };

  let service: BirthdayAutomationService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BirthdayAutomationService(
      emailService as any,
      notificationService as any,
      userRepository as any,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not create community reminders outside 09:00', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T08:59:00'));

    await (service as any).processBirthdayReminders();

    expect(userRepository.createQueryBuilder).not.toHaveBeenCalled();
    expect(notificationService.notifyBirthdayReminder).not.toHaveBeenCalled();
  });

  it('sends real reminders at 09:00 without exposing email addresses', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-29T09:00:00'));
    queryBuilder.getRawMany.mockResolvedValue([
      { id: 'student-1', firstName: 'Ana', lastName: 'Pérez' },
      { id: 'student-2', firstName: null, lastName: null },
    ]);

    await (service as any).processBirthdayReminders();

    expect(notificationService.notifyBirthdayReminder).toHaveBeenNthCalledWith(1, 'student-1', {
      fullName: 'Ana Pérez',
    });
    expect(notificationService.notifyBirthdayReminder).toHaveBeenNthCalledWith(2, 'student-2', {
      fullName: 'uno de nosotros',
    });
  });
});
