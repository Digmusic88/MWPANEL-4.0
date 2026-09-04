import { ForbiddenException } from '@nestjs/common';
import { StudentsController } from './students.controller';
import { UserRole } from '../users/entities/user.entity';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';

describe('StudentsController object scope', () => {
  let studentsService: any;
  let teacherAccess: any;
  let familyAccess: any;
  let controller: StudentsController;

  beforeEach(() => {
    studentsService = {
      findOne: jest.fn(async (id: string) => ({ id })),
      update: jest.fn(async (id: string) => ({ id })),
      removePhoto: jest.fn(),
      findByIds: jest.fn(async (ids: string[]) => ids.map((id) => ({ id }))),
      findAll: jest.fn().mockResolvedValue([{ id: 'all' }]),
    };
    teacherAccess = {
      canTeacherAccessStudent: jest.fn(async (_userId: string, id: string) => id === 'student-own'),
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
    };
    familyAccess = {
      canFamilyAccessStudent: jest.fn(async (_userId: string, id: string) => id === 'student-child'),
    };
    controller = new StudentsController(
      studentsService,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      teacherAccess,
      familyAccess,
    );
  });

  it('permite al profesor leer su alumno y rechaza un ID manipulado', async () => {
    await expect(controller.findOne(
      'student-own',
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    )).resolves.toEqual({ id: 'student-own' });

    await expect(controller.findOne(
      'student-foreign',
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(studentsService.findOne).not.toHaveBeenCalledWith('student-foreign');
  });

  it('reserva las mutaciones de identidad y fotografía a administración', async () => {
    expect(Reflect.getMetadata(ROLES_KEY, StudentsController.prototype.update))
      .toEqual([UserRole.ADMIN]);
    expect(Reflect.getMetadata(ROLES_KEY, StudentsController.prototype.removePhoto))
      .toEqual([UserRole.ADMIN]);

    // Defense in depth: even bypassing the route guard, a foreign ID is denied.
    await expect(controller.update(
      'student-foreign',
      { firstName: 'No autorizado' },
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    )).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.removePhoto(
      'student-foreign',
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(studentsService.update).not.toHaveBeenCalled();
    expect(studentsService.removePhoto).not.toHaveBeenCalled();
  });

  it('el alumno solo puede consultar su propia ficha', async () => {
    const request = { user: { role: UserRole.STUDENT, studentId: 'student-own', sub: 'student-user' } };
    await expect(controller.findOne('student-own', request)).resolves.toEqual({ id: 'student-own' });
    await expect(controller.findOne('student-foreign', request)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la familia accede al hijo vinculado y no a otro menor', async () => {
    const request = { user: { role: UserRole.FAMILY, sub: 'family-user' } };
    await expect(controller.findOne('student-child', request)).resolves.toEqual({ id: 'student-child' });
    await expect(controller.findOne('student-foreign', request)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('my-students usa la bolsa autorizada y administración conserva el listado completo', async () => {
    await expect(controller.getMyStudents(
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    )).resolves.toEqual([{ id: 'student-own' }]);
    expect(studentsService.findByIds).toHaveBeenCalledWith(['student-own']);

    await expect(controller.getMyStudents(
      { user: { role: UserRole.ADMIN, sub: 'admin' } },
    )).resolves.toEqual([{ id: 'all' }]);
  });
});
