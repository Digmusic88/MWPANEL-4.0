import { ForbiddenException } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceStatus } from './entities/attendance-record.entity';
import { UserRole } from '../users/entities/user.entity';

describe('AttendanceController daily attendance authority', () => {
  let attendanceService: any;
  let teacherAccess: any;
  let controller: AttendanceController;

  const teacherRequest = {
    user: { role: UserRole.TEACHER, sub: 'teacher-user' },
  };

  beforeEach(() => {
    attendanceService = {
      createAttendanceRecord: jest.fn().mockResolvedValue({ id: 'record-1' }),
      updateAttendanceRecord: jest.fn().mockResolvedValue({ id: 'record-1' }),
      deleteAttendanceRecord: jest.fn().mockResolvedValue(undefined),
      getRecordStudentId: jest.fn().mockResolvedValue('student-1'),
      getRecordAccessContext: jest.fn().mockResolvedValue({
        studentId: 'student-1',
        date: new Date('2026-09-02T00:00:00.000Z'),
        academicYearId: 'year-current',
      }),
      getAttendanceByGroup: jest.fn().mockResolvedValue([]),
      bulkMarkPresent: jest.fn().mockResolvedValue({ created: 1 }),
      getRequestStudentId: jest.fn().mockResolvedValue('student-1'),
      getRequestAccessContext: jest.fn().mockResolvedValue({
        studentId: 'student-1',
        classGroupId: 'request-group',
        date: new Date('2026-09-02T00:00:00.000Z'),
      }),
      reviewAttendanceRequest: jest.fn().mockResolvedValue({ id: 'request-1' }),
    };
    teacherAccess = {
      canTeacherAccessStudent: jest.fn().mockResolvedValue(true),
      canTeacherAccessClassGroup: jest.fn().mockResolvedValue(true),
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-1']),
      canTeacherTutorClassGroup: jest.fn().mockResolvedValue(false),
      canTeacherManageStudentAttendanceInClassGroup: jest
        .fn()
        .mockResolvedValue(false),
      canTeacherReviewAttendanceRequest: jest.fn().mockResolvedValue(false),
    };
    controller = new AttendanceController(
      attendanceService,
      teacherAccess,
      {} as any
    );
  });

  it('permite consultar un grupo donde imparte aunque no sea su tutor', async () => {
    await expect(
      controller.getByGroup('teaching-group', '2026-09-02', teacherRequest)
    ).resolves.toEqual([]);

    expect(teacherAccess.canTeacherAccessClassGroup).toHaveBeenCalledWith(
      'teacher-user',
      'teaching-group'
    );
    expect(attendanceService.getAttendanceByGroup).toHaveBeenCalledWith(
      'teaching-group',
      '2026-09-02',
      ['student-1']
    );
  });

  it('rechaza crear asistencia desde un grupo donde solo imparte', async () => {
    await expect(
      controller.createRecord(teacherRequest, {
        classGroupId: 'teaching-group',
        studentId: 'student-1',
        date: '2026-09-02',
        status: AttendanceStatus.PRESENT,
      })
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(
      teacherAccess.canTeacherManageStudentAttendanceInClassGroup
    ).toHaveBeenCalledWith(
      'teacher-user',
      'teaching-group',
      'student-1',
      '2026-09-02'
    );
    expect(attendanceService.createAttendanceRecord).not.toHaveBeenCalled();
  });

  it('permite al profesor de primera sesión escribir para un alumno del grupo', async () => {
    teacherAccess.canTeacherManageStudentAttendanceInClassGroup.mockResolvedValue(
      true
    );

    await controller.createRecord(teacherRequest, {
      classGroupId: 'tutored-group',
      studentId: 'student-1',
      date: '2026-09-02',
      status: AttendanceStatus.ABSENT,
    });

    expect(attendanceService.createAttendanceRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        classGroupId: 'tutored-group',
        studentId: 'student-1',
      }),
      'teacher-user'
    );
  });

  it('permite resolver una solicitud al tutor aunque no pase lista ese día', async () => {
    teacherAccess.canTeacherReviewAttendanceRequest.mockResolvedValue(true);

    await controller.reviewRequest(
      'request-1',
      teacherRequest,
      { status: 'approved' as any },
      'same-course-foreign-group'
    );

    expect(
      teacherAccess.canTeacherReviewAttendanceRequest
    ).toHaveBeenCalledWith(
      'teacher-user',
      'request-group',
      'student-1',
      new Date('2026-09-02T00:00:00.000Z')
    );
    expect(attendanceService.reviewAttendanceRequest).toHaveBeenCalled();
  });

  it('rechaza edición, borrado, alta masiva y revisión sin tutoría', async () => {
    await expect(
      controller.updateRecord(
        'record-1',
        teacherRequest,
        { status: AttendanceStatus.LATE },
        'teaching-group'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.deleteRecord('record-1', teacherRequest, 'teaching-group')
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.bulkMarkPresent(teacherRequest, {
        classGroupId: 'teaching-group',
        date: '2026-09-02',
        excludeStudentIds: [],
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.reviewRequest(
        'request-1',
        teacherRequest,
        { status: 'approved' as any },
        'teaching-group'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(attendanceService.updateAttendanceRecord).not.toHaveBeenCalled();
    expect(attendanceService.deleteAttendanceRecord).not.toHaveBeenCalled();
    expect(attendanceService.bulkMarkPresent).not.toHaveBeenCalled();
    expect(attendanceService.reviewAttendanceRequest).not.toHaveBeenCalled();
  });

  it('mantiene la intervención global de administración', async () => {
    const adminRequest = {
      user: { role: UserRole.ADMIN, sub: 'admin-user' },
    };
    await controller.createRecord(adminRequest, {
      studentId: 'student-1',
      date: '2026-09-02',
      status: AttendanceStatus.PRESENT,
    });

    expect(attendanceService.createAttendanceRecord).toHaveBeenCalled();
    expect(
      teacherAccess.canTeacherManageStudentAttendanceInClassGroup
    ).not.toHaveBeenCalled();
  });

  it('reserva la creación de solicitudes a familia y administración', () => {
    expect(
      Reflect.getMetadata('roles', AttendanceController.prototype.createRequest)
    ).toEqual([UserRole.ADMIN, UserRole.FAMILY]);
  });
});
