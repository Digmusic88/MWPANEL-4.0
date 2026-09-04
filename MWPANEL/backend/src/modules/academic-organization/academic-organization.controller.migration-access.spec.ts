import { UserRole } from '../users/entities/user.entity';
import { AcademicOrganizationController } from './academic-organization.controller';

describe('AcademicOrganizationController migration issue access', () => {
  it.each([
    'listMembershipMigrationIssues',
    'getMembershipMigrationIssue',
    'previewMembershipMigrationResolution',
    'resolveMembershipMigrationIssue',
  ] as const)('limita %s exclusivamente a Administración', method => {
    expect(
      Reflect.getMetadata(
        'roles',
        AcademicOrganizationController.prototype[method]
      )
    ).toEqual([UserRole.ADMIN]);
  });
});
