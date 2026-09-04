import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  InternalSessionImpact,
  SessionImpactDto,
} from '../dto/academic-organization.dto';
import {
  ACADEMIC_CLOCK_TIME,
  academicClockMinutes,
  normalizeAcademicClockTimeString,
} from '../academic-clock-time.util';
import {
  AcademicRecurrenceType,
  AcademicScheduleStatus,
  ConflictResourceType,
  ScheduleExceptionType,
} from '../academic-organization.types';
import { academicDateOnly, todayAtSchool } from '../academic-date.util';
import {
  AcademicConflictEngineService,
  AcademicConflictRecord,
  ConflictAuthorization,
  EffectiveOccurrence,
  EffectiveOccurrenceOverride,
  EffectiveResourceWindow,
  EffectiveSchedulePattern,
} from './academic-conflict-engine.service';

interface SessionRow {
  id: string;
  subjectAssignmentId: string;
  academicYearId: string;
  classroomId: string;
  timeSlotId: string | null;
  dayOfWeek: number;
  startDate: string;
  endDate: string;
  recurrenceType: AcademicRecurrenceType;
  recurrenceAnchorDate: string | null;
  occurrenceDate: string | null;
  weekParity: 'A' | 'B' | null;
  startTime: string;
  endTime: string;
  timezone: string;
}

interface SessionExceptionRow {
  scheduleSessionId: string;
  exceptionDate: string;
  type: ScheduleExceptionType;
  replacementDate: string | null;
  replacementClassroomId: string | null;
  replacementTeacherId: string | null;
  replacementStartTime: string | null;
  replacementEndTime: string | null;
}

export interface AcademicSessionImpact {
  previewHash?: string;
  groupVersion: number;
  conflicts: AcademicConflictRecord[];
  blockingCount: number;
  authorizedCount: number;
  affected: {
    groups: number;
    students: number;
    teachers: number;
    classrooms: number;
    families: number;
    recipientUsers: number;
    occurrences: number;
  };
  candidate: EffectiveSchedulePattern;
}

export type AcademicQueryExecutor = Pick<EntityManager, 'query'>;

export interface ResolvedAcademicOccurrence {
  pattern: EffectiveSchedulePattern;
  occurrence: EffectiveOccurrence;
}

