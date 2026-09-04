import { ForbiddenException } from '@nestjs/common';
import { TeachersController } from './teachers.controller';
import { UserRole } from '../users/entities/user.entity';

describe('TeachersController self scope', () => {
  const ownTeacher = { id: 'teacher-own', user: { id: 'teacher-user' } } as any;
  let teachersService: any;
  let controller: TeachersController;

  beforeEach(() => {
    teachersService = {
      findByUserId: jest.fn().mockResolvedValue(ownTeacher),
      findAll: jest.fn().mockResolvedValue([ownTeacher, { id: 'teacher-foreign' }]),
      findOne: jest.fn(async (id: string) => ({ id })),
    };
    controller = new TeachersController(teachersService, {} as any, {} as any);
  });

  it('un profesor solo aparece a sí mismo en el listado', async () => {
    const result = await controller.findAll(
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
    );
    expect(result).toEqual([ownTeacher]);
    expect(teachersService.findAll).not.toHaveBeenCalled();
  });

  it('rechaza teacherId y userId ajenos', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user' } };
    await expect(controller.findOne('teacher-foreign', req)).rejects.toBeInstanceOf(ForbiddenException);
    expect(() => controller.findByUserId('foreign-user', req)).toThrow(ForbiddenException);
  });

  it('conserva el acceso administrativo solo al censo activo', async () => {
    await expect(controller.findAll(
      { user: { role: UserRole.ADMIN, sub: 'admin' } },
      'true',
    )).resolves.toHaveLength(2);
    expect(teachersService.findAll).toHaveBeenCalledWith(false);
  });
});
