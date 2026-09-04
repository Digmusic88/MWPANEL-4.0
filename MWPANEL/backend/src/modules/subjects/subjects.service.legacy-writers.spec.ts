import { GoneException } from '@nestjs/common';
import { SubjectsService } from './subjects.service';

describe('SubjectsService retired academic writers', () => {
  const repository = {
    findOne: jest.fn(),
    find: jest.fn(),
    findBy: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    manager: { transaction: jest.fn(), query: jest.fn() },
  };
  const gradebook = { ensureDefaultTabsForAssignment: jest.fn() };
  const schedules = { findScheduleSessionsByStudent: jest.fn() };
  const service = new SubjectsService(
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    repository as any,
    gradebook as any,
    schedules as any,
  );

  beforeEach(() => jest.clearAllMocks());

  async function expectRetired(invoke: () => Promise<unknown>, canonicalRoute: string) {
    let thrown: unknown;
    try {
      await invoke();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GoneException);
    expect((thrown as GoneException).getResponse()).toEqual(expect.objectContaining({
      statusCode: 410,
      code: 'LEGACY_ACADEMIC_WRITER_RETIRED',
      canonicalRoute,
    }));
    expect(repository.findOne).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
    expect(repository.remove).not.toHaveBeenCalled();
    expect(repository.manager.transaction).not.toHaveBeenCalled();
  }

  it.each([
    ['createAssignment', () => service.createAssignment({} as any), '/admin/academic-organization'],
    ['createSubjectAsTeacher', () => service.createSubjectAsTeacher({} as any, 'user-1'), '/teacher/groups'],
    ['createAssignmentAsTeacher', () => service.createAssignmentAsTeacher('user-1', {} as any), '/teacher/groups'],
    ['quickSetupForTeacher', () => service.quickSetupForTeacher('user-1', {}), '/teacher/groups'],
    ['updateAssignment', () => service.updateAssignment('assignment-1', {}), '/admin/academic-organization'],
    ['removeAssignment', () => service.removeAssignment('assignment-1'), '/admin/academic-organization'],
    ['createMultipleAssignments', () => service.createMultipleAssignments({} as any), '/admin/academic-organization'],
    ['createSubjectGroup', () => service.createSubjectGroup('subject-1', {} as any), '/admin/academic-organization'],
    ['updateSubjectGroup', () => service.updateSubjectGroup('assignment-1', {}), '/admin/academic-organization'],
    ['deleteSubjectGroup', () => service.deleteSubjectGroup('assignment-1'), '/admin/academic-organization'],
    ['setSubjectGroupStudents', () => service.setSubjectGroupStudents('assignment-1', { studentIds: [] }), '/admin/academic-organization'],
  ])('retira %s antes de tocar repositorios', async (_name, invoke, route) => {
    await expectRetired(invoke as () => Promise<unknown>, route);
  });
});
