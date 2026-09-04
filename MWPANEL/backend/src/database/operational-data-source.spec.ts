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
      'CreateStaffMeetingAgendaComments1792720000000',
      'AddAgendaCommentDeletion1792730000000',
      'AddSubjectScheduleColor1793010000000',
      'CreateTaskRecurrenceSeries1793020000000',
      'AllowDriveOnlySubmissionAttachments1793030000000',
      'BindAttendanceRequestsToClassGroup1793040000000',
      'BackfillSubjectScheduleColors1793050000000',
      'LinkTasksToLessonResources1793060000000',
      'AllowUnknownStudentBirthDate1793080000000',
      'SyncSecretariaStudentBirthDate1793090000000',
      'CreateHistoricalLessonWorkspaces1793100000000',
      'MigrateLegacyResourcesToLessons1793110000000',
      'CreateLessonResourceQuizzes1793120000000',
      'HardenOfficialAcademicWorkflows1793130000000',
    ]);
    expect(names.every(name => Number(name.match(/(\d{13})$/)?.[1]) > 1792500000000)).toBe(true);
  });
});
