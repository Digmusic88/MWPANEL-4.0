import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SubjectTasksService } from './subject-tasks.service';

function makeService(overrides: any = {}) {
  const repo: any = { find: jest.fn().mockResolvedValue([]), ...overrides.repo };
  const assignmentRepo: any = {
    findOne: jest.fn().mockResolvedValue({ id: 'sa-1', subject: { name: 'Lengua' } }),
    ...overrides.assignmentRepo,
  };
  const dataSource: any = { query: jest.fn().mockResolvedValue([]), ...overrides.dataSource };
  const familyAccessService: any = {
    canFamilyAccessStudent: jest.fn().mockResolvedValue(true),
    ...overrides.familyAccessService,
  };
  const svc = new SubjectTasksService(
    repo, assignmentRepo, {} as any, {} as any, {} as any, {} as any, dataSource, familyAccessService,
  );
  return { svc, repo, assignmentRepo, dataSource, familyAccessService };
}

describe('SubjectTasksService — endpoints de familia', () => {
  it('getFamilySubjects lanza 403 si la familia no tiene acceso al alumno', async () => {
    const { svc, familyAccessService } = makeService({
      familyAccessService: { canFamilyAccessStudent: jest.fn().mockResolvedValue(false) },
    });
    await expect(svc.getFamilySubjects('stu-1', 'user-1')).rejects.toThrow(ForbiddenException);
    expect(familyAccessService.canFamilyAccessStudent).toHaveBeenCalledWith('user-1', 'stu-1');
  });

  it('getFamilySubjects devuelve las asignaturas reales del alumno con nombre de profesor', async () => {
    const { svc, dataSource } = makeService({
      dataSource: { query: jest.fn().mockResolvedValue([
        { id: 'sa-1', subject_name: 'Lengua', firstName: 'Marta', lastName: 'Ruiz' },
        { id: 'sa-2', subject_name: 'Matemáticas', firstName: null, lastName: null },
      ]) },
    });
    const result = await svc.getFamilySubjects('stu-1', 'user-1');
    expect(result).toEqual([
      { id: 'sa-1', name: 'Lengua', teacherName: 'Marta Ruiz' },
      { id: 'sa-2', name: 'Matemáticas', teacherName: 'Profesor' },
    ]);
  });

  it('getFamilyHistory lanza 403 si la familia no tiene acceso al alumno', async () => {
    const { svc } = makeService({
      familyAccessService: { canFamilyAccessStudent: jest.fn().mockResolvedValue(false) },
    });
    await expect(svc.getFamilyHistory('stu-1', 'sa-1', 'user-1', '2026-07-01', '2026-07-07')).rejects.toThrow(ForbiddenException);
  });

  it('getFamilyHistory lanza 404 si la asignatura no existe', async () => {
    const { svc, assignmentRepo } = makeService();
    assignmentRepo.findOne.mockResolvedValue(null);
    await expect(svc.getFamilyHistory('stu-1', 'sa-1', 'user-1', '2026-07-01', '2026-07-07')).rejects.toThrow(NotFoundException);
  });

  it('getFamilyHistory devuelve el historial ordenado por fecha', async () => {
    const { svc, repo } = makeService({
      repo: { find: jest.fn().mockResolvedValue([
        { date: '2026-07-01', level: 'verde', notes: null },
        { date: '2026-07-03', level: 'roja', notes: 'sin material' },
      ]) },
    });
    const result = await svc.getFamilyHistory('stu-1', 'sa-1', 'user-1', '2026-07-01', '2026-07-07');
    expect(result).toEqual({
      subjectName: 'Lengua',
      records: [
        { date: '2026-07-01', level: 'verde', notes: null },
        { date: '2026-07-03', level: 'roja', notes: 'sin material' },
      ],
    });
  });
});
