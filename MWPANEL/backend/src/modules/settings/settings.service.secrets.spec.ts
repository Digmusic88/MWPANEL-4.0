import { SettingsService } from './settings.service';

describe('SettingsService sensitive response filtering', () => {
  const service = Object.create(SettingsService.prototype) as SettingsService;
  const previous = process.env.SETTINGS_ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.SETTINGS_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-characters';
  });

  afterAll(() => {
    if (previous === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY;
    else process.env.SETTINGS_ENCRYPTION_KEY = previous;
  });

  it('nunca devuelve una clave API en las respuestas administrativas', () => {
    const safe = service.toSafeSetting({
      key: 'anthropic_api_key',
      value: 'secret-value',
      defaultValue: 'another-secret',
      validationRules: JSON.stringify({ sensitive: true }),
    } as any);
    expect(safe.value).toBe('');
    expect(safe.defaultValue).toBe('');
  });

  it('mantiene intactos los ajustes no sensibles', () => {
    const setting = { key: 'system_name', value: 'MW Panel', validationRules: null } as any;
    expect(service.toSafeSetting(setting)).toBe(setting);
  });

  it('migra secretos históricos en texto plano al inicializar', async () => {
    const setting: any = {
      key: 'openrouter_api_key',
      value: 'legacy-plaintext',
      defaultValue: 'legacy-default-copy',
      validationRules: JSON.stringify({ sensitive: true }),
    };
    const repository: any = {
      find: jest.fn().mockResolvedValue([setting]),
      save: jest.fn().mockResolvedValue(undefined),
    };
    const initialized = new SettingsService(repository);
    await initialized.onModuleInit();
    expect(setting.value).toMatch(/^enc:v1:/);
    expect(setting.defaultValue).toBe('');
    expect(repository.save).toHaveBeenCalledWith([setting]);
    expect(await initialized.getValue('openrouter_api_key')).toBe('legacy-plaintext');
  });

  it('cifra los secretos creados o actualizados mediante upsert', async () => {
    const existing: any = {
      key: 'openrouter_api_key',
      type: 'string',
      value: 'old-secret',
      defaultValue: 'old-default-copy',
      validationRules: JSON.stringify({ sensitive: true }),
    };
    const repository: any = {
      findOne: jest.fn().mockResolvedValue(existing),
      save: jest.fn().mockImplementation(async value => value),
    };
    const initialized = new SettingsService(repository);

    await initialized.upsert('openrouter_api_key', 'replacement-secret');

    expect(existing.value).toMatch(/^enc:v1:/);
    expect(existing.value).not.toContain('replacement-secret');
    expect(existing.defaultValue).toBe('');
    expect(await initialized.getValue('openrouter_api_key')).toBe('replacement-secret');
  });
});
