/**
 * @archivo: progress-tracking.controller.ts
 * @módulo: Assignments - Controllers
 * @función: Controlador especializado para tracking de progreso y analytics
 * @proyecto: MW Panel 2.0 - Sistema de Asignaciones Rediseñado
 * @fecha: 9 de agosto de 2025
 * @version: 1.0.0
 * 
 * DESCRIPCIÓN:
 * Controlador especializado en operaciones de seguimiento de progreso, analytics
 * y métricas de engagement. Complementa al controlador principal de campañas.
 * 
 * FUNCIONALIDADES:
 * - Endpoints de tracking de actividad
 * - Dashboards personalizados por rol
 * - Analytics y reportes avanzados
 * - Métricas de engagement en tiempo real
 * - Alertas y notificaciones automáticas
 * 
 * ESTADO: NUEVA IMPLEMENTACIÓN - STEP 2.3
 */

import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  HttpStatus,
  ParseUUIDPipe,
  ValidationPipe,
  UsePipes,
  Logger,
  HttpCode,
  ForbiddenException,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { 
  ProgressTrackingService, 
  StudentProgressDashboard, 
  ProgressReport, 
  RecordActivityDto, 
  MarkCompletionDto 
} from '../services/progress-tracking.service';
import { TeacherAccessService } from '../../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../../common/family-access/family-access.service';
import { Student } from '../../students/entities/student.entity';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Interface para request autenticado
 */
interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    email: string;
    role: string;
  };
}

/**
 * DTOs para endpoints específicos
 */
export class BatchActivityDto {
  activities: RecordActivityDto[];
  userId?: string; // Para admins que registran actividad de otros
}

export class ProgressMetricsQueryDto {
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  userIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  campaignIds?: string[];

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  includeDetailedMetrics?: boolean;

  @IsOptional()
  @IsIn(['day', 'week', 'month'])
  groupBy?: 'day' | 'week' | 'month';
}

export class RecentActivitiesQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @IsUUID('4')
  campaignId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}

export class AlertConfigDto {
  userId: string;
  campaignId: string;
  alertType: 'OVERDUE' | 'LOW_ENGAGEMENT' | 'COMPLETION_MILESTONE' | 'TIME_REMINDER';
  thresholds: {
    overdueHours?: number;
    minEngagementScore?: number;
    completionPercentage?: number;
    reminderHours?: number;
  };
  notificationMethods: ('EMAIL' | 'IN_APP' | 'PUSH')[];
  isActive: boolean;
}

