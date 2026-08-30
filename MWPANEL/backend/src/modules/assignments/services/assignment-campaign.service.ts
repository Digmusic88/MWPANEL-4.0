/**
 * @archivo: assignment-campaign.service.ts
 * @módulo: Assignments - Services
 * @función: Servicio principal para gestión de campañas de asignación
 * @proyecto: MW Panel 2.0 - Sistema de Asignaciones Rediseñado
 * @fecha: 9 de agosto de 2025
 * @version: 1.0.0
 * 
 * DESCRIPCIÓN:
 * Servicio principal que maneja toda la lógica de negocio para campañas de asignación.
 * Incluye CRUD completo, validaciones, permisos, y lógica de negocio avanzada.
 * 
 * FUNCIONALIDADES:
 * - CRUD completo de campañas
 * - Validación de permisos por rol
 * - Gestión de recursos y targets
 * - Analytics y métricas
 * - Integración con sistema de notificaciones
 * 
 * ESTADO: NUEVA IMPLEMENTACIÓN - STEP 2.1
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
  NotImplementedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere, In, Between, Not, IsNull } from 'typeorm';
import {
  AssignmentCampaign,
  CampaignStatus,
  CampaignType,
} from '../entities/assignment-campaign.entity';
import { CampaignResource } from '../entities/campaign-resource.entity';
import { CampaignTarget, TargetType } from '../entities/campaign-target.entity';
import { AssignmentProgress } from '../entities/assignment-progress.entity';
import { User, UserRole } from '../../users/entities/user.entity';
import { EducationalResource } from '../../educational-resources/entities/educational-resource.entity';
import { CreateCampaignDto } from '../dto/create-campaign.dto';
import { UpdateCampaignDto, UpdateCampaignStatusDto } from '../dto/update-campaign.dto';
import { BulkUpdateCampaignsDto } from '../dto/update-campaign.dto';
import { AnalyticsCampaignFiltersDto, CampaignFiltersDto } from '../dto/campaign-filters.dto';
import { Student } from '../../students/entities/student.entity';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { Subject } from '../../students/entities/subject.entity';
import { EducationalLevel } from '../../students/entities/educational-level.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { TeacherAccessService } from '../../../common/teacher-access/teacher-access.service';

/**
 * Interface para respuesta de campaña con metadatos
 */
export interface CampaignResponse {
  campaign: AssignmentCampaign;
  metadata: {
    totalTargets: number;
    activeTargets: number;
    completedTargets: number;
    progressPercentage: number;
    overallEffectiveness: number;
    estimatedTotalTime: number;
    actualAverageTime: number;
  };
}

/**
 * Interface para respuesta de lista de campañas
 */
export interface CampaignListResponse {
  campaigns: AssignmentCampaign[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  aggregations: {
    totalActive: number;
    totalCompleted: number;
    averageCompletionRate: number;
    totalTargetsAcrossAll: number;
    mostUsedResourceType: string;
    topPerformingCampaign: {
      id: string;
      name: string;
      effectivenessScore: number;
    } | null;
  };
}

export interface CampaignAnalyticsResponse {
  overview: {
    totalCampaigns: number;
    activeCampaigns: number;
    averageCompletionRate: number;
    totalParticipants: number;
  };
  trends: Array<{ period: string; campaigns: number }>;
  topPerformingCampaigns: Array<{
    id: string;
    name: string;
    completionRate: number;
    effectivenessScore: number | null;
  }>;
  resourceEffectiveness: Array<{
    resourceId: string;
    name: string;
    views: number;
    completions: number;
    completionRate: number;
    averageRating: number | null;
  }>;
}

@Injectable()
export class AssignmentCampaignService {
  private readonly logger = new Logger(AssignmentCampaignService.name);

  constructor(
    @InjectRepository(AssignmentCampaign)
    private readonly campaignRepository: Repository<AssignmentCampaign>,
    @InjectRepository(CampaignResource)
    private readonly campaignResourceRepository: Repository<CampaignResource>,
    @InjectRepository(CampaignTarget)
    private readonly campaignTargetRepository: Repository<CampaignTarget>,
    @InjectRepository(AssignmentProgress)
    private readonly progressRepository: Repository<AssignmentProgress>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(EducationalResource)
    private readonly educationalResourceRepository: Repository<EducationalResource>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
    @InjectRepository(Subject)
    private readonly subjectRepository: Repository<Subject>,
    @InjectRepository(EducationalLevel)
    private readonly educationalLevelRepository: Repository<EducationalLevel>,
    @InjectRepository(SubjectAssignment)
    private readonly subjectAssignmentRepository: Repository<SubjectAssignment>,
    private readonly teacherAccess: TeacherAccessService,
  ) {}

  async getAvailableOptions(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });
    if (!user) throw new ForbiddenException('Usuario no válido');

    const resources = await this.educationalResourceRepository.find({
      where: user.role === UserRole.ADMIN
        ? { isActive: true }
        : [
            { isActive: true, isPublic: true },
            { isActive: true, authorId: userId },
          ],
      order: { title: 'ASC' },
    });

    let students: Student[] = [];
    let classGroups: ClassGroup[] = [];
    let subjects: Subject[] = [];
    let levels: EducationalLevel[] = [];

