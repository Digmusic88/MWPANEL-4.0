import { LessonsService } from './lessons.service';

describe('LessonsService archive operations', () => {
  it('archiva un recurso con una actualización directa y conserva sus relaciones', async () => {
    const service = Object.create(LessonsService.prototype) as LessonsService;
    const transactionalResourceRepository = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const shareRepository = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const manager = {
      getRepository: jest.fn((entity) => entity.name === 'LessonResource' ? transactionalResourceRepository : shareRepository),
    };
    const resourceRepository = {
      manager: { transaction: jest.fn(async (callback) => callback(manager)) },
    };
    (service as any).resourceRepository = resourceRepository;
    (service as any).getResourceById = jest.fn().mockResolvedValue({
      id: 'resource-1',
      createdById: 'teacher-1',
      accessLogs: [{ id: 'log-1', resourceId: 'resource-1' }],
      shares: [{ id: 'share-1', resourceId: 'resource-1' }],
    });
    (service as any).isAdmin = jest.fn().mockResolvedValue(false);

    await service.deleteResource('resource-1', 'teacher-1');

    expect(transactionalResourceRepository.update).toHaveBeenCalledWith('resource-1', {
      isActive: false,
      visibility: 'PRIVATE',
    });
    expect(shareRepository.update).toHaveBeenCalledWith(
      { resourceId: 'resource-1', isEnabled: true },
      { isEnabled: false },
    );
  });
});
