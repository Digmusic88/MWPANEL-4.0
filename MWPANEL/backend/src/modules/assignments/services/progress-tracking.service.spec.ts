import { ProgressTrackingService } from './progress-tracking.service';
import { CampaignStatus } from '../entities/assignment-campaign.entity';
import { ProgressStatus } from '../entities/assignment-progress.entity';

describe('ProgressTrackingService real dashboard', () => {
  const progressRepository = { find: jest.fn(), createQueryBuilder: jest.fn() };
  const campaignRepository = { find: jest.fn() };
  const campaignResourceRepository = { find: jest.fn(), update: jest.fn() };
  const targetRepository = { findOne: jest.fn(), save: jest.fn() };
  const service = new ProgressTrackingService(
    progressRepository as any,
    campaignRepository as any,
    targetRepository as any,
    campaignResourceRepository as any,
    {} as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('marca como completado el destino individual al completar todos los recursos obligatorios', async () => {
    campaignResourceRepository.find.mockResolvedValue([
      { resourceId: 'resource-1' },
      { resourceId: 'resource-2' },
    ]);
    progressRepository.find.mockResolvedValue([
      { resourceId: 'resource-1', isCompleted: true },
      { resourceId: 'resource-2', isCompleted: true },
    ]);
    const target = {
      isCompleted: false,
      markAsCompleted: jest.fn(function () { this.isCompleted = true; }),
    };
    targetRepository.findOne.mockResolvedValue(target);

    await (service as any).checkCampaignCompletion('student-user', 'campaign-1');

    expect(target.markAsCompleted).toHaveBeenCalled();
    expect(targetRepository.save).toHaveBeenCalledWith(target);
  });

  it('limita la actividad reciente del profesor a sus propias campañas', async () => {
    const query: any = {
      leftJoinAndSelect: jest.fn(),
      orderBy: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      andWhere: jest.fn(),
      getMany: jest.fn().mockResolvedValue([{
        id: 'progress-1',
        userId: 'student-user',
        campaignId: 'campaign-1',
        resourceId: 'resource-1',
        completionPercentage: 60,
        isCompleted: false,
        updatedAt: new Date('2026-07-29T10:00:00Z'),
        user: { profile: { firstName: 'Ana', lastName: 'López' } },
        campaign: { name: 'Lectura' },
        resource: { title: 'Tema 1' },
      }]),
    };
    for (const method of ['leftJoinAndSelect', 'orderBy', 'skip', 'take', 'andWhere']) {
      query[method].mockReturnValue(query);
    }
    progressRepository.createQueryBuilder.mockReturnValue(query);

    const result = await service.getRecentActivities('teacher-user', false, {
      userId: 'student-user',
      campaignId: 'campaign-1',
      limit: 10,
      offset: 0,
    });

    expect(query.andWhere).toHaveBeenCalledWith('campaign.createdById = :actorId', { actorId: 'teacher-user' });
    expect(result).toEqual([expect.objectContaining({
      id: 'progress-1',
      type: 'progress_updated',
      description: 'Ana López · Tema 1',
      priority: 'LOW',
    })]);
  });

  it('calcula el panel del alumno desde progreso y campañas reales', async () => {
    const campaign = {
      id: 'campaign-1',
      name: 'Lecturas de verano',
      status: CampaignStatus.ACTIVE,
      dueDate: new Date(Date.now() + 2 * 86_400_000),
      endDate: null,
      urgencyLevel: 'HIGH',
      effectivenessScore: 0.75,
      campaignResources: [
        { resourceId: 'resource-1', orderIndex: 0, estimatedTime: 10, resource: { title: 'Texto', type: 'DOCUMENT' } },
        { resourceId: 'resource-2', orderIndex: 1, estimatedTime: 20, resource: { title: 'Vídeo', type: 'VIDEO' } },
      ],
    };
    progressRepository.find.mockResolvedValue([
      {
        campaignId: campaign.id,
        campaign,
        resourceId: 'resource-1',
        resource: { title: 'Texto' },
        status: ProgressStatus.COMPLETED,
        isCompleted: true,
        completionPercentage: 100,
        timeSpent: 600,
        engagementScore: 0.8,
        averageRating: 4,
        completedAt: new Date(),
        updatedAt: new Date(),
        createdAt: new Date(),
      },
      {
        campaignId: campaign.id,
        campaign,
        resourceId: 'resource-2',
        resource: { title: 'Vídeo' },
        status: ProgressStatus.IN_PROGRESS,
        isCompleted: false,
        completionPercentage: 50,
        timeSpent: 300,
        engagementScore: 0.6,
        averageRating: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    ]);

    const dashboard = await service.getStudentProgressDashboard('student-user');

    expect(dashboard.activeCampaigns[0]).toMatchObject({
      campaignId: 'campaign-1',
      progressPercentage: 75,
      resourcesCompleted: 1,
      resourcesTotal: 2,
      estimatedTimeRemaining: 20,
    });
    expect(dashboard.overallStats).toMatchObject({
      totalCampaignsAssigned: 1,
      totalCampaignsCompleted: 0,
      totalTimeSpent: 900,
      averageRating: 4,
    });
  });

  it('persiste métricas reales del recurso', async () => {
    progressRepository.find.mockResolvedValue([
      { viewCount: 3, isCompleted: true, timeSpent: 120, averageRating: 4 },
      { viewCount: 2, isCompleted: false, timeSpent: 60, averageRating: 2 },
    ]);

    await (service as any).updateResourceMetrics('campaign-1', 'resource-1');

    expect(campaignResourceRepository.update).toHaveBeenCalledWith(
      { campaignId: 'campaign-1', resourceId: 'resource-1' },
      expect.objectContaining({
        viewsCount: 5,
        completionsCount: 1,
        avgTimeSpent: 90,
        avgRating: 3,
        completionRate: 50,
      }),
    );
  });

  it('limita las métricas del profesor a sus propias campañas', async () => {
    campaignRepository.find.mockResolvedValue([{ id: 'campaign-owned' }]);
    progressRepository.find.mockResolvedValue([
      {
        campaignId: 'campaign-owned',
        userId: 'student-user',
        resourceId: 'resource-1',
        resource: { title: 'Texto' },
        campaign: { id: 'campaign-owned', name: 'Campaña propia' },
        createdAt: new Date('2026-07-01T10:00:00Z'),
        viewCount: 2,
        interactionCount: 1,
        downloadCount: 0,
        completionPercentage: 50,
        engagementScore: 0.75,
        timeSpent: 120,
      },
    ]);

    const result = await service.getAggregateProgressMetrics('teacher-user', false, { groupBy: 'day' });

    expect(progressRepository.find).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ campaignId: expect.anything() }),
    }));
    expect(result.aggregatedMetrics).toEqual(expect.objectContaining({
      totalActivities: 3,
      averageCompletionRate: 50,
      averageEngagementScore: 0.75,
      uniqueParticipants: 1,
    }));
  });
});
