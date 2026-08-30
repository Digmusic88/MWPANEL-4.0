/**
 * @archivo: progress-tracking.service.ts
 * @módulo: Assignments - Services
 * @función: Servicio para tracking detallado de progreso de asignaciones
 * @proyecto: MW Panel 2.0 - Sistema de Asignaciones Rediseñado
 * @fecha: 9 de agosto de 2025
 * @version: 1.0.0
 * 
 * DESCRIPCIÓN:
 * Servicio especializado en el seguimiento y análisis del progreso individual
 * de estudiantes en las asignaciones. Maneja métricas, engagement y analytics.
 * 
 * FUNCIONALIDADES:
 * - Tracking de actividad en tiempo real
 * - Cálculo de métricas de engagement
 * - Generación de reportes de progreso
 * - Análisis de efectividad de recursos
 * - Alertas y notificaciones automáticas
 * 
 * ESTADO: NUEVA IMPLEMENTACIÓN - STEP 2.2
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import {
  AssignmentProgress,
  ProgressStatus,
} from '../entities/assignment-progress.entity';
import { AssignmentCampaign, CampaignStatus } from '../entities/assignment-campaign.entity';
import { CampaignTarget, TargetType } from '../entities/campaign-target.entity';
import { CampaignResource } from '../entities/campaign-resource.entity';
import { User } from '../../users/entities/user.entity';

/**
 * DTO para registrar actividad
 */
export interface RecordActivityDto {
  campaignId: string;
  resourceId: string;
  activityType: 'VIEW' | 'DOWNLOAD' | 'INTERACTION' | 'TIME_SPENT' | 'COMPLETION';
  activityData: {
    duration?: number; // segundos
    pageViews?: number;
    interactions?: Array<{
      type: string;
      timestamp: Date;
      data: Record<string, any>;
    }>;
    completionPercentage?: number;
    contextData?: Record<string, any>;
  };
  timestamp: Date;
}

/**
 * DTO para marcar completado
 */
export interface MarkCompletionDto {
  campaignId: string;
  resourceId: string;
  completionData: {
    selfRating?: number; // 1-5
    feedback?: string;
    learningOutcomeAchieved?: boolean;
    difficultyPerceived?: number; // 1-5
    timeSpent: number; // segundos totales
    finalCompletionPercentage?: number;
  };
}

/**
 * Interface para dashboard de progreso de estudiante
 */
export interface StudentProgressDashboard {
  activeCampaigns: Array<{
    campaignId: string;
    name: string;
    dueDate?: Date;
    progressPercentage: number;
    resourcesCompleted: number;
    resourcesTotal: number;
    estimatedTimeRemaining: number; // minutos
    urgencyLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    nextResource?: {
      id: string;
      title: string;
      type: string;
      estimatedTime: number;
    };
  }>;
  completedCampaigns: Array<{
    campaignId: string;
    name: string;
    completedAt: Date;
    totalTimeSpent: number;
    avgRating: number;
    effectivenessScore: number;
  }>;
  upcomingDeadlines: Array<{
    campaignId: string;
    name: string;
    dueDate: Date;
    daysRemaining: number;
    progressPercentage: number;
    isOverdue: boolean;
  }>;
  achievements: Array<{
    type: 'COMPLETION' | 'SPEED' | 'ENGAGEMENT' | 'QUALITY';
    title: string;
    description: string;
    earnedAt: Date;
    icon: string;
  }>;
  overallStats: {
    totalCampaignsAssigned: number;
    totalCampaignsCompleted: number;
    averageCompletionTime: number;
    averageRating: number;
    totalTimeSpent: number;
    currentStreak: number;
  };
}

/**
 * Interface para reporte de progreso
 */
export interface ProgressReport {
  summary: {
    totalProgress: number;
    completedCampaigns: number;
    activeCampaigns: number;
    overdueCampaigns: number;
    averageEngagement: number;
  };
  campaignBreakdown: Array<{
    campaignId: string;
    name: string;
    progress: number;
    timeSpent: number;
    lastActivity: Date;
    status: ProgressStatus;
    resourceDetails: Array<{
      resourceId: string;
      title: string;
      status: ProgressStatus;
      timeSpent: number;
      completionPercentage: number;
      engagementScore: number;
    }>;
  }>;
  recommendations: Array<{
    type: 'FOCUS_AREA' | 'TIME_MANAGEMENT' | 'RESOURCE_DIFFICULTY' | 'ENGAGEMENT';
    title: string;
    description: string;
    actionItems: string[];
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
  }>;
  trends: {
    engagementTrend: 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';
    completionTrend: 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';
    timeManagementTrend: 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';
  };
}

