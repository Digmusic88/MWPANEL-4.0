import { AttachmentPermissionGuard } from './attachment-permission.guard';

describe('AttachmentPermissionGuard identity and relationships', () => {
  const attachmentsRepository = { findOne: jest.fn() };
  const tasksRepository = { findOne: jest.fn() };
  const studentsRepository = { findOne: jest.fn() };
  const familyAccess = { canFamilyAccessStudent: jest.fn() };
  const guard = new AttachmentPermissionGuard(
    attachmentsRepository as any,
    {} as any,
    tasksRepository as any,
    {} as any,
    studentsRepository as any,
    familyAccess as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('clasifica PATCH y DELETE por el método HTTP, no por el texto de la ruta', () => {
    expect((guard as any).getEndpointType('/attachments/:id', 'PATCH')).toBe('update');
    expect((guard as any).getEndpointType('/attachments/:id', 'DELETE')).toBe('delete');
  });

  it('compara al profesor mediante Teacher.user.id', async () => {
    tasksRepository.findOne.mockResolvedValue({
      teacher: { id: 'teacher-row', user: { id: 'teacher-user' } },
      subjectAssignment: {},
    });

    await expect((guard as any).isTeacherOfTask('teacher-user', 'task-1')).resolves.toBe(true);
    await expect((guard as any).isTeacherOfTask('teacher-row', 'task-1')).resolves.toBe(false);
  });

  it('reconoce al alumno por Student.user.id en grupos modernos', async () => {
    tasksRepository.findOne.mockResolvedValue({
      subjectAssignment: {
        classGroups: [{ students: [{ id: 'student-row', user: { id: 'student-user' } }] }],
        students: [],
      },
    });

    await expect((guard as any).isStudentInTask('student-user', 'task-1')).resolves.toBe(true);
    await expect((guard as any).isStudentInTask('student-row', 'task-1')).resolves.toBe(false);
  });

  it('solo permite a una familia vinculada cuando la tarea es visible para familias', async () => {
    tasksRepository.findOne.mockResolvedValue({
      visibleToFamilies: true,
      subjectAssignment: { students: [{ id: 'student-row' }] },
    });
    familyAccess.canFamilyAccessStudent.mockResolvedValue(true);

    await expect((guard as any).isFamilyOfStudentInTask('family-user', 'task-1')).resolves.toBe(true);
    expect(familyAccess.canFamilyAccessStudent).toHaveBeenCalledWith('family-user', 'student-row');
  });
});
