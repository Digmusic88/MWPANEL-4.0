import { ForbiddenException } from '@nestjs/common';
import { LessonsService } from './lessons.service';

describe('LessonsService permissions', () => {
  const workspace = {
    id: 'workspace-1',
    subjectAssignmentId: 'assignment-1',
    subjectAssignment: { id: 'assignment-1' },
  };
  const folder = {
    id: 'folder-1',
    workspaceId: workspace.id,
    workspace,
    resources: [],
  };
  const folderRepository = { findOne: jest.fn() };
  const workspaceRepository = { find: jest.fn() };
  const assignmentRepository = { findOne: jest.fn() };
  const userRepository = { findOne: jest.fn(), exist: jest.fn() };
  const service = new LessonsService(
    workspaceRepository as any,
    folderRepository as any,
    {} as any,
    {} as any,
    {} as any,
    assignmentRepository as any,
    userRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    folderRepository.findOne.mockResolvedValue(folder);
    userRepository.findOne.mockResolvedValue({
      id: 'student-user',
      role: 'student',
      isActive: true,
    });
  });

  it('impide abrir carpetas de una clase ajena', async () => {
    assignmentRepository.findOne.mockResolvedValue({
      teacher: { user: { id: 'another-teacher' } },
      students: [],
      classGroup: { students: [] },
      classGroups: [],
    });

    await expect(service.getFolderById(folder.id, 'student-user'))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permite la carpeta al alumno asignado explícitamente', async () => {
    assignmentRepository.findOne.mockResolvedValue({
      teacher: { user: { id: 'another-teacher' } },
      students: [{ id: 'student-1', user: { id: 'student-user' } }],
      classGroup: null,
      classGroups: [],
    });

    await expect(service.getFolderById(folder.id, 'student-user'))
      .resolves.toBe(folder);
  });

  it('conserva visibles las lecciones históricas para su profesor propietario', async () => {
    const historicalFolder = {
      id: 'historical-folder',
      workspaceId: 'historical-workspace',
      workspace: {
        id: 'historical-workspace',
        subjectAssignmentId: null,
        ownerUserId: 'teacher-user',
        isHistorical: true,
      },
      resources: [],
    };

    (folderRepository as any).find = jest.fn().mockResolvedValue([historicalFolder]);
    workspaceRepository.find.mockImplementation(async (options: any) => {
      const selectedOwner = options?.select?.includes('ownerUserId');
      return [{
        id: 'historical-workspace',
        subjectAssignmentId: null,
        ...(selectedOwner ? { ownerUserId: 'teacher-user' } : {}),
      }];
    });
    userRepository.findOne.mockResolvedValue({
      id: 'teacher-user',
      role: 'teacher',
      isActive: true,
    });

    const result = await service.getFolders({
      workspaceId: 'historical-workspace',
      isActive: true,
      sortBy: 'orderIndex',
      sortOrder: 'ASC',
    } as any, 'teacher-user');

    expect(result).toEqual([historicalFolder]);
    expect(workspaceRepository.find).toHaveBeenCalledWith({
      select: ['id', 'subjectAssignmentId', 'ownerUserId'],
    });
    expect(assignmentRepository.findOne).not.toHaveBeenCalled();
  });
});
