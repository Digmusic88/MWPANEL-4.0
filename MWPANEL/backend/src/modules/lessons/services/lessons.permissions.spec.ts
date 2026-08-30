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
  const assignmentRepository = { findOne: jest.fn() };
  const userRepository = { findOne: jest.fn(), exist: jest.fn() };
  const service = new LessonsService(
    {} as any,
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
});
