import { TeacherValueTemplateService } from './teacher-value-template.service';

describe('TeacherValueTemplateService', () => {
  it('list devuelve solo las plantillas del profesor', async () => {
    const repo: any = { find: jest.fn().mockResolvedValue([{ id: 't1', teacherId: 'tea-1', name: 'Básico' }]) };
    const svc = new TeacherValueTemplateService(repo);
    const result = await svc.list('tea-1');
    expect(repo.find).toHaveBeenCalledWith({ where: { teacherId: 'tea-1' }, order: { name: 'ASC' } });
    expect(result[0].name).toBe('Básico');
  });

  it('update lanza si la plantilla no es del profesor (IDOR)', async () => {
    const repo: any = { findOne: jest.fn().mockResolvedValue(null) };
    const svc = new TeacherValueTemplateService(repo);
    await expect(svc.update('t1', 'tea-2', { name: 'Hackeado' })).rejects.toThrow('Plantilla no encontrada');
    expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 't1', teacherId: 'tea-2' } });
  });

  it('remove borra solo si pertenece al profesor', async () => {
    const repo: any = { delete: jest.fn() };
    const svc = new TeacherValueTemplateService(repo);
    await svc.remove('t1', 'tea-1');
    expect(repo.delete).toHaveBeenCalledWith({ id: 't1', teacherId: 'tea-1' });
  });
});
