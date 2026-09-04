import { LessonResource, LessonResourceShare, LessonResourceVisibility, LessonWorkspace } from '../entities';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { LessonsService } from './lessons.service';

describe('LessonsService workspace editing', () => {
  const teacherUserId = 'teacher-user';
  const workspace = {
    id: 'workspace-1',
    subjectAssignmentId: 'assignment-1',
    name: null,
    description: null,
    subjectAssignment: { teacher: { user: { id: teacherUserId } } },
  } as any;

  const workspaceTransactionRepository = {
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
  };
  const assignmentTransactionRepository = { findOne: jest.fn() };
  const resourceTransactionRepository = { createQueryBuilder: jest.fn(), update: jest.fn() };
  const shareTransactionRepository = { update: jest.fn() };
  const manager = {
    getRepository: jest.fn((entity) => {
      if (entity === LessonWorkspace) return workspaceTransactionRepository;
      if (entity === SubjectAssignment) return assignmentTransactionRepository;
      if (entity === LessonResource) return resourceTransactionRepository;
      if (entity === LessonResourceShare) return shareTransactionRepository;
      throw new Error('Unexpected repository');
    }),
  };
  const workspaceRepository = {
    manager: { transaction: jest.fn(async (callback) => callback(manager)) },
  };
  const userRepository = { findOne: jest.fn() };
  const service = new LessonsService(
    workspaceRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    userRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    userRepository.findOne.mockResolvedValue({ id: teacherUserId, role: 'teacher' });
    workspaceTransactionRepository.findOne.mockResolvedValue({ ...workspace });
    workspaceTransactionRepository.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ ...workspace }),
    });
  });

  it('updates the optional library label without changing its academic assignment', async () => {
    jest.spyOn(service, 'getWorkspaceById')
      .mockResolvedValueOnce(workspace)
      .mockResolvedValueOnce({ ...workspace, name: 'Laboratorio del entorno' });

    const result = await service.updateWorkspace(
      workspace.id,
      { name: '  Laboratorio del entorno  ', description: ' Recursos de aula ' },
      teacherUserId,
    );

    expect(workspaceTransactionRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Laboratorio del entorno',
      description: 'Recursos de aula',
      subjectAssignmentId: 'assignment-1',
    }));
    expect(result.name).toBe('Laboratorio del entorno');
    expect(resourceTransactionRepository.update).not.toHaveBeenCalled();
  });

  it('makes resources private and revokes active shares when the academic assignment changes', async () => {
    const updated = { ...workspace, subjectAssignmentId: 'assignment-2' };
    jest.spyOn(service, 'getWorkspaceById')
      .mockResolvedValueOnce(workspace)
      .mockResolvedValueOnce(updated);
    assignmentTransactionRepository.findOne.mockResolvedValue({
      id: 'assignment-2',
      teacher: { user: { id: teacherUserId } },
    });
    workspaceTransactionRepository.findOne
      .mockResolvedValueOnce({ ...workspace })
      .mockResolvedValueOnce(null);
    resourceTransactionRepository.createQueryBuilder.mockReturnValue({
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([{ id: 'resource-1' }]),
    });

    await service.updateWorkspace(
      workspace.id,
      { subjectAssignmentId: 'assignment-2' },
      teacherUserId,
    );

    expect(resourceTransactionRepository.update).toHaveBeenCalledWith(
      expect.anything(),
      { visibility: LessonResourceVisibility.PRIVATE },
    );
    expect(shareTransactionRepository.update).toHaveBeenCalledWith(
      expect.anything(),
      { isEnabled: false },
    );
  });
});
