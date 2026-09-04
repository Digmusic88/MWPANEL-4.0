import { ForbiddenException } from '@nestjs/common';
import { FamiliesController } from './families.controller';
import { UserRole } from '../users/entities/user.entity';

describe('FamiliesController object scope', () => {
  let familiesService: any;
  let teacherAccess: any;
  let familyAccess: any;
  let controller: FamiliesController;

  beforeEach(() => {
    familiesService = {
      findAll: jest.fn().mockResolvedValue([{ id: 'family-all' }]),
      findAllForStudentIds: jest.fn().mockResolvedValue([{ id: 'family-own' }]),
      findOne: jest.fn(async (id: string) => ({ id })),
      findOneForStudentIds: jest.fn(async (id: string) => ({ id, students: [{ studentId: 'student-own' }] })),
      getChildrenByFamilyId: jest.fn().mockResolvedValue([{ id: 'student-own' }]),
    };
    teacherAccess = {
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
      canTeacherAccessFamily: jest.fn(async (_userId: string, id: string) => id === 'family-own'),
    };
    familyAccess = {
      canFamilyAccessFamily: jest.fn(async (_userId: string, id: string) => id === 'family-own'),
    };
    controller = new FamiliesController(
      familiesService,
      {} as any,
      {} as any,
      {} as any,
      teacherAccess,
      familyAccess,
    );
  });

  it('el listado docente se construye solo con sus alumnos autorizados', async () => {
    const result = await controller.findAll(
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
      'true',
    );
    expect(result).toEqual([{ id: 'family-own' }]);
    expect(familiesService.findAllForStudentIds).toHaveBeenCalledWith(['student-own'], false);
    expect(familiesService.findAll).not.toHaveBeenCalled();
  });

  it('rechaza familia e hijos ajenos mediante URL directa', async () => {
    const request = { user: { role: UserRole.TEACHER, sub: 'teacher-user' } };
    await expect(controller.findOne('family-foreign', request)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.getFamilyChildren('family-foreign', request)).rejects.toBeInstanceOf(ForbiddenException);
    expect(familiesService.findOne).not.toHaveBeenCalled();
  });

  it('una cuenta familiar solo consulta su propia familia', async () => {
    const request = { user: { role: UserRole.FAMILY, sub: 'family-user' } };
    await expect(controller.findOne('family-own', request)).resolves.toEqual({ id: 'family-own' });
    await expect(controller.findOne('family-foreign', request)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('administración conserva acceso completo solo al censo activo', async () => {
    await expect(controller.findAll(
      { user: { role: UserRole.ADMIN, sub: 'admin' } },
      'true',
    )).resolves.toEqual([{ id: 'family-all' }]);
    expect(familiesService.findAll).toHaveBeenCalledWith(false);
  });
});