@ApiTags('Progress Tracking')
@ApiBearerAuth()
@Controller('assignments/progress')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class ProgressTrackingController {
  private readonly logger = new Logger(ProgressTrackingController.name);

  constructor(
    private readonly progressService: ProgressTrackingService,
    private readonly teacherAccess: TeacherAccessService,
    private readonly familyAccess: FamilyAccessService,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
  ) {}

  // === ENDPOINTS DE TRACKING DE ACTIVIDAD ===

  /**
   * Registrar actividad individual
   */
  @Post('activity')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ 
    summary: 'Registrar actividad individual',
    description: 'Registra una actividad específica del usuario en tiempo real.'
  })
  @ApiBody({ 
    schema: {
      type: 'object',
      properties: {
        campaignId: { type: 'string', description: 'UUID de la campaña' },
        resourceId: { type: 'string', description: 'UUID del recurso' },
        activityType: { 
          type: 'string', 
          enum: ['VIEW', 'DOWNLOAD', 'INTERACTION', 'TIME_SPENT', 'COMPLETION'],
          description: 'Tipo de actividad'
        },
        activityData: {
          type: 'object',
          properties: {
            duration: { type: 'number', description: 'Duración en segundos' },
            pageViews: { type: 'number', description: 'Número de vistas' },
            interactions: { type: 'array', description: 'Lista de interacciones detalladas' },
            completionPercentage: { type: 'number', minimum: 0, maximum: 100 },
            contextData: { type: 'object', description: 'Datos contextuales adicionales' }
          }
        },
        timestamp: { type: 'string', format: 'date-time', description: 'Timestamp de la actividad' }
      },
      required: ['campaignId', 'resourceId', 'activityType', 'activityData']
    }
  })
  @ApiResponse({
    status: 201,
    description: 'Actividad registrada exitosamente',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Actividad registrada exitosamente' },
        data: {
          type: 'object',
          properties: {
            progressId: { type: 'string' },
            engagementScore: { type: 'number' },
            completionPercentage: { type: 'number' },
            timeSpent: { type: 'number' }
          }
        }
      }
    }
  })
  async recordActivity(
    @Body() activityData: RecordActivityDto,
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Recording activity for user ${req.user.userId}: ${activityData.activityType}`);

    const result = await this.progressService.recordActivity(
      req.user.userId,
      {
        ...activityData,
        timestamp: activityData.timestamp || new Date(),
      },
    );

    return {
      success: true,
      message: 'Actividad registrada exitosamente',
      data: {
        progressId: result.id,
        engagementScore: result.engagementScore,
        completionPercentage: result.completionPercentage,
        timeSpent: result.timeSpent,
      },
    };
  }

  /**
   * Registrar múltiples actividades (batch)
   */
  @Post('activity/batch')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ 
    summary: 'Registrar múltiples actividades',
    description: 'Registra múltiples actividades de forma masiva para optimizar rendimiento.'
  })
  @ApiBody({ 
    type: BatchActivityDto,
    description: 'Lista de actividades a registrar'
  })
  @ApiResponse({
    status: 201,
    description: 'Actividades registradas exitosamente',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Actividades registradas exitosamente' },
        data: {
          type: 'object',
          properties: {
            processed: { type: 'number', description: 'Número de actividades procesadas' },
            successful: { type: 'number', description: 'Número de actividades exitosas' },
            errors: { type: 'array', description: 'Lista de errores si los hubiera' }
          }
        }
      }
    }
  })
  async recordBatchActivity(
    @Body() batchData: BatchActivityDto,
    @Request() req: AuthenticatedRequest,
  ) {
    const targetUserId = batchData.userId || req.user.userId;
    this.logger.log(`Recording batch activity for user ${targetUserId}: ${batchData.activities.length} activities`);

    const results = {
      processed: batchData.activities.length,
      successful: 0,
      errors: [] as any[],
    };

    for (const activity of batchData.activities) {
      try {
        await this.progressService.recordActivity(targetUserId, {
          ...activity,
          timestamp: activity.timestamp || new Date(),
        });
        results.successful++;
      } catch (error) {
        results.errors.push({
          activity,
          error: error.message,
        });
      }
    }

    return {
      success: true,
      message: 'Actividades registradas exitosamente',
      data: results,
    };
  }

  /**
   * Marcar recurso como completado
   */
  @Post('completion')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ 
    summary: 'Marcar recurso como completado',
    description: 'Marca un recurso como completado con feedback y evaluación del estudiante.'
  })
  @ApiBody({ 
    schema: {
      type: 'object',
      properties: {
        campaignId: { type: 'string', description: 'UUID de la campaña' },
        resourceId: { type: 'string', description: 'UUID del recurso' },
        completionData: {
          type: 'object',
          properties: {
            selfRating: { type: 'number', minimum: 1, maximum: 5, description: 'Auto-evaluación del estudiante' },
            feedback: { type: 'string', maxLength: 1000, description: 'Comentario del estudiante' },
            learningOutcomeAchieved: { type: 'boolean', description: 'Objetivo de aprendizaje logrado' },
            difficultyPerceived: { type: 'number', minimum: 1, maximum: 5, description: 'Dificultad percibida' },
            timeSpent: { type: 'number', minimum: 0, description: 'Tiempo total empleado en segundos' },
            finalCompletionPercentage: { type: 'number', minimum: 0, maximum: 100, description: 'Porcentaje final completado' }
          },
          required: ['timeSpent']
        }
      },
      required: ['campaignId', 'resourceId', 'completionData']
    }
  })
  @ApiResponse({
    status: 201,
    description: 'Recurso marcado como completado exitosamente',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Recurso completado exitosamente' },
        data: {
          type: 'object',
          properties: {
            progressId: { type: 'string' },
            campaignCompleted: { type: 'boolean', description: 'Si la campaña completa fue terminada' }
          }
        }
      }
    }
  })
  async markAsCompleted(
    @Body() completionData: MarkCompletionDto,
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Marking completion for user ${req.user.userId}: ${completionData.resourceId}`);

    const result = await this.progressService.markAsCompleted(
      req.user.userId,
      completionData,
    );

    return {
      success: true,
      message: 'Recurso completado exitosamente',
      data: {
        progressId: result.id,
        campaignCompleted: result.isCompleted,
      },
    };
  }

  // === ENDPOINTS DE DASHBOARDS ===

  /**
   * Dashboard de progreso individual
   */
  @Get('dashboard/:userId')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  @ApiOperation({ 
    summary: 'Dashboard de progreso individual',
    description: 'Dashboard completo con campañas activas, completadas, logros y estadísticas.'
  })
  @ApiParam({ 
    name: 'userId', 
    type: 'string', 
    description: 'UUID del usuario (o "me" para el usuario actual)' 
  })
  @ApiResponse({
    status: 200,
    description: 'Dashboard obtenido exitosamente',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {
          type: 'object',
          properties: {
            activeCampaigns: { type: 'array' },
            completedCampaigns: { type: 'array' },
            upcomingDeadlines: { type: 'array' },
            achievements: { type: 'array' },
            overallStats: {
              type: 'object',
              properties: {
                totalCampaignsAssigned: { type: 'number' },
                totalCampaignsCompleted: { type: 'number' },
                averageCompletionTime: { type: 'number' },
                averageRating: { type: 'number' },
                totalTimeSpent: { type: 'number' },
                currentStreak: { type: 'number' }
              }
            }
          }
        }
      }
    }
  })
  async getProgressDashboard(
    @Param('userId') userId: string,
    @Request() req: AuthenticatedRequest,
  ) {
    const targetUserId = userId === 'me' ? req.user.userId : userId;
    
    this.logger.log(`Getting progress dashboard for user: ${targetUserId}`);

    await this.assertDashboardAccess(req, targetUserId);
    const result = await this.progressService.getStudentProgressDashboard(targetUserId);

    return {
      success: true,
      data: result,
    };
  }

  private async assertDashboardAccess(req: AuthenticatedRequest, targetUserId: string): Promise<void> {
    if (req.user.role === UserRole.ADMIN || targetUserId === req.user.userId) return;
    if (req.user.role === UserRole.STUDENT) {
      throw new ForbiddenException('Solo puedes consultar tu propio progreso');
    }

    const student = await this.studentRepository.findOne({
      where: { user: { id: targetUserId } },
      relations: ['user'],
    });
    if (!student) throw new NotFoundException('Alumno no encontrado');

    const allowed = req.user.role === UserRole.TEACHER
      ? await this.teacherAccess.canTeacherAccessStudent(req.user.userId, student.id)
      : req.user.role === UserRole.FAMILY
        ? await this.familyAccess.canFamilyAccessStudent(req.user.userId, student.id)
        : false;
    if (!allowed) throw new ForbiddenException('No tienes acceso al progreso de este alumno');
  }

  /**
   * Dashboard comparativo de clase
   */
  @Get('dashboard/class/:classId')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ 
    summary: 'Dashboard comparativo de clase',
    description: 'Vista comparativa del progreso de todos los estudiantes de una clase.'
  })
  @ApiParam({ 
    name: 'classId', 
    type: 'string', 
    description: 'UUID de la clase' 
  })
  @ApiQuery({ 
    name: 'campaignId', 
    type: 'string', 
    required: false, 
    description: 'Filtrar por campaña específica' 
  })
  @ApiResponse({
    status: 200,
    description: 'Dashboard de clase obtenido exitosamente'
  })
  async getClassProgressDashboard(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Request() req: AuthenticatedRequest,
    @Query('campaignId') campaignId?: string,
  ) {
    this.logger.log(`Getting class progress dashboard: ${classId} for user: ${req.user.userId}`);

    if (req.user.role !== UserRole.ADMIN
      && !(await this.teacherAccess.canTeacherAccessClassGroup(req.user.userId, classId))) {
      throw new ForbiddenException('No tienes acceso al progreso de esta clase');
    }
    const classGroup = await this.classGroupRepository.findOne({
      where: { id: classId },
      relations: ['students', 'students.user', 'students.user.profile'],
    });
    if (!classGroup) throw new NotFoundException('Clase no encontrada');

    const studentDashboards = await Promise.all((classGroup.students || [])
      .filter((student) => student.user?.id)
      .map(async (student) => ({
        student,
        dashboard: await this.progressService.getStudentProgressDashboard(student.user.id),
      })));
    const students = studentDashboards.map(({ student, dashboard }) => {
      const campaigns = campaignId
        ? dashboard.activeCampaigns.filter((campaign) => campaign.campaignId === campaignId)
        : dashboard.activeCampaigns;
      const averageCompletion = campaigns.length
        ? campaigns.reduce((sum, campaign) => sum + campaign.progressPercentage, 0) / campaigns.length
        : 0;
      return {
        id: student.id,
        userId: student.user.id,
        name: [student.user.profile?.firstName, student.user.profile?.lastName].filter(Boolean).join(' ') || student.user.email,
        averageCompletion: Number(averageCompletion.toFixed(2)),
        activeCampaigns: campaigns.length,
        completedCampaigns: dashboard.overallStats.totalCampaignsCompleted,
        totalTimeSpent: dashboard.overallStats.totalTimeSpent,
      };
    });
    const averageCompletion = students.length
      ? Number((students.reduce((sum, student) => sum + student.averageCompletion, 0) / students.length).toFixed(2))
      : 0;
    const result = {
      classInfo: { id: classId, name: classGroup.name },
      students,
      aggregatedMetrics: {
        totalStudents: students.length,
        averageCompletion,
        averageEngagement: null,
        strugglingStudents: students.filter((student) => student.activeCampaigns > 0 && student.averageCompletion < 50),
        topPerformers: [...students].sort((a, b) => b.averageCompletion - a.averageCompletion).slice(0, 5),
      },
      campaignProgress: studentDashboards.flatMap(({ dashboard }) => dashboard.activeCampaigns)
        .filter((campaign) => !campaignId || campaign.campaignId === campaignId),
    };

    return {
      success: true,
      data: result,
    };
  }

  @Get('activities/recent')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener actualizaciones recientes de progreso accesibles' })
  async getRecentActivities(
    @Query() query: RecentActivitiesQueryDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return {
      success: true,
      data: await this.progressService.getRecentActivities(
        req.user.userId,
        req.user.role === UserRole.ADMIN,
        {
          userId: query.userId,
          campaignId: query.campaignId,
          limit: query.limit,
          offset: query.offset,
        },
      ),
    };
  }

  // === ENDPOINTS DE ANALYTICS ===

  /**
   * Métricas de progreso agregadas
   */
  @Get('metrics')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ 
    summary: 'Métricas de progreso agregadas',
    description: 'Obtiene métricas agregadas de progreso con filtros avanzados y agrupación.'
  })
  @ApiResponse({
    status: 200,
    description: 'Métricas obtenidas exitosamente'
  })
  async getProgressMetrics(
    @Query() query: ProgressMetricsQueryDto,
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Getting progress metrics for user: ${req.user.userId}`);

    const result = await this.progressService.getAggregateProgressMetrics(
      req.user.userId,
      req.user.role === UserRole.ADMIN,
      {
        userIds: query.userIds,
        campaignIds: query.campaignIds,
        startDate: query.startDate ? new Date(query.startDate) : undefined,
        endDate: query.endDate ? new Date(query.endDate) : undefined,
        groupBy: query.groupBy,
      },
    );

    return {
      success: true,
      data: result,
    };
  }

  /**
   * Análisis de engagement
   */
  @Get('analytics/engagement')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ 
    summary: 'Análisis de engagement',
    description: 'Análisis detallado de patrones de engagement y participación.'
  })
  @ApiQuery({ 
    name: 'timeframe', 
    type: 'string', 
    enum: ['day', 'week', 'month', 'quarter'], 
    required: false,
    description: 'Marco temporal para el análisis'
  })
  @ApiResponse({
    status: 200,
    description: 'Análisis de engagement obtenido exitosamente'
  })
  async getEngagementAnalytics(
    @Query('timeframe') timeframe: 'day' | 'week' | 'month' | 'quarter' = 'week',
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Getting engagement analytics for user: ${req.user.userId}, timeframe: ${timeframe}`);

    const durationDays = { day: 1, week: 7, month: 30, quarter: 90 }[timeframe];
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - durationDays * 86_400_000);
    const metrics = await this.progressService.getAggregateProgressMetrics(
      req.user.userId,
      req.user.role === UserRole.ADMIN,
      { startDate, endDate, groupBy: timeframe === 'quarter' || timeframe === 'month' ? 'month' : timeframe },
    );
    const aggregate = metrics.aggregatedMetrics;
    const periods = metrics.timeSeriesData;
    let engagementTrend: 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA' = 'INSUFFICIENT_DATA';
    if (periods.length >= 2) {
      const delta = periods[periods.length - 1].averageEngagement - periods[0].averageEngagement;
      engagementTrend = delta > 2 ? 'IMPROVING' : delta < -2 ? 'DECLINING' : 'STABLE';
    }
    const result = {
      overview: {
        averageEngagement: aggregate.averageEngagementScore,
        engagementTrend,
        activeUsers: aggregate.uniqueParticipants,
        sessionsPerUser: aggregate.uniqueParticipants > 0
          ? Number((aggregate.totalActivities / aggregate.uniqueParticipants).toFixed(2))
          : 0,
      },
      engagementPatterns: {
        peakHours: metrics.activityPatterns.peakHours,
        peakDays: metrics.activityPatterns.peakDays,
        averageSessionDuration: aggregate.uniqueParticipants > 0
          ? Number((aggregate.totalTimeSpent / aggregate.uniqueParticipants).toFixed(2))
          : 0,
        bounceRate: null,
      },
      contentAnalysis: {
        mostEngagingResources: [...metrics.resourceEffectiveness]
          .sort((a, b) => b.engagementScore - a.engagementScore)
          .slice(0, 5),
        leastEngagingResources: [...metrics.resourceEffectiveness]
          .sort((a, b) => a.engagementScore - b.engagementScore)
          .slice(0, 5),
        resourceTypeEngagement: metrics.resourceTypeEngagement,
      },
      userSegmentation: metrics.userSegmentation,
    };

    return {
      success: true,
      data: result,
    };
  }

  // === ENDPOINTS DE REPORTES ===

  /**
   * Reporte detallado de progreso
   */
  @Post('reports/detailed')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ 
    summary: 'Generar reporte detallado de progreso',
    description: 'Genera reporte exhaustivo con análisis, tendencias y recomendaciones.'
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        userIds: { type: 'array', items: { type: 'string' }, description: 'Usuarios a incluir' },
        campaignIds: { type: 'array', items: { type: 'string' }, description: 'Campañas a incluir (opcional)' },
        dateRange: {
          type: 'object',
          properties: {
            start: { type: 'string', format: 'date-time' },
            end: { type: 'string', format: 'date-time' }
          }
        },
        includeRecommendations: { type: 'boolean', description: 'Incluir recomendaciones automáticas' },
        reportFormat: { type: 'string', enum: ['JSON', 'PDF', 'EXCEL'], description: 'Formato del reporte' }
      },
      required: ['userIds']
    }
  })
  @ApiResponse({
    status: 201,
    description: 'Reporte generado exitosamente'
  })
  async generateDetailedReport(
    @Body() reportRequest: {
      userIds: string[];
      campaignIds?: string[];
      dateRange?: { start: Date; end: Date };
      includeRecommendations?: boolean;
      reportFormat?: 'JSON' | 'PDF' | 'EXCEL';
    },
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Generating detailed report for ${reportRequest.userIds.length} users by ${req.user.userId}`);

    const result = await this.progressService.generateProgressReport(
      reportRequest.userIds,
      reportRequest.campaignIds,
      reportRequest.dateRange,
    );

    return {
      success: true,
      message: 'Reporte generado exitosamente',
      data: result,
      metadata: {
        generatedBy: req.user.userId,
        generatedAt: new Date(),
        format: reportRequest.reportFormat || 'JSON',
        userCount: reportRequest.userIds.length,
        campaignCount: reportRequest.campaignIds?.length || 0,
      },
    };
  }

  // === ENDPOINTS DE ALERTAS ===

  /**
   * Configurar alertas de progreso
   */
  @Post('alerts')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ 
    summary: 'Configurar alertas de progreso',
    description: 'Configura alertas automáticas para seguimiento de estudiantes.'
  })
  @ApiBody({ 
    type: AlertConfigDto,
    description: 'Configuración de la alerta'
  })
  @ApiResponse({
    status: 201,
    description: 'Alerta configurada exitosamente'
  })
  async configureAlert(
    @Body() alertConfig: AlertConfigDto,
    @Request() req: AuthenticatedRequest,
  ) {
    this.logger.log(`Configuring alert: ${alertConfig.alertType} for user ${alertConfig.userId} by ${req.user.userId}`);

    throw new NotImplementedException(
      'Las alertas de progreso todavía no disponen de almacenamiento persistente',
    );
  }

  /**
   * Obtener alertas activas
   */
  @Get('alerts')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ 
    summary: 'Obtener alertas activas',
    description: 'Lista de alertas configuradas y su estado actual.'
  })
  @ApiQuery({ 
    name: 'userId', 
    type: 'string', 
    required: false, 
    description: 'Filtrar por usuario específico' 
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de alertas obtenida exitosamente'
  })
  async getActiveAlerts(
    @Request() req: AuthenticatedRequest,
    @Query('userId') userId?: string,
  ) {
    this.logger.log(`Getting active alerts for user: ${req.user.userId}`);

    throw new NotImplementedException(
      'Las alertas de progreso todavía no disponen de almacenamiento persistente',
    );
  }
}
