import { UserRole } from '../users/entities/user.entity';
import { AcademicOrganizationController } from './academic-organization.controller';

describe('AcademicOrganizationController schedule mutation access', () => {
  it.each([
    'previewSession',
    'createSession',
    'updateSession',
    'previewArchiveSession',
    'archiveSession',
    'previewPrimaryTeacherChange',
    'confirmPrimaryTeacherChange',
  ] as const)('reserva %s exclusivamente a Administración', method => {
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype[method]
      )
    ).toEqual([UserRole.ADMIN]);
  });

  it('mantiene la consulta del horario disponible para todos los perfiles académicos', () => {
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype.listSessions
      )
    ).toEqual([
      UserRole.ADMIN,
      UserRole.TEACHER,
      UserRole.STUDENT,
      UserRole.FAMILY,
    ]);
  });
});
