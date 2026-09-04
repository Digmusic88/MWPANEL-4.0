import { BadRequestException } from '@nestjs/common';
import {
  AcademicRecurrenceType,
  ScheduleExceptionType,
} from '../academic-organization.types';
import { AcademicConflictEngineService } from './academic-conflict-engine.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

describe('AcademicScheduleQueryService occurrence integrity', () => {
  it('does not collapse two reschedules onto the same attendance date', async () => {
    const query = jest.fn(async (sql: string) => {
      if (
        sql.includes('SELECT ss.id, ss."academicYearId"') &&
        !sql.includes('JOIN time_slots')
      ) {
        return [
          {
            id: 'session-1',
            academicYearId: 'year-1',
            subjectAssignmentId: 'group-1',
          },
        ];
      }
      if (
        sql.includes('FROM schedule_sessions ss') &&
        sql.includes('JOIN time_slots')
      ) {
        return [
          {
            id: 'session-1',
            subjectAssignmentId: 'group-1',
            academicYearId: 'year-1',
            classroomId: 'room-1',
            timeSlotId: 'slot-1',
            dayOfWeek: 1,
            startDate: '2026-09-07',
            endDate: '2026-09-28',
            recurrenceType: AcademicRecurrenceType.WEEKLY,
            recurrenceAnchorDate: '2026-09-07',
            occurrenceDate: null,
            weekParity: null,
            startTime: '10:00:00',
            endTime: '11:00:00',
          },
        ];
      }
      if (sql.includes('FROM schedule_session_exceptions')) {
        return [
          {
            scheduleSessionId: 'session-1',
            exceptionDate: '2026-09-07',
            type: ScheduleExceptionType.RESCHEDULE,
            replacementDate: '2026-09-08',
            replacementStartTime: '09:00:00',
            replacementEndTime: '10:00:00',
            replacementClassroomId: null,
            replacementTeacherId: null,
          },
          {
            scheduleSessionId: 'session-1',
            exceptionDate: '2026-09-14',
            type: ScheduleExceptionType.RESCHEDULE,
            replacementDate: '2026-09-08',
            replacementStartTime: '12:00:00',
            replacementEndTime: '13:00:00',
            replacementClassroomId: null,
            replacementTeacherId: null,
          },
        ];
      }
      if (sql.includes('FROM academic_calendar')) return [];
      if (sql.includes('FROM subject_group_memberships')) return [];
      if (sql.includes('FROM (') && sql.includes('subject_group_teachers'))
        return [];
      return [];
    });
    const service = new AcademicScheduleQueryService(
      { manager: { query } } as any,
      new AcademicConflictEngineService()
    );

    await expect(
      service.resolveSessionOccurrence('session-1', '2026-09-08')
    ).rejects.toThrow(/más de una ocurrencia/i);
  });

  it('rejects an exception pattern outside the academic year/group validity', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM subject_assignments sa')) {
        return [
          {
            id: 'group-1',
            academicYearId: 'year-1',
            organizationStatus: 'active',
            yearArchived: false,
            yearStartDate: '2026-09-01',
            yearEndDate: '2027-06-30',
            validFrom: '2026-09-15',
            validTo: '2027-06-15',
          },
        ];
      }
      return [];
    });
    const service = new AcademicScheduleQueryService(
      { manager: { query } } as any,
      new AcademicConflictEngineService()
    );

    await expect(
      service.previewEffectivePattern({
        sessionId: 'exception-1',
        subjectAssignmentId: 'group-1',
        academicYearId: 'year-1',
        dayOfWeek: 1,
        startDate: '2026-09-07',
        endDate: '2026-09-07',
        startTime: '10:00:00',
        endTime: '11:00:00',
        recurrenceType: AcademicRecurrenceType.ONE_OFF,
        occurrenceDate: '2026-09-07',
        teacherIds: [],
        studentIds: [],
      })
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('preserves PostgreSQL DATE boundaries when the driver returns Date objects', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM subject_assignments sa')) {
        return [
          {
            id: 'group-1',
            academicYearId: 'year-1',
            organizationStatus: 'active',
            organizationVersion: 1,
            yearArchived: false,
            yearStartDate: new Date('2026-06-30T22:00:00.000Z'),
            yearEndDate: new Date('2027-06-29T22:00:00.000Z'),
            validFrom: new Date('2026-06-30T22:00:00.000Z'),
            validTo: new Date('2027-06-29T22:00:00.000Z'),
          },
        ];
      }
      return [];
    });
    const service = new AcademicScheduleQueryService(
      { manager: { query } } as any,
      new AcademicConflictEngineService()
    );

    await expect(
      service.previewEffectivePattern({
        sessionId: 'session-at-year-end',
        subjectAssignmentId: 'group-1',
        academicYearId: 'year-1',
        dayOfWeek: 3,
        startDate: '2027-06-30',
        endDate: '2027-06-30',
        startTime: '10:00:00',
        endTime: '11:00:00',
        recurrenceType: AcademicRecurrenceType.ONE_OFF,
        occurrenceDate: '2027-06-30',
        teacherIds: [],
        studentIds: [],
      })
    ).resolves.toEqual(
      expect.objectContaining({
        candidate: expect.objectContaining({
          startDate: '2027-06-30',
          endDate: '2027-06-30',
        }),
      })
    );
  });
});
