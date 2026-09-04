import { ConflictException } from '@nestjs/common';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Notification } from '../communications/entities/notification.entity';
import { AttendanceService } from './attendance.service';
import {
  AttendanceRequest,
  AttendanceRequestStatus,
  AttendanceRequestType,
} from './entities/attendance-request.entity';

describe('AttendanceService shared request resolution', () => {
  const makeHarness = () => {
    const request = {
      id: 'request-1',
      studentId: 'student-1',
      date: new Date('2026-09-03T00:00:00.000Z'),
      type: AttendanceRequestType.ABSENCE,
      reason: 'Consulta médica programada',
      status: AttendanceRequestStatus.PENDING,
      requestedById: 'family-user',
      requestedBy: { id: 'family-user', email: 'family@example.test' },
    } as AttendanceRequest;

    const requestRepository = {
      findOne: jest.fn().mockImplementation(async () => request),
      save: jest.fn().mockImplementation(async value => value),
    };
    const academicYearRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'year-1',
        isCurrent: true,
        isArchived: false,
      } as AcademicYear),
    };
    const notificationSelect = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([
          { userId: 'tutor-user' },
          { userId: 'first-user' },
        ]),
    };
    const notificationUpdate = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 2 }),
    };
    const notificationRepository = {
      createQueryBuilder: jest
        .fn()
        .mockImplementation((alias?: string) =>
          alias ? notificationSelect : notificationUpdate
        ),
    };
    const manager = {
      getRepository: jest.fn().mockImplementation(entity => {
        if (entity === AttendanceRequest) return requestRepository;
        if (entity === AcademicYear) return academicYearRepository;
        if (entity === Notification) return notificationRepository;
        throw new Error(`Repositorio inesperado: ${entity?.name}`);
      }),
    };
    const rootRequestRepository = {
      manager: {
        transaction: jest
          .fn()
          .mockImplementation(async callback => callback(manager)),
      },
    };
    const unreadCounterService = {
      recalculate: jest
        .fn()
        .mockResolvedValue({ messages: 0, notifications: 0 }),
    };
    const notificationsGateway = {
      sendBadgeUpdate: jest.fn(),
      sendAcademicUpdate: jest.fn(),
    };

    const service = Object.create(AttendanceService.prototype) as any;
    service.attendanceRequestRepository = rootRequestRepository;
    service.unreadCounterService = unreadCounterService;
    service.notificationsGateway = notificationsGateway;
    service.sendAttendanceReviewNotification = jest.fn();
    service.notifyFamilyRequestReviewed = jest.fn();
    service.logger = { warn: jest.fn() };

    return {
      service: service as AttendanceService,
      request,
      requestRepository,
      notificationSelect,
      notificationUpdate,
      unreadCounterService,
      notificationsGateway,
    };
  };

  it('bloquea la solicitud, la resuelve una sola vez y retira ambos avisos', async () => {
    const harness = makeHarness();

    await harness.service.reviewAttendanceRequest(
      'request-1',
      { status: AttendanceRequestStatus.REJECTED, reviewNote: 'Revisado' },
      'tutor-user'
    );

    expect(harness.requestRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } })
    );
    expect(harness.notificationUpdate.execute).toHaveBeenCalledTimes(1);
    expect(harness.unreadCounterService.recalculate).toHaveBeenCalledTimes(2);
    expect(harness.notificationsGateway.sendBadgeUpdate).toHaveBeenCalledTimes(
      2
    );
    expect(
      harness.notificationsGateway.sendAcademicUpdate
    ).toHaveBeenCalledWith(
      ['tutor-user', 'first-user'],
      expect.objectContaining({
        entityType: 'attendance_request',
        entityId: 'request-1',
        action: 'resolved',
      })
    );

    await expect(
      harness.service.reviewAttendanceRequest(
        'request-1',
        { status: AttendanceRequestStatus.APPROVED },
        'first-user'
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(harness.requestRepository.save).toHaveBeenCalledTimes(1);
    expect(harness.notificationUpdate.execute).toHaveBeenCalledTimes(1);
  });
});
