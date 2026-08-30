import { GradebookStructureService } from './gradebook-structure.service';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

describe('GradebookStructureService', () => {
  it('getTree devuelve pestañas ordenadas con sus categorías anidadas', async () => {
    const tabRepo: any = {
      find: jest.fn().mockResolvedValue([
        { id: 't2', name: 'Segunda', sortOrder: 1 },
        { id: 't1', name: 'Notas', sortOrder: 0 },
      ]),
    };
    const categoryRepo: any = {
      find: jest.fn().mockResolvedValue([
        { id: 'c1', tabId: 't1', name: 'General', sortOrder: 0 },
      ]),
    };
    const svc = new GradebookStructureService(tabRepo, categoryRepo, {} as any, {} as any, {} as any);
    const tree = await svc.getTree('sa-1');
    expect(tabRepo.find).toHaveBeenCalledWith({ where: { subjectAssignmentId: 'sa-1' }, order: { sortOrder: 'ASC' } });
    expect(tree[0].id).toBe('t1');
    expect(tree[0].categories[0].id).toBe('c1');
    expect(tree[1].categories).toEqual([]);
  });

  it('deleteTab lanza 409 si no es borrable', async () => {
    const tabRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 't1', isDeletable: false }) };
    const svc = new GradebookStructureService(tabRepo, {} as any, {} as any, {} as any, {} as any);
    await expect(svc.deleteTab('t1')).rejects.toThrow(ConflictException);
  });

  it('deleteTab lanza 409 si tiene categorías dentro (vacías o no)', async () => {
    const tabRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 't1', isDeletable: true }), delete: jest.fn() };
    const categoryRepo: any = { count: jest.fn().mockResolvedValue(1) };
    const svc = new GradebookStructureService(tabRepo, categoryRepo, {} as any, {} as any, {} as any);
    await expect(svc.deleteTab('t1')).rejects.toThrow(ConflictException);
    expect(tabRepo.delete).not.toHaveBeenCalled();
  });

  it('deleteCategory lanza 409 si tiene ítems dentro (activities+tasks)', async () => {
    const categoryRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'c1' }), delete: jest.fn() };
    const activityRepo: any = { count: jest.fn().mockResolvedValue(2) };
    const taskRepo: any = { count: jest.fn().mockResolvedValue(0) };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, {} as any);
    await expect(svc.deleteCategory('c1')).rejects.toThrow(ConflictException);
    expect(categoryRepo.delete).not.toHaveBeenCalled();
  });

  it('moveItem actualiza categoryId de una activity o de una task según itemType, cuando el profesor es dueño de ambos lados', async () => {
    const activityRepo: any = {
      update: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'a1', subjectAssignmentId: 'sa-1' }),
    };
    const taskRepo: any = {
      update: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'x1', subjectAssignmentId: 'sa-1' }),
    };
    const categoryRepo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'c2', tab: { subjectAssignmentId: 'sa-1' } }),
    };
    const assignmentRepo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'sa-1', teacherId: 'teacher-1' }),
    };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, assignmentRepo);

    await svc.moveItem({ itemType: 'activity', itemId: 'a1', categoryId: 'c2' }, 'teacher-1');
    expect(activityRepo.update).toHaveBeenCalledWith('a1', { categoryId: 'c2' });

    await svc.moveItem({ itemType: 'task', itemId: 'x1', categoryId: 'c2' }, 'teacher-1');
    expect(taskRepo.update).toHaveBeenCalledWith('x1', { categoryId: 'c2' });
  });

  it('moveItem lanza 403 si el ítem pertenece a la asignación de otro profesor', async () => {
    const activityRepo: any = {
      update: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'a1', subjectAssignmentId: 'sa-other' }),
    };
    const taskRepo: any = { update: jest.fn(), findOne: jest.fn() };
    const categoryRepo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'c2', tab: { subjectAssignmentId: 'sa-1' } }),
    };
    // El profesor 'teacher-1' solo posee sa-1 (la columna destino), no sa-other (el ítem).
    const assignmentRepo: any = {
      findOne: jest.fn((opts: any) => {
        const id = opts.where.id;
        return Promise.resolve(id === 'sa-1' ? { id: 'sa-1', teacherId: 'teacher-1' } : null);
      }),
    };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, assignmentRepo);

    await expect(svc.moveItem({ itemType: 'activity', itemId: 'a1', categoryId: 'c2' }, 'teacher-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(activityRepo.update).not.toHaveBeenCalled();
  });

  it('moveItem lanza 404 si el ítem no existe', async () => {
    const activityRepo: any = { update: jest.fn(), findOne: jest.fn().mockResolvedValue(null) };
    const svc = new GradebookStructureService({} as any, {} as any, activityRepo, {} as any, {} as any);
    await expect(svc.moveItem({ itemType: 'activity', itemId: 'missing', categoryId: 'c2' }, 'teacher-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('reorderItems escribe sortOrder secuencial 0..N-1 según el orden recibido, verificando ownership', async () => {
    const categoryRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'cat-1', tab: { subjectAssignmentId: 'sa-1' } }) };
    const assignmentRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'sa-1', teacherId: 'teacher-1' }) };
    const activityRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'act-1' }]), update: jest.fn() };
    const taskRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'task-1' }]), update: jest.fn() };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, assignmentRepo);

    await svc.reorderItems('cat-1', [
      { itemType: 'task', itemId: 'task-1' },
      { itemType: 'activity', itemId: 'act-1' },
    ], 'teacher-1');

    expect(taskRepo.update).toHaveBeenCalledWith('task-1', { sortOrder: 0 });
    expect(activityRepo.update).toHaveBeenCalledWith('act-1', { sortOrder: 1 });
  });

  it('reorderItems lanza 403 si el profesor no es dueño de la asignación de la columna', async () => {
    const categoryRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'cat-1', tab: { subjectAssignmentId: 'sa-other' } }) };
    const assignmentRepo: any = { findOne: jest.fn().mockResolvedValue(null) };
    const svc = new GradebookStructureService({} as any, categoryRepo, {} as any, {} as any, assignmentRepo);

    await expect(svc.reorderItems('cat-1', [{ itemType: 'activity', itemId: 'act-1' }], 'teacher-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('reorderItems lanza 400 si la lista enviada duplica un ítem y omite otro real (evita partial-apply silencioso)', async () => {
    const categoryRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'cat-1', tab: { subjectAssignmentId: 'sa-1' } }) };
    const assignmentRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'sa-1', teacherId: 'teacher-1' }) };
    const activityRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'act-1' }]), update: jest.fn() };
    const taskRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'task-1' }]), update: jest.fn() };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, assignmentRepo);

    const items = [
      { itemType: 'activity' as const, itemId: 'act-1' },
      { itemType: 'activity' as const, itemId: 'act-1' },
    ];

    await expect(svc.reorderItems('cat-1', items, 'teacher-1')).rejects.toThrow(BadRequestException);
    expect(activityRepo.update).not.toHaveBeenCalled();
    expect(taskRepo.update).not.toHaveBeenCalled();
  });

  it('reorderItems ignora ítems borrados (isActive=false) al calcular los ítems reales de la columna — bug real reportado en producción', async () => {
    // Reproduce el bug: una actividad soft-deleted con categoryId residual (nunca se
    // limpia al borrar) hacía que existingIds incluyera un ítem invisible en el
    // cuaderno, y la lista enviada por el frontend (que solo ve ítems activos) nunca
    // podía igualar esa bijección -> 400 permanente al reordenar los ítems reales.
    const categoryRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'cat-1', tab: { subjectAssignmentId: 'sa-1' } }) };
    const assignmentRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'sa-1', teacherId: 'teacher-1' }) };
    const activityRepo: any = { find: jest.fn().mockResolvedValue([]), update: jest.fn() };
    const taskRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'task-1' }, { id: 'task-2' }]), update: jest.fn() };
    const svc = new GradebookStructureService({} as any, categoryRepo, activityRepo, taskRepo, assignmentRepo);

    const items = [
      { itemType: 'task' as const, itemId: 'task-2' },
      { itemType: 'task' as const, itemId: 'task-1' },
    ];

    await svc.reorderItems('cat-1', items, 'teacher-1');

    expect(activityRepo.find).toHaveBeenCalledWith({ where: { categoryId: 'cat-1', isActive: true }, select: ['id'] });
    expect(taskRepo.find).toHaveBeenCalledWith({ where: { categoryId: 'cat-1', isActive: true }, select: ['id'] });
    expect(taskRepo.update).toHaveBeenCalledWith('task-2', { sortOrder: 0 });
    expect(taskRepo.update).toHaveBeenCalledWith('task-1', { sortOrder: 1 });
  });
});
