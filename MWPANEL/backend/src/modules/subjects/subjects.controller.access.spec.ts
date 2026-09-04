import { ForbiddenException, GoneException } from '@nestjs/common';
import { SubjectsController } from './subjects.controller';
import { UserRole } from '../users/entities/user.entity';

describe('SubjectsController object scope', () => {
  let subjectsService: any;
  let teacherAccess: any;
  let familyAccess: any;
  let controller: SubjectsController;

  beforeEach(() => {
    subjectsService = {
      findSubjectsByTeacher: jest.fn().mockResolvedValue([{ id: 'subject-own' }]),
      findSubjectsByStudent: jest.fn(async (id: string) => [
        { id: 'subject-own', studentId: id },
        { id: 'subject-foreign', studentId: id },
      ]),
      findAssignmentsByTeacher: jest.fn().mockResolvedValue([{
        id: 'assignment-own',
        teacherId: 'teacher-own',
        classGroup: { students: [{ id: 'student-own' }, { id: 'student-foreign' }] },
      }]),
      findOneAssignment: jest.fn(async (id: string) => ({
        id,
        classGroup: { students: [{ id: 'student-own' }, { id: 'student-foreign' }] },
      })),
      getStudentsByAssignment: jest.fn().mockResolvedValue([
        { id: 'student-own' },
        { id: 'student-foreign' },
      ]),
      getAllStudentsByTeacher: jest.fn().mockResolvedValue([
        { id: 'student-own' },
        { id: 'student-foreign' },
      ]),
      createAssignmentAsTeacher: jest.fn().mockResolvedValue({ id: 'created' }),
      quickSetupForTeacher: jest.fn().mockResolvedValue({ id: 'created' }),
      findSubjectsByTeacherAndGroup: jest.fn().mockResolvedValue([]),
      canTeacherEvaluateSubject: jest.fn().mockResolvedValue(true),
    };
    teacherAccess = {
      getTeacherIdForUser: jest.fn().mockResolvedValue('teacher-own'),
      canTeacherAccessSubjectAssignment: jest.fn(async (_userId: string, id: string) => id === 'assignment-own'),
      canTeacherAccessClassGroup: jest.fn(async (_userId: string, id: string) => id === 'group-own'),
      canTeacherAccessStudent: jest.fn(async (_userId: string, id: string) => id === 'student-own'),
      getAccessibleClassGroupIds: jest.fn().mockResolvedValue(['group-own']),
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
      getAccessibleSubjectIds: jest.fn().mockResolvedValue(['subject-own']),
    };
    familyAccess = {
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-child']),
      canFamilyAccessStudent: jest.fn(async (_userId: string, id: string) => id === 'student-child'),
    };
    controller = new SubjectsController(subjectsService, teacherAccess, familyAccess);
  });

  it('el catálogo docente se limita a sus asignaciones', async () => {
    await expect(controller.findAllSubjects({
      user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' },
    })).resolves.toEqual([{ id: 'subject-own' }]);
    expect(subjectsService.findSubjectsByTeacher).toHaveBeenCalledWith('teacher-own');
  });

  it('el perfil alumno obtiene /api/subjects con su identidad de alumno', async () => {
    await expect(controller.findAllSubjects({
      user: {
        role: UserRole.STUDENT,
        sub: 'student-user',
        studentId: 'student-own',
      },
    })).resolves.toEqual([
      { id: 'subject-own', studentId: 'student-own' },
      { id: 'subject-foreign', studentId: 'student-own' },
    ]);
    expect(subjectsService.findSubjectsByStudent).toHaveBeenCalledWith(
      'student-own',
    );
  });

  it('rechaza asignaciones ajenas antes de cargar roster o detalle', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' } };
    await expect(controller.findOneAssignment('assignment-foreign', req)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.getStudentsByAssignment('assignment-foreign', req)).rejects.toBeInstanceOf(ForbiddenException);
    expect(subjectsService.findOneAssignment).not.toHaveBeenCalled();
    expect(subjectsService.getStudentsByAssignment).not.toHaveBeenCalled();
  });

  it('no acepta un teacherId manipulado', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' } };
    await expect(controller.findAssignmentsByTeacher('teacher-foreign', req))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.findSubjectsByTeacher('teacher-foreign', req))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('limita asignaturas por alumno a alumno propio o hijo vinculado', async () => {
    await expect(controller.findSubjectsByStudent(
      'student-own',
      { user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' } },
    )).resolves.toEqual([{ id: 'subject-own', studentId: 'student-own' }]);

    const familyReq = { user: { role: UserRole.FAMILY, sub: 'family-user' } };
    await expect(controller.findSubjectsByStudent('student-child', familyReq))
      .resolves.toHaveLength(2);
    await expect(controller.findSubjectsByStudent('student-foreign', familyReq))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('redacta alumnos ajenos de listados, rosters y detalles de asignación', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' } };

    await expect(controller.getMyStudents(req)).resolves.toEqual([{ id: 'student-own' }]);
    await expect(controller.getStudentsByAssignment('assignment-own', req))
      .resolves.toEqual([{ id: 'student-own' }]);
    const assignment: any = await controller.findOneAssignment('assignment-own', req);
    expect(assignment.classGroup.students).toEqual([{ id: 'student-own' }]);
    expect(JSON.stringify(assignment)).not.toContain('student-foreign');
  });

  it('retira la autoasignación legacy antes de procesar identificadores manipulados', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' } };
    await expect(controller.createAssignmentAsTeacher(
      { subjectId: 'subject-own', classGroupId: 'group-foreign' },
      req,
    )).rejects.toBeInstanceOf(GoneException);
    await expect(controller.quickSetupForTeacher(
      { subjectId: 'subject-own', classGroupIds: ['group-own', 'group-foreign'] },
      req,
    )).rejects.toBeInstanceOf(GoneException);
    expect(subjectsService.createAssignmentAsTeacher).not.toHaveBeenCalled();
    expect(subjectsService.quickSetupForTeacher).not.toHaveBeenCalled();
    expect(teacherAccess.canTeacherAccessClassGroup).not.toHaveBeenCalled();
  });
});
