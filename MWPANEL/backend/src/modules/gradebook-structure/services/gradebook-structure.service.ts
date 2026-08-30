import { Injectable, ConflictException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GradebookTab } from '../entities/gradebook-tab.entity';
import { GradebookCategory } from '../entities/gradebook-category.entity';
import { Activity } from '../../activities/entities/activity.entity';
import { Task } from '../../tasks/entities/task.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { CreateTabDto, UpdateTabDto, CreateCategoryDto, UpdateCategoryDto, MoveItemDto } from '../dto/gradebook-structure.dto';

export interface CategoryNode {
  id: string;
  name: string;
  calculationMode: string | null;
  weight: string | null;
  sortOrder: number;
}

export interface TabNode {
  id: string;
  name: string;
  type: string;
  weight: string | null;
  sortOrder: number;
  isDefault: boolean;
  isDeletable: boolean;
  categories: CategoryNode[];
}

@Injectable()
export class GradebookStructureService {
  constructor(
    @InjectRepository(GradebookTab) private readonly tabRepo: Repository<GradebookTab>,
    @InjectRepository(GradebookCategory) private readonly categoryRepo: Repository<GradebookCategory>,
    @InjectRepository(Activity) private readonly activityRepo: Repository<Activity>,
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
  ) {}

  async getTree(subjectAssignmentId: string): Promise<TabNode[]> {
    const tabs = await this.tabRepo.find({ where: { subjectAssignmentId }, order: { sortOrder: 'ASC' } });
    // Las pestañas fijas (attendance/afternoon_tasks) siempre van DESPUÉS de las de
    // evaluación, sin importar su sortOrder numérico — reorderTabs solo renumera las
    // de evaluación, así que esto evita que una pestaña fija "adelante" a una nueva
    // pestaña de evaluación creada más tarde (createTab cuenta TODAS las pestañas).
    const rank = (t: GradebookTab) => (t.type === 'evaluation' ? 0 : 1);
    const sortedTabs = [...tabs].sort((a, b) => {
      const r = rank(a) - rank(b);
      return r !== 0 ? r : a.sortOrder - b.sortOrder;
    });
    const categories = await this.categoryRepo.find({
      where: sortedTabs.map((t) => ({ tabId: t.id })) as any,
      order: { sortOrder: 'ASC' },
    });
    const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
    return sortedTabs.map((tab) => ({
      id: tab.id,
      name: tab.name,
      type: tab.type,
      weight: tab.weight,
      sortOrder: tab.sortOrder,
      isDefault: tab.isDefault,
      isDeletable: tab.isDeletable,
      categories: sortedCategories
        .filter((c) => c.tabId === tab.id)
        .map((c) => ({ id: c.id, name: c.name, calculationMode: c.calculationMode, weight: c.weight, sortOrder: c.sortOrder })),
    }));
  }

  async createTab(subjectAssignmentId: string, dto: CreateTabDto): Promise<GradebookTab> {
    const count = await this.tabRepo.count({ where: { subjectAssignmentId } });
    const row = this.tabRepo.create({ subjectAssignmentId, name: dto.name, type: 'evaluation', sortOrder: count, isDeletable: true, isDefault: false });
    return this.tabRepo.save(row);
  }

  async updateTab(id: string, dto: UpdateTabDto): Promise<GradebookTab> {
    const row = await this.tabRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Pestaña no encontrada');
    Object.assign(row, dto);
    return this.tabRepo.save(row);
  }

  async deleteTab(id: string): Promise<void> {
    const row = await this.tabRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Pestaña no encontrada');
    if (!row.isDeletable) throw new ConflictException('Esta pestaña no se puede eliminar');
    const categoryCount = await this.categoryRepo.count({ where: { tabId: id } });
    if (categoryCount > 0) throw new ConflictException('Esta pestaña tiene columnas dentro. Bórralas o muévelas primero.');
    await this.tabRepo.delete(id);
  }

