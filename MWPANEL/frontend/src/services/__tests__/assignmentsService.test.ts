import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../apiClient';
import { assignmentsService } from '../assignmentsService';
import { CampaignStatus, CampaignType, TargetType } from '../../types/assignments';

vi.mock('../apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('assignmentsService API contract', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adapta creación del formulario al contrato real del backend', async () => {
    (apiClient.post as any).mockResolvedValue({
      data: { data: { campaign: { id: 'campaign-1', name: 'Lectura', campaignType: 'SINGLE' } } },
    });

    const result = await assignmentsService.campaigns.createCampaign({
      title: 'Lectura',
      type: CampaignType.SINGLE,
      resources: [{ resourceId: 'resource-1', required: true, order: 0 }],
      targets: [{ targetType: TargetType.INDIVIDUAL, targetId: 'student-user-1' }],
      configuration: {
        allowLateSubmission: true,
        requireCompletion: true,
        enableNotifications: false,
        trackProgress: true,
      },
    });

    expect(apiClient.post).toHaveBeenCalledWith('/assignments/campaigns', expect.objectContaining({
      name: 'Lectura',
      campaignType: 'SINGLE',
      resources: [{ resourceId: 'resource-1', isRequired: true, orderIndex: 0 }],
      targets: [{ targetType: 'INDIVIDUAL', targetId: 'student-user-1' }],
    }));
    expect(result).toMatchObject({ id: 'campaign-1', title: 'Lectura', type: 'SINGLE' });
  });

  it('usa filtros y ordenamiento reconocidos por el backend', async () => {
    (apiClient.get as any).mockResolvedValue({
      data: { data: { campaigns: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 0 } } },
    });

    await assignmentsService.campaigns.getCampaigns({
      status: [CampaignStatus.ACTIVE],
      dateRange: { start: '2026-09-01', end: '2026-09-30' },
    }, { page: 1, limit: 20, sortBy: 'name', sortOrder: 'ASC' });

    const url = (apiClient.get as any).mock.calls[0][0] as string;
    expect(url).toContain('status=ACTIVE');
    expect(url).toContain('startDateFrom=2026-09-01T00%3A00%3A00.000Z');
    expect(url).toContain('startDateTo=2026-09-30T00%3A00%3A00.000Z');
    expect(url).toContain('sortBy=name');
  });

  it('consulta actividad real con paginación y campaña', async () => {
    (apiClient.get as any).mockResolvedValue({ data: { data: [{ id: 'progress-1' }] } });

    await expect(assignmentsService.progress.getRecentActivities(
      'student-user-1', 10, 20, 'campaign-1',
    )).resolves.toEqual([{ id: 'progress-1' }]);

    expect(apiClient.get).toHaveBeenCalledWith(
      '/assignments/progress/activities/recent?userId=student-user-1&campaignId=campaign-1&limit=10&offset=20',
    );
  });
});