@Injectable()
export class ProgressTrackingService {
  private readonly logger = new Logger(ProgressTrackingService.name);

  constructor(
    @InjectRepository(AssignmentProgress)
    private readonly progressRepository: Repository<AssignmentProgress>,
    @InjectRepository(AssignmentCampaign)
    private readonly campaignRepository: Repository<AssignmentCampaign>,
    @InjectRepository(CampaignTarget)
    private readonly targetRepository: Repository<CampaignTarget>,
    @InjectRepository(CampaignResource)
    private readonly campaignResourceRepository: Repository<CampaignResource>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async getRecentActivities(
    actorId: string,
    isAdmin: boolean,
    filters: { userId?: string; campaignId?: string; limit: number; offset: number },
  ) {
    const query = this.progressRepository
      .createQueryBuilder('progress')
      .leftJoinAndSelect('progress.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('progress.campaign', 'campaign')
      .leftJoinAndSelect('progress.resource', 'resource')
      .orderBy('progress.updatedAt', 'DESC')
      .skip(filters.offset)
      .take(filters.limit);

    if (!isAdmin) {
      query.andWhere('campaign.createdById = :actorId', { actorId });
    }
    if (filters.userId) {
      query.andWhere('progress.userId = :activityUserId', { activityUserId: filters.userId });
    }
    if (filters.campaignId) {
      query.andWhere('progress.campaignId = :activityCampaignId', { activityCampaignId: filters.campaignId });
    }

    const records = await query.getMany();
    return records.map((progress) => ({
      id: progress.id,
      type: progress.isCompleted ? 'assignment_completed' : 'progress_updated',
      title: progress.isCompleted ? 'Recurso completado' : 'Progreso actualizado',
      description: `${progress.user?.profile
        ? `${progress.user.profile.firstName} ${progress.user.profile.lastName}`.trim()
        : progress.user?.email || 'Alumno'} · ${progress.resource?.title || 'Recurso'}`,
      userId: progress.userId,
      campaignId: progress.campaignId,
      resourceId: progress.resourceId,
      createdAt: progress.updatedAt,
      priority: progress.isCompleted ? 'MEDIUM' : 'LOW',
      metadata: {
        percentage: Number(progress.completionPercentage || 0),
        campaignName: progress.campaign?.name,
        resourceName: progress.resource?.title,
      },
    }));
  }

  /**
   * Registrar actividad de usuario
   */
  async recordActivity(
    userId: string,
    activityData: RecordActivityDto,
  ): Promise<AssignmentProgress> {
    this.logger.log(
      `Recording activity for user ${userId} on campaign ${activityData.campaignId}`,
    );

    // Buscar o crear registro de progreso
    let progress = await this.progressRepository.findOne({
      where: {
        userId,
        campaignId: activityData.campaignId,
        resourceId: activityData.resourceId,
      },
    });

    if (!progress) {
      // Crear nuevo registro de progreso si no existe
      progress = this.progressRepository.create({
        userId,
        campaignId: activityData.campaignId,
        resourceId: activityData.resourceId,
        status: ProgressStatus.NOT_STARTED,
      });
    }

    // Registrar la actividad usando el método de la entidad
    progress.recordActivity({
      timeSpent: activityData.activityData.duration,
      interactionType: activityData.activityType,
      eventData: activityData.activityData,
    });

    // Actualizar porcentaje de completado si se proporciona
    if (activityData.activityData.completionPercentage !== undefined) {
      progress.updateCompletionPercentage(activityData.activityData.completionPercentage);
    }

    // Guardar progreso actualizado
    const savedProgress = await this.progressRepository.save(progress);

    // Actualizar métricas de la campaña y recursos
    await this.updateCampaignMetrics(activityData.campaignId);
    await this.updateResourceMetrics(activityData.campaignId, activityData.resourceId);

    this.logger.log(`Activity recorded successfully for user ${userId}`);
    return savedProgress;
  }

  /**
   * Marcar recurso como completado
   */
  async markAsCompleted(
    userId: string,
    completionData: MarkCompletionDto,
  ): Promise<AssignmentProgress> {
    this.logger.log(
      `Marking resource as completed for user ${userId} on campaign ${completionData.campaignId}`,
    );

    const progress = await this.progressRepository.findOne({
      where: {
        userId,
        campaignId: completionData.campaignId,
        resourceId: completionData.resourceId,
      },
    });

    if (!progress) {
      throw new NotFoundException('Registro de progreso no encontrado');
    }

    // Marcar como completado usando método de la entidad
    progress.markAsCompleted();

    // Añadir feedback del estudiante
    if (completionData.completionData.selfRating) {
      progress.addStudentFeedback(
        completionData.completionData.selfRating,
        completionData.completionData.feedback,
        completionData.completionData.difficultyPerceived,
        completionData.completionData.learningOutcomeAchieved,
      );
    }

    // Actualizar tiempo total empleado
    progress.timeSpent = completionData.completionData.timeSpent;

    const savedProgress = await this.progressRepository.save(progress);

    // Verificar si la campaña completa está terminada para este usuario
    await this.checkCampaignCompletion(userId, completionData.campaignId);

    // Actualizar métricas
    await this.updateCampaignMetrics(completionData.campaignId);
    await this.updateResourceMetrics(completionData.campaignId, completionData.resourceId);

    this.logger.log(`Resource marked as completed for user ${userId}`);
    return savedProgress;
  }

  /**
   * Obtener dashboard de progreso para estudiante
   */
  async getStudentProgressDashboard(studentId: string): Promise<StudentProgressDashboard> {
    this.logger.log(`Getting progress dashboard for student ${studentId}`);

    // Obtener campañas activas
    const activeCampaigns = await this.getActiveCampaignsForStudent(studentId);
    
    // Obtener campañas completadas
    const completedCampaigns = await this.getCompletedCampaignsForStudent(studentId);
    
    // Obtener próximas fechas límite
    const upcomingDeadlines = await this.getUpcomingDeadlinesForStudent(studentId);
    
    // Obtener logros
    const achievements = await this.getAchievementsForStudent(studentId);
    
    // Obtener estadísticas generales
    const overallStats = await this.getOverallStatsForStudent(studentId);

    return {
      activeCampaigns,
      completedCampaigns,
      upcomingDeadlines,
      achievements,
      overallStats,
    };
  }

  /**
   * Generar reporte de progreso detallado
   */
  async generateProgressReport(
    userIds: string[],
    campaignIds?: string[],
    dateRange?: { start: Date; end: Date },
  ): Promise<ProgressReport> {
    this.logger.log(`Generating progress report for ${userIds.length} users`);

    const whereConditions: any = {
      userId: In(userIds),
    };

    if (campaignIds?.length) {
      whereConditions.campaignId = In(campaignIds);
    }

    if (dateRange) {
      whereConditions.createdAt = Between(dateRange.start, dateRange.end);
    }

    const progressRecords = await this.progressRepository.find({
      where: whereConditions,
      relations: ['campaign', 'resource', 'user'],
      order: { createdAt: 'DESC' },
    });

    // Calcular resumen
    const summary = this.calculateProgressSummary(progressRecords);
    
    // Desglose por campaña
    const campaignBreakdown = await this.calculateCampaignBreakdown(progressRecords);
    
    // Generar recomendaciones
    const recommendations = this.generateRecommendations(progressRecords);
    
    // Analizar tendencias
    const trends = this.analyzeTrends(progressRecords);

    return {
      summary,
      campaignBreakdown,
      recommendations,
      trends,
    };
  }

  async getAggregateProgressMetrics(
    requesterId: string,
    isAdmin: boolean,
    filters: {
      userIds?: string[];
      campaignIds?: string[];
      startDate?: Date;
      endDate?: Date;
      groupBy?: 'day' | 'week' | 'month';
    },
  ) {
    let campaignIds = filters.campaignIds;
    if (!isAdmin) {
      const ownedCampaigns = await this.campaignRepository.find({
        where: { createdById: requesterId },
        select: ['id'],
      });
      const ownedIds = new Set(ownedCampaigns.map((campaign) => campaign.id));
      campaignIds = campaignIds?.length
        ? campaignIds.filter((id) => ownedIds.has(id))
        : [...ownedIds];
    }

    if (campaignIds && campaignIds.length === 0) {
      return this.buildAggregateMetrics([], filters);
    }
    const where: any = {};
    if (campaignIds?.length) where.campaignId = In(campaignIds);
    if (filters.userIds?.length) where.userId = In(filters.userIds);
    if (filters.startDate || filters.endDate) {
      where.createdAt = Between(filters.startDate || new Date(0), filters.endDate || new Date());
    }
    const records = await this.progressRepository.find({
      where,
      relations: ['campaign', 'resource'],
      order: { createdAt: 'ASC' },
    });
    return this.buildAggregateMetrics(records, filters);
  }

  private buildAggregateMetrics(
    records: AssignmentProgress[],
    filters: { startDate?: Date; endDate?: Date; groupBy?: 'day' | 'week' | 'month' },
  ) {
    const average = (values: number[]) => values.length
      ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2))
      : 0;
    const periodKey = (date: Date) => {
      const value = new Date(date);
      if (filters.groupBy === 'month') return value.toISOString().slice(0, 7);
      if (filters.groupBy === 'week') {
        const monday = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        return monday.toISOString().slice(0, 10);
      }
      return value.toISOString().slice(0, 10);
    };
    const timeSeries = new Map<string, AssignmentProgress[]>();
    const resources = new Map<string, AssignmentProgress[]>();
    const hours = new Map<number, number>();
    const weekdays = new Map<string, number>();
    const users = new Map<string, AssignmentProgress[]>();
    const resourceTypes = new Map<string, AssignmentProgress[]>();
    for (const record of records) {
      const key = periodKey(record.createdAt);
      timeSeries.set(key, [...(timeSeries.get(key) || []), record]);
      resources.set(record.resourceId, [...(resources.get(record.resourceId) || []), record]);
      users.set(record.userId, [...(users.get(record.userId) || []), record]);
      const resourceType = record.resource?.type || 'unknown';
      resourceTypes.set(resourceType, [...(resourceTypes.get(resourceType) || []), record]);
      const activityCount = Number(record.viewCount || 0) + Number(record.interactionCount || 0);
      const activityDate = new Date(record.updatedAt || record.createdAt);
      hours.set(activityDate.getUTCHours(), (hours.get(activityDate.getUTCHours()) || 0) + activityCount);
      const weekday = activityDate.toLocaleDateString('es-ES', { weekday: 'long', timeZone: 'UTC' });
      weekdays.set(weekday, (weekdays.get(weekday) || 0) + activityCount);
    }
    return {
      timeRange: {
        start: filters.startDate || records[0]?.createdAt || null,
        end: filters.endDate || records[records.length - 1]?.createdAt || null,
        groupBy: filters.groupBy || 'day',
      },
      aggregatedMetrics: {
        totalActivities: records.reduce((sum, record) =>
          sum + Number(record.viewCount || 0) + Number(record.interactionCount || 0) + Number(record.downloadCount || 0), 0),
        averageCompletionRate: average(records.map((record) => Number(record.completionPercentage || 0))),
        averageEngagementScore: average(records
          .filter((record) => record.engagementScore !== null)
          .map((record) => Number(record.engagementScore))),
        totalTimeSpent: records.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0),
        uniqueParticipants: new Set(records.map((record) => record.userId)).size,
      },
      timeSeriesData: [...timeSeries.entries()].map(([period, values]) => ({
        period,
        activities: values.reduce((sum, record) => sum + Number(record.viewCount || 0) + Number(record.interactionCount || 0), 0),
        averageCompletion: average(values.map((record) => Number(record.completionPercentage || 0))),
        averageEngagement: average(values.filter((record) => record.engagementScore !== null)
          .map((record) => Number(record.engagementScore))),
        totalTimeSpent: values.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0),
        participants: new Set(values.map((record) => record.userId)).size,
      })),
      campaignBreakdown: [...new Map(records.map((record) => [record.campaignId, record.campaign])).values()]
        .filter(Boolean)
        .map((campaign) => ({
          campaignId: campaign.id,
          name: campaign.name,
          participants: new Set(records.filter((record) => record.campaignId === campaign.id).map((record) => record.userId)).size,
          completionRate: average(records.filter((record) => record.campaignId === campaign.id)
            .map((record) => Number(record.completionPercentage || 0))),
        })),
      resourceEffectiveness: [...resources.entries()].map(([resourceId, values]) => ({
        resourceId,
        title: values[0]?.resource?.title || 'Recurso',
        completionRate: average(values.map((record) => Number(record.completionPercentage || 0))),
        engagementScore: average(values.filter((record) => record.engagementScore !== null)
          .map((record) => Number(record.engagementScore))),
      })),
      activityPatterns: {
        peakHours: [...hours.entries()]
          .map(([hour, activities]) => ({ hour, activities }))
          .sort((a, b) => b.activities - a.activities)
          .slice(0, 5),
        peakDays: [...weekdays.entries()]
          .map(([day, activities]) => ({ day, activities }))
          .sort((a, b) => b.activities - a.activities),
      },
      resourceTypeEngagement: [...resourceTypes.entries()].map(([type, values]) => ({
        type,
        engagementScore: average(values.filter((record) => record.engagementScore !== null)
          .map((record) => Number(record.engagementScore))),
        records: values.length,
      })),
      userSegmentation: [...users.values()].reduce((segments, values) => {
        const score = average(values.filter((record) => record.engagementScore !== null)
          .map((record) => Number(record.engagementScore)));
        if (score >= 70) segments.highEngagement += 1;
        else if (score >= 40) segments.mediumEngagement += 1;
        else segments.lowEngagement += 1;
        return segments;
      }, { highEngagement: 0, mediumEngagement: 0, lowEngagement: 0 }),
    };
  }

  /**
   * Obtener progreso de una campaña específica
   */
  async getCampaignProgress(
    campaignId: string,
    includeIndividualProgress = false,
  ) {
    this.logger.log(`Getting campaign progress for campaign ${campaignId}`);

    const campaign = await this.campaignRepository.findOne({
      where: { id: campaignId },
      relations: ['campaignTargets', 'campaignResources'],
    });

    if (!campaign) {
      throw new NotFoundException('Campaña no encontrada');
    }

    // Obtener todos los registros de progreso para esta campaña
    const progressRecords = await this.progressRepository.find({
      where: { campaignId },
      relations: includeIndividualProgress ? ['user', 'resource'] : [],
    });

    // Calcular métricas agregadas
    const totalRecords = progressRecords.length;
    const byUser = new Map<string, AssignmentProgress[]>();
    for (const progress of progressRecords) {
      byUser.set(progress.userId, [...(byUser.get(progress.userId) || []), progress]);
    }
    const totalParticipants = byUser.size;
    const completedParticipants = [...byUser.values()]
      .filter((records) => records.length > 0 && records.every((record) => record.isCompleted)).length;
    const inProgressParticipants = [...byUser.values()]
      .filter((records) => records.some((record) => record.status === ProgressStatus.IN_PROGRESS)).length;

    const averageCompletionPercentage = totalRecords > 0 
      ? progressRecords.reduce((sum, p) => sum + p.completionPercentage, 0) / totalRecords
      : 0;

    const averageEngagement = totalRecords > 0
      ? progressRecords
          .filter(p => p.engagementScore !== null)
          .reduce((sum, p) => sum + (p.engagementScore || 0), 0) / 
        progressRecords.filter(p => p.engagementScore !== null).length
      : 0;

    const result = {
      campaign,
      metrics: {
        totalParticipants,
        completedParticipants,
        inProgressParticipants,
        completionRate: totalParticipants > 0 ? (completedParticipants / totalParticipants) * 100 : 0,
        averageCompletionPercentage,
        averageEngagement: averageEngagement || 0,
        totalTimeSpent: progressRecords.reduce((sum, p) => sum + p.timeSpent, 0),
        averageTimeSpent: totalParticipants > 0
          ? progressRecords.reduce((sum, p) => sum + p.timeSpent, 0) / totalParticipants
          : 0,
      },
      individualProgress: includeIndividualProgress ? progressRecords : undefined,
    };

    return result;
  }

  // === MÉTODOS PRIVADOS ===

  private async updateCampaignMetrics(campaignId: string): Promise<void> {
    const progressRecords = await this.progressRepository.find({
      where: { campaignId },
    });

    if (progressRecords.length === 0) return;

    const completedCount = progressRecords.filter(p => p.isCompleted).length;
    const completionRate = (completedCount / progressRecords.length) * 100;

    const avgTimeToComplete = completedCount > 0
      ? progressRecords
          .filter(p => p.isCompleted)
          .reduce((sum, p) => sum + p.timeSpent, 0) / completedCount
      : null;

    const avgEngagement = progressRecords
      .filter(p => p.engagementScore !== null)
      .reduce((sum, p) => sum + (p.engagementScore || 0), 0) / 
      progressRecords.filter(p => p.engagementScore !== null).length || 0;

    // Actualizar métricas en la campaña
    await this.campaignRepository.update(campaignId, {
      completionRate: Number(completionRate.toFixed(2)),
      avgTimeToComplete: avgTimeToComplete ? Number(avgTimeToComplete.toFixed(2)) : null,
      effectivenessScore: Number(avgEngagement.toFixed(2)),
    });
  }

  private async updateResourceMetrics(campaignId: string, resourceId: string): Promise<void> {
    const progressRecords = await this.progressRepository.find({
      where: { campaignId, resourceId },
    });

    if (progressRecords.length === 0) return;

    const viewsCount = progressRecords.reduce((sum, p) => sum + p.viewCount, 0);
    const completionsCount = progressRecords.filter(p => p.isCompleted).length;
    const avgTimeSpent = progressRecords.length > 0
      ? progressRecords.reduce((sum, p) => sum + p.timeSpent, 0) / progressRecords.length
      : 0;

    const ratings = progressRecords
      .map((progress) => progress.averageRating)
      .filter((rating): rating is number => rating !== null);
    await this.campaignResourceRepository.update(
      { campaignId, resourceId },
      {
        viewsCount,
        completionsCount,
        avgTimeSpent: Number(avgTimeSpent.toFixed(2)),
        avgRating: ratings.length
          ? Number((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(2))
          : null,
        completionRate: Number(((completionsCount / progressRecords.length) * 100).toFixed(2)),
      },
    );
  }

  private async checkCampaignCompletion(userId: string, campaignId: string): Promise<void> {
    // Verificar si el usuario ha completado todos los recursos requeridos de la campaña
    const campaignResources = await this.campaignResourceRepository.find({
      where: { campaignId, isRequired: true },
    });

    const userProgress = await this.progressRepository.find({
      where: { userId, campaignId },
    });

    const requiredResourceIds = campaignResources.map(cr => cr.resourceId);
    const completedResourceIds = userProgress
      .filter(p => p.isCompleted)
      .map(p => p.resourceId);

    const allRequiredCompleted = requiredResourceIds.every(id => 
      completedResourceIds.includes(id),
    );

    if (!requiredResourceIds.length || !allRequiredCompleted) return;

    const individualTarget = await this.targetRepository.findOne({
      where: {
        campaignId,
        targetType: TargetType.INDIVIDUAL,
        targetId: userId,
      },
    });
    if (individualTarget && !individualTarget.isCompleted) {
      individualTarget.markAsCompleted();
      await this.targetRepository.save(individualTarget);
    }

    this.logger.log(`User ${userId} completed campaign ${campaignId}`);
  }

  private async getActiveCampaignsForStudent(studentId: string) {
    const grouped = await this.getStudentCampaignProgress(studentId);
    const now = new Date();
    return grouped
      .filter(({ campaign, records }) =>
        campaign.status === CampaignStatus.ACTIVE
        && (!campaign.endDate || new Date(campaign.endDate) >= now)
        && !records.every((record) => record.isCompleted),
      )
      .map(({ campaign, records }) => {
        const resources = campaign.campaignResources || [];
        const completedIds = new Set(records.filter((record) => record.isCompleted).map((record) => record.resourceId));
        const next = resources
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .find((resource) => !completedIds.has(resource.resourceId));
        const total = resources.length || records.length;
        const completed = records.filter((record) => record.isCompleted).length;
        return {
          campaignId: campaign.id,
          name: campaign.name,
          dueDate: campaign.dueDate,
          progressPercentage: total > 0
            ? Number((records.reduce((sum, record) => sum + Number(record.completionPercentage || 0), 0) / total).toFixed(2))
            : 0,
          resourcesCompleted: completed,
          resourcesTotal: total,
          estimatedTimeRemaining: resources
            .filter((resource) => !completedIds.has(resource.resourceId))
            .reduce((sum, resource) => sum + Number(resource.estimatedTime || 0), 0),
          urgencyLevel: campaign.urgencyLevel,
          nextResource: next ? {
            id: next.resourceId,
            title: next.resource?.title || 'Recurso',
            type: next.resource?.type || 'resource',
            estimatedTime: Number(next.estimatedTime || 0),
          } : undefined,
        };
      });
  }

  private async getCompletedCampaignsForStudent(studentId: string) {
    const grouped = await this.getStudentCampaignProgress(studentId);
    return grouped
      .filter(({ records }) => records.length > 0 && records.every((record) => record.isCompleted))
      .map(({ campaign, records }) => {
        const ratings = records.map((record) => record.averageRating).filter((value): value is number => value !== null);
        return {
          campaignId: campaign.id,
          name: campaign.name,
          completedAt: new Date(Math.max(...records.map((record) => new Date(record.completedAt || record.updatedAt).getTime()))),
          totalTimeSpent: records.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0),
          avgRating: ratings.length ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)) : 0,
          effectivenessScore: Number(campaign.effectivenessScore || 0),
        };
      });
  }

  private async getUpcomingDeadlinesForStudent(studentId: string) {
    const active = await this.getActiveCampaignsForStudent(studentId);
    const now = Date.now();
    return active
      .filter((campaign) => campaign.dueDate)
      .map((campaign) => ({
        campaignId: campaign.campaignId,
        name: campaign.name,
        dueDate: campaign.dueDate as Date,
        daysRemaining: Math.ceil((new Date(campaign.dueDate as Date).getTime() - now) / 86_400_000),
        progressPercentage: campaign.progressPercentage,
        isOverdue: new Date(campaign.dueDate as Date).getTime() < now,
      }))
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  }

  private async getAchievementsForStudent(studentId: string) {
    const completedCampaigns = await this.getCompletedCampaignsForStudent(studentId);
    return completedCampaigns.flatMap((campaign) => {
      const achievements: StudentProgressDashboard['achievements'] = [{
        type: 'COMPLETION',
        title: 'Campaña completada',
        description: `Completó "${campaign.name}"`,
        earnedAt: campaign.completedAt,
        icon: 'check-circle',
      }];
      if (campaign.avgRating >= 4) {
        achievements.push({
          type: 'QUALITY',
          title: 'Trabajo de calidad',
          description: `Alcanzó una valoración media de ${campaign.avgRating} en "${campaign.name}"`,
          earnedAt: campaign.completedAt,
          icon: 'star',
        });
      }
      return achievements;
    }).sort((a, b) => b.earnedAt.getTime() - a.earnedAt.getTime());
  }

  private async getOverallStatsForStudent(studentId: string) {
    const grouped = await this.getStudentCampaignProgress(studentId);
    const records = grouped.flatMap((entry) => entry.records);
    const completedCampaigns = grouped.filter((entry) => entry.records.length > 0 && entry.records.every((record) => record.isCompleted));
    const ratings = records.map((record) => record.averageRating).filter((value): value is number => value !== null);
    const completedRecords = records.filter((record) => record.isCompleted);
    const completedDays = [...new Set(completedRecords
      .map((record) => record.completedAt)
      .filter(Boolean)
      .map((date) => new Date(date as Date).toISOString().slice(0, 10)))]
      .sort()
      .reverse();
    let currentStreak = 0;
    if (completedDays.length > 0) {
      const cursor = new Date(`${completedDays[0]}T00:00:00.000Z`);
      for (const day of completedDays) {
        if (day !== cursor.toISOString().slice(0, 10)) break;
        currentStreak += 1;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      }
    }
    return {
      totalCampaignsAssigned: grouped.length,
      totalCampaignsCompleted: completedCampaigns.length,
      averageCompletionTime: completedRecords.length
        ? Number((completedRecords.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0) / completedRecords.length).toFixed(2))
        : 0,
      averageRating: ratings.length
        ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2))
        : 0,
      totalTimeSpent: records.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0),
      currentStreak,
    };
  }

  private async getStudentCampaignProgress(studentId: string) {
    const records = await this.progressRepository.find({
      where: { userId: studentId },
      relations: ['campaign', 'campaign.campaignResources', 'campaign.campaignResources.resource', 'resource'],
      order: { createdAt: 'DESC' },
    });
    const grouped = new Map<string, { campaign: AssignmentCampaign; records: AssignmentProgress[] }>();
    for (const record of records) {
      if (!record.campaign) continue;
      const entry = grouped.get(record.campaignId) || { campaign: record.campaign, records: [] };
      entry.records.push(record);
      grouped.set(record.campaignId, entry);
    }
    return [...grouped.values()];
  }

  private calculateProgressSummary(progressRecords: AssignmentProgress[]) {
    const total = progressRecords.length;
    const campaigns = new Map<string, AssignmentProgress[]>();
    for (const progress of progressRecords) {
      campaigns.set(progress.campaignId, [...(campaigns.get(progress.campaignId) || []), progress]);
    }
    const completed = [...campaigns.values()]
      .filter((records) => records.length > 0 && records.every((record) => record.isCompleted)).length;
    const active = [...campaigns.values()]
      .filter((records) => records.some((record) => record.status === ProgressStatus.IN_PROGRESS)).length;
    
    return {
      totalProgress: total > 0
        ? Number((progressRecords.reduce((sum, progress) => sum + Number(progress.completionPercentage || 0), 0) / total).toFixed(2))
        : 0,
      completedCampaigns: completed,
      activeCampaigns: active,
      overdueCampaigns: new Set(progressRecords
        .filter((progress) => progress.campaign?.dueDate
          && new Date(progress.campaign.dueDate).getTime() < Date.now()
          && !progress.isCompleted)
        .map((progress) => progress.campaignId)).size,
      averageEngagement: progressRecords.filter((progress) => progress.engagementScore !== null).length
        ? Number((progressRecords
            .filter((progress) => progress.engagementScore !== null)
            .reduce((sum, progress) => sum + Number(progress.engagementScore), 0)
          / progressRecords.filter((progress) => progress.engagementScore !== null).length).toFixed(2))
        : 0,
    };
  }

  private async calculateCampaignBreakdown(progressRecords: AssignmentProgress[]) {
    const campaigns = new Map<string, AssignmentProgress[]>();
    for (const progress of progressRecords) {
      campaigns.set(progress.campaignId, [...(campaigns.get(progress.campaignId) || []), progress]);
    }
    return [...campaigns.entries()].map(([campaignId, records]) => ({
      campaignId,
      name: records[0]?.campaign?.name || 'Campaña',
      progress: Number((records.reduce((sum, record) => sum + Number(record.completionPercentage || 0), 0) / records.length).toFixed(2)),
      timeSpent: records.reduce((sum, record) => sum + Number(record.timeSpent || 0), 0),
      lastActivity: new Date(Math.max(...records.map((record) => new Date(record.lastAccessedAt || record.updatedAt).getTime()))),
      status: records.every((record) => record.isCompleted) ? ProgressStatus.COMPLETED : ProgressStatus.IN_PROGRESS,
      resourceDetails: records.map((record) => ({
        resourceId: record.resourceId,
        title: record.resource?.title || 'Recurso',
        status: record.status,
        timeSpent: Number(record.timeSpent || 0),
        completionPercentage: Number(record.completionPercentage || 0),
        engagementScore: Number(record.engagementScore || 0),
      })),
    }));
  }

  private generateRecommendations(progressRecords: AssignmentProgress[]) {
    if (progressRecords.length === 0) return [];
    const recommendations: ProgressReport['recommendations'] = [];
    const average = (values: number[]) => values.length
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : 0;
    const incomplete = progressRecords.filter((record) => !record.isCompleted);
    const averageCompletion = average(progressRecords.map((record) => Number(record.completionPercentage || 0)));
    const engagementValues = progressRecords
      .filter((record) => record.engagementScore !== null)
      .map((record) => Number(record.engagementScore));
    const overdue = incomplete.filter((record) => record.campaign?.dueDate
      && new Date(record.campaign.dueDate).getTime() < Date.now());

    if (overdue.length > 0) {
      recommendations.push({
        type: 'TIME_MANAGEMENT',
        title: 'Priorizar campañas vencidas',
        description: `${new Set(overdue.map((record) => record.campaignId)).size} campaña(s) tienen recursos pendientes fuera de plazo.`,
        actionItems: ['Revisar primero los recursos vencidos', 'Ajustar fechas o apoyos cuando proceda'],
        priority: 'HIGH',
      });
    }
    if (averageCompletion < 60 && incomplete.length > 0) {
      recommendations.push({
        type: 'FOCUS_AREA',
        title: 'Reforzar la finalización',
        description: `El progreso medio observado es ${averageCompletion.toFixed(1)}%.`,
        actionItems: ['Dividir los recursos pendientes en objetivos breves', 'Revisar bloqueos con el alumnado'],
        priority: averageCompletion < 30 ? 'HIGH' : 'MEDIUM',
      });
    }
    const averageEngagement = average(engagementValues);
    if (engagementValues.length > 0 && averageEngagement < 50) {
      recommendations.push({
        type: 'ENGAGEMENT',
        title: 'Revisar la implicación',
        description: `La puntuación media de implicación es ${averageEngagement.toFixed(1)} sobre 100.`,
        actionItems: ['Revisar la adecuación de los recursos', 'Solicitar retroalimentación al alumnado'],
        priority: 'MEDIUM',
      });
    }
    return recommendations;
  }

  private analyzeTrends(progressRecords: AssignmentProgress[]) {
    if (progressRecords.length < 4) {
      return {
        engagementTrend: 'INSUFFICIENT_DATA' as const,
        completionTrend: 'INSUFFICIENT_DATA' as const,
        timeManagementTrend: 'INSUFFICIENT_DATA' as const,
      };
    }
    const ordered = [...progressRecords].sort((a, b) =>
      new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
    const split = Math.floor(ordered.length / 2);
    const earlier = ordered.slice(0, split);
    const later = ordered.slice(split);
    const average = (records: AssignmentProgress[], selector: (record: AssignmentProgress) => number) =>
      records.reduce((sum, record) => sum + selector(record), 0) / records.length;
    const classify = (before: number, after: number, inverse = false) => {
      const delta = (after - before) * (inverse ? -1 : 1);
      if (delta > 2) return 'IMPROVING' as const;
      if (delta < -2) return 'DECLINING' as const;
      return 'STABLE' as const;
    };
    const engagement = (record: AssignmentProgress) => Number(record.engagementScore || 0);
    const completion = (record: AssignmentProgress) => Number(record.completionPercentage || 0);
    const timePerCompletion = (record: AssignmentProgress) => {
      const completed = Number(record.completionPercentage || 0);
      return completed > 0 ? Number(record.timeSpent || 0) / completed : 0;
    };
    return {
      engagementTrend: classify(average(earlier, engagement), average(later, engagement)),
      completionTrend: classify(average(earlier, completion), average(later, completion)),
      timeManagementTrend: classify(
        average(earlier, timePerCompletion),
        average(later, timePerCompletion),
        true,
      ),
    };
  }
}
