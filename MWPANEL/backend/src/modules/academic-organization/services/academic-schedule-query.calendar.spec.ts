import {
  AcademicRecurrenceType,
  ScheduleExceptionType,
} from '../academic-organization.types';
import { AcademicConflictEngineService } from './academic-conflict-engine.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

describe('AcademicScheduleQueryService non-teaching calendar integration', () => {
  it('loads only class-affecting holidays/no-class days and suppresses the occurrence', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM schedule_sessions ss')) {
        return [
          {
            id: 'session-1',
            subjectAssignmentId: 'group-1',
            academicYearId: 'year-1',
            classroomId: 'room-1',
            timeSlotId: 'slot-1',
            dayOfWeek: 1,
            startDate: '2026-09-07',
            endDate: '2026-09-07',
            recurrenceType: AcademicRecurrenceType.WEEKLY,
            recurrenceAnchorDate: '2026-09-07',
            occurrenceDate: null,
            weekParity: null,
            startTime: '10:00:00',
            endTime: '11:00:00',
          },
        ];
      }
      if (sql.includes('FROM subject_group_memberships')) return [];
      if (sql.includes('FROM schedule_session_exceptions')) {
        return [
          {
            scheduleSessionId: 'session-1',
            exceptionDate: '2026-09-07',
            type: ScheduleExceptionType.ROOM_OVERRIDE,
            replacementDate: null,
            replacementClassroomId: 'room-2',
            replacementTeacherId: null,
            replacementStartTime: null,
            replacementEndTime: null,
          },
        ];
      }
      if (sql.includes('FROM academic_calendar'))
        return [{ date: '2026-09-07' }];
      if (sql.includes('FROM (') && sql.includes('subject_group_teachers')) {
        return [
          {
            subjectAssignmentId: 'group-1',
            teacherId: 'teacher-1',
            effectiveFrom: '2026-09-01',
            effectiveTo: '2027-07-01',
          },
        ];
      }
      return [];
    });
    const engine = new AcademicConflictEngineService();
    const service = new AcademicScheduleQueryService(
      { manager: { query } } as any,
      engine
    );

    const [loaded] = await service.loadPatterns('year-1');

    expect(loaded.nonTeachingDates).toEqual(['2026-09-07']);
    expect(loaded.occurrenceOverrides).toEqual([
      expect.objectContaining({ date: '2026-09-07', classroomId: 'room-2' }),
    ]);
    const calendarSql = query.mock.calls
      .map(([sql]) => sql)
      .find(sql => sql.includes('FROM academic_calendar'));
    expect(calendarSql).toContain('"affectsClasses" = true');
    expect(calendarSql).toContain("type IN ('holiday', 'no_classes')");
    const teacherScopeSql = query.mock.calls
      .map(([sql]) => sql)
      .find(
        sql => sql.includes('FROM (') && sql.includes('subject_group_teachers')
      );
    expect(teacherScopeSql).toContain('NOT EXISTS (');
    expect(teacherScopeSql).toContain(
      'canonical_teacher."subjectAssignmentId" = sa.id'
    );
    expect(teacherScopeSql).toContain("sgt.status IN ('active', 'ended')");

    const existing = {
      ...loaded,
      sessionId: 'session-2',
      subjectAssignmentId: 'group-2',
      classroomId: 'room-2',
    };
    expect(engine.detectConflicts(loaded, [existing])).toEqual([]);
  });
});
