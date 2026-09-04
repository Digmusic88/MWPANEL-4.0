import { CentralizedGradesService } from './centralized-grades.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['innerJoin', 'leftJoinAndSelect', 'where', 'andWhere', 'orderBy'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('CentralizedGradesService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });

  it('getStudentsForSubjectAssignment excluye alumnos inactivos del grupo legacy/explícitos', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    service.subjectAssignmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: null,
        classGroups: [],
        students: [active('a1'), inactive('a2')],
      }),
    };
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder([])) };
    service.logger = { log: jest.fn() };

    const students = await service.getStudentsForSubjectAssignment('sa-1');

    expect(students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getStudentsForSubjectAssignment aplica el filtro isActive en la query de grupos', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    const qb = mockQueryBuilder([active('g1')]);
    service.subjectAssignmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: { id: 'cg-1' },
        classGroups: [],
        students: [],
      }),
    };
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    service.logger = { log: jest.fn() };

    await service.getStudentsForSubjectAssignment('sa-1');

    expect(qb.andWhere).toHaveBeenCalledWith('user.isActive = true');
  });

  it('getClassCentralizedGrades filtra por user.isActive = true', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.centralizedGradeRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    service.logger = { log: jest.fn() };

    await service.getClassCentralizedGrades('sa-1');

    expect(qb.andWhere).toHaveBeenCalledWith('user.isActive = true');
  });
});
