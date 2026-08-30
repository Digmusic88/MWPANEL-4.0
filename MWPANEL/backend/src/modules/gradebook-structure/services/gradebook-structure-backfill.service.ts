import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { GradebookTab } from '../entities/gradebook-tab.entity';
import { GradebookCategory } from '../entities/gradebook-category.entity';
import { Activity } from '../../activities/entities/activity.entity';
import { Task } from '../../tasks/entities/task.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';

@Injectable()
export class GradebookStructureBackfillService {
  private readonly logger = new Logger(GradebookStructureBackfillService.name);

  constructor(
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
    @InjectRepository(GradebookTab) private readonly tabRepo: Repository<GradebookTab>,
    @InjectRepository(GradebookCategory) private readonly categoryRepo: Repository<GradebookCategory>,
    @InjectRepository(Activity) private readonly activityRepo: Repository<Activity>,
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /**
   * Crea, PARA UNA asignatura, solo las pestañas fijas que le falten de entre
   * Notas/Asistencia/Tareas. Idempotente y seguro de llamar repetidamente — comprueba
   * cada TIPO de pestaña por separado, no "¿tiene alguna pestaña?": una asignatura
   * migrada por el Sub-proyecto 1 antes de tener Academia solo tiene "Notas" (1 fila),
   * y aun así le faltan Asistencia/Tareas — un chequeo de "existingTabs > 0" la habría
   * marcado como "ya migrada" y nunca le habría creado las 2 que le faltan (bug real
   * encontrado en producción al ejecutar el backfill universal: processed=0 en vez
   * de 8). Universal: ya NO depende de si el profesor tiene grupos de Academia
   * (Sub-proyecto 3).
   */
  async ensureDefaultTabsForAssignment(subjectAssignmentId: string): Promise<{ created: boolean }> {
    const existingTabs = await this.tabRepo.find({ where: { subjectAssignmentId } });
    const hasEvaluation = existingTabs.some((t) => t.type === 'evaluation');
    const hasAttendance = existingTabs.some((t) => t.type === 'attendance');
    const hasAfternoonTasks = existingTabs.some((t) => t.type === 'afternoon_tasks');
    if (hasEvaluation && hasAttendance && hasAfternoonTasks) return { created: false };

    try {
      await this.dataSource.transaction(async (manager) => {
        const tabRepo = manager.getRepository(GradebookTab);
        const categoryRepo = manager.getRepository(GradebookCategory);
        const activityRepo = manager.getRepository(Activity);
        const taskRepo = manager.getRepository(Task);

        if (!hasEvaluation) {
          const notasTab = await tabRepo.save(
            tabRepo.create({ subjectAssignmentId, name: 'Notas', type: 'evaluation', isDefault: true, isDeletable: false, sortOrder: 0 }),
          );
          const generalCategory = await categoryRepo.save(
            categoryRepo.create({ tabId: notasTab.id, name: 'General', sortOrder: 0 }),
          );
          await activityRepo.update({ subjectAssignmentId, categoryId: IsNull() } as any, { categoryId: generalCategory.id });
          await taskRepo.update({ subjectAssignmentId, categoryId: IsNull() } as any, { categoryId: generalCategory.id });
        }
        if (!hasAttendance) {
          await tabRepo.save(tabRepo.create({ subjectAssignmentId, name: 'Asistencia', type: 'attendance', isDeletable: false, sortOrder: 1 }));
        }
        if (!hasAfternoonTasks) {
          await tabRepo.save(tabRepo.create({ subjectAssignmentId, name: 'Tareas', type: 'afternoon_tasks', isDeletable: false, sortOrder: 2 }));
        }
      });
      return { created: true };
    } catch (e) {
      // Fail-soft: un fallo en ESTA asignatura no debe abortar un backfillAll() en curso
      // ni impedir que la creación de la asignatura (Task 5) siga adelante.
      this.logger.warn(`Fallo al crear pestañas por defecto para subjectAssignment=${subjectAssignmentId}: ${(e as any)?.message}`);
      return { created: false };
    }
  }

  async backfillAll(): Promise<{ processed: number }> {
    const assignments = await this.assignmentRepo.find();
    let processed = 0;
    for (const assignment of assignments) {
      const { created } = await this.ensureDefaultTabsForAssignment(assignment.id);
      if (created) processed++;
    }
    return { processed };
  }

  /**
   * Asigna sortOrder secuencial (0..N-1) a los ítems de cada columna, ordenados por
   * assignedDate, SOLO si ninguno de los ítems de esa columna ha sido tocado ya
   * (sortOrder=0 en todos) — así un re-run accidental no deshace un reordenado manual
   * que el profesor ya haya hecho con drag-and-drop.
   */
  async backfillSortOrder(): Promise<{ processed: number; touchedCategories: number }> {
    const categories = await this.categoryRepo.find();
    let processed = 0;
    let touchedCategories = 0;

    for (const category of categories) {
      try {
        const didTouch = await this.dataSource.transaction(async (manager) => {
          const activityRepo = manager.getRepository(Activity);
          const taskRepo = manager.getRepository(Task);
          const activities = await activityRepo.find({ where: { categoryId: category.id } as any });
          const tasks = await taskRepo.find({ where: { categoryId: category.id } as any });

          const merged = [
            ...activities.map((a) => ({ id: a.id, type: 'activity' as const, orderDate: a.assignedDate, sortOrder: a.sortOrder })),
            ...tasks.map((t) => ({ id: t.id, type: 'task' as const, orderDate: t.assignedDate, sortOrder: t.sortOrder })),
          ];
          if (merged.length < 2) return false; // nada que ordenar
          if (merged.some((item) => item.sortOrder !== 0)) return false; // ya tocado manualmente

          merged.sort((a, b) => new Date(a.orderDate).getTime() - new Date(b.orderDate).getTime());
          for (let i = 0; i < merged.length; i++) {
            const item = merged[i];
            const repo = item.type === 'activity' ? activityRepo : taskRepo;
            await repo.update(item.id, { sortOrder: i });
          }
          return true;
        });
        processed++;
        if (didTouch) touchedCategories++;
      } catch (e) {
        this.logger.warn(`Fallo al hacer backfill de sortOrder en category=${category.id}: ${(e as any)?.message}`);
      }
    }

    return { processed, touchedCategories };
  }
}