@Injectable()
export class AcademicScheduleQueryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly conflictEngine: AcademicConflictEngineService
  ) {}

  /**
   * Final server-side scope for the legacy-shaped current schedule endpoints.
   *
   * Those endpoints still return hydrated ScheduleSession entities, but a
   * canonical group must never inherit the old "whole base class" roster while
   * it has no memberships yet.  The base-class fallback is therefore retained
   * only for genuinely legacy groups; canonical groups require an effective
   * membership for the selected student.
   *
   * `studentIdentityId` may be either Student.id (family route) or User.id
   * (student route). Both are server-derived/authorized by their controllers.
   */
  async filterCurrentStudentScheduleSessions<
    T extends { subjectAssignment?: { id?: string } }
  >(studentIdentityId: string, sessions: T[]): Promise<T[]> {
    const groupIds = [
      ...new Set(
        sessions
          .map(session => session.subjectAssignment?.id)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    if (!groupIds.length) return [];

    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT DISTINCT sa.id
       FROM subject_assignments sa
       JOIN students scoped_student
         ON (scoped_student.id = $2::uuid OR scoped_student."userId" = $2::uuid)
       WHERE sa.id = ANY($1::uuid[])
         AND (
           EXISTS (
             SELECT 1
             FROM subject_group_memberships membership
             WHERE membership."subjectAssignmentId" = sa.id
               AND membership."studentId" = scoped_student.id
               AND membership.status = 'active'
               AND membership."effectiveFrom" <= $3::date
               AND (
                 membership."effectiveTo" IS NULL
                 OR $3::date < membership."effectiveTo"
               )
           )
           OR (
             sa."teachingAssignmentId" IS NULL
             AND COALESCE(sa."organizationStatus", 'legacy') = 'legacy'
           )
         )`,
      [groupIds, studentIdentityId, todayAtSchool()]
    );
    const allowedGroupIds = new Set(rows.map(row => String(row.id)));
    return sessions.filter(session =>
      allowedGroupIds.has(String(session.subjectAssignment?.id || ''))
    );
  }

  async getGroup(
    groupId: string,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<any> {
    const rows = await executor.query(
      `SELECT sa.id, sa.name, sa."subjectId", sa."teacherId", sa."academicYearId",
              sa."organizationStatus", sa."organizationVersion", sa."validFrom", sa."validTo",
              sa."teachingAssignmentId", s.name AS "subjectName",
              s.color AS "subjectColor",
              s."courseId", c.name AS "courseName",
              ay."startDate" AS "yearStartDate", ay."endDate" AS "yearEndDate",
              ay."isArchived" AS "yearArchived"
       FROM subject_assignments sa
       JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN courses c ON c.id = s."courseId"
       JOIN academic_years ay ON ay.id = sa."academicYearId"
       WHERE sa.id = $1`,
      [groupId]
    );
    if (!rows[0]) throw new NotFoundException('Grupo docente no encontrado');
    return rows[0];
  }

  async resolveSessionOccurrence(
    sessionId: string,
    occurrenceDate: string,
    executor: AcademicQueryExecutor = this.dataSource.manager,
    includeHistorical = false
  ): Promise<ResolvedAcademicOccurrence> {
    const sessionRows = await executor.query(
      `SELECT ss.id, ss."academicYearId", ss."subjectAssignmentId"
         FROM schedule_sessions ss
        WHERE ss.id = $1`,
      [sessionId]
    );
    const session = sessionRows[0];
    if (!session) throw new NotFoundException('Sesión académica no encontrada');

    const patterns = await this.loadPatterns(
      session.academicYearId,
      null,
      [session.subjectAssignmentId],
      executor,
      includeHistorical
    );
    const pattern = patterns.find(item => item.sessionId === sessionId);
    if (!pattern) {
      throw new BadRequestException(
        'La sesión no está activa para registrar asistencia'
      );
    }
    const occurrences = this.conflictEngine.resolveOccurrencesOn(
      pattern,
      occurrenceDate
    );
    if (occurrences.length !== 1) {
      throw new BadRequestException(
        occurrences.length === 0
          ? 'No existe una clase efectiva en esa fecha'
          : 'La fecha tiene más de una ocurrencia y requiere revisión administrativa'
      );
    }
    return { pattern, occurrence: occurrences[0] };
  }

  async previewSession(
    dto: InternalSessionImpact,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<AcademicSessionImpact> {
    const group = await this.getGroup(dto.subjectAssignmentId, executor);
    if (group.academicYearId !== dto.academicYearId) {
      throw new BadRequestException(
        'El grupo y la sesión deben pertenecer al mismo curso académico'
      );
    }
    if (group.yearArchived)
      throw new BadRequestException('El curso académico está archivado');
    this.assertMutableGroup(group);
    const candidate = await this.buildCandidate(dto, group, executor);
    const existing = await this.loadPatterns(
      dto.academicYearId,
      dto.excludeSessionId || null,
      undefined,
      executor
    );
    const authorizations = await this.loadConflictAuthorizations(
      dto.academicYearId,
      executor
    );
    const conflicts = this.conflictEngine.detectConflicts(
      candidate,
      existing,
      authorizations
    );
    const affected = await this.describeAffected(candidate, executor);
    return {
      groupVersion: Number(group.organizationVersion || 1),
      conflicts,
      blockingCount: conflicts.filter(item => item.blocking).length,
      authorizedCount: conflicts.filter(item => item.authorized).length,
      affected,
      candidate,
    };
  }

  /**
   * Resolve the canonical interval while accepting the former slot-only
   * contract.  A slot is only a grid anchor: it never determines the duration
   * when explicit session times are supplied.
   */
  async resolveSessionClock(
    dto: Pick<SessionImpactDto, 'timeSlotId' | 'startTime' | 'endTime'>,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<{
    startTime: string;
    endTime: string;
    timeSlotId: string | null;
  }> {
    const hasStart = dto.startTime !== undefined && dto.startTime !== null;
    const hasEnd = dto.endTime !== undefined && dto.endTime !== null;
    if (hasStart !== hasEnd) {
      throw new BadRequestException(
        'Debe indicar juntas la hora de inicio y la hora de finalización'
      );
    }

    const slotRows = dto.timeSlotId
      ? await executor.query(
          `SELECT id, "startTime", "endTime", "isActive"
             FROM time_slots WHERE id = $1 FOR SHARE`,
          [dto.timeSlotId]
        )
      : [];
    const slot = slotRows[0];
    if (dto.timeSlotId && (!slot || !slot.isActive)) {
      throw new BadRequestException('La franja horaria no está disponible');
    }
    if (!hasStart && !slot) {
      throw new BadRequestException(
        'Debe indicar un intervalo horario o una franja legacy'
      );
    }

    const startTime = normalizeAcademicClockTimeString(
      hasStart ? dto.startTime! : slot.startTime
    );
    const endTime = normalizeAcademicClockTimeString(
      hasEnd ? dto.endTime! : slot.endTime
    );
    if (
      !ACADEMIC_CLOCK_TIME.test(startTime) ||
      !ACADEMIC_CLOCK_TIME.test(endTime)
    ) {
      throw new BadRequestException(
        'Las horas deben indicar minutos exactos (HH:mm o HH:mm:00)'
      );
    }
    const durationMinutes =
      academicClockMinutes(endTime) - academicClockMinutes(startTime);
    if (durationMinutes <= 0) {
      throw new BadRequestException(
        'La hora de finalización debe ser posterior a la hora de inicio'
      );
    }
    if (durationMinutes < 15 || durationMinutes > 12 * 60) {
      throw new BadRequestException(
        'La sesión debe durar entre 15 minutos y 12 horas'
      );
    }
    if (
      slot &&
      (academicClockMinutes(startTime) < academicClockMinutes(slot.startTime) ||
        academicClockMinutes(startTime) >= academicClockMinutes(slot.endTime))
    ) {
      throw new BadRequestException(
        'La franja legacy debe contener la hora de inicio de la sesión'
      );
    }
    return {
      startTime,
      endTime,
      timeSlotId: dto.timeSlotId || null,
    };
  }

  async previewEffectivePattern(
    candidate: EffectiveSchedulePattern,
    excludeSessionId?: string,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<AcademicSessionImpact> {
    const group = await this.getGroup(candidate.subjectAssignmentId, executor);
    if (group.academicYearId !== candidate.academicYearId) {
      throw new BadRequestException(
        'La sesión y el grupo pertenecen a cursos diferentes'
      );
    }
    this.assertMutableGroup(group);
    this.assertPatternWithinAcademicScope(candidate, group);
    const effectiveCandidate = await this.withNonTeachingDates(
      candidate,
      executor
    );
    const existing = await this.loadPatterns(
      candidate.academicYearId,
      excludeSessionId || null,
      undefined,
      executor
    );
    const authorizations = await this.loadConflictAuthorizations(
      candidate.academicYearId,
      executor
    );
    const conflicts = this.conflictEngine.detectConflicts(
      effectiveCandidate,
      existing,
      authorizations
    );
    const affected = await this.describeAffected(effectiveCandidate, executor);
    return {
      groupVersion: Number(group.organizationVersion || 1),
      conflicts,
      blockingCount: conflicts.filter(item => item.blocking).length,
      authorizedCount: conflicts.filter(item => item.authorized).length,
      affected,
      candidate: effectiveCandidate,
    };
  }

  async previewStudentMembership(
    studentId: string,
    targetGroupId: string,
    effectiveFrom: string,
    executor: AcademicQueryExecutor = this.dataSource.manager,
    options: { allowHistoricalFinalized?: boolean } = {}
  ): Promise<{
    group: any;
    conflicts: AcademicConflictRecord[];
    sourceGroupIds: string[];
  }> {
    const group = await this.getGroup(targetGroupId, executor);
    if (
      options.allowHistoricalFinalized &&
      group.organizationStatus === 'finalized' &&
      !group.yearArchived &&
      academicDateOnly(group.yearEndDate) < todayAtSchool()
    ) {
      // A finalized historical group is immutable for ordinary commands, but
      // an ADMIN migration repair may still validate a missing historical
      // membership against its effective schedule before writing it.
    } else {
      this.assertMutableGroup(group);
    }
    const targetPatterns = await this.loadPatterns(
      group.academicYearId,
      null,
      [targetGroupId],
      executor
    );
    const allPatterns = await this.loadPatterns(
      group.academicYearId,
      null,
      undefined,
      executor
    );
    const otherPatterns = allPatterns.filter(
      item => item.subjectAssignmentId !== targetGroupId
    );
    const authorizations = await this.loadConflictAuthorizations(
      group.academicYearId,
      executor
    );
    const conflicts: AcademicConflictRecord[] = [];

    for (const pattern of targetPatterns) {
      const candidate: EffectiveSchedulePattern = {
        ...pattern,
        sessionId: `membership:${studentId}:${pattern.sessionId}`,
        studentIds: [],
        studentWindows: [{ id: studentId, effectiveFrom, effectiveTo: null }],
      };
      conflicts.push(
        ...this.conflictEngine
          .detectConflicts(candidate, otherPatterns, authorizations)
          .filter(
            item =>
              item.type === ConflictResourceType.STUDENT &&
              item.resourceId === studentId
          )
      );
    }
    const deduplicated = [
      ...new Map(
        conflicts.map(item => [
          `${item.resourceId}:${item.existingSessionId}:${item.overlapDate}`,
          item,
        ])
      ).values(),
    ];
    return {
      group,
      conflicts: deduplicated,
      sourceGroupIds: [
        ...new Set(
          deduplicated.map(item => item.conflictingSubjectAssignmentId)
        ),
      ],
    };
  }

  private async describeAffected(
    candidate: EffectiveSchedulePattern,
    executor: AcademicQueryExecutor
  ): Promise<AcademicSessionImpact['affected']> {
    const overrideTeacherIds = (candidate.occurrenceOverrides || []).flatMap(
      item => item.teacherIds || []
    );
    const overrideStudentIds = (candidate.occurrenceOverrides || []).flatMap(
      item => item.studentIds || []
    );
    const teacherIds = [
      ...new Set([
        ...candidate.teacherIds,
        ...(candidate.teacherWindows || []).map(item => item.id),
        ...overrideTeacherIds,
      ]),
    ];
    const studentIds = [
      ...new Set([
        ...candidate.studentIds,
        ...(candidate.studentWindows || []).map(item => item.id),
        ...overrideStudentIds,
      ]),
    ];
    const classroomIds = [
      ...new Set([
        ...(candidate.classroomId ? [candidate.classroomId] : []),
        ...(candidate.occurrenceOverrides || [])
          .map(item => item.classroomId)
          .filter((id): id is string => Boolean(id)),
      ]),
    ];
    // A transaction-bound EntityManager owns one PostgreSQL client. Issuing
    // Promise.all queries through that manager makes node-postgres execute a
    // second query while the first one is still active. Besides the pg@9
    // incompatibility warning, that can make the final, locked validation race
    // with itself. Keep reads ordered; the default manager may use a pool, but
    // this method is also part of atomic command flows.
    const familyRows = studentIds.length
      ? await executor.query(
          `SELECT count(DISTINCT "familyId")::int AS count
           FROM family_students WHERE "studentId" = ANY($1::uuid[])`,
          [studentIds]
        )
      : [{ count: 0 }];
    const recipientRows = await executor.query(
      `SELECT count(DISTINCT id)::int AS count FROM (
           SELECT t."userId" AS id FROM teachers t WHERE t.id = ANY($1::uuid[])
           UNION
           SELECT st."userId" FROM students st WHERE st.id = ANY($2::uuid[])
           UNION
           SELECT f."primaryContactId" FROM family_students fs
             JOIN families f ON f.id = fs."familyId"
           WHERE fs."studentId" = ANY($2::uuid[])
           UNION
           SELECT f."secondaryContactId" FROM family_students fs
             JOIN families f ON f.id = fs."familyId"
           WHERE fs."studentId" = ANY($2::uuid[]) AND f."secondaryContactId" IS NOT NULL
         ) recipients WHERE id IS NOT NULL`,
      [teacherIds, studentIds]
    );
    const occurrences = this.countEffectiveOccurrences(candidate);
    return {
      groups: 1,
      students: studentIds.length,
      teachers: teacherIds.length,
      classrooms: classroomIds.length,
      families: Number(familyRows[0]?.count || 0),
      recipientUsers: Number(recipientRows[0]?.count || 0),
      occurrences,
    };
  }

  countEffectiveOccurrences(
    pattern: EffectiveSchedulePattern,
    from: string = pattern.startDate,
    to: string = pattern.endDate
  ): number {
    const start = from > pattern.startDate ? from : pattern.startDate;
    const endDate = to < pattern.endDate ? to : pattern.endDate;
    if (endDate < start) return 0;
    let occurrences = 0;
    const end = new Date(`${endDate}T00:00:00.000Z`).getTime();
    for (
      let cursor = new Date(`${start}T00:00:00.000Z`).getTime();
      cursor <= end;
      cursor += 24 * 60 * 60 * 1000
    ) {
      occurrences += this.conflictEngine.resolveOccurrencesOn(
        pattern,
        new Date(cursor).toISOString().slice(0, 10)
      ).length;
    }
    return occurrences;
  }

  async loadPatterns(
    academicYearId: string,
    excludeSessionId: string | null = null,
    onlyGroupIds?: string[],
    executor: AcademicQueryExecutor = this.dataSource.manager,
    includeHistorical = false
  ): Promise<EffectiveSchedulePattern[]> {
    const params: unknown[] = [academicYearId];
    const filters = [`ss."academicYearId" = $1`];
    if (!includeHistorical) {
      filters.push(
        `ss."isActive" = true`,
        `COALESCE(ss.status, 'active') IN ('draft', 'active')`
      );
    }
    if (excludeSessionId) {
      params.push(excludeSessionId);
      filters.push(`ss.id <> $${params.length}`);
    }
    if (onlyGroupIds) {
      if (!onlyGroupIds.length) return [];
      params.push(onlyGroupIds);
      filters.push(`ss."subjectAssignmentId" = ANY($${params.length}::uuid[])`);
    }
    const sessions: SessionRow[] = await executor.query(
      `SELECT ss.id, ss."subjectAssignmentId", ss."academicYearId", ss."classroomId",
              ss."timeSlotId", ss."dayOfWeek", ss."startDate", ss."endDate",
              COALESCE(ss."recurrenceType", 'weekly') AS "recurrenceType",
              ss."recurrenceAnchorDate", ss."occurrenceDate", ss."weekParity",
              ss.timezone,
              COALESCE(ss."startTime", ts."startTime") AS "startTime",
              COALESCE(ss."endTime", ts."endTime") AS "endTime"
       FROM schedule_sessions ss
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       WHERE ${filters.join(' AND ')}`,
      params
    );
    if (!sessions.length) return [];
    const sessionIds = sessions.map(row => row.id);
    const groupIds = [...new Set(sessions.map(row => row.subjectAssignmentId))];
    // These calls must also remain sequential when `executor` is the manager
    // of the transaction that has just locked the group and its memberships.
    const teacherRows = await this.loadTeacherWindows(groupIds, executor);
    const membershipRows = await this.loadStudentWindows(groupIds, executor);
    const exceptionRows = await this.loadSessionExceptions(
      sessionIds,
      executor
    );
    const nonTeachingDates = await this.loadNonTeachingDates(
      academicYearId,
      executor
    );

    return sessions.map(session => {
      const teachers = teacherRows.filter(
        row => row.subjectAssignmentId === session.subjectAssignmentId
      );
      const memberships = membershipRows.filter(
        row => row.subjectAssignmentId === session.subjectAssignmentId
      );
      const exceptions = exceptionRows.filter(
        row => row.scheduleSessionId === session.id
      );
      return {
        sessionId: session.id,
        subjectAssignmentId: session.subjectAssignmentId,
        academicYearId: session.academicYearId,
        dayOfWeek: Number(session.dayOfWeek),
        startDate: academicDateOnly(session.startDate),
        endDate: academicDateOnly(session.endDate),
        startTime: session.startTime,
        endTime: session.endTime,
        timezone: session.timezone || 'Europe/Madrid',
        recurrenceType: session.recurrenceType,
        recurrenceAnchorDate: session.recurrenceAnchorDate
          ? academicDateOnly(session.recurrenceAnchorDate)
          : academicDateOnly(session.startDate),
        occurrenceDate: session.occurrenceDate
          ? academicDateOnly(session.occurrenceDate)
          : null,
        weekParity: session.weekParity,
        classroomId: session.classroomId,
        teacherIds: [],
        studentIds: [],
        teacherWindows: teachers.map(row => ({
          id: row.teacherId,
          effectiveFrom: academicDateOnly(row.effectiveFrom),
          effectiveTo: row.effectiveTo
            ? academicDateOnly(row.effectiveTo)
            : null,
        })),
        studentWindows: memberships.map(row => ({
          id: row.studentId,
          effectiveFrom: academicDateOnly(row.effectiveFrom),
          effectiveTo: row.effectiveTo
            ? academicDateOnly(row.effectiveTo)
            : null,
        })),
        nonTeachingDates,
        cancelledDates: exceptions
          .filter(row =>
            [
              ScheduleExceptionType.CANCELLATION,
              ScheduleExceptionType.RESCHEDULE,
            ].includes(row.type)
          )
          .map(row => academicDateOnly(row.exceptionDate)),
        occurrenceOverrides: this.buildOverrides(exceptions),
      };
    });
  }

  private async buildCandidate(
    dto: InternalSessionImpact,
    group: any,
    executor: AcademicQueryExecutor
  ): Promise<EffectiveSchedulePattern> {
    const clock = await this.resolveSessionClock(dto, executor);
    const classroomRows = await executor.query(
      `SELECT id, "isActive" FROM classrooms WHERE id = $1 FOR SHARE`,
      [dto.classroomId]
    );
    if (!classroomRows[0]?.isActive)
      throw new BadRequestException('El aula no está disponible');
    const teacherWindows = await this.loadTeacherWindows(
      [dto.subjectAssignmentId],
      executor
    );
    const studentWindows = await this.loadStudentWindows(
      [dto.subjectAssignmentId],
      executor
    );
    const nonTeachingDates = await this.loadNonTeachingDates(
      dto.academicYearId,
      executor
    );
    const candidate: EffectiveSchedulePattern = {
      sessionId: dto.excludeSessionId || `candidate:${dto.subjectAssignmentId}`,
      subjectAssignmentId: dto.subjectAssignmentId,
      academicYearId: dto.academicYearId,
      dayOfWeek: Number(dto.dayOfWeek),
      startDate: dto.startDate,
      endDate: dto.endDate,
      startTime: clock.startTime,
      endTime: clock.endTime,
      timezone: dto.timezone || 'Europe/Madrid',
      recurrenceType: dto.recurrenceType,
      recurrenceAnchorDate: dto.recurrenceAnchorDate || dto.startDate,
      occurrenceDate: dto.occurrenceDate || null,
      weekParity: dto.weekParity || null,
      classroomId: dto.classroomId,
      teacherIds: [],
      studentIds: [],
      teacherWindows: teacherWindows.map(row => ({
        id: row.teacherId,
        effectiveFrom: academicDateOnly(row.effectiveFrom),
        effectiveTo: row.effectiveTo ? academicDateOnly(row.effectiveTo) : null,
      })),
      studentWindows: studentWindows.map(row => ({
        id: row.studentId,
        effectiveFrom: academicDateOnly(row.effectiveFrom),
        effectiveTo: row.effectiveTo ? academicDateOnly(row.effectiveTo) : null,
      })),
      nonTeachingDates,
    };
    this.conflictEngine.validatePattern(candidate);
    this.assertPatternWithinAcademicScope(candidate, group);
    return candidate;
  }

  private async loadTeacherWindows(
    groupIds: string[],
    executor: AcademicQueryExecutor
  ): Promise<
    Array<{
      subjectAssignmentId: string;
      teacherId: string;
      effectiveFrom: string;
      effectiveTo: string | null;
    }>
  > {
    if (!groupIds.length) return [];
    return executor.query(
      `SELECT DISTINCT x."subjectAssignmentId", x."teacherId", x."effectiveFrom", x."effectiveTo"
       FROM (
         SELECT sa.id AS "subjectAssignmentId", sa."teacherId",
                COALESCE(sa."validFrom", ay."startDate") AS "effectiveFrom",
                COALESCE(sa."validTo" + 1, ay."endDate" + 1) AS "effectiveTo"
         FROM subject_assignments sa
         JOIN academic_years ay ON ay.id = sa."academicYearId"
         WHERE sa.id = ANY($1::uuid[])
           AND NOT EXISTS (
             SELECT 1
               FROM subject_group_teachers canonical_teacher
              WHERE canonical_teacher."subjectAssignmentId" = sa.id
           )
         UNION ALL
         SELECT sgt."subjectAssignmentId", sgt."teacherId", sgt."effectiveFrom", sgt."effectiveTo"
         FROM subject_group_teachers sgt
         WHERE sgt."subjectAssignmentId" = ANY($1::uuid[])
           AND sgt.status IN ('active', 'ended')
       ) x`,
      [groupIds]
    );
  }

  private async loadStudentWindows(
    groupIds: string[],
    executor: AcademicQueryExecutor
  ): Promise<
    Array<{
      subjectAssignmentId: string;
      studentId: string;
      effectiveFrom: string;
      effectiveTo: string | null;
    }>
  > {
    if (!groupIds.length) return [];
    return executor.query(
      `SELECT "subjectAssignmentId", "studentId", "effectiveFrom", "effectiveTo"
       FROM subject_group_memberships
       WHERE "subjectAssignmentId" = ANY($1::uuid[])
         AND status IN ('active', 'ended')`,
      [groupIds]
    );
  }

  private async loadSessionExceptions(
    sessionIds: string[],
    executor: AcademicQueryExecutor
  ): Promise<SessionExceptionRow[]> {
    if (!sessionIds.length) return [];
    return executor.query(
      `SELECT e."scheduleSessionId", e."exceptionDate", e.type, e."replacementDate",
              e."replacementClassroomId", e."replacementTeacherId",
              COALESCE(e."replacementStartTime", replacement_slot."startTime")
                AS "replacementStartTime",
              COALESCE(e."replacementEndTime", replacement_slot."endTime")
                AS "replacementEndTime"
       FROM schedule_session_exceptions e
       LEFT JOIN time_slots replacement_slot ON replacement_slot.id = e."replacementTimeSlotId"
       WHERE e."scheduleSessionId" = ANY($1::uuid[]) AND e.status = 'active'`,
      [sessionIds]
    );
  }

  private async loadNonTeachingDates(
    academicYearId: string,
    executor: AcademicQueryExecutor
  ): Promise<string[]> {
    const rows = await executor.query(
      `SELECT DISTINCT date
       FROM academic_calendar
       WHERE "academicYearId" = $1
         AND "affectsClasses" = true
         AND "isActive" = true
         AND type IN ('holiday', 'no_classes')
       ORDER BY date`,
      [academicYearId]
    );
    return rows.map(row => academicDateOnly(row.date));
  }

  private async withNonTeachingDates(
    pattern: EffectiveSchedulePattern,
    executor: AcademicQueryExecutor
  ): Promise<EffectiveSchedulePattern> {
    const nonTeachingDates = await this.loadNonTeachingDates(
      pattern.academicYearId,
      executor
    );
    return {
      ...pattern,
      nonTeachingDates: [
        ...new Set([...(pattern.nonTeachingDates || []), ...nonTeachingDates]),
      ],
    };
  }

  private buildOverrides(
    rows: SessionExceptionRow[]
  ): EffectiveOccurrenceOverride[] {
    const modifiersByDate = new Map<string, EffectiveOccurrenceOverride>();
    const additions: EffectiveOccurrenceOverride[] = [];
    for (const row of rows) {
      if (row.type === ScheduleExceptionType.CANCELLATION) continue;
      const createsOccurrence = [
        ScheduleExceptionType.ONE_OFF,
        ScheduleExceptionType.RESCHEDULE,
      ].includes(row.type);
      const date = String(
        createsOccurrence
          ? academicDateOnly(row.replacementDate)
          : academicDateOnly(row.exceptionDate)
      );
      if (!date || date === 'null') continue;
      const current: EffectiveOccurrenceOverride = createsOccurrence
        ? { date, createsOccurrence: true, allowOnNonTeachingDay: true }
        : modifiersByDate.get(date) || { date };
      if (row.replacementStartTime)
        current.startTime = row.replacementStartTime;
      if (row.replacementEndTime) current.endTime = row.replacementEndTime;
      if (row.replacementClassroomId)
        current.classroomId = row.replacementClassroomId;
      if (row.replacementTeacherId)
        current.teacherIds = [row.replacementTeacherId];
      if (createsOccurrence) additions.push(current);
      else modifiersByDate.set(date, current);
    }
    return [...modifiersByDate.values(), ...additions];
  }

  private async loadConflictAuthorizations(
    academicYearId: string,
    executor: AcademicQueryExecutor
  ): Promise<ConflictAuthorization[]> {
    const rows = await executor.query(
      `SELECT id, "resourceType", "resourceId", "subjectAssignmentId",
              "conflictingSubjectAssignmentId", "validFrom", "validTo"
       FROM academic_conflict_exceptions
       WHERE "academicYearId" = $1 AND status = 'approved' AND "validTo" >= CURRENT_DATE`,
      [academicYearId]
    );
    return rows.map(row => ({
      ...row,
      validFrom: academicDateOnly(row.validFrom),
      validTo: academicDateOnly(row.validTo),
    }));
  }

  private assertMutableGroup(group: any): void {
    if (group.yearArchived)
      throw new ConflictException('El curso académico está archivado');
    if (['archived', 'finalized'].includes(group.organizationStatus)) {
      throw new ConflictException(
        'El grupo está finalizado o archivado y es de solo lectura'
      );
    }
  }

  private assertPatternWithinAcademicScope(
    pattern: EffectiveSchedulePattern,
    group: any
  ): void {
    const lowerBound = group.validFrom
      ? [
          academicDateOnly(group.yearStartDate),
          academicDateOnly(group.validFrom),
        ]
          .sort()
          .slice(-1)[0]
      : academicDateOnly(group.yearStartDate);
    const upperBound = group.validTo
      ? [
          academicDateOnly(group.yearEndDate),
          academicDateOnly(group.validTo),
        ].sort()[0]
      : academicDateOnly(group.yearEndDate);
    if (pattern.startDate < lowerBound || pattern.endDate > upperBound) {
      throw new BadRequestException(
        'La vigencia de la sesión debe quedar dentro del curso y del grupo académico'
      );
    }
  }
}
