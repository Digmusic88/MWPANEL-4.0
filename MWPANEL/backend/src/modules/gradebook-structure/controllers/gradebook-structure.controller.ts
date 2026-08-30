import { Controller, Get, Post, Patch, Delete, Body, Param, Request, UseGuards, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { GradebookTab } from '../entities/gradebook-tab.entity';
import { GradebookStructureService } from '../services/gradebook-structure.service';
import { GradebookStructureBackfillService } from '../services/gradebook-structure-backfill.service';
import {
  CreateTabDto,
  UpdateTabDto,
  CreateCategoryDto,
  UpdateCategoryDto,
  MoveItemDto,
  ReorderTabsDto,
  ReorderCategoriesDto,
  MoveCategoryToTabDto,
  ReorderItemsDto,
} from '../dto/gradebook-structure.dto';

@Controller('gradebook-structure')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER)
export class GradebookStructureController {
  constructor(
    private readonly service: GradebookStructureService,
    private readonly backfillService: GradebookStructureBackfillService,
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
    @InjectRepository(GradebookTab) private readonly tabRepo: Repository<GradebookTab>,
  ) {}

  /** RGPD: un profesor solo opera sobre asignaciones de las que es titular (mismo criterio que centralized-grades). */
  private async assertOwnsAssignment(user: any, subjectAssignmentId: string): Promise<void> {
    const assignment = await this.assignmentRepo.findOne({ where: { id: subjectAssignmentId, teacherId: user.teacherId } as any });
    if (!assignment) throw new ForbiddenException('No tienes acceso a esta asignación de materia');
  }

  /** Igual que assertOwnsAssignment pero resolviendo primero el subjectAssignmentId a partir de una pestaña. */
  private async assertOwnsTab(user: any, tabId: string): Promise<GradebookTab> {
    const tab = await this.tabRepo.findOne({ where: { id: tabId } });
    if (!tab) throw new NotFoundException('Pestaña no encontrada');
    await this.assertOwnsAssignment(user, tab.subjectAssignmentId);
    return tab;
  }

  @Get(':subjectAssignmentId')
  async getTree(@Request() req, @Param('subjectAssignmentId') subjectAssignmentId: string) {
    await this.assertOwnsAssignment(req.user, subjectAssignmentId);
    return this.service.getTree(subjectAssignmentId);
  }

  @Post(':subjectAssignmentId/tabs')
  async createTab(@Request() req, @Param('subjectAssignmentId') subjectAssignmentId: string, @Body() dto: CreateTabDto) {
    await this.assertOwnsAssignment(req.user, subjectAssignmentId);
    return this.service.createTab(subjectAssignmentId, dto);
  }

  // NOTA: 'tabs/reorder' debe declararse ANTES que 'tabs/:id' — Nest/Express
  // resuelven rutas en orden de declaración, así que si 'tabs/:id' fuera primero
  // capturaría 'PATCH tabs/reorder' con id="reorder" y nunca llegaría aquí.
  @Patch('tabs/reorder')
  async reorderTabs(@Request() req, @Body() dto: ReorderTabsDto) {
    await this.assertOwnsAssignment(req.user, dto.subjectAssignmentId);
    return this.service.reorderTabs(dto.subjectAssignmentId, dto.tabIds);
  }

  @Patch('tabs/:id')
  updateTab(@Param('id') id: string, @Body() dto: UpdateTabDto) {
    return this.service.updateTab(id, dto);
  }

  @Delete('tabs/:id')
  deleteTab(@Param('id') id: string) {
    return this.service.deleteTab(id);
  }

  @Post('tabs/:tabId/categories')
  createCategory(@Param('tabId') tabId: string, @Body() dto: CreateCategoryDto) {
    return this.service.createCategory(tabId, dto);
  }

  // Mismo motivo: 'categories/reorder' antes que 'categories/:id'.
  @Patch('categories/reorder')
  async reorderCategories(@Request() req, @Body() dto: ReorderCategoriesDto) {
    await this.assertOwnsTab(req.user, dto.tabId);
    return this.service.reorderCategories(dto.tabId, dto.categoryIds);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.service.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  deleteCategory(@Param('id') id: string) {
    return this.service.deleteCategory(id);
  }

  @Patch('items/move')
  moveItem(@Request() req, @Body() dto: MoveItemDto) {
    return this.service.moveItem(dto, req.user.teacherId);
  }

  @Patch('categories/:id/move-to-tab')
  async moveCategoryToTab(@Request() req, @Param('id') id: string, @Body() dto: MoveCategoryToTabDto) {
    return this.service.moveCategoryToTab(id, dto.targetTabId, req.user.teacherId);
  }

  @Patch('items/reorder')
  async reorderItems(@Request() req, @Body() dto: ReorderItemsDto) {
    return this.service.reorderItems(dto.categoryId, dto.items, req.user.teacherId);
  }

  /** Backfill retrocompatible de un solo uso (Task 6 del plan). Solo ADMIN. */
  @Post('backfill')
  @Roles(UserRole.ADMIN)
  backfill() {
    return this.backfillService.backfillAll();
  }

  /** Backfill retrocompatible de un solo uso (Sub-proyecto 2). Solo ADMIN. */
  @Post('backfill-sort-order')
  @Roles(UserRole.ADMIN)
  backfillSortOrder() {
    return this.backfillService.backfillSortOrder();
  }
}
