import { ConflictException } from '@nestjs/common';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { AcademicYearClosureService } from './academic-year-closure.service';

describe('AcademicYearClosureService', () => {
  const makeService = (year: any, buildYear: jest.Mock) => {
    const manager = {
      query: jest.fn(),
      update: jest.fn(),
    };
    const repo = {
      findOne: jest.fn().mockResolvedValue(year),
      save: jest.fn(async value => value),
      manager: { transaction: jest.fn(async (callback: any) => callback(manager)) },
    };
    const current = { invalidate: jest.fn() };
    return {
      service: new AcademicYearClosureService(repo as any, { buildYear } as any, current as any),
      repo,
      manager,
      current,
    };
  };

  it('no archiva el curso si falla la construcción del expediente', async () => {
    const year = { id: '2025-26', isCurrent: false, isArchived: false, archivedAt: null, endDate: '2026-06-30' };
    const { service, repo, current } = makeService(
      year,
      jest.fn().mockRejectedValue(new Error('expediente incompleto')),
    );

    await expect(service.closeYear(year.id, 'admin-1', 'Cierre ordinario verificado')).rejects.toThrow('expediente incompleto');
    expect(repo.manager.transaction).not.toHaveBeenCalled();
    expect(year.isArchived).toBe(false);
    expect(current.invalidate).not.toHaveBeenCalled();
  });

  it('construye el expediente antes de archivar', async () => {
    const year = { id: '2025-26', isCurrent: false, isArchived: false, archivedAt: null, endDate: '2026-06-30' };
    const buildYear = jest.fn().mockResolvedValue({ students: 74, records: 74 });
    const { service, repo, manager, current } = makeService(year, buildYear);

    await expect(service.closeYear(year.id, 'admin-1', 'Cierre ordinario verificado')).resolves.toMatchObject({
      archived: true,
      expediente: { students: 74, records: 74 },
    });
    expect(buildYear).toHaveBeenCalledWith(year.id);
    expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('UPDATE academic_records'), [year.id, year.endDate]);
    expect(manager.update).toHaveBeenCalledWith(AcademicYear, { id: year.id }, expect.objectContaining({
      isArchived: true,
      closedByUserId: 'admin-1',
      closureReason: 'Cierre ordinario verificado',
    }));
    expect(current.invalidate).toHaveBeenCalled();
  });

  it('no archiva cuando algún expediente no ha podido reconstruirse', async () => {
    const year = { id: '2025-26', isCurrent: false, isArchived: false, archivedAt: null, endDate: '2026-06-30' };
    const { service, repo, current } = makeService(
      year,
      jest.fn().mockResolvedValue({ students: 35, records: 34 }),
    );

    await expect(service.closeYear(year.id, 'admin-1', 'Cierre ordinario verificado')).rejects.toThrow(
      'el expediente está incompleto (34 de 35 alumnos reconstruidos)',
    );
    expect(repo.manager.transaction).not.toHaveBeenCalled();
    expect(year.isArchived).toBe(false);
    expect(current.invalidate).not.toHaveBeenCalled();
  });

  it('impide cerrar el año que todavía está activo', async () => {
    const { service } = makeService(
      { id: '2025-26', isCurrent: true, isArchived: false },
      jest.fn(),
    );
    await expect(service.closeYear('2025-26', 'admin-1', 'Cierre ordinario verificado')).rejects.toBeInstanceOf(ConflictException);
  });
});
