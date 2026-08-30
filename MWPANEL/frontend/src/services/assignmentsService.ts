/**
 * @archivo: assignmentsService.ts
 * @módulo: Services - Assignments API
 * @función: Servicio para comunicación con APIs de asignaciones
 * @proyecto: MW Panel 2.0 - Sistema de Asignaciones Rediseñado
 * @fecha: 9 de agosto de 2025
 * @version: 1.0.0
 * 
 * DESCRIPCIÓN:
 * Servicio que maneja todas las comunicaciones con las APIs del
 * sistema de asignaciones, incluyendo CRUD, analytics y progress tracking.
 * 
 * ESTADO: NUEVA IMPLEMENTACIÓN - STEP 3.1
 */

import { apiClient } from './apiClient';
import {
  AssignmentCampaign,
  CreateCampaignDto,
  UpdateCampaignDto,
  CampaignListResponse,
  CampaignFilters,
  PaginationQuery,
  AssignmentProgress,
  ProgressDashboardResponse,
  AnalyticsOverviewResponse,
  RecordActivityDto,
  ProgressFilters,
  BulkOperationResult
} from '../types/assignments';

/**
 * Base URL para las APIs de asignaciones
 */
const ASSIGNMENTS_BASE_URL = '/assignments';

const responseData = <T>(response: any): T =>
  (response?.data?.data ?? response?.data) as T;

const toCampaign = (payload: any): AssignmentCampaign => {
  const raw = payload?.campaign ?? payload;
  const metadata = payload?.metadata ?? raw?.metadata;
  return {
    ...raw,
    title: raw.name ?? raw.title,
    type: raw.campaignType ?? raw.type,
    resources: (raw.campaignResources ?? raw.resources ?? []).map((item: any) => ({
      ...item,
      required: item.isRequired ?? item.required,
      order: item.orderIndex ?? item.order,
    })),
    targets: (raw.campaignTargets ?? raw.targets ?? []).map((item: any) => ({
      ...item,
      metadata: item.targetMetadata ?? item.metadata ?? {},
    })),
    configuration: raw.configuration ?? {
      allowLateSubmission: raw.allowLateSubmission ?? true,
      requireCompletion: raw.advancedConfig?.requireAllResources ?? true,
      enableNotifications: raw.sendReminders ?? false,
      trackProgress: true,
    },
    metadata: metadata ? { ...(raw.metadata || {}), ...metadata } : raw.metadata,
  } as AssignmentCampaign;
};

const campaignRequest = (data: CreateCampaignDto | UpdateCampaignDto) => {
  const request: any = {
    name: data.title,
    description: data.description,
    campaignType: 'type' in data ? data.type : undefined,
    startDate: data.startDate ? new Date(data.startDate).toISOString() : undefined,
    endDate: data.endDate ? new Date(data.endDate).toISOString() : undefined,
    allowLateSubmission: data.configuration?.allowLateSubmission,
    sendReminders: data.configuration?.enableNotifications,
    advancedConfig: data.configuration ? {
      requireAllResources: data.configuration.requireCompletion,
      allowSkipResources: !data.configuration.requireCompletion,
    } : undefined,
  };
  if ('resources' in data && data.resources) {
    request.resources = data.resources.map((resource) => ({
      resourceId: resource.resourceId,
      isRequired: resource.required,
      estimatedTime: resource.estimatedTime,
      orderIndex: resource.order,
    }));
  }
  if ('targets' in data && data.targets) {
    request.targets = data.targets.map((target) => ({
      targetType: target.targetType,
      targetId: target.targetId,
      targetMetadata: target.metadata,
    }));
  }
  return Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined));
};

/**
 * Servicio de campañas de asignación
 */
