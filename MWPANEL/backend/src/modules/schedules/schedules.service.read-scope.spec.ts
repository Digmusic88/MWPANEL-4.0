import { Brackets } from 'typeorm';
import { SchedulesService } from './schedules.service';

type QueryCapture = {
  clauses: string[];
  joins: string[];
  selectedJoins: string[];
  parameters: Record<string, unknown>;
};

function createQueryBuilderCapture(rows: unknown[] = []) {
  const capture: QueryCapture = {
    clauses: [],
    joins: [],
    selectedJoins: [],
    parameters: {},
  };

  const recordWhere = (
    condition: unknown,
    parameters?: Record<string, unknown>
  ) => {
    if (condition instanceof Brackets) {
      const nested = createWhereExpressionRecorder(capture);
      condition.whereFactory(nested as any);
    } else if (typeof condition === 'string') {
      capture.clauses.push(condition);
    }
    Object.assign(capture.parameters, parameters || {});
  };

  const qb: any = {
    leftJoinAndSelect: jest.fn((relation: unknown) => {
      if (typeof relation === 'string') capture.selectedJoins.push(relation);
      return qb;
    }),
    leftJoin: jest.fn((...args: unknown[]) => {
      if (typeof args[2] === 'string') capture.joins.push(args[2]);
      Object.assign(
        capture.parameters,
        (args[3] as Record<string, unknown>) || {}
      );
      return qb;
    }),
    where: jest.fn(
      (condition: unknown, parameters?: Record<string, unknown>) => {
        recordWhere(condition, parameters);
        return qb;
      }
    ),
    andWhere: jest.fn(
      (condition: unknown, parameters?: Record<string, unknown>) => {
        recordWhere(condition, parameters);
        return qb;
      }
    ),
    orWhere: jest.fn(
      (condition: unknown, parameters?: Record<string, unknown>) => {
        recordWhere(condition, parameters);
        return qb;
      }
    ),
    setParameter: jest.fn((key: string, value: unknown) => {
      capture.parameters[key] = value;
      return qb;
    }),
    distinct: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(rows),
  };

  return { qb, capture };
}

function createWhereExpressionRecorder(capture: QueryCapture) {
  const recorder: any = {};
  const record = (condition: unknown, parameters?: Record<string, unknown>) => {
    if (condition instanceof Brackets) {
      condition.whereFactory(recorder);
    } else if (typeof condition === 'string') {
      capture.clauses.push(condition);
    }
    Object.assign(capture.parameters, parameters || {});
    return recorder;
  };
  recorder.where = jest.fn(record);
  recorder.andWhere = jest.fn(record);
  recorder.orWhere = jest.fn(record);
  return recorder;
}

function createService(
  options: {
    student?: any;
    rows?: unknown[];
    calendarEvents?: unknown[];
    teacherRows?: unknown[];
  } = {}
) {
  const { qb, capture } = createQueryBuilderCapture(options.rows || []);
  const scheduleRepository: any = {
    createQueryBuilder: jest.fn().mockReturnValue(qb),
    find: jest.fn().mockResolvedValue(options.rows || []),
    manager: { query: jest.fn().mockResolvedValue(options.teacherRows || []) },
  };
  const academicCalendarRepository: any = {
    find: jest.fn().mockResolvedValue(options.calendarEvents || []),
  };
  const studentRepository: any = {
    findOne: jest.fn().mockResolvedValue(options.student ?? null),
  };
  const unusedRepository: any = {};
  const service = new SchedulesService(
    unusedRepository,
    unusedRepository,
    scheduleRepository,
    academicCalendarRepository,
    unusedRepository,
    unusedRepository,
    unusedRepository,
    studentRepository
  );
  return {
    service,
    scheduleRepository,
    academicCalendarRepository,
    studentRepository,
    capture,
  };
}

