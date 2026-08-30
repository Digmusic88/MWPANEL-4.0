import { StudentCustomFieldValueService } from './student-custom-field-value.service';

describe('StudentCustomFieldValueService', () => {
  it('listForStudent combina TODAS las definiciones activas con su valor (o null si no hay fila)', async () => {
    const definitionService: any = {
      list: jest.fn().mockResolvedValue([
        { id: 'f1', key: 'altas_capacidades', name: 'Altas capacidades', dataType: 'boolean', isSensitive: false, sortOrder: 0 },
        { id: 'f2', key: 'alergias', name: 'Alergias', dataType: 'text', isSensitive: true, sortOrder: 1 },
      ]),
    };
    const valueRepo: any = {
      find: jest.fn().mockResolvedValue([{ fieldDefinitionId: 'f1', value: 'true' }]),
    };
    const svc = new StudentCustomFieldValueService(valueRepo, definitionService, {} as any, {} as any);
    const result = await svc.listForStudent('s1');
    expect(result).toEqual([
      { fieldDefinitionId: 'f1', key: 'altas_capacidades', name: 'Altas capacidades', dataType: 'boolean', isSensitive: false, value: 'true' },
      { fieldDefinitionId: 'f2', key: 'alergias', name: 'Alergias', dataType: 'text', isSensitive: true, value: null },
    ]);
  });

  it('upsertValues actualiza si existe fila y crea si no existe', async () => {
    const valueRepo: any = {
      findOne: jest.fn()
        .mockResolvedValueOnce({ id: 'v1', studentId: 's1', fieldDefinitionId: 'f1', value: 'old' })
        .mockResolvedValueOnce(null),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: x.id ?? 'new', ...x })),
    };
    const svc = new StudentCustomFieldValueService(valueRepo, {} as any, {} as any, {} as any);
    await svc.upsertValues('s1', [
      { fieldDefinitionId: 'f1', value: 'new-value' },
      { fieldDefinitionId: 'f2', value: 'created-value' },
    ], 'admin1');
    expect(valueRepo.save).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'v1', value: 'new-value', updatedBy: 'admin1' }));
    expect(valueRepo.save).toHaveBeenNthCalledWith(2, expect.objectContaining({ studentId: 's1', fieldDefinitionId: 'f2', value: 'created-value', updatedBy: 'admin1' }));
  });
});