export class AssignmentCampaignService {
  /**
   * Obtener lista de campañas con filtros y paginación
   */
  static async getCampaigns(
    filters: CampaignFilters = {},
    pagination: PaginationQuery = { page: 1, limit: 20 }
  ): Promise<CampaignListResponse> {
    const params = new URLSearchParams();
    
    // Filtros
    if (filters.status) {
      filters.status.forEach(status => params.append('status', status));
    }
    if (filters.type) {
      filters.type.forEach(type => params.append('campaignType', type));
    }
    if (filters.createdById) {
      params.append('createdById', filters.createdById);
    }
    if (filters.search) {
      params.append('search', filters.search);
    }
    if (filters.dateRange?.start) {
      params.append('startDateFrom', new Date(filters.dateRange.start).toISOString());
    }
    if (filters.dateRange?.end) {
      params.append('startDateTo', new Date(filters.dateRange.end).toISOString());
    }

    // Paginación
    params.append('page', pagination.page?.toString() || '1');
    params.append('limit', pagination.limit?.toString() || '20');
    if (pagination.sortBy) {
      params.append('sortBy', pagination.sortBy);
    }
    if (pagination.sortOrder) {
      params.append('sortOrder', pagination.sortOrder);
    }

    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/campaigns?${params.toString()}`);
    const result = responseData<any>(response);
    return {
      data: (result.campaigns || []).map(toCampaign),
      pagination: {
        totalItems: result.pagination?.total ?? 0,
        totalPages: result.pagination?.totalPages ?? 0,
        currentPage: result.pagination?.page ?? 1,
        itemsPerPage: result.pagination?.limit ?? pagination.limit ?? 20,
        hasNextPage: (result.pagination?.page ?? 1) < (result.pagination?.totalPages ?? 0),
        hasPreviousPage: (result.pagination?.page ?? 1) > 1,
      },
    };
  }

  /**
   * Obtener campaña por ID
   */
  static async getCampaignById(id: string): Promise<AssignmentCampaign> {
    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/campaigns/${id}`);
    return toCampaign(responseData(response));
  }

  /**
   * Crear nueva campaña
   */
  static async createCampaign(data: CreateCampaignDto): Promise<AssignmentCampaign> {
    const response = await apiClient.post(`${ASSIGNMENTS_BASE_URL}/campaigns`, campaignRequest(data));
    return toCampaign(responseData(response));
  }

  /**
   * Actualizar campaña existente
   */
  static async updateCampaign(id: string, data: UpdateCampaignDto): Promise<AssignmentCampaign> {
    const response = await apiClient.put(`${ASSIGNMENTS_BASE_URL}/campaigns/${id}`, campaignRequest(data));
    return toCampaign(responseData(response));
  }

  /**
   * Eliminar campaña
   */
  static async deleteCampaign(id: string): Promise<void> {
    await apiClient.delete(`${ASSIGNMENTS_BASE_URL}/campaigns/${id}`);
  }

  /**
   * Activar campaña
   */
  static async activateCampaign(id: string): Promise<AssignmentCampaign> {
    const response = await apiClient.patch(`${ASSIGNMENTS_BASE_URL}/campaigns/${id}/status`, {
      status: 'ACTIVE',
      notifyTargets: false,
    });
    return toCampaign(responseData(response));
  }

  /**
   * Pausar campaña
   */
  static async pauseCampaign(id: string): Promise<AssignmentCampaign> {
    const response = await apiClient.patch(`${ASSIGNMENTS_BASE_URL}/campaigns/${id}/status`, {
      status: 'PAUSED',
      notifyTargets: false,
    });
    return toCampaign(responseData(response));
  }

  /**
   * Operaciones masivas
   */
  static async bulkUpdateStatus(
    campaignIds: string[], 
    status: string
  ): Promise<BulkOperationResult> {
    const response = await apiClient.patch(`${ASSIGNMENTS_BASE_URL}/campaigns/bulk-update`, {
      campaignIds,
      status,
      notifyTargets: false,
    });
    return responseData(response);
  }

  /**
   * Eliminar múltiples campañas
   */
  static async bulkDelete(campaignIds: string[]): Promise<BulkOperationResult> {
    const results = await Promise.allSettled(campaignIds.map((id) => this.deleteCampaign(id)));
    return {
      successful: results.filter((result) => result.status === 'fulfilled').length,
      failed: results.filter((result) => result.status === 'rejected').length,
      errors: results.flatMap((result, index) => result.status === 'rejected'
        ? [{ id: campaignIds[index], error: String(result.reason) }]
        : []),
    } as any;
  }

}

/**
 * Servicio de seguimiento de progreso
 */
