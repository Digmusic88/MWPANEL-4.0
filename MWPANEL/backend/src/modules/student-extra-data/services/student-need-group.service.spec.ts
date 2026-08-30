import { StudentNeedGroupService } from './student-need-group.service';

describe('StudentNeedGroupService', () => {
  it('listGroupsForStudent devuelve solo grupos activos a los que pertenece', async () => {
    const memberRepo: any = {
      find: jest.fn().mockResolvedValue([
        { needGroup: { id: 'g1', name: 'TDAH', isActive: true } },
        { needGroup: { id: 'g2', name: 'Antiguo', isActive: false } },
      ]),
    };
    const svc = new StudentNeedGroupService({} as any, memberRepo, {} as any);
    const result = await svc.listGroupsForStudent('s1');
    expect(result).toEqual([{ id: 'g1', name: 'TDAH' }]);
  });

  it('addMembers ignora duplicados ya existentes (constraint UQ) sin lanzar', async () => {
    const memberRepo: any = {
      findOne: jest.fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing' }),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'new', ...x })),
    };
    const svc = new StudentNeedGroupService({} as any, memberRepo, {} as any);
    await svc.addMembers('g1', ['s1', 's2'], 'admin1');
    expect(memberRepo.save).toHaveBeenCalledTimes(1);
  });

  it('removeMember borra la fila puente por grupo+alumno', async () => {
    const memberRepo: any = { delete: jest.fn() };
    const svc = new StudentNeedGroupService({} as any, memberRepo, {} as any);
    await svc.removeMember('g1', 's1');
    expect(memberRepo.delete).toHaveBeenCalledWith({ needGroupId: 'g1', studentId: 's1' });
  });
});
