import { operationalMigrations } from './operational-data-source';

describe('operational migration manifest', () => {
  it('solo incluye migraciones posteriores al baseline de producción', () => {
    const names = operationalMigrations.map(migration => migration.name);
    expect(names).toEqual([
      'DisableRedundantLocalAutoBackup1792610000000',
      'CreateAiUsageDaily1792620000000',
      'CreateDuaUserConfigurations1792630000000',
      'SyncGradedExamSubmissions1792640000000',
      'CreateGradingScales1792650000000',
      'CreateEvaluationGovernance1792670000000',
      'CreateEvaluationSessions1792680000000',
      'CreateAcademicDocuments1792690000000',
      'CreateAcademicFollowUpsAndProcedures1792700000000',
      'CreateIntegrationApiKeys1792710000000',
    ]);
    expect(names.every(name => Number(name.match(/(\d{13})$/)?.[1]) > 1792500000000)).toBe(true);
  });
});