export class ProgressTrackingService {
  /**
   * Obtener dashboard de progreso de usuario
   */
  static async getUserProgressDashboard(userId: string): Promise<ProgressDashboardResponse> {
    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/progress/dashboard/${userId}`);
    return responseData(response);
  }

  /**
   * Obtener progreso de usuario en campaña específica
   */
  static async getUserCampaignProgress(
    userId: string, 
    campaignId: string
  ): Promise<AssignmentProgress[]> {
    const response = await apiClient.get(
      `${ASSIGNMENTS_BASE_URL}/campaigns/${campaignId}/progress?includeIndividualProgress=true`
    );
    const result = responseData<any>(response);
    return (result.individualProgress || []).filter((item: AssignmentProgress) => item.userId === userId);
  }

  /**
   * Registrar actividad
   */
  static async recordActivity(data: RecordActivityDto): Promise<void> {
    await apiClient.post(`${ASSIGNMENTS_BASE_URL}/progress/activity`, data);
  }

  /**
   * Obtener actividades recientes
   */
  static async getRecentActivities(
    userId?: string,
    limit: number = 10,
    offset: number = 0,
    campaignId?: string,
  ): Promise<any[]> {
    const params = new URLSearchParams();
    if (userId) {
      params.append('userId', userId);
    }
    if (campaignId) {
      params.append('campaignId', campaignId);
    }
    params.append('limit', limit.toString());
    params.append('offset', offset.toString());

    const response = await apiClient.get(
      `${ASSIGNMENTS_BASE_URL}/progress/activities/recent?${params.toString()}`
    );
    return responseData<any[]>(response);
  }

  /**
   * Obtener progreso de campaña para todos los usuarios
   */
  static async getCampaignProgress(
    campaignId: string,
    filters: ProgressFilters = {}
  ): Promise<AssignmentProgress[]> {
    const response = await apiClient.get(
      `${ASSIGNMENTS_BASE_URL}/campaigns/${campaignId}/progress?includeIndividualProgress=true`
    );
    const result = responseData<any>(response);
    return (result.individualProgress || []).filter((item: AssignmentProgress) => {
      if (filters.status?.length && !filters.status.includes(item.status)) return false;
      const completion = item.completionPercentage ?? item.currentProgress ?? 0;
      if (filters.completionRange?.min !== undefined && completion < filters.completionRange.min) return false;
      if (filters.completionRange?.max !== undefined && completion > filters.completionRange.max) return false;
      return true;
    });
  }

  /**
   * Generar reporte de progreso
   */
  static async generateProgressReport(
    campaignId: string,
    format: 'excel' = 'excel'
  ): Promise<Blob> {
    const rows = await this.getCampaignProgress(campaignId);
    const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = [
      ['Usuario', 'Recurso', 'Estado', 'Progreso', 'Tiempo (s)', 'Engagement'],
      ...rows.map((row) => [
        row.user?.name || row.userId,
        row.resource?.resource?.title || row.resourceId,
        row.status,
        row.completionPercentage ?? row.currentProgress ?? 0,
        row.timeSpent ?? 0,
        row.engagementScore ?? 0,
      ]),
    ].map((row) => row.map(escape).join(';')).join('\n');
    return new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  }

}

/**
 * Servicio de analytics
 */
export class AssignmentAnalyticsService {
  /**
   * Obtener analytics generales
   */
  static async getOverview(): Promise<AnalyticsOverviewResponse> {
    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/campaigns/stats/analytics`);
    const analytics = responseData<any>(response);
    return {
      totalCampaigns: analytics.overview?.totalCampaigns ?? 0,
      activeCampaigns: analytics.overview?.activeCampaigns ?? 0,
      completionRate: analytics.overview?.averageCompletionRate ?? 0,
      averageProgress: analytics.overview?.averageCompletionRate ?? 0,
      totalUsers: analytics.overview?.totalParticipants ?? 0,
      activeUsers: analytics.overview?.totalParticipants ?? 0,
      engagementRate: 0,
      recentActivities: [],
      topPerformingCampaigns: (analytics.topPerformingCampaigns || []).map(toCampaign),
      performanceByType: {} as any,
      progressTrends: analytics.trends || [],
    };
  }

}

/**
 * Servicio de utilidades
 */
export class AssignmentUtilitiesService {
  /**
   * Obtener recursos disponibles para asignación
   */
  static async getAvailableResources(): Promise<any[]> {
    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/campaigns/options/available`);
    return responseData<any>(response).resources || [];
  }

  /**
   * Obtener targets disponibles
   */
  static async getAvailableTargets(): Promise<any> {
    const response = await apiClient.get(`${ASSIGNMENTS_BASE_URL}/campaigns/options/available`);
    return responseData<any>(response).targets || {};
  }

}

/**
 * Servicio principal que combina todos los servicios
 */
export const assignmentsService = {
  campaigns: AssignmentCampaignService,
  progress: ProgressTrackingService,
  analytics: AssignmentAnalyticsService,
  utilities: AssignmentUtilitiesService
};

export default assignmentsService;
