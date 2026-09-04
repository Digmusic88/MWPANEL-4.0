import { ClassGroupsService } from './class-groups.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere', 'orderBy', 'addOrderBy'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('ClassGroupsService — alumnos inactivos', () => {
  it('getAvailableStudents filtra por user.isActive = true', async () => {
    const service = Object.create(ClassGroupsService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await service.getAvailableStudents();

    expect(qb.where).toHaveBeenCalledWith('user.isActive = :isActive', { isActive: true });
  });

  it('getAvailableCourses cita el alias mixto de PostgreSQL en el orden por etapa', async () => {
    const service = Object.create(ClassGroupsService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.courseRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await service.getAvailableCourses();

    expect(qb.orderBy).toHaveBeenCalledWith(
      expect.stringContaining('"educationalLevel"."code"'),
      'ASC',
    );
  });
});
