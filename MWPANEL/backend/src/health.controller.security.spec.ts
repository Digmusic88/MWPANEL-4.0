import 'reflect-metadata';
import { IS_PUBLIC_KEY } from './common/decorators/public.decorator';
import { UserRole } from './modules/users/entities/user.entity';
import { HealthController } from './health.controller';

describe('HealthController security metadata', () => {
  it('mantiene públicas únicamente las sondas inocuas', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, HealthController.prototype.getStatus)).toBe(true);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, HealthController.prototype.getMaintenanceStatus)).toBe(true);
  });

  it.each(['runDiagnostics'])('no expone públicamente %s', (methodName) => {
    const handler = (HealthController.prototype as any)[methodName];
    expect(handler).toBeDefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).not.toBe(true);
  });

  it('restringe el controlador de diagnóstico a administradores', () => {
    expect(Reflect.getMetadata('roles', HealthController)).toEqual([UserRole.ADMIN]);
  });

  it('no vuelve a incorporar rutas de prueba o datos simulados', () => {
    for (const methodName of [
      'testEmails',
      'testBirthday',
      'aiSuggest',
      'saveEvaluation',
      'getEvaluationHistory',
      'getMockStudentNotes',
    ]) {
      expect((HealthController.prototype as any)[methodName]).toBeUndefined();
    }
  });
});
