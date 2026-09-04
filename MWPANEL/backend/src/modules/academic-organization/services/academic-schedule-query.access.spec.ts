import { AcademicConflictEngineService } from './academic-conflict-engine.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

describe('AcademicScheduleQueryService current student access', () => {
  it('requires an effective membership for canonical groups and preserves only the genuine legacy fallback', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([
        { id: 'canonical-with-membership' },
        { id: 'legacy-group' },
      ]);
    const service = new AcademicScheduleQueryService(
      { query, manager: { query } } as any,
      new AcademicConflictEngineService()
    );
    const sessions = [
      {
        id: 'session-member',
        subjectAssignment: { id: 'canonical-with-membership' },
      },
      {
        id: 'session-empty-canonical',
        subjectAssignment: { id: 'canonical-without-membership' },
      },
      {
        id: 'session-legacy',
        subjectAssignment: { id: 'legacy-group' },
      },
    ];

    await expect(
      service.filterCurrentStudentScheduleSessions('student-user-id', sessions)
    ).resolves.toEqual([sessions[0], sessions[2]]);

    const sql = query.mock.calls[0][0] as string;
    expect(sql).toContain('FROM subject_group_memberships membership');
    expect(sql).toContain("membership.status = 'active'");
    expect(sql).toContain('membership."effectiveFrom" <= $3::date');
    expect(sql).toContain('sa."teachingAssignmentId" IS NULL');
    expect(sql).toContain(
      "COALESCE(sa.\"organizationStatus\", 'legacy') = 'legacy'"
    );
    expect(query.mock.calls[0][1]).toEqual([
      [
        'canonical-with-membership',
        'canonical-without-membership',
        'legacy-group',
      ],
      'student-user-id',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    ]);
  });
});
