import { GoneException } from '@nestjs/common';
import { SubjectsController } from './subjects.controller';
import { UserRole } from '../users/entities/user.entity';

describe('SubjectsController legacy academic writers', () => {
  const adminRequest = { user: { role: UserRole.ADMIN, sub: 'admin-user' } };
  const teacherRequest = {
    user: {
      role: UserRole.TEACHER,
      sub: 'teacher-user',
      teacherId: 'teacher-1',
    },
  };

  let subjectsService: Record<string, jest.Mock>;
  let controller: SubjectsController;

  beforeEach(() => {
    subjectsService = {
      createSubjectAsTeacher: jest.fn(),
      createAssignmentAsTeacher: jest.fn(),
      quickSetupForTeacher: jest.fn(),
      createSubjectGroup: jest.fn(),
      updateSubjectGroup: jest.fn(),
      deleteSubjectGroup: jest.fn(),
      setSubjectGroupStudents: jest.fn(),
      createAssignment: jest.fn(),
      createMultipleAssignments: jest.fn(),
      updateAssignment: jest.fn(),
      removeAssignment: jest.fn(),
      getSubjectGroups: jest.fn().mockResolvedValue({ groups: [], unassignedStudents: [] }),
      findAllAssignments: jest.fn().mockResolvedValue([{ id: 'assignment-read' }]),
    };

    controller = new SubjectsController(
      subjectsService as any,
      {} as any,
      {} as any,
    );
  });

  async function expectRetiredWriter(
    invoke: () => unknown,
    canonicalRoute: '/teacher/groups' | '/admin/academic-organization',
  ): Promise<void> {
    let thrown: unknown;
    try {
      await Promise.resolve().then(invoke);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(GoneException);
    const exception = thrown as GoneException;
    expect(exception.getStatus()).toBe(410);
    expect(exception.getResponse()).toEqual(expect.objectContaining({
      statusCode: 410,
      code: 'LEGACY_ACADEMIC_WRITER_RETIRED',
      canonicalRoute,
      message: expect.any(String),
    }));
  }

  it.each([
    {
      name: 'POST teacher/subject',
      canonicalRoute: '/teacher/groups' as const,
      invoke: () => controller.createSubjectAsTeacher({ name: 'Lengua' } as any, teacherRequest),
    },
    {
      name: 'POST teacher/assignment',
      canonicalRoute: '/teacher/groups' as const,
      invoke: () => controller.createAssignmentAsTeacher(
        { subjectId: 'subject-1', classGroupId: 'group-1' },
        teacherRequest,
      ),
    },
    {
      name: 'POST teacher/quick-setup',
      canonicalRoute: '/teacher/groups' as const,
      invoke: () => controller.quickSetupForTeacher(
        { subjectId: 'subject-1', classGroupIds: ['group-1'] },
        teacherRequest,
      ),
    },
    {
      name: 'POST :subjectId/groups',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.createSubjectGroup('subject-1', {} as any),
    },
    {
      name: 'PATCH groups/:assignmentId',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.updateSubjectGroup('assignment-1', {} as any),
    },
    {
      name: 'DELETE groups/:assignmentId',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.deleteSubjectGroup('assignment-1'),
    },
    {
      name: 'PATCH groups/:assignmentId/students',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.setSubjectGroupStudents('assignment-1', { studentIds: [] } as any),
    },
    {
      name: 'POST assignments',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.createAssignment({} as any),
    },
    {
      name: 'POST assignments/multiple',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.createMultipleAssignments({} as any),
    },
    {
      name: 'PATCH assignments/:id',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.updateAssignment('assignment-1', {} as any),
    },
    {
      name: 'DELETE assignments/:id',
      canonicalRoute: '/admin/academic-organization' as const,
      invoke: () => controller.removeAssignment('assignment-1'),
    },
  ])('$name devuelve 410 sin ejecutar la mutación legacy', async ({ invoke, canonicalRoute }) => {
    await expectRetiredWriter(invoke, canonicalRoute);

    const writerMocks = Object.entries(subjectsService)
      .filter(([name]) => !['getSubjectGroups', 'findAllAssignments'].includes(name))
      .map(([, mock]) => mock);
    writerMocks.forEach((mock) => expect(mock).not.toHaveBeenCalled());
  });

  it('mantiene compatibles las lecturas de grupos y asignaciones', async () => {
    await expect(controller.getSubjectGroups('subject-1', 'year-1'))
      .resolves.toEqual({ groups: [], unassignedStudents: [] });
    await expect(controller.findAllAssignments(adminRequest))
      .resolves.toEqual([{ id: 'assignment-read' }]);

    expect(subjectsService.getSubjectGroups).toHaveBeenCalledWith('subject-1', 'year-1');
    expect(subjectsService.findAllAssignments).toHaveBeenCalledTimes(1);
  });
});
