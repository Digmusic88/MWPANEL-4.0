import { validateEnvironment } from './env.validation';

const validProductionEnvironment = {
  NODE_ENV: 'production',
  PORT: '3000',
  DB_HOST: 'postgres',
  DB_USER: 'mwpanel',
  DB_PASSWORD: 'Test-Database-Password-987654',
  DB_NAME: 'mwpanel',
  JWT_SECRET: 'jwt-unique-key-with-more-than-32-characters',
  JWT_REFRESH_SECRET: 'refresh-unique-key-with-more-than-32-characters',
  ADMIN_EMAIL: 'admin@school.invalid',
  ADMIN_PASSWORD: 'Admin-Unique-Key-987654',
};

describe('validateEnvironment', () => {
  it('accepts the variables consumed by the production application', () => {
    expect(validateEnvironment(validProductionEnvironment)).toBe(validProductionEnvironment);
  });

  it('rejects a missing database password before application startup', () => {
    expect(() =>
      validateEnvironment({ ...validProductionEnvironment, DB_PASSWORD: '' }),
    ).toThrow('DB_PASSWORD');
  });

  it('rejects known placeholder secrets in production', () => {
    expect(() =>
      validateEnvironment({
        ...validProductionEnvironment,
        ADMIN_PASSWORD: 'change-me-password-for-production',
      }),
    ).toThrow('ADMIN_PASSWORD');
  });

  it('rejects the historical database password', () => {
    expect(() =>
      validateEnvironment({ ...validProductionEnvironment, DB_PASSWORD: 'mwpanel123' }),
    ).toThrow('DB_PASSWORD');
  });

  it('does not require production services in unit-test environments', () => {
    expect(validateEnvironment({ NODE_ENV: 'test' })).toEqual({ NODE_ENV: 'test' });
  });
});
