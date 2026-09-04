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
import { CreateStaffMeetingAgendaComments1792720000000 } from './migrations/1792720000000-CreateStaffMeetingAgendaComments';
import { AddAgendaCommentDeletion1792730000000 } from './migrations/1792730000000-AddAgendaCommentDeletion';
import { AddSubjectScheduleColor1793010000000 } from './migrations/1793010000000-AddSubjectScheduleColor';
import { CreateTaskRecurrenceSeries1793020000000 } from './migrations/1793020000000-CreateTaskRecurrenceSeries';
import { AllowDriveOnlySubmissionAttachments1793030000000 } from './migrations/1793030000000-AllowDriveOnlySubmissionAttachments';
import { BindAttendanceRequestsToClassGroup1793040000000 } from './migrations/1793040000000-BindAttendanceRequestsToClassGroup';
import { BackfillSubjectScheduleColors1793050000000 } from './migrations/1793050000000-BackfillSubjectScheduleColors';
import { LinkTasksToLessonResources1793060000000 } from './migrations/1793060000000-LinkTasksToLessonResources';
import { AllowUnknownStudentBirthDate1793080000000 } from './migrations/1793080000000-AllowUnknownStudentBirthDate';
import { SyncSecretariaStudentBirthDate1793090000000 } from './migrations/1793090000000-SyncSecretariaStudentBirthDate';
import { CreateHistoricalLessonWorkspaces1793100000000 } from './migrations/1793100000000-CreateHistoricalLessonWorkspaces';
import { MigrateLegacyResourcesToLessons1793110000000 } from './migrations/1793110000000-MigrateLegacyResourcesToLessons';
import { CreateLessonResourceQuizzes1793120000000 } from './migrations/1793120000000-CreateLessonResourceQuizzes';
import { HardenOfficialAcademicWorkflows1793130000000 } from './migrations/1793130000000-HardenOfficialAcademicWorkflows';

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
  CreateStaffMeetingAgendaComments1792720000000,
  AddAgendaCommentDeletion1792730000000,
  AddSubjectScheduleColor1793010000000,
  CreateTaskRecurrenceSeries1793020000000,
  AllowDriveOnlySubmissionAttachments1793030000000,
  BindAttendanceRequestsToClassGroup1793040000000,
  BackfillSubjectScheduleColors1793050000000,
  LinkTasksToLessonResources1793060000000,
  AllowUnknownStudentBirthDate1793080000000,
  SyncSecretariaStudentBirthDate1793090000000,
  CreateHistoricalLessonWorkspaces1793100000000,
  MigrateLegacyResourcesToLessons1793110000000,
  CreateLessonResourceQuizzes1793120000000,
  HardenOfficialAcademicWorkflows1793130000000,
];

const OperationalDataSource = new DataSource({
  ...databaseConfig,
  migrations: operationalMigrations,
});

export default OperationalDataSource;
