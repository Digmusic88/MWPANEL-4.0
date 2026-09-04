import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { AcademicYearsController } from '../academic-years.controller';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { AcademicYearClosureService } from '../services/academic-year-closure.service';
import { YearStructureRolloverService } from '../services/year-structure-rollover.service';
import { CurrentAcademicYearService } from '../current-academic-year.service';

describe('AcademicYearsController (lifecycle)', () => {
  const build = async (repo: any, readiness = { ready: true, classGroups: 1, subjectAssignments: 1, evaluationPeriods: 1 }) => {
    const mod = await Test.createTestingModule({
      controllers: [AcademicYearsController],
      providers: [
        { provide: getRepositoryToken(AcademicYear), useValue: repo },
        { provide: AcademicYearClosureService, useValue: { closeYear: jest.fn() } },
        { provide: YearStructureRolloverService, useValue: { cloneStructure: jest.fn(), getReadiness: jest.fn().mockResolvedValue(readiness) } },
        { provide: CurrentAcademicYearService, useValue: { invalidate: jest.fn() } },
      ],
    }).compile();
    return mod.get(AcademicYearsController);
  };

  it('findCurrent devuelve el año con isCurrent=true (no por fecha)', async () => {
    const repo: any = { findOne: jest.fn().mockResolvedValue({ id: 'y1', isCurrent: true }) };
    const c = await build(repo);
    const r = await c.findCurrent();
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { isCurrent: true, isArchived: false },
    });
    expect(r.id).toBe('y1');
  });

  it('findCurrent devuelve null si no hay año actual', async () => {
    const repo: any = { findOne: jest.fn().mockResolvedValue(null) };
    const c = await build(repo);
    expect(await c.findCurrent()).toBeNull();
  });

  it('activate usa una transacción: desactiva el resto y activa el elegido', async () => {
    const execute = jest.fn().mockResolvedValue({ affected: 1 });
    const where = jest.fn().mockReturnValue({ execute });
    const set = jest.fn().mockReturnValue({ where });
    const update = jest.fn().mockReturnValue({ set });
    const createQueryBuilder = jest.fn().mockReturnValue({ update });
    const mgr = {
      createQueryBuilder,
      update: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'y2', isCurrent: true }),
    };
    const repo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'y2' }),
      manager: { transaction: jest.fn(async (cb: any) => cb(mgr)) },
    };
    const c = await build(repo);
    const r = await c.activate('y2');
    expect(repo.manager.transaction).toHaveBeenCalled();
    expect(createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(AcademicYear);
    expect(set).toHaveBeenCalledWith({ isCurrent: false });
    expect(where).toHaveBeenCalledWith('"isCurrent" = :isCurrent', { isCurrent: true });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(mgr.update).toHaveBeenCalledWith(
      AcademicYear,
      { id: 'y2' },
      { isCurrent: true, isArchived: false, archivedAt: null },
    );
    expect(mgr.findOne).toHaveBeenCalledWith(AcademicYear, { where: { id: 'y2' } });
    expect(execute.mock.invocationCallOrder[0]).toBeLessThan(
      mgr.update.mock.invocationCallOrder[0],
    );
    expect(r.id).toBe('y2');
  });

  it('impide cambiar de año actual si el destino no tiene estructura completa', async () => {
    const repo: any = {
      findOne: jest.fn()
        .mockResolvedValueOnce({ id: 'target' })
        .mockResolvedValueOnce({ id: 'current', isCurrent: true }),
      manager: { transaction: jest.fn() },
    };
    const c = await build(repo, {
      ready: false,
      classGroups: 0,
      subjectAssignments: 0,
      evaluationPeriods: 1,
    });

    await expect(c.activate('target')).rejects.toBeInstanceOf(ConflictException);
    expect(repo.manager.transaction).not.toHaveBeenCalled();
  });

  it('archive marca isArchived/archivedAt; lanza Conflict si es el año actual', async () => {
    const active = { id: 'y1', isCurrent: true, isArchived: false };
    const repo1: any = { findOne: jest.fn().mockResolvedValue(active) };
    const c1 = await build(repo1);
    await expect(c1.archive('y1')).rejects.toBeInstanceOf(ConflictException);

    const past = { id: 'y0', isCurrent: false, isArchived: false };
    const repo2: any = { findOne: jest.fn().mockResolvedValue(past), save: jest.fn(async (x) => x) };
    const c2 = await build(repo2);
    const r = await c2.archive('y0');
    expect(r.isArchived).toBe(true);
    expect(r.archivedAt).toBeInstanceOf(Date);
  });

  it('unarchive limpia los flags', async () => {
    const arch = { id: 'y0', isArchived: true, archivedAt: new Date() };
    const repo: any = { findOne: jest.fn().mockResolvedValue(arch), save: jest.fn(async (x) => x) };
    const c = await build(repo);
    const r = await c.unarchive('y0');
    expect(r.isArchived).toBe(false);
    expect(r.archivedAt).toBeNull();
  });

  it('remove con violación FK (23503) → ConflictException', async () => {
    const y = { id: 'y1' };
    const err: any = new Error('fk'); err.code = '23503';
    const repo: any = { findOne: jest.fn().mockResolvedValue(y), remove: jest.fn().mockRejectedValue(err) };
    const c = await build(repo);
    await expect(c.remove('y1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('detecta un año homónimo de Secretaría pendiente de enlazar', async () => {
    const secretariaYear = {
      id: 'sec-y2',
      label: '2026-2027',
      start_date: '2026-07-01',
      end_date: '2027-06-30',
      is_active: true,
      is_enrollment_open: true,
      mwpanel_academic_year_id: null,
    };
    const repo: any = {
      findOne: jest.fn().mockResolvedValue({
        id: 'mw-y2',
        name: '2026-2027',
        startDate: '2026-07-01',
        endDate: '2027-06-30',
      }),
      manager: {
        query: jest.fn().mockResolvedValue([
          { ...secretariaYear, exact_match: true, linked_to_requested: false },
        ]),
      },
    };
    const c = await build(repo);

    await expect(c.secretariaStatus('mw-y2')).resolves.toEqual({
      available: true,
      linked: false,
      matchedByName: true,
      ambiguous: false,
      conflict: false,
      secretariaYear,
    });
    expect(repo.manager.query).toHaveBeenCalledWith(
      expect.stringContaining('start_date = $3::date'),
      ['mw-y2', '2026-2027', '2026-07-01', '2027-06-30'],
    );
  });

  it('no considera equivalente un año homónimo con fechas distintas', async () => {
    const repo: any = {
      findOne: jest.fn().mockResolvedValue({
        id: 'mw-y2',
        name: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
      }),
      manager: { query: jest.fn().mockResolvedValue([]) },
    };
    const c = await build(repo);

    await expect(c.secretariaStatus('mw-y2')).resolves.toMatchObject({
      available: true,
      linked: false,
      matchedByName: false,
      ambiguous: false,
      conflict: false,
      secretariaYear: null,
    });
  });

  it('no bloquea el panel cuando Secretaría no está disponible', async () => {
    const repo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'mw-y2', name: '2026-2027' }),
      manager: { query: jest.fn().mockRejectedValue(new Error('schema unavailable')) },
    };
    const c = await build(repo);

    await expect(c.secretariaStatus('mw-y2')).resolves.toMatchObject({
      available: false,
      linked: false,
      secretariaYear: null,
    });
  });
});
