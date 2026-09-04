import { ForbiddenException } from '@nestjs/common';
import { ClassGroupsController } from './class-groups.controller';
import { UserRole } from '../users/entities/user.entity';

describe('ClassGroupsController object scope', () => {
  const activeStudent = (id: string) => ({
    id,
    user: { isActive: true, profile: { firstName: id } },
  });
  const ownGroup: any = {
    id: 'group-own',
    students: [activeStudent('student-own'), activeStudent('student-peer')],
  };
  const foreignGroup: any = {
    id: 'group-foreign',
    students: [activeStudent('student-foreign')],
  };

  let classGroupsService: any;
  let teacherAccess: any;
  let familyAccess: any;
  let controller: ClassGroupsController;

  beforeEach(() => {
    classGroupsService = {
      findAll: jest.fn().mockResolvedValue([ownGroup, foreignGroup]),
      findOne: jest.fn(async (id: string) =>
        id === ownGroup.id ? ownGroup : foreignGroup
      ),
    };
    teacherAccess = {
      getAccessibleClassGroupIds: jest.fn().mockResolvedValue(['group-own']),
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
      getTutoredClassGroupIds: jest.fn().mockResolvedValue(['group-own']),
      canTeacherTutorClassGroup: jest.fn().mockResolvedValue(false),
      canTeacherReviewAttendanceRequestsForGroup: jest
        .fn()
        .mockResolvedValue(false),
    };
    familyAccess = {
      getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
    };
    controller = new ClassGroupsController(
      classGroupsService,
      teacherAccess,
      familyAccess
    );
  });

  it('limita el listado docente a sus grupos y no serializa alumnos fuera de su bolsa', async () => {
    const result = await controller.findAll({
      user: { role: UserRole.TEACHER, sub: 'teacher-user' },
    });

    expect(result.map(group => group.id)).toEqual(['group-own']);
    expect(classGroupsService.findAll).toHaveBeenCalledWith(true);
    expect(result[0].students.map(student => student.id)).toEqual([
      'student-own',
    ]);
    expect(JSON.stringify(result)).not.toContain('student-peer');
    expect(JSON.stringify(result)).not.toContain('student-foreign');
  });

  it('rechaza el detalle directo de un grupo docente ajeno', async () => {
    await expect(
      controller.findOne('group-foreign', {
        user: { role: UserRole.TEACHER, sub: 'teacher-user' },
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un alumno solo ve su grupo y nunca el perfil de sus compañeros', async () => {
    const result = await controller.findAll({
      user: {
        role: UserRole.STUDENT,
        studentId: 'student-own',
        sub: 'student-user',
      },
    });

    expect(result).toHaveLength(1);
    expect(result[0].students.map(student => student.id)).toEqual([
      'student-own',
    ]);
  });

  it('una familia solo ve grupos e hijos vinculados', async () => {
    const result = await controller.findAll({
      user: { role: UserRole.FAMILY, sub: 'family-user' },
    });

    expect(result).toHaveLength(1);
    expect(result[0].students.map(student => student.id)).toEqual([
      'student-own',
    ]);
    await expect(
      controller.findOne('group-foreign', {
        user: { role: UserRole.FAMILY, sub: 'family-user' },
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('conserva el acceso completo de administración', async () => {
    const result = await controller.findAll({
      user: { role: UserRole.ADMIN, sub: 'admin' },
    });
    expect(result).toEqual([ownGroup, foreignGroup]);
    expect(teacherAccess.getAccessibleClassGroupIds).not.toHaveBeenCalled();
  });

  it('da edición al profesor de primera hora y revisión también al tutor', async () => {
    teacherAccess.getAccessibleClassGroupIds.mockResolvedValue([
      'group-3',
      'group-4',
      'group-5',
    ]);
    teacherAccess.getAccessibleStudentIds.mockResolvedValue([
      'student-3',
      'student-4',
      'student-5',
    ]);
    teacherAccess.getTutoredClassGroupIds.mockResolvedValue(['group-4']);
    teacherAccess.canTeacherTutorClassGroup.mockImplementation(
      async (_userId: string, groupId: string) => groupId === 'group-3'
    );
    teacherAccess.canTeacherReviewAttendanceRequestsForGroup.mockImplementation(
      async (_userId: string, groupId: string) =>
        groupId === 'group-3' || groupId === 'group-4'
    );
    classGroupsService.findAll.mockResolvedValue([
      {
        id: 'group-3',
        name: 'Grupo 3',
        students: [activeStudent('student-3')],
      },
      {
        id: 'group-4',
        name: 'Grupo 4',
        students: [activeStudent('student-4')],
      },
      {
        id: 'group-5',
        name: 'Grupo 5',
        students: [activeStudent('student-5')],
      },
    ]);

    const result = await controller.getMyGroups(
      { user: { role: UserRole.TEACHER, sub: 'teacher-user' } },
      '2026-09-02'
    );

    expect(result).toEqual([
      expect.objectContaining({
        id: 'group-3',
        attendanceAccess: 'edit',
        canEditAttendance: true,
        canReviewAttendanceRequests: true,
        isTutoredByMe: false,
      }),
      expect.objectContaining({
        id: 'group-4',
        attendanceAccess: 'read',
        canEditAttendance: false,
        canReviewAttendanceRequests: true,
        isTutoredByMe: true,
      }),
      expect.objectContaining({
        id: 'group-5',
        attendanceAccess: 'read',
        canEditAttendance: false,
        canReviewAttendanceRequests: false,
        isTutoredByMe: false,
      }),
    ]);
    expect(teacherAccess.canTeacherTutorClassGroup).toHaveBeenCalledWith(
      'teacher-user',
      'group-3',
      '2026-09-02'
    );
  });
});