    if (user.role === UserRole.ADMIN) {
      [students, classGroups, subjects, levels] = await Promise.all([
        this.studentRepository.find({ relations: ['user', 'user.profile', 'classGroups', 'educationalLevel'] }),
        this.classGroupRepository.find({ relations: ['students', 'students.user'] }),
        this.subjectRepository.find({ order: { name: 'ASC' } }),
        this.educationalLevelRepository.find({ order: { name: 'ASC' } }),
      ]);
    } else if (user.role === UserRole.TEACHER) {
      const assignments = await this.subjectAssignmentRepository.find({
        where: { teacher: { user: { id: userId } } },
        relations: [
          'subject',
          'classGroup',
          'classGroup.students',
          'classGroup.students.user',
          'classGroup.students.user.profile',
          'classGroup.students.educationalLevel',
          'classGroups',
          'classGroups.students',
          'classGroups.students.user',
          'classGroups.students.user.profile',
          'classGroups.students.educationalLevel',
          'students',
          'students.user',
          'students.user.profile',
          'students.educationalLevel',
          'students.classGroups',
        ],
      });
      const studentMap = new Map<string, Student>();
      const groupMap = new Map<string, ClassGroup>();
      const subjectMap = new Map<string, Subject>();
      for (const assignment of assignments) {
        if (assignment.subject) subjectMap.set(assignment.subject.id, assignment.subject);
        if (assignment.classGroup) groupMap.set(assignment.classGroup.id, assignment.classGroup);
        for (const group of assignment.classGroups || []) groupMap.set(group.id, group);
        for (const student of assignment.students || []) studentMap.set(student.id, student);
        for (const student of assignment.classGroup?.students || []) studentMap.set(student.id, student);
        for (const group of assignment.classGroups || []) {
          for (const student of group.students || []) studentMap.set(student.id, student);
        }
      }
      students = [...studentMap.values()];
      classGroups = [...groupMap.values()];
      subjects = [...subjectMap.values()];
      const levelIds = new Set(students.map((student) => student.educationalLevel?.id).filter(Boolean));
      levels = levelIds.size
        ? await this.educationalLevelRepository.find({ where: { id: In([...levelIds] as string[]) } })
        : [];
    }

