import { databaseConfig } from './data-source';

describe('database migration discovery', () => {
  it('resuelve entidades y migraciones desde el directorio compilado o fuente', () => {
    expect(databaseConfig.entities).toEqual([expect.stringContaining('/../**/*.entity{.ts,.js}')]);
    expect(databaseConfig.migrations).toEqual([expect.stringContaining('/migrations/*{.ts,.js}')]);
    expect(databaseConfig.migrations[0]).not.toContain('dist/database');
  });
});
