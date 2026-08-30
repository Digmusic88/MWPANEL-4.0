import { randomBytes } from 'crypto';
import { validateEnvironment } from './env.validation';

const runtimeFixtureSecret = (bytes: number): string =>
  randomBytes(bytes).toString('hex');
const knownPlaceholderPassword = [
  'change',
  'me',
  'password',
  'for',
  'production',
].join('-');
const historicalDatabasePassword = ['mwpanel', String(123)].join('');

const validProductionEnvironment = {
  NODE_ENV: 'production',
  PORT: '3000',
  DB_HOST: 'postgres',
  DB_USER: 'mwpanel',
  DB_PASSWORD: runtimeFixtureSecret(12),
  DB_NAME: 'mwpanel',
  JWT_SECRET: runtimeFixtureSecret(32),
  JWT_REFRESH_SECRET: runtimeFixtureSecret(32),
  ADMIN_EMAIL: 'admin@school.invalid',
  ADMIN_PASSWORD: runtimeFixtureSecret(12),
};

describe('validateEnvironment', () => {
  it('accepts the variables consumed by the production application', () => {
    expect(validateEnvironment(validProductionEnvironment)).toBe(
      validProductionEnvironment
    );
  });

  it('rejects a missing database password before application startup', () => {
    expect(() =>
      validateEnvironment({ ...validProductionEnvironment, DB_PASSWORD: '' })
    ).toThrow('DB_PASSWORD');
  });

  it('rejects known placeholder secrets in production', () => {
    expect(() =>
      validateEnvironment({
        ...validProductionEnvironment,
        ADMIN_PASSWORD: knownPlaceholderPassword,
      })
    ).toThrow('ADMIN_PASSWORD');
  });

  it('rejects the historical database password', () => {
    expect(() =>
      validateEnvironment({
        ...validProductionEnvironment,
        DB_PASSWORD: historicalDatabasePassword,
      })
    ).toThrow('DB_PASSWORD');
  });

  it('does not require production services in unit-test environments', () => {
    expect(validateEnvironment({ NODE_ENV: 'test' })).toEqual({
      NODE_ENV: 'test',
    });
  });
});
