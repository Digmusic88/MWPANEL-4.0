import { SubjectsService } from './subjects.service';

describe('SubjectsService timetable colour', () => {
  const subject = {
    id: '2aeb4108-269a-426c-a54b-4cafefbc3af4',
    name: 'Matemáticas',
    code: 'MAT-6P',
    color: null,
    course: { id: '3a6a1de8-7f19-4ff3-b6d7-a53f8528cc10' },
  };
  const manager = { query: jest.fn() };
  const subjectRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
    manager,
  };
  const repository = {
    findOne: jest.fn(),
    find: jest.fn(),
    manager,
  };
  const gateway = { sendAcademicUpdate: jest.fn() };
  const service = new SubjectsService(
    subjectRepository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    {} as any,
    {} as any,
    gateway as any
  );

  beforeEach(() => {
    jest.clearAllMocks();
    subject.color = null;
    subjectRepository.findOne.mockResolvedValue(subject);
    subjectRepository.save.mockImplementation(async value => value);
    manager.query.mockResolvedValue([
      { userId: '1fbbe5ba-c29a-4274-9920-d48c39ed1970' },
      { userId: '47969602-5f58-4651-ac6e-b037f64d7b6c' },
    ]);
  });

  it('persists the canonical colour and refreshes affected open schedules', async () => {
    const saved = await service.updateSubject(subject.id, {
      color: '#55784C',
    });

    expect(saved.color).toBe('#55784C');
    expect(subjectRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ color: '#55784C' })
    );
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('subject_group_memberships'),
      [subject.id]
    );
    expect(gateway.sendAcademicUpdate).toHaveBeenCalledWith(
      [
        '1fbbe5ba-c29a-4274-9920-d48c39ed1970',
        '47969602-5f58-4651-ac6e-b037f64d7b6c',
      ],
      expect.objectContaining({
        entityType: 'subject',
        entityId: subject.id,
        action: 'appearance_updated',
      })
    );
  });

  it('keeps the catalogue update successful if realtime delivery is unavailable', async () => {
    manager.query.mockRejectedValueOnce(new Error('socket unavailable'));

    await expect(
      service.updateSubject(subject.id, { color: '#2F6B8A' })
    ).resolves.toEqual(expect.objectContaining({ color: '#2F6B8A' }));
  });
});
