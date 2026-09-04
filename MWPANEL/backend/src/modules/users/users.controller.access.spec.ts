import { ForbiddenException } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UserRole } from './entities/user.entity';

describe('UsersController teacher scope', () => {
  let usersService: any;
  let teacherAccess: any;
  let controller: UsersController;

  beforeEach(() => {
    usersService = {
      findAll: jest.fn().mockResolvedValue({ users: [], total: 0, page: 1, limit: 10, totalPages: 0 }),
      findOne: jest.fn(async (id: string) => ({ id })),
      getUsersByRole: jest.fn().mockResolvedValue([]),
    };
    teacherAccess = {
      getAccessibleUserIds: jest.fn().mockResolvedValue(['teacher-user', 'student-user', 'family-user']),
      canTeacherAccessUser: jest.fn(async (_actor: string, id: string) =>
        ['teacher-user', 'student-user', 'family-user'].includes(id)),
    };
    controller = new UsersController(usersService, teacherAccess);
  });

  it('pasa una allow-list cerrada a listados y filtros por rol', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user' } };
    await controller.findAll(1, 10, UserRole.STUDENT, undefined, req);
    expect(usersService.findAll).toHaveBeenCalledWith(
      1,
      10,
      UserRole.STUDENT,
      undefined,
      ['teacher-user', 'student-user', 'family-user'],
    );

    await controller.getUsersByRole(UserRole.FAMILY, req);
    expect(usersService.getUsersByRole).toHaveBeenCalledWith(
      UserRole.FAMILY,
      ['teacher-user', 'student-user', 'family-user'],
    );
  });

  it('rechaza un usuario ajeno aunque se manipule el UUID de la URL', async () => {
    const req = { user: { role: UserRole.TEACHER, sub: 'teacher-user' } };
    await expect(controller.findOne('foreign-user', req)).rejects.toBeInstanceOf(ForbiddenException);
    expect(usersService.findOne).not.toHaveBeenCalled();
    await expect(controller.findOne('student-user', req)).resolves.toEqual({ id: 'student-user' });
  });

  it('administración no recibe allow-list', async () => {
    await controller.findAll(
      1,
      10,
      undefined,
      undefined,
      { user: { role: UserRole.ADMIN, sub: 'admin' } },
    );
    expect(usersService.findAll).toHaveBeenCalledWith(1, 10, undefined, undefined, undefined);
  });
});
