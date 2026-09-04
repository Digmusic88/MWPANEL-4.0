import { AttendanceService } from './attendance.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('AttendanceService — alumnos inactivos', () => {
  it('getAttendanceAlerts filtra por studentUser.isActive = true', async () => {
    const service = Object.create(AttendanceService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.attendanceRecordRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    // getAttendanceAlerts also looks up teachers with no recent activity after processing records
    service.userRepository = { find: jest.fn().mockResolvedValue([]) };

    await service.getAttendanceAlerts(30);

    expect(qb.andWhere).toHaveBeenCalledWith('studentUser.isActive = :isActive', { isActive: true });
  });
});
