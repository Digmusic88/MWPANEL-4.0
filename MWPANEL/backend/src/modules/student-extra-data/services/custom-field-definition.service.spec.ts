import { CustomFieldDefinitionService } from './custom-field-definition.service';
import { CustomFieldDataType } from '../entities/custom-field-definition.entity';

describe('CustomFieldDefinitionService', () => {
  it('list devuelve solo activas ordenadas por sortOrder', async () => {
    const repo: any = {
      find: jest.fn().mockResolvedValue([
        { id: 'f2', key: 'b', sortOrder: 2, isActive: true },
        { id: 'f1', key: 'a', sortOrder: 1, isActive: true },
      ]),
    };
    const svc = new CustomFieldDefinitionService(repo);
    const result = await svc.list(true);
    expect(repo.find).toHaveBeenCalledWith({ where: { isActive: true }, order: { sortOrder: 'ASC' } });
    expect(result[0].key).toBe('b');
  });

  it('create asigna dataType por defecto TEXT si no se especifica', async () => {
    const repo: any = { create: jest.fn((x) => x), save: jest.fn(async (x) => ({ id: 'new', ...x })) };
    const svc = new CustomFieldDefinitionService(repo);
    const result = await svc.create({ key: 'altas_capacidades', name: 'Altas capacidades' } as any);
    expect(result.dataType).toBe(CustomFieldDataType.TEXT);
  });

  it('remove elimina por id', async () => {
    const repo: any = { delete: jest.fn() };
    const svc = new CustomFieldDefinitionService(repo);
    await svc.remove('f1');
    expect(repo.delete).toHaveBeenCalledWith('f1');
  });
});
