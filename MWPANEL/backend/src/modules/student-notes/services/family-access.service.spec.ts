import { BadRequestException } from '@nestjs/common';
import { FamilyAccessService } from './family-access.service';

describe('FamilyAccessService identity resolution', () => {
  const createService = (options: {
    accessFindOne?: jest.Mock;
    noteFindOne?: jest.Mock;
    familyFind?: jest.Mock;
    query?: jest.Mock;
  } = {}) => new FamilyAccessService(
    { findOne: options.accessFindOne ?? jest.fn() } as any,
    {} as any,
    { findOne: options.noteFindOne ?? jest.fn() } as any,
    { findFamilyByUserId: options.familyFind ?? jest.fn() } as any,
    { query: options.query ?? jest.fn() } as any,
  );

  it('consulta el control con Student.id, no con el User.id autor de la nota', async () => {
    const accessFindOne = jest.fn().mockResolvedValue(null);
    const query = jest.fn()
      .mockResolvedValueOnce([{ id: 'student-1' }])
      .mockResolvedValueOnce([{ exists: 1 }]);
    const service = createService({
      accessFindOne,
      noteFindOne: jest.fn().mockResolvedValue({ id: 'note-1', authorId: 'user-1' }),
      familyFind: jest.fn().mockResolvedValue({ id: 'family-1' }),
      query,
    });

    await expect(service.validateNoteAccess('note-1', 'family-user-1')).resolves.toEqual({ allowed: true });
    expect(accessFindOne).toHaveBeenCalledWith(expect.objectContaining({
      where: { studentId: 'student-1', familyId: 'family-1' },
    }));
  });

  it('resuelve una única familia para el contacto autenticado', async () => {
    const service = createService({ query: jest.fn().mockResolvedValue([{ id: 'family-1' }]) });
    await expect(service.resolveFamilyIdForUser('user-1')).resolves.toBe('family-1');
  });

  it('rechaza resoluciones ambiguas en vez de elegir una familia arbitraria', async () => {
    const service = createService({
      query: jest.fn().mockResolvedValue([{ id: 'family-1' }, { id: 'family-2' }]),
    });
    await expect(service.resolveFamilyIdForStudent('student-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
