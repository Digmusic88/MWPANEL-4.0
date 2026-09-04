import { UserRole } from '../users/entities/user.entity';
import { AcademicOrganizationController } from './academic-organization.controller';

describe('AcademicOrganizationController transfer request access', () => {
  it.each([
    'listTransferRequests',
    'approveTransfer',
    'rejectTransfer',
  ] as const)('permite a Administración y profesorado acceder a %s', method => {
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype[method]
      )
    ).toEqual([UserRole.ADMIN, UserRole.TEACHER]);
  });

  it.each(['approveTransfer', 'rejectTransfer'] as const)(
    'no expone %s a alumnado ni familias',
    method => {
      const roles = Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype[method]
      );
      expect(roles).not.toContain(UserRole.STUDENT);
      expect(roles).not.toContain(UserRole.FAMILY);
    }
  );
});
