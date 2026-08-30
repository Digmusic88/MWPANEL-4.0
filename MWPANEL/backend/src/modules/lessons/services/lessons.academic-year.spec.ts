import { BadRequestException } from '@nestjs/common';
import { LessonsService } from './lessons.service';

describe('LessonsService academic-year cloning', () => {
  const workspaceRepository = {
    findOne: jest.fn(),
    create: jest.fn((value) => ({ id: 'workspace-new', ...value })),
    save: jest.fn(async (value) => value),
    remove: jest.fn(),
  };
  const assignmentRepository = { find: jest.fn(), findOne: jest.fn() };
  const userRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'teacher-user', role: 'teacher' }),
  };
  const drive = { isDriveConfigured: jest.fn().mockReturnValue(false) };
  const service = new LessonsService(
    workspaceRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    assignmentRepository as any,
    userRepository as any,
    {} as any,
    {} as any,
    {} as any,
    drive as any,
  );

  const original = {
    id: 'workspace-old',
    subjectAssignmentId: 'assignment-old',
    subjectAssignment: {
      id: 'assignment-old',
      teacherId: 'teacher-1',
      subjectId: 'subject-1',
      academicYearId: 'year-2025',
      name: null,
      teacher: { user: { id: 'teacher-user' } },
    },
    folders: [],
  };

  beforeEach(() => jest.clearAllMocks());

  it('enlaza el clon exclusivamente con la asignación del curso destino', async () => {
    workspaceRepository.findOne
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(null);
    assignmentRepository.find.mockResolvedValue([{
      id: 'assignment-new',
      teacherId: 'teacher-1',
      subjectId: 'subject-1',
      academicYearId: 'year-2026',
      name: null,
    }]);

    const result = await service.cloneWorkspace(
      'workspace-old',
      'year-2026',
      'teacher-user',
    );

    expect(result.subjectAssignmentId).toBe('assignment-new');
    expect(workspaceRepository.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ subjectAssignmentId: 'assignment-old' }),
    );
  });

  it('no reutiliza silenciosamente la asignación antigua si falta la nueva', async () => {
    workspaceRepository.findOne.mockResolvedValueOnce(original);
    assignmentRepository.find.mockResolvedValue([]);

    await expect(service.cloneWorkspace('workspace-old', 'year-2026', 'teacher-user'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(workspaceRepository.save).not.toHaveBeenCalled();
  });

  it('no borra un workspace existente aunque Drive pueda estar temporalmente caído', async () => {
    assignmentRepository.findOne.mockResolvedValue({
      id: 'assignment-old',
      teacher: { user: { id: 'teacher-user' } },
    });
    workspaceRepository.findOne.mockResolvedValue({
      id: 'workspace-existing',
      driveFolderId: 'drive-folder',
    });

    await expect(service.createWorkspace(
      { subjectAssignmentId: 'assignment-old' } as any,
      'teacher-user',
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(workspaceRepository.remove).not.toHaveBeenCalled();
  });
});