  async createCategory(tabId: string, dto: CreateCategoryDto): Promise<GradebookCategory> {
    const count = await this.categoryRepo.count({ where: { tabId } });
    const row = this.categoryRepo.create({ tabId, name: dto.name, sortOrder: count });
    return this.categoryRepo.save(row);
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<GradebookCategory> {
    const row = await this.categoryRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Columna no encontrada');
    Object.assign(row, dto);
    return this.categoryRepo.save(row);
  }

  async deleteCategory(id: string): Promise<void> {
    const row = await this.categoryRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Columna no encontrada');
    const [activityCount, taskCount] = await Promise.all([
      this.activityRepo.count({ where: { categoryId: id, isActive: true } as any }),
      this.taskRepo.count({ where: { categoryId: id, isActive: true } as any }),
    ]);
    if (activityCount + taskCount > 0) throw new ConflictException('Esta columna tiene ítems dentro. Muévelos o bórralos primero.');
    await this.categoryRepo.delete(id);
  }

  /** RGPD/integridad: un profesor solo puede mover ítems propios entre columnas de su propia asignación. */
  async moveItem(dto: MoveItemDto, teacherId: string): Promise<void> {
    const itemRepo = dto.itemType === 'activity' ? this.activityRepo : this.taskRepo;
    const item = await itemRepo.findOne({ where: { id: dto.itemId } as any, select: ['id', 'subjectAssignmentId'] as any });
    if (!item) throw new NotFoundException('Ítem no encontrado');

    const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId }, relations: ['tab'] });
    if (!category) throw new NotFoundException('Columna no encontrada');

    const [itemAssignment, categoryAssignment] = await Promise.all([
      this.assignmentRepo.findOne({ where: { id: (item as any).subjectAssignmentId, teacherId } as any }),
      this.assignmentRepo.findOne({ where: { id: category.tab.subjectAssignmentId, teacherId } as any }),
    ]);
    if (!itemAssignment || !categoryAssignment) {
      throw new ForbiddenException('No tienes acceso a este ítem o a la columna de destino');
    }

    if (dto.itemType === 'activity') {
      await this.activityRepo.update(dto.itemId, { categoryId: dto.categoryId } as any);
    } else {
      await this.taskRepo.update(dto.itemId, { categoryId: dto.categoryId } as any);
    }
  }

  /** Reordena las pestañas de tipo 'evaluation' de un cuaderno (las fijas nunca se reordenan). */
  async reorderTabs(subjectAssignmentId: string, tabIds: string[]): Promise<void> {
    const tabs = await this.tabRepo.find({ where: { subjectAssignmentId, type: 'evaluation' } as any });
    if (tabs.length !== tabIds.length || !tabs.every((t) => tabIds.includes(t.id))) {
      throw new BadRequestException('La lista de pestañas no coincide con las pestañas de evaluación de esta asignatura');
    }
    await Promise.all(tabIds.map((id, index) => this.tabRepo.update(id, { sortOrder: index })));
  }

  /** Reordena las columnas dentro de una misma pestaña. */
  async reorderCategories(tabId: string, categoryIds: string[]): Promise<void> {
    const categories = await this.categoryRepo.find({ where: { tabId } });
    if (categories.length !== categoryIds.length || !categories.every((c) => categoryIds.includes(c.id))) {
      throw new BadRequestException('La lista de columnas no coincide con las columnas de esta pestaña');
    }
    await Promise.all(categoryIds.map((id, index) => this.categoryRepo.update(id, { sortOrder: index })));
  }

  /** Mueve una columna completa (con todos sus ítems) a otra pestaña de evaluación, verificando ownership de ambos lados. */
  async moveCategoryToTab(categoryId: string, targetTabId: string, teacherId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({ where: { id: categoryId }, relations: ['tab'] });
    if (!category) throw new NotFoundException('Columna no encontrada');
    const targetTab = await this.tabRepo.findOne({ where: { id: targetTabId } });
    if (!targetTab) throw new NotFoundException('Pestaña de destino no encontrada');
    if (targetTab.type !== 'evaluation') throw new ConflictException('Solo se puede mover una columna a una pestaña de evaluación');

    const [sourceAssignment, targetAssignment] = await Promise.all([
      this.assignmentRepo.findOne({ where: { id: category.tab.subjectAssignmentId, teacherId } as any }),
      this.assignmentRepo.findOne({ where: { id: targetTab.subjectAssignmentId, teacherId } as any }),
    ]);
    if (!sourceAssignment || !targetAssignment) {
      throw new ForbiddenException('No tienes acceso a la columna de origen o a la pestaña de destino');
    }

    const count = await this.categoryRepo.count({ where: { tabId: targetTabId } });
    await this.categoryRepo.update(categoryId, { tabId: targetTabId, sortOrder: count });
  }

  /** Reordena los ítems (actividades/tareas) dentro de una misma columna. */
  async reorderItems(categoryId: string, items: { itemType: 'activity' | 'task'; itemId: string }[], teacherId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({ where: { id: categoryId }, relations: ['tab'] });
    if (!category) throw new NotFoundException('Columna no encontrada');
    const assignment = await this.assignmentRepo.findOne({ where: { id: category.tab.subjectAssignmentId, teacherId } as any });
    if (!assignment) throw new ForbiddenException('No tienes acceso a esta columna');

    const [activities, tasks] = await Promise.all([
      this.activityRepo.find({ where: { categoryId, isActive: true } as any, select: ['id'] as any }),
      this.taskRepo.find({ where: { categoryId, isActive: true } as any, select: ['id'] as any }),
    ]);
    const existingIds = new Set<string>([...activities.map((a) => a.id), ...tasks.map((t) => t.id)]);
    const submittedIds = new Set(items.map((it) => it.itemId));
    if (items.length !== existingIds.size || submittedIds.size !== existingIds.size || !items.every((it) => existingIds.has(it.itemId))) {
      throw new BadRequestException('La lista de ítems no coincide con los ítems de esta columna');
    }

    await Promise.all(items.map((it, index) => {
      const repo = it.itemType === 'activity' ? this.activityRepo : this.taskRepo;
      return repo.update(it.itemId, { sortOrder: index } as any);
    }));
  }
}