    const activeStudents = students.filter((student) => student.user?.id && student.user.isActive !== false);
    return {
      resources: resources.map((resource) => ({
        id: resource.id,
        title: resource.title,
        description: resource.description,
        type: resource.type,
      })),
      targets: {
        classes: classGroups.map((group) => ({
          id: group.id,
          name: group.name,
          studentCount: (group.students || []).filter((student) => student.user?.isActive !== false).length,
        })),
        subjects: subjects.map((subject) => ({ id: subject.id, name: subject.name })),
        students: activeStudents.map((student) => ({
          id: student.user.id,
          studentId: student.id,
          name: student.user?.profile
            ? `${student.user.profile.firstName} ${student.user.profile.lastName}`.trim()
            : student.enrollmentNumber,
          classId: student.classGroups?.[0]?.id || '',
        })),
        gradeLevels: levels.map((level, index) => ({
          id: level.id,
          name: level.name,
          level: index + 1,
        })),
      },
    };
  }

  /**
   * Crear nueva campaña de asignación
   */
  async createCampaign(
    createCampaignDto: CreateCampaignDto,
    createdById: string,
  ): Promise<CampaignResponse> {
    this.logger.log(`Creating campaign: ${createCampaignDto.name} by user: ${createdById}`);

    // Validar que el usuario existe y tiene permisos
    await this.validateUserPermissions(createdById, 'CREATE_CAMPAIGN');

    // Validar recursos disponibles
    await this.validateResourcesAvailable(
      createCampaignDto.resources.map(r => r.resourceId),
      createdById,
    );

    // Validar targets disponibles
    await this.validateTargetsAvailable(createCampaignDto.targets, createdById);
    this.validateCampaignDates(createCampaignDto);

    // Crear la campaña en una transacción
    const queryRunner = this.campaignRepository.manager.connection.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Crear la campaña principal
      const campaign = this.campaignRepository.create({
        ...createCampaignDto,
        createdById,
        startDate: createCampaignDto.startDate ? new Date(createCampaignDto.startDate) : new Date(),
        endDate: createCampaignDto.endDate ? new Date(createCampaignDto.endDate) : null,
        dueDate: createCampaignDto.dueDate ? new Date(createCampaignDto.dueDate) : null,
        status: CampaignStatus.DRAFT, // Siempre comenzar como draft
        totalTargets: createCampaignDto.targets.length,
      });

      const savedCampaign = await queryRunner.manager.save(campaign);

      // 2. Crear recursos de la campaña
      const campaignResources = createCampaignDto.resources.map((resource, index) =>
        this.campaignResourceRepository.create({
          campaignId: savedCampaign.id,
          resourceId: resource.resourceId,
          isRequired: resource.isRequired ?? true,
          orderIndex: resource.orderIndex ?? index,
          estimatedTime: resource.estimatedTime,
          instructions: resource.instructions,
        }),
      );

      await queryRunner.manager.save(campaignResources);

      // 3. Crear targets de la campaña
      const campaignTargets = createCampaignDto.targets.map(target =>
        this.campaignTargetRepository.create({
          campaignId: savedCampaign.id,
          targetType: target.targetType,
          targetId: target.targetId,
          targetMetadata: target.targetMetadata,
          personalizedInstructions: target.personalizedInstructions,
          customDueDate: target.customDueDate ? new Date(target.customDueDate) : null,
          difficultyAdjustment: target.difficultyAdjustment ?? 1.0,
        }),
      );

      const savedTargets = await queryRunner.manager.save(campaignTargets);

      // 4. Crear registros de progreso inicial
      await this.createInitialProgressRecords(savedCampaign.id, savedTargets, queryRunner.manager, createdById);

      // 5. Actualizar contadores de la campaña
      const totalIndividuals = await this.calculateTotalIndividuals(savedTargets, createdById);
      savedCampaign.totalTargets = totalIndividuals;
      await queryRunner.manager.save(savedCampaign);

      await queryRunner.commitTransaction();

      this.logger.log(`Campaign created successfully: ${savedCampaign.id}`);

      // Cargar campaña completa con relaciones para respuesta
      const campaignWithRelations = await this.findCampaignWithRelations(savedCampaign.id);
      const metadata = await this.calculateCampaignMetadata(savedCampaign.id);

      return {
        campaign: campaignWithRelations,
        metadata,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Error creating campaign: ${error.message}`, error.stack);
      throw new BadRequestException(`Error al crear campaña: ${error.message}`);
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Obtener campaña por ID
   */
  async findCampaignById(
    id: string,
    userId: string,
    includeRelations = true,
  ): Promise<CampaignResponse> {
    this.logger.log(`Finding campaign: ${id} for user: ${userId}`);

    const campaign = await this.findCampaignWithRelations(id, includeRelations);
    if (!campaign) {
      throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
    }

    // Validar permisos de acceso
    await this.validateCampaignAccess(campaign, userId);

    const metadata = await this.calculateCampaignMetadata(id);

    return {
      campaign,
      metadata,
    };
  }

  /**
   * Obtener lista de campañas con filtros
   */
  async findCampaigns(
    filters: CampaignFiltersDto,
    userId: string,
  ): Promise<CampaignListResponse> {
    this.logger.log(`Finding campaigns with filters for user: ${userId}`);

    const queryBuilder = this.campaignRepository
      .createQueryBuilder('campaign')
      .leftJoinAndSelect('campaign.createdBy', 'createdBy');

    // Aplicar filtros de acceso por rol
    await this.applyRoleBasedFilters(queryBuilder, userId);

    // Aplicar filtros específicos
    this.applyFilters(queryBuilder, filters);

    // Aplicar ordenamiento
    this.applySort(queryBuilder, filters.sortBy, filters.sortOrder);

    // Contar total antes de paginación
    const total = await queryBuilder.getCount();

    // Aplicar paginación
    const page = filters.page || 1;
    const limit = filters.limit || 20;
    queryBuilder.skip((page - 1) * limit).take(limit);

    const campaigns = await queryBuilder.getMany();

    // Incluir relaciones adicionales si se solicita
    if (filters.includeTargets || filters.includeResources) {
      for (const campaign of campaigns) {
        if (filters.includeTargets) {
          campaign.campaignTargets = await this.campaignTargetRepository.find({
            where: { campaignId: campaign.id },
          });
        }
        if (filters.includeResources) {
          campaign.campaignResources = await this.campaignResourceRepository.find({
            where: { campaignId: campaign.id },
            relations: ['resource'],
          });
        }
      }
    }

    // Calcular agregaciones
    const aggregations = await this.calculateListAggregations(campaigns);

    return {
      campaigns,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      aggregations,
    };
  }

  async getCampaignAnalytics(
    filters: AnalyticsCampaignFiltersDto,
    userId: string,
  ): Promise<CampaignAnalyticsResponse> {
    const campaignQuery = this.campaignRepository.createQueryBuilder('campaign');
    await this.applyRoleBasedFilters(campaignQuery, userId);

    if (filters.campaignIds?.length) {
      campaignQuery.andWhere('campaign.id IN (:...campaignIds)', {
        campaignIds: filters.campaignIds,
      });
    }
    if (filters.createdById) {
      campaignQuery.andWhere('campaign.createdById = :analyticsCreatedById', {
        analyticsCreatedById: filters.createdById,
      });
    }
    if (filters.campaignTypes?.length) {
      campaignQuery.andWhere('campaign.campaignType IN (:...analyticsCampaignTypes)', {
        analyticsCampaignTypes: filters.campaignTypes,
      });
    }
    this.applyDateRangeFilter(campaignQuery, 'createdAt', filters.dateRange);

    const campaigns = await campaignQuery.getMany();
    if (campaigns.length === 0) {
      return {
        overview: {
          totalCampaigns: 0,
          activeCampaigns: 0,
          averageCompletionRate: 0,
          totalParticipants: 0,
        },
        trends: [],
        topPerformingCampaigns: [],
        resourceEffectiveness: [],
      };
    }

    const campaignIds = campaigns.map((campaign) => campaign.id);
    const participantResult = await this.progressRepository
      .createQueryBuilder('progress')
      .select('COUNT(DISTINCT progress.userId)', 'count')
      .where('progress.campaignId IN (:...campaignIds)', { campaignIds })
      .getRawOne();

    const granularity = filters.granularity || 'daily';
    const truncUnit = granularity === 'monthly' ? 'month' : granularity === 'weekly' ? 'week' : 'day';
    const trends = await this.campaignRepository
      .createQueryBuilder('trendCampaign')
      .select(`DATE_TRUNC('${truncUnit}', trendCampaign.createdAt)`, 'period')
      .addSelect('COUNT(*)', 'campaigns')
      .where('trendCampaign.id IN (:...campaignIds)', { campaignIds })
      .groupBy(`DATE_TRUNC('${truncUnit}', trendCampaign.createdAt)`)
      .orderBy(`DATE_TRUNC('${truncUnit}', trendCampaign.createdAt)`, 'ASC')
      .getRawMany();

    const resources = await this.campaignResourceRepository.find({
      where: { campaignId: In(campaignIds) },
      relations: ['resource'],
    });
    const averageCompletionRate = campaigns.reduce(
      (sum, campaign) => sum + Number(campaign.completionRate || 0),
      0,
    ) / campaigns.length;

    return {
      overview: {
        totalCampaigns: campaigns.length,
        activeCampaigns: campaigns.filter((campaign) => campaign.status === CampaignStatus.ACTIVE).length,
        averageCompletionRate: Math.round(averageCompletionRate * 100) / 100,
        totalParticipants: Number(participantResult?.count || 0),
      },
      trends: trends.map((trend) => ({
        period: new Date(trend.period).toISOString(),
        campaigns: Number(trend.campaigns),
      })),
      topPerformingCampaigns: [...campaigns]
        .sort((a, b) =>
          Number(b.effectivenessScore || b.completionRate || 0) -
          Number(a.effectivenessScore || a.completionRate || 0),
        )
        .slice(0, 5)
        .map((campaign) => ({
          id: campaign.id,
          name: campaign.name,
          completionRate: Number(campaign.completionRate || 0),
          effectivenessScore: campaign.effectivenessScore == null
            ? null
            : Number(campaign.effectivenessScore),
        })),
      resourceEffectiveness: resources.map((campaignResource) => ({
        resourceId: campaignResource.resourceId,
        name: campaignResource.resource?.title || 'Recurso',
        views: campaignResource.viewsCount,
        completions: campaignResource.completionsCount,
        completionRate: Number(campaignResource.completionRate || 0),
        averageRating: campaignResource.avgRating == null
          ? null
          : Number(campaignResource.avgRating),
      })),
    };
  }

  /**
   * Actualizar campaña
   */
  async updateCampaign(
    id: string,
    updateCampaignDto: UpdateCampaignDto,
    userId: string,
  ): Promise<CampaignResponse> {
    this.logger.log(`Updating campaign: ${id} by user: ${userId}`);

    const campaign = await this.findCampaignWithRelations(id);
    if (!campaign) {
      throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
    }

    // Validar permisos de edición
    await this.validateCampaignEditPermissions(campaign, userId);

    // Validar que la campaña se puede editar
    this.validateCampaignEditable(campaign);
    this.validateCampaignDates({
      startDate: updateCampaignDto.startDate || campaign.startDate?.toISOString(),
      endDate: updateCampaignDto.endDate || campaign.endDate?.toISOString(),
      dueDate: updateCampaignDto.dueDate || campaign.dueDate?.toISOString(),
    });

    // Actualizar campos
    Object.assign(campaign, {
      ...updateCampaignDto,
      startDate: updateCampaignDto.startDate ? new Date(updateCampaignDto.startDate) : campaign.startDate,
      endDate: updateCampaignDto.endDate ? new Date(updateCampaignDto.endDate) : campaign.endDate,
      dueDate: updateCampaignDto.dueDate ? new Date(updateCampaignDto.dueDate) : campaign.dueDate,
      updatedAt: new Date(),
    });

    const updatedCampaign = await this.campaignRepository.save(campaign);
    const metadata = await this.calculateCampaignMetadata(id);

    this.logger.log(`Campaign updated successfully: ${id}`);

    return {
      campaign: updatedCampaign,
      metadata,
    };
  }

  /**
   * Actualizar estado de campaña
   */
  async updateCampaignStatus(
    id: string,
    updateStatusDto: UpdateCampaignStatusDto,
    userId: string,
  ): Promise<CampaignResponse> {
    this.logger.log(`Updating campaign status: ${id} to ${updateStatusDto.status} by user: ${userId}`);

    const campaign = await this.findCampaignWithRelations(id);
    if (!campaign) {
      throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
    }

    await this.validateCampaignEditPermissions(campaign, userId);

    // Validar transición de estado
    this.validateStatusTransition(campaign.status, updateStatusDto.status);
    if (updateStatusDto.notifyTargets) {
      throw new NotImplementedException(
        'Las notificaciones de campañas todavía no tienen un canal persistente configurado',
      );
    }

    // Actualizar estado
    campaign.status = updateStatusDto.status;
    campaign.updatedAt = new Date();

    const updatedCampaign = await this.campaignRepository.save(campaign);
    const metadata = await this.calculateCampaignMetadata(id);

    this.logger.log(`Campaign status updated successfully: ${id} to ${updateStatusDto.status}`);

    return {
      campaign: updatedCampaign,
      metadata,
    };
  }

  /**
   * Eliminar campaña (soft delete)
   */
  async deleteCampaign(id: string, userId: string): Promise<void> {
    this.logger.log(`Deleting campaign: ${id} by user: ${userId}`);

    const campaign = await this.campaignRepository.findOne({ where: { id } });
    if (!campaign) {
      throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
    }

    await this.validateCampaignEditPermissions(campaign, userId);

    // Solo permitir eliminar campañas en estado DRAFT
    if (campaign.status !== CampaignStatus.DRAFT) {
      throw new BadRequestException('Solo se pueden eliminar campañas en estado borrador');
    }

    await this.campaignRepository.remove(campaign);

    this.logger.log(`Campaign deleted successfully: ${id}`);
  }

  async bulkUpdateCampaigns(dto: BulkUpdateCampaignsDto): Promise<{
    updated: number;
    errors: Array<{ campaignId: string; message: string }>;
  }> {
    if (dto.notifyTargets) {
      throw new NotImplementedException(
        'Las notificaciones de campañas todavía no tienen un canal persistente configurado',
      );
    }
    const uniqueIds = [...new Set(dto.campaignIds)];
    const campaigns = await this.campaignRepository.find({ where: { id: In(uniqueIds) } });
    const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
    const errors: Array<{ campaignId: string; message: string }> = [];
    const valid: AssignmentCampaign[] = [];

    for (const campaignId of uniqueIds) {
      const campaign = byId.get(campaignId);
      if (!campaign) {
        errors.push({ campaignId, message: 'Campaña no encontrada' });
        continue;
      }
      try {
        if (dto.status && dto.status !== campaign.status) {
          this.validateStatusTransition(campaign.status, dto.status);
          campaign.status = dto.status;
        }
        if (dto.dueDate) {
          this.validateCampaignDates({
            startDate: campaign.startDate.toISOString(),
            endDate: campaign.endDate?.toISOString(),
            dueDate: dto.dueDate,
          });
          campaign.dueDate = new Date(dto.dueDate);
        }
        if (dto.sendReminders !== undefined) campaign.sendReminders = dto.sendReminders;
        if (dto.priority !== undefined) campaign.priority = dto.priority;
        valid.push(campaign);
      } catch (error) {
        errors.push({ campaignId, message: error.message });
      }
    }
    if (valid.length) await this.campaignRepository.save(valid);
    return { updated: valid.length, errors };
  }

  // === MÉTODOS PRIVADOS DE VALIDACIÓN ===

  private async validateUserPermissions(userId: string, action: string): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Las campañas están restringidas a administración y profesorado; las
    // comprobaciones de propiedad y alcance se realizan sobre recursos y destinos.
    if (!['admin', 'teacher'].includes(user.role)) {
      throw new ForbiddenException('No tienes permisos para esta acción');
    }
  }

  private async validateResourcesAvailable(
    resourceIds: string[],
    userId: string,
  ): Promise<void> {
    if (new Set(resourceIds).size !== resourceIds.length) {
      throw new BadRequestException('No se puede repetir el mismo recurso en una campaña');
    }
    const actor = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });
    if (!actor) throw new NotFoundException('Usuario creador no encontrado');

    const availableResources = await this.educationalResourceRepository.find({
      where: { 
        id: In(resourceIds),
        isActive: true,
      },
    });

    if (availableResources.length !== resourceIds.length) {
      const foundIds = availableResources.map(r => r.id);
      const missingIds = resourceIds.filter(id => !foundIds.includes(id));
      throw new BadRequestException(`Recursos no encontrados o inactivos: ${missingIds.join(', ')}`);
    }
    if (actor.role !== UserRole.ADMIN) {
      const forbiddenIds = availableResources
        .filter((resource) => !resource.isPublic && resource.authorId !== userId)
        .map((resource) => resource.id);
      if (forbiddenIds.length) {
        throw new ForbiddenException(`No tienes acceso a los recursos: ${forbiddenIds.join(', ')}`);
      }
    }
  }

  private async validateTargetsAvailable(
    targets: Array<{ targetType: TargetType; targetId: string }>,
    userId: string,
  ): Promise<void> {
    const actor = await this.userRepository.findOne({ where: { id: userId } });
    if (!actor) throw new NotFoundException('Usuario creador no encontrado');
    const uniqueTargets = new Set(targets.map((target) => `${target.targetType}:${target.targetId}`));
    if (uniqueTargets.size !== targets.length) {
      throw new BadRequestException('No se puede repetir el mismo destinatario en una campaña');
    }

    for (const target of targets) {
      if (target.targetType === TargetType.CUSTOM_GROUP) {
        throw new BadRequestException('Los grupos personalizados todavía no están disponibles');
      }
      if (target.targetType === TargetType.INDIVIDUAL) {
        const studentUser = await this.userRepository.findOne({ where: { id: target.targetId } });
        if (!studentUser || studentUser.role !== UserRole.STUDENT) {
          throw new BadRequestException(`Alumno destinatario no encontrado: ${target.targetId}`);
        }
        if (actor.role === UserRole.TEACHER) {
          const student = await this.studentRepository.findOne({ where: { user: { id: target.targetId } } });
          if (!student || !(await this.teacherAccess.canTeacherAccessStudent(userId, student.id))) {
            throw new ForbiddenException('No tienes acceso al alumno destinatario');
          }
        }
      } else if (target.targetType === TargetType.CLASS) {
        if (!(await this.classGroupRepository.exist({ where: { id: target.targetId } }))) {
          throw new BadRequestException(`Clase destinataria no encontrada: ${target.targetId}`);
        }
        if (actor.role === UserRole.TEACHER
          && !(await this.teacherAccess.canTeacherAccessClassGroup(userId, target.targetId))) {
          throw new ForbiddenException('No tienes acceso a la clase destinataria');
        }
      } else if (target.targetType === TargetType.SUBJECT) {
        if (!(await this.subjectRepository.exist({ where: { id: target.targetId } }))) {
          throw new BadRequestException(`Materia destinataria no encontrada: ${target.targetId}`);
        }
        if (actor.role === UserRole.TEACHER) {
          const assignment = await this.subjectAssignmentRepository
            .createQueryBuilder('assignment')
            .innerJoin('assignment.teacher', 'teacher')
            .where('assignment.subjectId = :subjectId', { subjectId: target.targetId })
            .andWhere('teacher.userId = :userId', { userId })
            .getOne();
          if (!assignment) throw new ForbiddenException('No impartes la materia destinataria');
        }
      } else if (target.targetType === TargetType.GRADE_LEVEL) {
        if (!(await this.educationalLevelRepository.exist({ where: { id: target.targetId } }))) {
          throw new BadRequestException(`Nivel educativo no encontrado: ${target.targetId}`);
        }
        if (actor.role === UserRole.TEACHER) {
          const students = await this.studentRepository.find({
            where: { educationalLevel: { id: target.targetId } },
            select: ['id'],
          });
          const access = await Promise.all(students.map((student) =>
            this.teacherAccess.canTeacherAccessStudent(userId, student.id),
          ));
          if (!access.some(Boolean)) throw new ForbiddenException('No tienes alumnado accesible en este nivel');
        }
      }
    }
  }

  private async validateCampaignAccess(
    campaign: AssignmentCampaign,
    userId: string,
  ): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new ForbiddenException('Usuario no válido');
    if (user.role === UserRole.ADMIN || campaign.createdById === userId) return;

    const visibilityQuery = this.campaignRepository
      .createQueryBuilder('campaign')
      .where('campaign.id = :campaignId', { campaignId: campaign.id });
    await this.applyRoleBasedFilters(visibilityQuery, userId, user);

    if (await visibilityQuery.getCount()) return;
    throw new ForbiddenException('No tienes acceso a esta campaña');
  }

  private async validateCampaignEditPermissions(
    campaign: AssignmentCampaign,
    userId: string,
  ): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new ForbiddenException('Usuario no válido');

    if (user.role === 'admin' || campaign.createdById === userId) {
      return; // Admin puede editar todo, creator puede editar sus propias campañas
    }
    
    throw new ForbiddenException('No tienes permisos para editar esta campaña');
  }

  private validateCampaignEditable(campaign: AssignmentCampaign): void {
    if (campaign.status === CampaignStatus.COMPLETED) {
      throw new BadRequestException('No se puede editar una campaña completada');
    }
    if (campaign.status === CampaignStatus.EXPIRED) {
      throw new BadRequestException('No se puede editar una campaña expirada');
    }
  }

  private validateStatusTransition(
    currentStatus: CampaignStatus,
    newStatus: CampaignStatus,
  ): void {
    const validTransitions: Record<CampaignStatus, CampaignStatus[]> = {
      [CampaignStatus.DRAFT]: [CampaignStatus.ACTIVE, CampaignStatus.EXPIRED, CampaignStatus.CANCELLED],
      [CampaignStatus.ACTIVE]: [CampaignStatus.PAUSED, CampaignStatus.COMPLETED, CampaignStatus.EXPIRED, CampaignStatus.CANCELLED],
      [CampaignStatus.PAUSED]: [CampaignStatus.ACTIVE, CampaignStatus.EXPIRED, CampaignStatus.CANCELLED],
      [CampaignStatus.COMPLETED]: [], // Terminal state
      [CampaignStatus.EXPIRED]: [], // Terminal state
      [CampaignStatus.CANCELLED]: [], // Terminal state
    };

    if (!validTransitions[currentStatus].includes(newStatus)) {
      throw new BadRequestException(
        `Transición de estado inválida: ${currentStatus} → ${newStatus}`,
      );
    }
  }

  // === MÉTODOS PRIVADOS DE UTILIDAD ===

  private async findCampaignWithRelations(
    id: string,
    includeRelations = true,
  ): Promise<AssignmentCampaign | null> {
    const query = this.campaignRepository
      .createQueryBuilder('campaign')
      .where('campaign.id = :id', { id });

    if (includeRelations) {
      query
        .leftJoinAndSelect('campaign.createdBy', 'createdBy')
        .leftJoinAndSelect('campaign.campaignResources', 'campaignResources')
        .leftJoinAndSelect('campaignResources.resource', 'resource')
        .leftJoinAndSelect('campaign.campaignTargets', 'campaignTargets');
    }

    return await query.getOne();
  }

  private async calculateCampaignMetadata(campaignId: string) {
    const [progress, resources] = await Promise.all([
      this.progressRepository.find({ where: { campaignId } }),
      this.campaignResourceRepository.find({ where: { campaignId } }),
    ]);
    const byUser = new Map<string, AssignmentProgress[]>();
    for (const record of progress) {
      byUser.set(record.userId, [...(byUser.get(record.userId) || []), record]);
    }
    const users = [...byUser.values()];
    const completedTargets = users.filter((records) => records.length > 0 && records.every((record) => record.isCompleted)).length;
    const activeTargets = users.filter((records) => records.some((record) => record.hasStarted && !record.isCompleted)).length;
    const engagement = progress.filter((record) => record.engagementScore !== null);
    return {
      totalTargets: users.length,
      activeTargets,
      completedTargets,
      progressPercentage: progress.length
        ? Number((progress.reduce((sum, record) => sum + Number(record.completionPercentage || 0), 0) / progress.length).toFixed(2))
        : 0,
      overallEffectiveness: engagement.length
        ? Number((engagement.reduce((sum, record) => sum + Number(record.engagementScore), 0) / engagement.length).toFixed(2))
        : 0,
      estimatedTotalTime: resources.reduce((sum, resource) => sum + Number(resource.estimatedTime || 0), 0),
      actualAverageTime: users.length
        ? Number((progress.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0) / users.length).toFixed(2))
        : 0,
    };
  }

  private async createInitialProgressRecords(
    campaignId: string,
    targets: CampaignTarget[],
    manager: any,
    createdById: string,
  ): Promise<void> {
    const userIds = await this.resolveTargetUserIds(targets, manager, createdById);
    for (const target of targets) {
      const targetUsers = await this.resolveTargetUserIds([target], manager, createdById);
      target.totalIndividuals = targetUsers.length;
      await manager.save(CampaignTarget, target);
    }
    const resources = await manager.find(CampaignResource, { where: { campaignId } });
    const progressRecords = userIds.flatMap((userId) => resources.map((resource) =>
      this.progressRepository.create({
        campaignId,
        userId,
        resourceId: resource.resourceId,
      }),
    ));
    if (progressRecords.length) await manager.save(AssignmentProgress, progressRecords);
  }

  private async calculateTotalIndividuals(targets: CampaignTarget[], createdById: string): Promise<number> {
    return (await this.resolveTargetUserIds(targets, undefined, createdById)).length;
  }

  private async resolveTargetUserIds(
    targets: CampaignTarget[],
    manager?: any,
    createdById?: string,
  ): Promise<string[]> {
    const repository = (entity: any): Repository<any> =>
      manager ? manager.getRepository(entity) : this.campaignRepository.manager.getRepository(entity);
    const userIds = new Set<string>();
    const creator = createdById
      ? await repository(User).findOne({ where: { id: createdById } })
      : null;
    for (const target of targets) {
      if (target.targetType === TargetType.INDIVIDUAL) {
        userIds.add(target.targetId);
      } else if (target.targetType === TargetType.CLASS) {
        const group = await repository(ClassGroup).findOne({
          where: { id: target.targetId },
          relations: ['students', 'students.user'],
        });
        group?.students?.forEach((student) => student.user?.id && userIds.add(student.user.id));
      } else if (target.targetType === TargetType.SUBJECT) {
        const assignments = await repository(SubjectAssignment).find({
          where: { subjectId: target.targetId },
          relations: [
            'classGroup', 'classGroup.students', 'classGroup.students.user',
            'classGroups', 'classGroups.students', 'classGroups.students.user',
            'students', 'students.user', 'teacher', 'teacher.user',
          ],
        });
        const visibleAssignments = creator?.role === UserRole.TEACHER
          ? assignments.filter((assignment) => assignment.teacher?.user?.id === createdById)
          : assignments;
        for (const assignment of visibleAssignments) {
          const students = [
            ...(assignment.classGroup?.students || []),
            ...(assignment.classGroups || []).flatMap((group) => group.students || []),
            ...(assignment.students || []),
          ];
          students.forEach((student) => student.user?.id && userIds.add(student.user.id));
        }
      } else if (target.targetType === TargetType.GRADE_LEVEL) {
        const students = await repository(Student).find({
          where: { educationalLevel: { id: target.targetId } },
          relations: ['user'],
        });
        for (const student of students) {
          if (!student.user?.id) continue;
          if (creator?.role !== UserRole.TEACHER
            || await this.teacherAccess.canTeacherAccessStudent(createdById!, student.id)) {
            userIds.add(student.user.id);
          }
        }
      }
    }
    return [...userIds];
  }

  private async applyRoleBasedFilters(
    queryBuilder: any,
    userId: string,
    resolvedUser?: User,
  ): Promise<void> {
    const user = resolvedUser || await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new ForbiddenException('Usuario no válido');

    if (user.role === UserRole.ADMIN) return;
    if (user.role === UserRole.TEACHER) {
      queryBuilder.andWhere('campaign.createdById = :accessUserId', { accessUserId: userId });
      return;
    }
    if (user.role === UserRole.STUDENT) {
      queryBuilder.andWhere(
        'campaign.id IN (SELECT progress."campaignId" FROM assignment_progress progress WHERE progress."userId" = :accessUserId)',
        { accessUserId: userId },
      );
      return;
    }
    if (user.role === UserRole.FAMILY) {
      queryBuilder.andWhere(
        `campaign.id IN (
          SELECT progress."campaignId"
          FROM assignment_progress progress
          INNER JOIN students student ON student."userId" = progress."userId"
          INNER JOIN family_students family_student ON family_student."studentId" = student.id
          INNER JOIN families family ON family.id = family_student."familyId"
          WHERE family."primaryContactId" = :accessUserId
             OR family."secondaryContactId" = :accessUserId
        )`,
        { accessUserId: userId },
      );
      return;
    }

    queryBuilder.andWhere('1 = 0');
  }

  private applyFilters(queryBuilder: any, filters: CampaignFiltersDto): void {
    if (filters.search) {
      queryBuilder.andWhere(
        '(campaign.name ILIKE :search OR campaign.description ILIKE :search)',
        { search: `%${filters.search}%` },
      );
    }
    if (filters.status?.length) {
      queryBuilder.andWhere('campaign.status IN (:...statuses)', { statuses: filters.status });
    }
    if (filters.campaignType?.length) {
      queryBuilder.andWhere('campaign.campaignType IN (:...campaignTypes)', {
        campaignTypes: filters.campaignType,
      });
    }
    if (filters.createdById) {
      queryBuilder.andWhere('campaign.createdById = :createdById', {
        createdById: filters.createdById,
      });
    }
    if (filters.createdByIds?.length) {
      queryBuilder.andWhere('campaign.createdById IN (:...createdByIds)', {
        createdByIds: filters.createdByIds,
      });
    }
    this.applyDateRangeFilter(queryBuilder, 'createdAt', filters.createdAt);
    this.applyDateRangeFilter(queryBuilder, 'startDate', filters.startDate);
    this.applyDateRangeFilter(queryBuilder, 'startDate', {
      start: filters.startDateFrom,
      end: filters.startDateTo,
    });
    this.applyDateRangeFilter(queryBuilder, 'dueDate', filters.dueDate);

    const now = new Date();
    if (filters.isActive !== undefined) {
      const activeExpression = `campaign.status = :activeStatus
        AND campaign.startDate <= :now
        AND (campaign.endDate IS NULL OR campaign.endDate >= :now)`;
      queryBuilder.andWhere(filters.isActive ? `(${activeExpression})` : `NOT (${activeExpression})`, {
        activeStatus: CampaignStatus.ACTIVE,
        now,
      });
    }
    if (filters.isExpired !== undefined) {
      queryBuilder.andWhere(
        filters.isExpired ? 'campaign.endDate < :now' : '(campaign.endDate IS NULL OR campaign.endDate >= :now)',
        { now },
      );
    }
    if (filters.isDueSoon) {
      const dueSoon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      queryBuilder.andWhere('campaign.dueDate BETWEEN :now AND :dueSoon', { now, dueSoon });
    }
  }

  private applyDateRangeFilter(
    queryBuilder: any,
    field: 'createdAt' | 'startDate' | 'dueDate',
    range?: { start?: string; end?: string },
  ): void {
    if (range?.start) {
      queryBuilder.andWhere(`campaign.${field} >= :${field}Start`, {
        [`${field}Start`]: new Date(range.start),
      });
    }
    if (range?.end) {
      queryBuilder.andWhere(`campaign.${field} <= :${field}End`, {
        [`${field}End`]: new Date(range.end),
      });
    }
  }

  private applySort(queryBuilder: any, sortBy?: string, sortOrder?: string): void {
    const field = sortBy || 'createdAt';
    const order = (sortOrder || 'DESC') as 'ASC' | 'DESC';
    queryBuilder.orderBy(`campaign.${field}`, order);
  }

  private async calculateListAggregations(campaigns: AssignmentCampaign[]) {
    const campaignIds = campaigns.map((campaign) => campaign.id);
    const resources = campaignIds.length
      ? await this.campaignResourceRepository.find({
          where: { campaignId: In(campaignIds) },
          relations: ['resource'],
        })
      : [];
    const resourceTypeCounts = new Map<string, number>();
    for (const resource of resources) {
      const type = resource.resource?.type || 'UNKNOWN';
      resourceTypeCounts.set(type, (resourceTypeCounts.get(type) || 0) + 1);
    }
    const mostUsedResourceType = [...resourceTypeCounts.entries()]
      .sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const top = [...campaigns]
      .filter((campaign) => campaign.effectivenessScore !== null)
      .sort((a, b) => Number(b.effectivenessScore || 0) - Number(a.effectivenessScore || 0))[0];
    return {
      totalActive: campaigns.filter((campaign) => campaign.status === CampaignStatus.ACTIVE).length,
      totalCompleted: campaigns.filter((campaign) => campaign.status === CampaignStatus.COMPLETED).length,
      averageCompletionRate: campaigns.length
        ? Number((campaigns.reduce((sum, campaign) => sum + Number(campaign.completionRate || 0), 0) / campaigns.length).toFixed(2))
        : 0,
      totalTargetsAcrossAll: campaigns.reduce((sum, campaign) => sum + Number(campaign.totalTargets || 0), 0),
      mostUsedResourceType,
      topPerformingCampaign: top ? {
        id: top.id,
        name: top.name,
        effectivenessScore: Number(top.effectivenessScore || 0),
      } : null,
    };
  }

  private validateCampaignDates(data: { startDate?: string; endDate?: string; dueDate?: string }): void {
    const start = data.startDate ? new Date(data.startDate) : new Date();
    const end = data.endDate ? new Date(data.endDate) : null;
    const due = data.dueDate ? new Date(data.dueDate) : null;
    if (end && end < start) throw new BadRequestException('La fecha final no puede ser anterior a la inicial');
    if (due && due < start) throw new BadRequestException('La fecha límite no puede ser anterior a la inicial');
    if (end && due && due > end) throw new BadRequestException('La fecha límite no puede ser posterior a la fecha final');
  }
}
