import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { AttendanceStatus } from './entities/attendance-record.entity';
import { UserRole } from '../users/entities/user.entity';

const CURRENT_YEAR = {
  id: 'year-current',
  name: '2026-2027',
  startDate: new Date('2026-07-01T00:00:00.000Z'),
  endDate: new Date('2027-06-30T00:00:00.000Z'),
  isCurrent: true,
  isArchived: false,
};

const activeStudent = {
  id: 'student-1',
  user: {
    isActive: true,
    profile: { firstName: 'Ada', lastName: 'Lovelace' },
  },
};

function harness() {
  const attendanceRecordRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((value: any) => value),
    save: jest.fn(async (value: any) => ({ id: 'record-1', ...value })),
  };
  const attendanceRequestRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((value: any) => value),
    save: jest.fn(async (value: any) => ({ id: 'request-1', ...value })),
  };
  const classGroupRepository = {
    query: jest.fn().mockResolvedValue([{ id: 'group-4' }]),
    findOne: jest.fn().mockResolvedValue({
      id: 'group-4',
      academicYear: CURRENT_YEAR,
      students: [activeStudent],
    }),
  };
  const academicYearRepository = {
    findOne: jest.fn().mockResolvedValue(CURRENT_YEAR),
  };
  const service = Object.create(AttendanceService.prototype) as any;
  Object.assign(service, {
    attendanceRecordRepository,
    attendanceRequestRepository,
    classGroupRepository,
    academicYearRepository,
    studentRepository: { findOne: jest.fn().mockResolvedValue(activeStudent) },
    userRepository: { findOne: jest.fn() },
    familyRepository: { findOne: jest.fn() },
    familyStudentRepository: { findOne: jest.fn() },
    triggerFamilyNotifications: jest.fn(),
  });
  return {
    service: service as AttendanceService,
    attendanceRecordRepository,
    attendanceRequestRepository,
    classGroupRepository,
    academicYearRepository,
  };
}

describe('AttendanceService operational academic scope', () => {
  it('rechaza leer una fecha fuera del curso del grupo antes de consultar registros', async () => {
    const { service, attendanceRecordRepository } = harness();

    await expect(
      service.getAttendanceByGroup('group-4', '2025-09-02')
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(attendanceRecordRepository.find).not.toHaveBeenCalled();
  });

  it('ata la lectura grupal al academicYearId del grupo', async () => {
    const { service, attendanceRecordRepository } = harness();

    await service.getAttendanceByGroup('group-4', '2026-09-02');

    expect(attendanceRecordRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ academicYearId: 'year-current' }),
      })
    );
  });

  it('no devuelve al docente alumnado del grupo que queda fuera de su bolsa autorizada', async () => {
    const { service, classGroupRepository, attendanceRecordRepository } =
      harness();
    classGroupRepository.findOne.mockResolvedValue({
      id: 'group-4',
      academicYear: CURRENT_YEAR,
      students: [
        activeStudent,
        {
          id: 'student-out-of-scope',
          user: { isActive: true, profile: {} },
        },
      ],
    });

    await service.getAttendanceByGroup('group-4', '2026-09-02', ['student-1']);

    const studentFilter =
      attendanceRecordRepository.find.mock.calls[0][0].where.studentId;
    expect(studentFilter._type).toBe('in');
    expect(studentFilter._value).toEqual(['student-1']);
  });

  it('estampa el año del grupo tanto en el alta individual como en la masiva', async () => {
    const { service, attendanceRecordRepository } = harness();

    await service.createAttendanceRecord(
      {
        classGroupId: 'group-4',
        studentId: 'student-1',
        date: '2026-09-02',
        status: AttendanceStatus.PRESENT,
      },
      'admin-user'
    );
    await service.bulkMarkPresent(
      {
        classGroupId: 'group-4',
        date: '2026-09-03',
        excludeStudentIds: [],
      },
      'admin-user'
    );

    expect(attendanceRecordRepository.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ academicYearId: 'year-current' })
    );
    expect(attendanceRecordRepository.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ academicYearId: 'year-current' })
    );
  });

  it('no deja que un profesor cree solicitudes por una ruta directa del servicio', async () => {
    const { service } = harness();
    (service as any).userRepository.findOne.mockResolvedValue({
      id: 'teacher-user',
      role: UserRole.TEACHER,
    });

    await expect(
      service.createAttendanceRequest(
        {
          studentId: 'student-1',
          type: 'absence' as any,
          date: '2026-09-02',
          reason: 'Justificación manipulada desde docencia',
        },
        'teacher-user'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('limita solicitudes pendientes al intervalo del curso del grupo', async () => {
    const { service, attendanceRequestRepository } = harness();

    await service.getPendingRequestsByGroup('group-4');

    const where = attendanceRequestRepository.find.mock.calls[0][0].where;
    expect(where.classGroupId).toBe('group-4');
    expect(where.date._type).toBe('between');
    expect(where.date._value[0]).toEqual(CURRENT_YEAR.startDate);
    expect(where.date._value[1]).toEqual(CURRENT_YEAR.endDate);
  });

  it('rechaza un grupo distinto aunque comparta curso con el grupo real del alumno', async () => {
    const { service } = harness();
    (service as any).userRepository.findOne.mockResolvedValue({
      id: 'admin-user',
      role: UserRole.ADMIN,
    });

    await expect(
      service.createAttendanceRequest(
        {
          studentId: 'student-1',
          classGroupId: 'group-same-course-but-different',
          type: 'absence' as any,
          date: '2026-09-03',
          reason: 'Consulta médica durante el horario escolar',
        },
        'admin-user'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
