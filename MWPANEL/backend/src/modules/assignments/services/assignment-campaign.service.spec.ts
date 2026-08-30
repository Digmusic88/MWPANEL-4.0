import { AssignmentCampaignService } from './assignment-campaign.service';
import { CampaignStatus } from '../entities/assignment-campaign.entity';
import { TargetType } from '../entities/campaign-target.entity';

describe('AssignmentCampaignService real campaign logic', () => {
  const campaignRepository: any = {
    manager: { getRepository: jest.fn() },
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const campaignResourceRepository: any = { find: jest.fn() };
  const progressRepository: any = { find: jest.fn(), create: jest.fn((value) => value) };
  const userRepository: any = { findOne: jest.fn() };
  const educationalResourceRepository: any = { find: jest.fn() };
  const studentRepository: any = { find: jest.fn() };
  const classGroupRepository: any = { find: jest.fn() };
  const subjectRepository: any = { find: jest.fn() };
  const educationalLevelRepository: any = { find: jest.fn() };
  const subjectAssignmentRepository: any = { find: jest.fn() };
  const service = new AssignmentCampaignService(
    campaignRepository,
    campaignResourceRepository,
    {} as any,
    progressRepository,
    userRepository,
    educationalResourceRepository,
    studentRepository,
    classGroupRepository,
    subjectRepository,
    educationalLevelRepository,
    subjectAssignmentRepository,
    {} as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('devuelve como target individual el UUID de usuario del alumno', async () => {
    userRepository.findOne.mockResolvedValue({ id: 'admin-1', role: 'admin' });
    educationalResourceRepository.find.mockResolvedValue([]);
    studentRepository.find.mockResolvedValue([{
      id: 'student-record-1',
      enrollmentNumber: 'A-1',
      user: { id: 'student-user-1', isActive: true, profile: { firstName: 'Ana', lastName: 'López' } },
      classGroups: [],
    }]);
    classGroupRepository.find.mockResolvedValue([]);
    subjectRepository.find.mockResolvedValue([]);
    educationalLevelRepository.find.mockResolvedValue([]);

    const result = await service.getAvailableOptions('admin-1');

    expect(result.targets.students).toEqual([expect.objectContaining({
      id: 'student-user-1',
      studentId: 'student-record-1',
      name: 'Ana López',
    })]);
  });

  it('limita al profesor a sus asignaciones y recursos públicos o propios', async () => {
    userRepository.findOne.mockResolvedValue({ id: 'teacher-1', role: 'teacher' });
    educationalResourceRepository.find.mockResolvedValue([{ id: 'resource-1', title: 'Tema', type: 'DOCUMENT' }]);
    subjectAssignmentRepository.find.mockResolvedValue([{
      subject: { id: 'subject-1', name: 'Lengua' },
      classGroup: {
        id: 'class-1',
        name: '1º A',
        students: [{
          id: 'student-record-1',
          user: { id: 'student-user-1', isActive: true, profile: { firstName: 'Leo', lastName: 'Gil' } },
          classGroups: [{ id: 'class-1' }],
        }],
      },
      classGroups: [],
      students: [],
    }]);
    educationalLevelRepository.find.mockResolvedValue([]);

    const result = await service.getAvailableOptions('teacher-1');

    expect(educationalResourceRepository.find).toHaveBeenCalledWith(expect.objectContaining({
      where: [
        { isActive: true, isPublic: true },
        { isActive: true, authorId: 'teacher-1' },
      ],
    }));
    expect(result.targets.classes).toEqual([expect.objectContaining({ id: 'class-1' })]);
    expect(result.targets.subjects).toEqual([{ id: 'subject-1', name: 'Lengua' }]);
    expect(result.targets.students).toEqual([expect.objectContaining({ id: 'student-user-1' })]);
  });

  it('expande destinatarios reales y elimina duplicados entre individuo y clase', async () => {
    const manager = {
      getRepository: jest.fn(() => ({
        findOne: jest.fn().mockResolvedValue({
          students: [
            { id: 'student-1', user: { id: 'user-1' } },
            { id: 'student-2', user: { id: 'user-2' } },
          ],
        }),
      })),
    };
    const ids = await (service as any).resolveTargetUserIds([
      { targetType: TargetType.INDIVIDUAL, targetId: 'user-1' },
      { targetType: TargetType.CLASS, targetId: 'class-1' },
    ], manager);

    expect(ids.sort()).toEqual(['user-1', 'user-2']);
  });

  it('calcula metadatos desde los progresos y recursos existentes', async () => {
    progressRepository.find.mockResolvedValue([
      { userId: 'user-1', isCompleted: true, hasStarted: true, completionPercentage: 100, engagementScore: 0.8, timeSpent: 600 },
      { userId: 'user-2', isCompleted: false, hasStarted: true, completionPercentage: 50, engagementScore: 0.6, timeSpent: 300 },
    ]);
    campaignResourceRepository.find.mockResolvedValue([{ estimatedTime: 15 }, { estimatedTime: 20 }]);

    await expect((service as any).calculateCampaignMetadata('campaign-1')).resolves.toEqual({
      totalTargets: 2,
      activeTargets: 1,
      completedTargets: 1,
      progressPercentage: 75,
      overallEffectiveness: 0.7,
      estimatedTotalTime: 35,
      actualAverageTime: 450,
    });
  });

  it('elimina físicamente únicamente un borrador', async () => {
    const campaign = { id: 'campaign-1', createdById: 'teacher-1', status: CampaignStatus.DRAFT };
    campaignRepository.findOne.mockResolvedValue(campaign);
    userRepository.findOne.mockResolvedValue({ id: 'teacher-1', role: 'teacher' });

    await service.deleteCampaign('campaign-1', 'teacher-1');

    expect(campaignRepository.remove).toHaveBeenCalledWith(campaign);
  });

  it('actualiza campañas masivamente y reporta IDs inexistentes sin fingir éxito', async () => {
    campaignRepository.find.mockResolvedValue([{
      id: 'campaign-1',
      status: CampaignStatus.DRAFT,
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2026-12-20T00:00:00Z'),
      sendReminders: true,
      priority: 0,
    }]);
    campaignRepository.save.mockImplementation(async (values) => values);

    const result = await service.bulkUpdateCampaigns({
      campaignIds: ['campaign-1', 'missing'],
      status: CampaignStatus.ACTIVE,
      priority: 3,
    });

    expect(result).toEqual({
      updated: 1,
      errors: [{ campaignId: 'missing', message: 'Campaña no encontrada' }],
    });
    expect(campaignRepository.save).toHaveBeenCalledWith([
      expect.objectContaining({ status: CampaignStatus.ACTIVE, priority: 3 }),
    ]);
  });
});
