import 'reflect-metadata';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AcademicOrganizationController } from './academic-organization.controller';

describe('AcademicOrganizationController membership access', () => {
  it.each([
    'studentPool',
    'previewMembership',
    'confirmMembership',
    'previewBulkMemberships',
    'confirmBulkMemberships',
  ] as const)('limita %s a ADMIN y TEACHER', method => {
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        AcademicOrganizationController.prototype[method]
      )
    ).toEqual([UserRole.ADMIN, UserRole.TEACHER]);
  });
});
