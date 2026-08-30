import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { UserRole } from '../modules/users/entities/user.entity';
import { AuthController } from '../modules/auth/auth.controller';
import { SettingsController } from '../modules/settings/settings.controller';
import { StudentNotesController } from '../modules/student-notes/student-notes.controller';
import { RubricsController } from '../modules/activities/controllers/rubrics.controller';

describe('Rutas administrativas heredadas', () => {
  const expectAdminOnly = (controller: any, method: string) => {
    const handler = controller.prototype[method];
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).not.toBe(true);
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toContain(UserRole.ADMIN);
  };

  it('no permite registrar usuarios sin autenticación administrativa', () => {
    expectAdminOnly(AuthController, 'register');
  });

  it('protege operaciones de configuración que conservan nombres de ruta legacy', () => {
    expectAdminOnly(SettingsController, 'initializeModuleRoleSettingsPublic');
    expectAdminOnly(SettingsController, 'configureModuleForRolesPublic');
    expectAdminOnly(SettingsController, 'getModuleRoleSettingsPublic');
  });

  it('protege disparadores manuales de moderación y mantenimiento de rúbricas', () => {
    expectAdminOnly(StudentNotesController, 'cronProcessExpiredReports');
    expectAdminOnly(RubricsController, 'recalculateAllMaxScores');
  });
});