describe('SchedulesService current schedule read scopes', () => {
  it('limits the teacher schedule to the current, live academic context', async () => {
    const { service, capture } = createService({ rows: [{ id: 'session-1' }] });

    await expect(
      service.findScheduleSessionsByTeacher('teacher-1')
    ).resolves.toEqual([{ id: 'session-1' }]);

    const sql = [...capture.joins, ...capture.clauses].join('\n');
    expect(sql).toContain(
      `COALESCE(session.status, 'active') = :sessionStatus`
    );
    expect(sql).toContain(
      `COALESCE(assignment."organizationStatus", 'legacy') IN (:...visibleGroupStatuses)`
    );
    expect(sql).toContain('assignment."archivedAt" IS NULL');
    expect(sql).toContain('assignment."academicYearId" = "academicYear".id');
    expect(sql).toContain('"academicYear"."isCurrent" = true');
    expect(sql).toContain('"academicYear"."isArchived" = false');
    expect(sql).toContain(
      ':today BETWEEN "academicYear"."startDate" AND "academicYear"."endDate"'
    );
    expect(sql).toContain(
      ':today BETWEEN session."startDate" AND session."endDate"'
    );
    expect(sql).toContain(
      'COALESCE(assignment."validFrom", "academicYear"."startDate")'
    );
    expect(sql).toContain(
      'COALESCE(assignment."validTo", "academicYear"."endDate")'
    );
    expect(sql).toContain('"groupTeacher"."effectiveFrom" <= :today');
    expect(sql).toContain(
      'NOT EXISTS (SELECT 1 FROM subject_group_teachers canonical_teacher'
    );
    expect(capture.parameters).toMatchObject({
      teacherId: 'teacher-1',
      teacherStatus: 'active',
      sessionStatus: 'active',
      visibleGroupStatuses: ['legacy', 'active'],
    });
    expect(capture.selectedJoins).toContain('subject.course');
    expect(capture.parameters.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('uses effective canonical membership first and only enables legacy fallback for groups without canonical history', async () => {
    const { service, capture } = createService({
      student: { id: 'student-1', classGroups: [{ id: 'class-1' }] },
      rows: [{ id: 'session-1' }],
    });

    await service.findScheduleSessionsForStudentId('student-1');

    const sql = capture.clauses.join('\n');
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM subject_group_memberships membership'
    );
    expect(sql).toContain('membership."studentId" = :sid');
    expect(sql).toContain('membership.status = :membershipStatus');
    expect(sql).toContain('membership."effectiveFrom" <= :today');
    expect(sql).toContain(':today < membership."effectiveTo"');
    expect(sql).toContain(
      'NOT EXISTS (SELECT 1 FROM subject_group_memberships canonical_membership'
    );
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM subject_assignment_students sas'
    );
    expect(sql).toContain('assignment."classGroupId" IN (:...cgids)');
    expect(capture.parameters).toMatchObject({
      sid: 'student-1',
      membershipStatus: 'active',
      cgids: ['class-1'],
      sessionStatus: 'active',
      visibleGroupStatuses: ['legacy', 'active'],
    });
    expect(capture.selectedJoins).toContain('subject.course');
  });

  it('applies current year, live group and validity filters to student and family-backed reads', async () => {
    const { service, capture } = createService({
      student: { id: 'student-1', classGroups: [] },
    });

    await service.findScheduleSessionsForStudentId('student-1');

    const sql = capture.clauses.join('\n');
    expect(sql).toContain(
      `COALESCE(session.status, 'active') = :sessionStatus`
    );
    expect(sql).toContain(
      `COALESCE(assignment."organizationStatus", 'legacy') IN (:...visibleGroupStatuses)`
    );
    expect(sql).toContain('assignment."archivedAt" IS NULL');
    expect(sql).toContain('assignment."academicYearId" = "academicYear".id');
    expect(sql).toContain('"academicYear"."isCurrent" = true');
    expect(sql).toContain('"academicYear"."isArchived" = false');
    expect(sql).toContain(
      ':today BETWEEN "academicYear"."startDate" AND "academicYear"."endDate"'
    );
    expect(sql).toContain(
      ':today BETWEEN session."startDate" AND session."endDate"'
    );
    expect(sql).toContain('1 = 0');
  });

  it('requires effective canonical membership for weekly hours and limits base-group fallback to genuine legacy groups', async () => {
    const { service, capture } = createService({
      student: { id: 'student-1', classGroups: [{ id: 'class-1' }] },
    });

    await service.getStudentScheduleSlots('student-1', undefined, 'year-1');

    const sql = capture.clauses.join('\n');
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM subject_group_memberships membership'
    );
    expect(sql).toContain('membership."studentId" = :sid');
    expect(sql).toContain('membership.status = :membershipStatus');
    expect(sql).toContain('membership."effectiveFrom" <= :today');
    expect(sql).toContain(':today < membership."effectiveTo"');
    expect(sql).toContain('assignment."teachingAssignmentId" IS NULL');
    expect(sql).toContain(
      `COALESCE(assignment."organizationStatus", 'legacy') = 'legacy'`
    );
    expect(sql).toContain(
      'NOT EXISTS (SELECT 1 FROM subject_group_memberships canonical_membership'
    );
    expect(sql).toContain('assignment."classGroupId" IN (:...cgids)');
    expect(capture.parameters).toMatchObject({
      sid: 'student-1',
      ayid: 'year-1',
      membershipStatus: 'active',
      cgids: ['class-1'],
    });
    expect(capture.parameters.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(capture.selectedJoins).toContain('subject.course');
  });

  it('keeps the administrative all-sessions read unchanged', async () => {
    const { service, scheduleRepository } = createService({
      rows: [{ id: 'admin-session' }],
    });

    await expect(service.findAllScheduleSessions()).resolves.toEqual([
      { id: 'admin-session' },
    ]);

    expect(scheduleRepository.find).toHaveBeenCalledTimes(1);
    expect(scheduleRepository.createQueryBuilder).not.toHaveBeenCalled();
  });
});

describe('SchedulesService academic calendar exclusions', () => {
  const academicYear = { id: 'year-1' };
  const weeklySession = () => ({
    id: 'weekly-1',
    dayOfWeek: 1,
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2027-06-30T00:00:00.000Z'),
    recurrenceType: 'weekly',
    recurrenceAnchorDate: '2026-09-07',
    occurrenceDate: null,
    weekParity: null,
    academicYear,
  });

  it('marks only class-affecting holiday/no_classes occurrences from the same academic year', async () => {
    const session = weeklySession();
    const { service, academicCalendarRepository } = createService({
      student: { id: 'student-1', classGroups: [] },
      rows: [session],
      calendarEvents: [
        {
          id: 'holiday',
          date: '2026-10-12',
          type: 'holiday',
          name: 'Festivo',
          affectsClasses: true,
          academicYear,
        },
        {
          id: 'no-classes',
          date: '2026-10-19',
          type: 'no_classes',
          name: 'Día no lectivo',
          affectsClasses: true,
          academicYear,
        },
        {
          id: 'meeting',
          date: '2026-10-26',
          type: 'teacher_meeting',
          name: 'Reunión',
          affectsClasses: true,
          academicYear,
        },
        {
          id: 'informative',
          date: '2026-11-02',
          type: 'holiday',
          name: 'Solo informativo',
          affectsClasses: false,
          academicYear,
        },
        {
          id: 'wrong-day',
          date: '2026-10-13',
          type: 'holiday',
          name: 'Martes',
          affectsClasses: true,
          academicYear,
        },
        {
          id: 'wrong-year',
          date: '2026-10-12',
          type: 'holiday',
          name: 'Otro curso',
          affectsClasses: true,
          academicYear: { id: 'year-2' },
        },
      ],
    });

    const result: any[] = await service.findScheduleSessionsForStudentId(
      'student-1'
    );

    expect(result).toHaveLength(1);
    expect(result[0].calendarCancelledOccurrences).toEqual([
      {
        eventId: 'holiday',
        date: '2026-10-12',
        type: 'holiday',
        name: 'Festivo',
      },
      {
        eventId: 'no-classes',
        date: '2026-10-19',
        type: 'no_classes',
        name: 'Día no lectivo',
      },
    ]);
    expect(academicCalendarRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ affectsClasses: true }),
        relations: ['academicYear'],
        order: { date: 'ASC' },
      })
    );
  });

  it('keeps a recurring template and applies A/B recurrence before marking a cancellation', async () => {
    const session = {
      ...weeklySession(),
      id: 'alternating-1',
      recurrenceType: 'alternating',
      weekParity: 'A',
    };
    const { service } = createService({
      student: { id: 'student-1', classGroups: [] },
      rows: [session],
      calendarEvents: [
        {
          id: 'week-b',
          date: '2026-09-14',
          type: 'holiday',
          name: 'Semana B',
          affectsClasses: true,
          academicYear,
        },
        {
          id: 'week-a',
          date: '2026-09-21',
          type: 'holiday',
          name: 'Semana A',
          affectsClasses: true,
          academicYear,
        },
      ],
    });

    const result: any[] = await service.findScheduleSessionsForStudentId(
      'student-1'
    );

    expect(result).toHaveLength(1);
    expect(result[0].calendarCancelledOccurrences).toEqual([
      {
        eventId: 'week-a',
        date: '2026-09-21',
        type: 'holiday',
        name: 'Semana A',
      },
    ]);
  });

  it('treats legacy sessions without recurrenceType as weekly', async () => {
    const session: any = weeklySession();
    delete session.recurrenceType;
    const { service } = createService({
      student: { id: 'student-1', classGroups: [] },
      rows: [session],
      calendarEvents: [
        {
          id: 'legacy-holiday',
          date: '2026-10-12',
          type: 'holiday',
          name: 'Festivo legacy',
          affectsClasses: true,
          academicYear,
        },
      ],
    });

    const result: any[] = await service.findScheduleSessionsForStudentId(
      'student-1'
    );

    expect(result).toHaveLength(1);
    expect(result[0].calendarCancelledOccurrences).toHaveLength(1);
  });

  it('excludes a blocked one-off occurrence from student/family current reads', async () => {
    const oneOff = {
      ...weeklySession(),
      id: 'one-off-1',
      dayOfWeek: 1,
      startDate: new Date('2026-10-12T00:00:00.000Z'),
      endDate: new Date('2026-10-12T00:00:00.000Z'),
      recurrenceType: 'one_off',
      occurrenceDate: '2026-10-12',
    };
    const { service } = createService({
      student: { id: 'student-1', classGroups: [] },
      rows: [oneOff],
      calendarEvents: [
        {
          id: 'holiday',
          date: '2026-10-12',
          type: 'holiday',
          name: 'Festivo',
          affectsClasses: true,
          academicYear,
        },
      ],
    });

    await expect(
      service.findScheduleSessionsForStudentId('student-1')
    ).resolves.toEqual([]);
  });

  it('preserves the school civil date for database Date values at the academic-year boundary', async () => {
    const lastSchoolDay = new Date('2027-06-29T22:00:00.000Z');
    const oneOff = {
      ...weeklySession(),
      id: 'one-off-last-day',
      dayOfWeek: 3,
      startDate: lastSchoolDay,
      endDate: lastSchoolDay,
      recurrenceType: 'one_off',
      occurrenceDate: '2027-06-30',
    };
    const { service } = createService({
      student: { id: 'student-1', classGroups: [] },
      rows: [oneOff],
      calendarEvents: [
        {
          id: 'last-day-holiday',
          date: lastSchoolDay,
          type: 'holiday',
          name: 'Último día no lectivo',
          affectsClasses: true,
          academicYear,
        },
      ],
    });

    await expect(
      service.findScheduleSessionsForStudentId('student-1')
    ).resolves.toEqual([]);
  });

  it('excludes a blocked one-off occurrence from teacher/current but preserves it for admin with cancellation metadata', async () => {
    const oneOff = {
      ...weeklySession(),
      id: 'one-off-1',
      dayOfWeek: 1,
      startDate: new Date('2026-10-12T00:00:00.000Z'),
      endDate: new Date('2026-10-12T00:00:00.000Z'),
      recurrenceType: 'one_off',
      occurrenceDate: '2026-10-12',
    };
    const event = {
      id: 'holiday',
      date: '2026-10-12',
      type: 'holiday',
      name: 'Festivo',
      affectsClasses: true,
      academicYear,
    };
    const teacherFixture = createService({
      rows: [oneOff],
      calendarEvents: [event],
      teacherRows: [{ id: 'teacher-1' }],
    });
    await expect(
      teacherFixture.service.findScheduleSessionsByTeacherUser('user-1')
    ).resolves.toEqual([]);

    const adminOneOff = { ...oneOff };
    const adminFixture = createService({
      rows: [adminOneOff],
      calendarEvents: [event],
    });
    const adminResult: any[] =
      await adminFixture.service.findAllScheduleSessions();
    expect(adminResult).toHaveLength(1);
    expect(adminResult[0].calendarCancelledOccurrences).toEqual([
      {
        eventId: 'holiday',
        date: '2026-10-12',
        type: 'holiday',
        name: 'Festivo',
      },
    ]);
  });
});
