import { ConflictException } from '@nestjs/common';
import { AcademicYearClosureService } from './academic-year-closure.service';

describe('AcademicYearClosureService', () => {
  const makeService = (year: any, buildYear: jest.Mock) => {
    const repo = {
      findOne: jest.fn().mockResolvedValue(year),
      save: jest.fn(async value => value),
    };
    const current = { invalidate: jest.fn() };
    return {
      service: new AcademicYearClosureService(repo as any, { buildYear } as any, current as any),
      repo,
      current,
    };
  };

  it('no archiva el curso si falla la construcción del expediente', async () => {
    const year = { id: '2025-26', isCurrent: false, isArchived: false, archivedAt: null };
    const { service, repo, current } = makeService(
      year,
      jest.fn().mockRejectedValue(new Error('expediente incompleto')),
    );

    await expect(service.closeYear(year.id)).rejects.toThrow('expediente incompleto');
    expect(repo.save).not.toHaveBeenCalled();
    expect(year.isArchived).toBe(false);
    expect(current.invalidate).not.toHaveBeenCalled();
  });

  it('construye el expediente antes de archivar', async () => {
    const year = { id: '2025-26', isCurrent: false, isArchived: false, archivedAt: null };
    const buildYear = jest.fn().mockResolvedValue({ students: 74, records: 300 });
    const { service, repo, current } = makeService(year, buildYear);

    await expect(service.closeYear(year.id)).resolves.toMatchObject({
      archived: true,
      expediente: { students: 74, records: 300 },
    });
    expect(buildYear).toHaveBeenCalledWith(year.id);
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ isArchived: true }));
    expect(current.invalidate).toHaveBeenCalled();
  });

  it('impide cerrar el año que todavía está activo', async () => {
    const { service } = makeService(
      { id: '2025-26', isCurrent: true, isArchived: false },
      jest.fn(),
    );
    await expect(service.closeYear('2025-26')).rejects.toBeInstanceOf(ConflictException);
  });
});
