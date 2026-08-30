import { IsNull } from 'typeorm';
import { GradebookTab } from '../entities/gradebook-tab.entity';
import { GradebookCategory } from '../entities/gradebook-category.entity';
import { Activity } from '../../activities/entities/activity.entity';
import { Task } from '../../tasks/entities/task.entity';
import { GradebookStructureBackfillService } from './gradebook-structure-backfill.service';

// Construye un DataSource fake cuyo `transaction()` invoca el callback inmediatamente
// con un `manager` fake que resuelve getRepository() a los mismos mocks de repo que
// el test ya usaba directamente (así las aserciones sobre create/save/update no cambian).
function fakeDataSource(repos: { tabRepo: any; categoryRepo: any; activityRepo: any; taskRepo: any }) {
  const manager = {
    getRepository: (entity: any) => {
      if (entity === GradebookTab) return repos.tabRepo;
      if (entity === GradebookCategory) return repos.categoryRepo;
      if (entity === Activity) return repos.activityRepo;
      if (entity === Task) return repos.taskRepo;
      throw new Error(`Repo inesperado solicitado en el test: ${entity}`);
    },
  };
  return { transaction: jest.fn((cb: any) => cb(manager)) } as any;
}

describe('GradebookStructureBackfillService', () => {
  describe('ensureDefaultTabsForAssignment', () => {
    it('crea Notas + categoría General + Asistencia + Tareas cuando la asignatura no tiene ninguna pestaña', async () => {
      const tabRepo: any = { find: jest.fn().mockResolvedValue([]), create: jest.fn((x: any) => x), save: jest.fn(async (x: any) => ({ id: 'tab-x', ...x })) };
      const categoryRepo: any = { create: jest.fn((x: any) => x), save: jest.fn(async (x: any) => ({ id: 'cat-x', ...x })) };
      const activityRepo: any = { update: jest.fn() };
      const taskRepo: any = { update: jest.fn() };
      const assignmentRepo: any = { find: jest.fn() };
      const dataSource = fakeDataSource({ tabRepo, categoryRepo, activityRepo, taskRepo });

      const svc = new GradebookStructureBackfillService(assignmentRepo, tabRepo, categoryRepo, activityRepo, taskRepo, dataSource);
      const result = await svc.ensureDefaultTabsForAssignment('sa-1');

      expect(tabRepo.save).toHaveBeenCalledTimes(3);
      expect(tabRepo.create).toHaveBeenCalledWith(expect.objectContaining({ subjectAssignmentId: 'sa-1', type: 'evaluation', isDefault: true, isDeletable: false }));
      expect(tabRepo.create).toHaveBeenCalledWith(expect.objectContaining({ subjectAssignmentId: 'sa-1', name: 'Asistencia', type: 'attendance', isDeletable: false }));
      expect(tabRepo.create).toHaveBeenCalledWith(expect.objectContaining({ subjectAssignmentId: 'sa-1', name: 'Tareas', type: 'afternoon_tasks', isDeletable: false }));
      expect(activityRepo.update).toHaveBeenCalledWith({ subjectAssignmentId: 'sa-1', categoryId: IsNull() } as any, { categoryId: 'cat-x' });
      expect(taskRepo.update).toHaveBeenCalledWith({ subjectAssignmentId: 'sa-1', categoryId: IsNull() } as any, { categoryId: 'cat-x' });
      expect(result).toEqual({ created: true });
    });

    it('crea SOLO Asistencia y Tareas (no vuelve a crear Notas) cuando la asignatura ya tiene la pestaña Notas de un backfill anterior', async () => {
      // Reproduce el bug real encontrado en producción: 8 asignaturas migradas por el
      // Sub-proyecto 1 (antes de tener Academia) ya tenían Notas (1 fila), y un check de
      // "¿tiene alguna pestaña?" las marcaba como "ya migradas" sin crear las 2 que faltan.
      const tabRepo: any = {
        find: jest.fn().mockResolvedValue([{ id: 'tab-notas', type: 'evaluation' }]),
        create: jest.fn((x: any) => x),
        save: jest.fn(async (x: any) => ({ id: 'tab-x', ...x })),
      };
      const categoryRepo: any = { create: jest.fn((x: any) => x), save: jest.fn(async (x: any) => ({ id: 'cat-x', ...x })) };
      const activityRepo: any = { update: jest.fn() };
      const taskRepo: any = { update: jest.fn() };
      const assignmentRepo: any = { find: jest.fn() };
      const dataSource = fakeDataSource({ tabRepo, categoryRepo, activityRepo, taskRepo });

      const svc = new GradebookStructureBackfillService(assignmentRepo, tabRepo, categoryRepo, activityRepo, taskRepo, dataSource);
      const result = await svc.ensureDefaultTabsForAssignment('sa-partial');

      expect(tabRepo.save).toHaveBeenCalledTimes(2);
      expect(tabRepo.create).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'evaluation' }));
      expect(tabRepo.create).toHaveBeenCalledWith(expect.objectContaining({ subjectAssignmentId: 'sa-partial', name: 'Asistencia', type: 'attendance', isDeletable: false }));
      expect(tabRepo.create).toHaveBeenCalledWith(expect.objectContaining({ subjectAssignmentId: 'sa-partial', name: 'Tareas', type: 'afternoon_tasks', isDeletable: false }));
      expect(categoryRepo.save).not.toHaveBeenCalled();
      expect(activityRepo.update).not.toHaveBeenCalled();
      expect(taskRepo.update).not.toHaveBeenCalled();
      expect(result).toEqual({ created: true });
    });

    it('no hace nada si la asignatura ya tiene las 3 pestañas fijas (idempotente)', async () => {
      const tabRepo: any = {
        find: jest.fn().mockResolvedValue([
          { id: 'tab-1', type: 'evaluation' },
          { id: 'tab-2', type: 'attendance' },
          { id: 'tab-3', type: 'afternoon_tasks' },
        ]),
        create: jest.fn(),
        save: jest.fn(),
      };
      const categoryRepo: any = { create: jest.fn(), save: jest.fn() };
      const activityRepo: any = { update: jest.fn() };
      const taskRepo: any = { update: jest.fn() };
      const assignmentRepo: any = { find: jest.fn() };
      const dataSource = fakeDataSource({ tabRepo, categoryRepo, activityRepo, taskRepo });

      const svc = new GradebookStructureBackfillService(assignmentRepo, tabRepo, categoryRepo, activityRepo, taskRepo, dataSource);
      const result = await svc.ensureDefaultTabsForAssignment('sa-2');

      expect(tabRepo.save).not.toHaveBeenCalled();
      expect(result).toEqual({ created: false });
    });
  });

  describe('backfillAll', () => {
    it('procesa todas las asignaturas, contando solo las que realmente se crearon o completaron', async () => {
      const assignmentRepo: any = { find: jest.fn().mockResolvedValue([{ id: 'sa-1' }, { id: 'sa-2' }]) };
      const tabRepo: any = {
        find: jest.fn().mockImplementation(async ({ where }: any) =>
          where.subjectAssignmentId === 'sa-1'
            ? [{ id: 'tab-1', type: 'evaluation' }, { id: 'tab-2', type: 'attendance' }, { id: 'tab-3', type: 'afternoon_tasks' }]
            : [],
        ),
        create: jest.fn((x: any) => x),
        save: jest.fn(async (x: any) => ({ id: 'tab-new', ...x })),
      };
      const categoryRepo: any = { create: jest.fn((x: any) => x), save: jest.fn(async (x: any) => ({ id: 'cat-x', ...x })) };
      const activityRepo: any = { update: jest.fn() };
      const taskRepo: any = { update: jest.fn() };
      const dataSource = fakeDataSource({ tabRepo, categoryRepo, activityRepo, taskRepo });

      const svc = new GradebookStructureBackfillService(assignmentRepo, tabRepo, categoryRepo, activityRepo, taskRepo, dataSource);
      const result = await svc.backfillAll();

      // sa-1 ya tenía las 3 -> se salta; sa-2 no tenía ninguna -> se crean las 3
      expect(tabRepo.save).toHaveBeenCalledTimes(3);
      expect(result).toEqual({ processed: 1 });
    });
  });
});
