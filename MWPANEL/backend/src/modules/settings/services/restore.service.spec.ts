import { RestoreService } from './restore.service';

describe('RestoreService safeguards', () => {
  const buildService = () => {
    const gateway = { emitProgress: jest.fn() };
    const service = new RestoreService(
      {} as any,
      {} as any,
      gateway as any,
      {} as any,
    );
    return { service, gateway };
  };

  it('genera tokens ligados al usuario y de un solo uso', async () => {
    const { service } = buildService();
    const token = await service.generateRestoreToken('admin-1');

    await expect(service.validateRestoreToken(token, 'admin-2')).resolves.toBe(false);
    await expect(service.validateRestoreToken(token, 'admin-1')).resolves.toBe(false);

    const validToken = await service.generateRestoreToken('admin-1');
    await expect(service.validateRestoreToken(validToken, 'admin-1')).resolves.toBe(true);
    await expect(service.validateRestoreToken(validToken, 'admin-1')).resolves.toBe(false);
  });

  it('mantiene el progreso numérico aunque el paso devuelva datos', async () => {
    const { service } = buildService();
    const result = await (service as any).executeStep(
      'session-1',
      'validation',
      0,
      async () => '/opt/mw-panel/backups/example.sql.gz',
    );

    expect(result).toEqual({
      progress: 10,
      result: '/opt/mw-panel/backups/example.sql.gz',
    });
    expect(service.getRestoreStatus('session-1')).toMatchObject({
      status: 'active',
      progress: 0,
      step: 'validation',
    });
  });
});
