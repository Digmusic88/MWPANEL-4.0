import { DataSource } from 'typeorm';
import { databaseConfig } from './data-source';
import { DisableRedundantLocalAutoBackup1792610000000 } from './migrations/1792610000000-DisableRedundantLocalAutoBackup';
import { CreateAiUsageDaily1792620000000 } from './migrations/1792620000000-CreateAiUsageDaily';
import { CreateDuaUserConfigurations1792630000000 } from './migrations/1792630000000-CreateDuaUserConfigurations';
import { SyncGradedExamSubmissions1792640000000 } from './migrations/1792640000000-SyncGradedExamSubmissions';
import { CreateGradingScales1792650000000 } from './migrations/1792650000000-CreateGradingScales';
import { CreateEvaluationGovernance1792670000000 } from './migrations/1792670000000-CreateEvaluationGovernance';
import { CreateEvaluationSessions1792680000000 } from './migrations/1792680000000-CreateEvaluationSessions';
import { CreateAcademicDocuments1792690000000 } from './migrations/1792690000000-CreateAcademicDocuments';
import { CreateAcademicFollowUpsAndProcedures1792700000000 } from './migrations/1792700000000-CreateAcademicFollowUpsAndProcedures';
import { CreateIntegrationApiKeys1792710000000 } from './migrations/1792710000000-CreateIntegrationApiKeys';

/**
 * Forward-only migration manifest for the existing MW Panel installation.
 *
 * The historical ledger predates the current deployment workflow: many old
 * migrations are not registered even though their schema is already present.
 * Loading the complete directory for a routine deployment could therefore
 * replay obsolete DDL. Every new production migration must be reviewed and
 * added explicitly here.
 *
 * A brand-new database must be bootstrapped with data-source.ts first.
 */
export const operationalMigrations = [
  DisableRedundantLocalAutoBackup1792610000000,
  CreateAiUsageDaily1792620000000,
  CreateDuaUserConfigurations1792630000000,
  SyncGradedExamSubmissions1792640000000,
  CreateGradingScales1792650000000,
  CreateEvaluationGovernance1792670000000,
  CreateEvaluationSessions1792680000000,
  CreateAcademicDocuments1792690000000,
  CreateAcademicFollowUpsAndProcedures1792700000000,
  CreateIntegrationApiKeys1792710000000,
];

const OperationalDataSource = new DataSource({
  ...databaseConfig,
  migrations: operationalMigrations,
});

export default OperationalDataSource;
