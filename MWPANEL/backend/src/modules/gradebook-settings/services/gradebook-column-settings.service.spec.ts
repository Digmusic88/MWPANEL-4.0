import { GradebookColumnSettingsService } from './gradebook-column-settings.service';

describe('GradebookColumnSettingsService', () => {
  it('getForColumns devuelve un mapa columnType:columnId -> settings, solo del profesor', async () => {
    const repo: any = {
      find: jest.fn().mockResolvedValue([
        { columnType: 'activity', columnId: 'a1', colorRanges: [{ min: 0, max: 50, color: 'red' }], valueTemplateId: null },
      ]),
    };
    const svc = new GradebookColumnSettingsService(repo);
    const map = await svc.getForColumns('tea-1', [{ columnType: 'activity', columnId: 'a1' }, { columnType: 'task', columnId: 't1' }]);
    expect(repo.find).toHaveBeenCalledWith({ where: { teacherId: 'tea-1', columnId: expect.anything() }, relations: ['valueTemplate'] });
    expect(map.get('activity:a1')?.colorRanges?.[0].color).toBe('red');
    expect(map.has('task:t1')).toBe(false);
  });

  it('upsert crea si no existe fila y actualiza si existe (misma clave única)', async () => {
    const repo: any = {
      findOne: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'gc1', columnType: 'activity', columnId: 'a1', teacherId: 'tea-1' }),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: x.id ?? 'new', ...x })),
    };
    const svc = new GradebookColumnSettingsService(repo);
    await svc.upsert('tea-1', 'activity', 'a1', { colorRanges: [{ min: 0, max: 100, color: 'green' }] });
    await svc.upsert('tea-1', 'activity', 'a1', { valueTemplateId: 'tmpl-1' });
    expect(repo.save).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'gc1', valueTemplateId: 'tmpl-1' }));
  });
});
