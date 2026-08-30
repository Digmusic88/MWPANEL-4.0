import 'reflect-metadata';

jest.setTimeout(60_000);

process.env.NODE_ENV = 'test';

const databaseName =
  process.env.DB_NAME ||
  process.env.DATABASE_NAME ||
  process.env.DB_NAME_TEST ||
  'mwpanel_test';

if (!/(^|[_-])(test|e2e)([_-]|$)/i.test(databaseName)) {
  throw new Error(
    `E2E abortado: la base "${databaseName}" no parece una base aislada de pruebas.`,
  );
}

// Unifica los nombres históricos con los que todavía usan algunos módulos.
process.env.DB_HOST = process.env.DB_HOST || process.env.DATABASE_HOST || 'localhost';
process.env.DB_PORT = process.env.DB_PORT || process.env.DATABASE_PORT || '5432';
process.env.DB_USER =
  process.env.DB_USER || process.env.DATABASE_USERNAME || process.env.DATABASE_USER || 'mwpanel';
process.env.DB_PASSWORD =
  process.env.DB_PASSWORD || process.env.DATABASE_PASSWORD || 'mwpanel';
process.env.DB_NAME = databaseName;
process.env.DATABASE_NAME = databaseName;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'e2e-only-jwt-secret';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'e2e-only-refresh-secret';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'e2e-admin@example.invalid';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'E2E-only-password-123!';
