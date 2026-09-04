import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Student } from '../../modules/students/entities/student.entity';
import { ClassGroup } from '../../modules/students/entities/class-group.entity';
import { scheduleSessionOccursOnDate } from '../../modules/schedules/schedule-occurrence.util';
import {
  academicDateOnly,
  todayAtSchool,
} from '../../modules/academic-organization/academic-date.util';

/**
 * Autoridad reutilizable de alcance profesor -> estructura académica.
 *
 * Importante: el identificador recibido es siempre User.id del JWT, nunca un
 * teacherId enviado por el cliente. Las consultas contemplan el modelo legacy,
 * los grupos M:N, el modelo académico canónico, sus proyecciones legacy y la
 * bolsa administrativa teacher_student_access.
 */
@Injectable()
export class TeacherAccessService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>
  ) {}

  private async teacherIdForUser(userId: string): Promise<string | null> {
    if (!userId) return null;
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT id FROM teachers WHERE "userId" = $1 LIMIT 1`,
      [userId]
    );
    return rows[0]?.id ?? null;
  }

  async getTeacherIdForUser(userId: string): Promise<string | null> {
    return this.teacherIdForUser(userId);
  }

  /** Alumnos actualmente accesibles, sin arrastrar alumnado de cursos pasados. */
  async getAccessibleStudentIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const today = todayAtSchool();
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT DISTINCT s.id
         FROM students s
         JOIN users su ON su.id = s."userId" AND su."isActive" = true
         JOIN teachers scope_teacher ON scope_teacher."userId" = $1
        WHERE
          EXISTS (
            SELECT 1
              FROM class_students cs
              JOIN class_groups cg ON cg.id = cs."classId"
              JOIN academic_years ay ON ay.id = cg."academicYearId"
             WHERE cs."studentId" = s.id
               AND cg."tutorId" = scope_teacher.id
               AND ay."isCurrent" = true
               AND ay."isArchived" = false
               AND $2::date BETWEEN ay."startDate" AND ay."endDate"
          )
          OR EXISTS (
            SELECT 1
              FROM subject_assignments sa
              JOIN academic_years ay ON ay.id = sa."academicYearId"
             WHERE ay."isCurrent" = true
               AND ay."isArchived" = false
               AND $2::date BETWEEN ay."startDate" AND ay."endDate"
               AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
               AND sa."archivedAt" IS NULL
               AND $2::date >= COALESCE(sa."validFrom", ay."startDate")
               AND $2::date <= COALESCE(sa."validTo", ay."endDate")
               AND (
                 EXISTS (
                   SELECT 1
                     FROM subject_group_teachers scoped_teacher
                    WHERE scoped_teacher."subjectAssignmentId" = sa.id
                      AND scoped_teacher."teacherId" = scope_teacher.id
                      AND scoped_teacher.status = 'active'
                      AND scoped_teacher."effectiveFrom" <= $2::date
                      AND (
                        scoped_teacher."effectiveTo" IS NULL
                        OR $2::date < scoped_teacher."effectiveTo"
                      )
                 )
                 OR (
                   sa."teacherId" = scope_teacher.id
                   AND NOT EXISTS (
                     SELECT 1
                       FROM subject_group_teachers canonical_teacher
                      WHERE canonical_teacher."subjectAssignmentId" = sa.id
                   )
                 )
               )
               AND (
                 EXISTS (
                   SELECT 1
                     FROM subject_group_memberships membership
                    WHERE membership."subjectAssignmentId" = sa.id
                      AND membership."academicYearId" = sa."academicYearId"
                      AND membership."studentId" = s.id
                      AND membership.status = 'active'
                      AND membership."effectiveFrom" <= $2::date
                      AND (
                        membership."effectiveTo" IS NULL
                        OR $2::date < membership."effectiveTo"
                      )
                 )
                 OR (
                   NOT EXISTS (
                     SELECT 1
                       FROM subject_group_memberships canonical_membership
                      WHERE canonical_membership."subjectAssignmentId" = sa.id
                   )
                   AND (
                     EXISTS (
                       SELECT 1
                         FROM subject_assignment_students projected_roster
                        WHERE projected_roster."subjectAssignmentId" = sa.id
                          AND projected_roster."studentId" = s.id
                     )
                     OR (
                       NOT EXISTS (
                         SELECT 1
                           FROM subject_assignment_students any_projected_roster
                          WHERE any_projected_roster."subjectAssignmentId" = sa.id
                       )
                       AND (
                         EXISTS (
                           SELECT 1
                             FROM class_students legacy_cs
                            WHERE legacy_cs."classId" = sa."classGroupId"
                              AND legacy_cs."studentId" = s.id
                         )
                         OR EXISTS (
                           SELECT 1
                             FROM subject_assignment_class_groups sacg
                             JOIN class_students multi_cs
                               ON multi_cs."classId" = sacg."classGroupId"
                            WHERE sacg."subjectAssignmentId" = sa.id
                              AND multi_cs."studentId" = s.id
                         )
                       )
                     )
                   )
                 )
               )
          )
          OR EXISTS (
            SELECT 1
              FROM teacher_student_access tsa
              JOIN academic_years ay ON ay.id = tsa."academicYearId"
             WHERE tsa."teacherId" = scope_teacher.id
               AND tsa."studentId" = s.id
               AND tsa."isActive" = true
               AND (tsa."expiresAt" IS NULL OR tsa."expiresAt" > now())
               AND ay."isCurrent" = true
               AND ay."isArchived" = false
               AND $2::date BETWEEN ay."startDate" AND ay."endDate"
          )
        ORDER BY s.id`,
      [userId, today]
    );
    return rows.map(row => row.id);
  }

  /** Grupos propios por tutoría o por cualquier modalidad de asignación docente. */
  async getAccessibleClassGroupIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const today = todayAtSchool();
    const rows: Array<{ id: string }> = await this.classGroupRepository.query(
      `SELECT DISTINCT cg.id
         FROM class_groups cg
         JOIN academic_years class_year ON class_year.id = cg."academicYearId"
         JOIN teachers scope_teacher ON scope_teacher."userId" = $1
        WHERE class_year."isCurrent" = true
          AND class_year."isArchived" = false
          AND $2::date BETWEEN class_year."startDate" AND class_year."endDate"
          AND (
            cg."tutorId" = scope_teacher.id
            OR EXISTS (
                SELECT 1
                  FROM subject_assignments sa
                  JOIN academic_years ay ON ay.id = sa."academicYearId"
                 WHERE ay."isCurrent" = true
                   AND ay."isArchived" = false
                   AND $2::date BETWEEN ay."startDate" AND ay."endDate"
                   AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
                   AND sa."archivedAt" IS NULL
                   AND $2::date >= COALESCE(sa."validFrom", ay."startDate")
                   AND $2::date <= COALESCE(sa."validTo", ay."endDate")
                   AND (
                     EXISTS (
                       SELECT 1
                         FROM subject_group_teachers scoped_teacher
                        WHERE scoped_teacher."subjectAssignmentId" = sa.id
                          AND scoped_teacher."teacherId" = scope_teacher.id
                          AND scoped_teacher.status = 'active'
                          AND scoped_teacher."effectiveFrom" <= $2::date
                          AND (
                            scoped_teacher."effectiveTo" IS NULL
                            OR $2::date < scoped_teacher."effectiveTo"
                          )
                     )
                     OR (
                       sa."teacherId" = scope_teacher.id
                       AND NOT EXISTS (
                         SELECT 1
                           FROM subject_group_teachers canonical_teacher
                          WHERE canonical_teacher."subjectAssignmentId" = sa.id
                       )
                     )
                   )
                   AND (
                     sa."classGroupId" = cg.id
                     OR EXISTS (
                       SELECT 1
                         FROM subject_assignment_class_groups sacg
                        WHERE sacg."subjectAssignmentId" = sa.id
                          AND sacg."classGroupId" = cg.id
                     )
                   )
              )
          )
        ORDER BY cg.id`,
      [userId, today]
    );
    return rows.map(row => row.id);
  }

  /**
   * Grupos base de los que el profesor es tutor en el curso actual.
   *
   * Esta relación es deliberadamente más estricta que
   * getAccessibleClassGroupIds(): impartir una asignatura concede consulta,
   * pero no responsabilidad tutorial ni permiso para modificar asistencia.
   */
  async getTutoredClassGroupIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const today = todayAtSchool();
    const rows: Array<{ id: string }> = await this.classGroupRepository.query(
      `SELECT class_group.id
         FROM class_groups class_group
         JOIN academic_years academic_year
           ON academic_year.id = class_group."academicYearId"
         JOIN teachers tutor ON tutor.id = class_group."tutorId"
        WHERE tutor."userId" = $1
          AND academic_year."isCurrent" = true
          AND academic_year."isArchived" = false
          AND $2::date BETWEEN academic_year."startDate" AND academic_year."endDate"
        ORDER BY class_group.id`,
      [userId, today]
    );
    return rows.map(row => row.id);
  }

  /**
   * Profesor(es) con autoridad para pasar/editar asistencia del grupo en
   * `attendanceDate`: quien imparte la sesión más temprana ese día según el
   * horario (schedule_sessions), o el tutor si no hay horario cargado para
   * ese grupo/día. En caso de empate a la misma hora, devuelve a todos los
   * empatados (el desempate por "quien escribe primero" vive en las
   * funciones públicas que consumen este método, no aquí).
   */
  async getFirstPeriodTeacherUserIds(
    classGroupId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<{
    teacherUserIds: string[];
    source: 'schedule' | 'fallback-tutor';
  }> {
    if (!classGroupId) return { teacherUserIds: [], source: 'fallback-tutor' };
    const date = academicDateOnly(attendanceDate);
    const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();

    type Candidate = {
      sessionId: string;
      subjectAssignmentId: string;
      startTime: string;
      endTime: string;
      dayOfWeek: number;
      startDate: string;
      endDate: string;
      recurrenceType: string | null;
      weekParity: 'A' | 'B' | null;
      recurrenceAnchorDate: string | null;
      occurrenceDate: string | null;
      timeSlotOrder: number | null;
    };

    let candidates: Candidate[] = [];
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      candidates = await this.classGroupRepository.query(
        `SELECT
           ss.id AS "sessionId",
           ss."subjectAssignmentId" AS "subjectAssignmentId",
           ss."startTime" AS "startTime",
           ss."endTime" AS "endTime",
           ss."dayOfWeek" AS "dayOfWeek",
           ss."startDate" AS "startDate",
           ss."endDate" AS "endDate",
           ss."recurrenceType" AS "recurrenceType",
           ss."weekParity" AS "weekParity",
           ss."recurrenceAnchorDate" AS "recurrenceAnchorDate",
           ss."occurrenceDate" AS "occurrenceDate",
           ts."order" AS "timeSlotOrder"
         FROM schedule_sessions ss
         JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
         LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
        WHERE (
            sa."classGroupId" = $1
            OR EXISTS (
              SELECT 1
                FROM subject_assignment_class_groups sacg
               WHERE sacg."subjectAssignmentId" = sa.id
                 AND sacg."classGroupId" = $1
            )
          )
          AND ss."dayOfWeek" = $2
          AND ss."isActive" = true
          AND COALESCE(ss.status, 'active') = 'active'
          AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
          AND sa."archivedAt" IS NULL`,
        [classGroupId, dayOfWeek]
      );
    }

    const occurring = candidates.filter(session =>
      scheduleSessionOccursOnDate(session, date)
    );

    if (occurring.length === 0) {
      const tutorUserId = await this.getTutorUserId(classGroupId, date);
      return {
        teacherUserIds: tutorUserId ? [tutorUserId] : [],
        source: 'fallback-tutor',
      };
    }

    occurring.sort((a, b) => {
      const orderA = a.timeSlotOrder ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.timeSlotOrder ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return a.startTime.localeCompare(b.startTime);
    });
    const winnerOrder = occurring[0].timeSlotOrder ?? Number.MAX_SAFE_INTEGER;
    const winnerStartTime = occurring[0].startTime;
    const winningAssignmentIds = Array.from(
      new Set(
        occurring
          .filter(session => {
            const order = session.timeSlotOrder ?? Number.MAX_SAFE_INTEGER;
            return (
              order === winnerOrder && session.startTime === winnerStartTime
            );
          })
          .map(session => session.subjectAssignmentId)
      )
    );

    const teacherUserIds = await this.getSubjectAssignmentTeacherUserIds(
      winningAssignmentIds,
      date
    );
    return { teacherUserIds, source: 'schedule' };
  }

  /**
   * Personas que pueden resolver una solicitud de asistencia de un grupo y
   * una fecha: el tutor real y el profesorado de la primera sesión efectiva.
   * Un Set evita duplicar el aviso cuando ambas responsabilidades recaen en la
   * misma persona.
   */
  async getAttendanceRequestReviewerUserIds(
    classGroupId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<string[]> {
    if (!classGroupId) return [];
    const date = academicDateOnly(attendanceDate);
    const [{ teacherUserIds }, tutorUserId] = await Promise.all([
      this.getFirstPeriodTeacherUserIds(classGroupId, date),
      this.getTutorUserId(classGroupId, date),
    ]);
    return [
      ...new Set([...(teacherUserIds || []), tutorUserId].filter(Boolean)),
    ] as string[];
  }

  async canTeacherReviewAttendanceRequestsForGroup(
    userId: string,
    classGroupId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<boolean> {
    if (!userId || !classGroupId) return false;
    const reviewers = await this.getAttendanceRequestReviewerUserIds(
      classGroupId,
      attendanceDate
    );
    return reviewers.includes(userId);
  }

  async canTeacherReviewAttendanceRequest(
    userId: string,
    classGroupId: string,
    studentId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<boolean> {
    if (!userId || !classGroupId || !studentId) return false;
    if (
      !(await this.canTeacherReviewAttendanceRequestsForGroup(
        userId,
        classGroupId,
        attendanceDate
      ))
    ) {
      return false;
    }
    const rows: Array<{ belongs: boolean }> =
      await this.classGroupRepository.query(
        `SELECT EXISTS (
           SELECT 1 FROM class_students cs
            WHERE cs."classId" = $1 AND cs."studentId" = $2
         ) AS belongs`,
        [classGroupId, studentId]
      );
    return rows[0]?.belongs === true;
  }

  private async getTutorUserId(
    classGroupId: string,
    date: string
  ): Promise<string | null> {
    const rows: Array<{ userId: string }> =
      await this.classGroupRepository.query(
        `SELECT tutor."userId" AS "userId"
         FROM class_groups class_group
         JOIN academic_years academic_year
           ON academic_year.id = class_group."academicYearId"
         JOIN teachers tutor ON tutor.id = class_group."tutorId"
        WHERE class_group.id = $1
          AND academic_year."isCurrent" = true
          AND academic_year."isArchived" = false
          AND $2::date BETWEEN academic_year."startDate" AND academic_year."endDate"
        LIMIT 1`,
        [classGroupId, date]
      );
    return rows[0]?.userId ?? null;
  }

  private async getSubjectAssignmentTeacherUserIds(
    subjectAssignmentIds: string[],
    date: string
  ): Promise<string[]> {
    if (!subjectAssignmentIds.length) return [];
    const rows: Array<{ userId: string }> =
      await this.classGroupRepository.query(
        `SELECT DISTINCT teacher_user.id AS "userId"
         FROM subject_assignments sa
         JOIN teachers canonical_teacher ON canonical_teacher.id = sa."teacherId"
         JOIN users teacher_user ON teacher_user.id = canonical_teacher."userId"
        WHERE sa.id = ANY($1::uuid[])
          AND NOT EXISTS (
            SELECT 1 FROM subject_group_teachers sgt
             WHERE sgt."subjectAssignmentId" = sa.id
          )
        UNION
        SELECT DISTINCT teacher_user.id AS "userId"
          FROM subject_group_teachers sgt
          JOIN teachers scoped_teacher ON scoped_teacher.id = sgt."teacherId"
          JOIN users teacher_user ON teacher_user.id = scoped_teacher."userId"
         WHERE sgt."subjectAssignmentId" = ANY($1::uuid[])
           AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= $2::date
           AND (sgt."effectiveTo" IS NULL OR $2::date < sgt."effectiveTo")`,
        [subjectAssignmentIds, date]
      );
    return rows.map(row => row.userId);
  }

  private async getGroupDateAttendanceOwnerUserId(
    classGroupId: string,
    date: string
  ): Promise<string | null> {
    const rows: Array<{ markedById: string }> =
      await this.classGroupRepository.query(
        `SELECT ar."markedById" AS "markedById"
           FROM attendance_records ar
           JOIN class_students cs ON cs."studentId" = ar."studentId"
          WHERE cs."classId" = $1
            AND ar.date = $2::date
          ORDER BY ar."markedAt" ASC
          LIMIT 1`,
        [classGroupId, date]
      );
    return rows[0]?.markedById ?? null;
  }

  async canTeacherTutorClassGroup(
    userId: string,
    classGroupId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<boolean> {
    if (!userId || !classGroupId) return false;
    const date = academicDateOnly(attendanceDate);
    const { teacherUserIds, source } = await this.getFirstPeriodTeacherUserIds(
      classGroupId,
      date
    );
    if (!teacherUserIds.includes(userId)) return false;
    if (source === 'schedule' && teacherUserIds.length > 1) {
      const ownerUserId = await this.getGroupDateAttendanceOwnerUserId(
        classGroupId,
        date
      );
      if (ownerUserId && ownerUserId !== userId) return false;
    }
    return true;
  }

  /**
   * Autoridad de escritura para la asistencia diaria: el profesor debe tener
   * autoridad sobre el grupo esa fecha (primera hora del horario, o tutor si
   * no hay horario cargado) y el alumno debe pertenecer físicamente a ese
   * mismo grupo.
   */
  async canTeacherManageStudentAttendanceInClassGroup(
    userId: string,
    classGroupId: string,
    studentId: string,
    attendanceDate: string | Date = todayAtSchool()
  ): Promise<boolean> {
    if (!userId || !classGroupId || !studentId) return false;
    const date = academicDateOnly(attendanceDate);
    const allowed = await this.canTeacherTutorClassGroup(
      userId,
      classGroupId,
      date
    );
    if (!allowed) return false;
    const rows: Array<{ belongs: boolean }> =
      await this.classGroupRepository.query(
        `SELECT EXISTS (
         SELECT 1 FROM class_students cs
          WHERE cs."classId" = $1 AND cs."studentId" = $2
       ) AS belongs`,
        [classGroupId, studentId]
      );
    return rows[0]?.belongs === true;
  }

  async getAccessibleSubjectAssignmentIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const today = todayAtSchool();
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT sa.id
         FROM subject_assignments sa
         JOIN academic_years ay ON ay.id = sa."academicYearId"
         JOIN teachers scope_teacher ON scope_teacher."userId" = $1
        WHERE ay."isCurrent" = true
          AND ay."isArchived" = false
          AND $2::date BETWEEN ay."startDate" AND ay."endDate"
          AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
          AND sa."archivedAt" IS NULL
          AND $2::date >= COALESCE(sa."validFrom", ay."startDate")
          AND $2::date <= COALESCE(sa."validTo", ay."endDate")
          AND (
            EXISTS (
              SELECT 1
                FROM subject_group_teachers scoped_teacher
               WHERE scoped_teacher."subjectAssignmentId" = sa.id
                 AND scoped_teacher."teacherId" = scope_teacher.id
                 AND scoped_teacher.status = 'active'
                 AND scoped_teacher."effectiveFrom" <= $2::date
                 AND (
                   scoped_teacher."effectiveTo" IS NULL
                   OR $2::date < scoped_teacher."effectiveTo"
                 )
            )
            OR (
              sa."teacherId" = scope_teacher.id
              AND NOT EXISTS (
                SELECT 1
                  FROM subject_group_teachers canonical_teacher
                 WHERE canonical_teacher."subjectAssignmentId" = sa.id
              )
            )
          )
        ORDER BY sa.id`,
      [userId, today]
    );
    return rows.map(row => row.id);
  }

  async getAccessibleSubjectIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const today = todayAtSchool();
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT DISTINCT sa."subjectId" AS id
         FROM subject_assignments sa
         JOIN academic_years ay ON ay.id = sa."academicYearId"
         JOIN teachers scope_teacher ON scope_teacher."userId" = $1
        WHERE ay."isCurrent" = true
          AND ay."isArchived" = false
          AND $2::date BETWEEN ay."startDate" AND ay."endDate"
          AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
          AND sa."archivedAt" IS NULL
          AND $2::date >= COALESCE(sa."validFrom", ay."startDate")
          AND $2::date <= COALESCE(sa."validTo", ay."endDate")
          AND (
            EXISTS (
              SELECT 1
                FROM subject_group_teachers scoped_teacher
               WHERE scoped_teacher."subjectAssignmentId" = sa.id
                 AND scoped_teacher."teacherId" = scope_teacher.id
                 AND scoped_teacher.status = 'active'
                 AND scoped_teacher."effectiveFrom" <= $2::date
                 AND (
                   scoped_teacher."effectiveTo" IS NULL
                   OR $2::date < scoped_teacher."effectiveTo"
                 )
            )
            OR (
              sa."teacherId" = scope_teacher.id
              AND NOT EXISTS (
                SELECT 1
                  FROM subject_group_teachers canonical_teacher
                 WHERE canonical_teacher."subjectAssignmentId" = sa.id
              )
            )
          )
        ORDER BY sa."subjectId"`,
      [userId, today]
    );
    return rows.map(row => row.id);
  }

  async getAccessibleFamilyIds(userId: string): Promise<string[]> {
    const studentIds = await this.getAccessibleStudentIds(userId);
    if (!studentIds.length) return [];
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT DISTINCT fs."familyId" AS id
         FROM family_students fs
        WHERE fs."studentId" = ANY($1::uuid[])
        ORDER BY fs."familyId"`,
      [studentIds]
    );
    return rows.map(row => row.id);
  }

  /**
   * Usuarios relacionados que un profesor puede localizar: él mismo, sus
   * alumnos autorizados y los contactos familiares de esos alumnos.
   */
  async getAccessibleUserIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const studentIds = await this.getAccessibleStudentIds(userId);
    if (!studentIds.length) return [userId];
    const rows: Array<{ id: string }> = await this.studentRepository.query(
      `SELECT DISTINCT related.id
         FROM (
           SELECT $1::uuid AS id
           UNION ALL
           SELECT s."userId" FROM students s WHERE s.id = ANY($2::uuid[])
           UNION ALL
           SELECT f."primaryContactId"
             FROM families f
             JOIN family_students fs ON fs."familyId" = f.id
            WHERE fs."studentId" = ANY($2::uuid[])
           UNION ALL
           SELECT f."secondaryContactId"
             FROM families f
             JOIN family_students fs ON fs."familyId" = f.id
            WHERE fs."studentId" = ANY($2::uuid[])
              AND f."secondaryContactId" IS NOT NULL
         ) related
        ORDER BY related.id`,
      [userId, studentIds]
    );
    return rows.map(row => row.id);
  }

  async canTeacherAccessStudent(
    userId: string,
    studentId: string
  ): Promise<boolean> {
    return (await this.getAccessibleStudentIds(userId)).includes(studentId);
  }

  async canTeacherAccessStudentForSubject(
    userId: string,
    studentId: string,
    subjectId: string,
    academicYearId: string
  ): Promise<boolean> {
    if (!userId || !studentId || !subjectId || !academicYearId) return false;
    const today = todayAtSchool();
    const rows: Array<{ allowed: boolean }> =
      await this.studentRepository.query(
        `SELECT EXISTS (
         SELECT 1
           FROM teachers scope_teacher
          WHERE scope_teacher."userId" = $1
            AND EXISTS (
              SELECT 1
                FROM students target_student
                JOIN users target_user
                  ON target_user.id = target_student."userId"
                 AND target_user."isActive" = true
                JOIN subject_assignments sa ON sa."subjectId" = $3
                JOIN academic_years ay ON ay.id = sa."academicYearId"
               WHERE target_student.id = $2
                 AND ay.id = $4
                 AND ay."isCurrent" = true
                 AND ay."isArchived" = false
                 AND $5::date BETWEEN ay."startDate" AND ay."endDate"
                 AND COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')
                 AND sa."archivedAt" IS NULL
                 AND $5::date >= COALESCE(sa."validFrom", ay."startDate")
                 AND $5::date <= COALESCE(sa."validTo", ay."endDate")
                 AND (
                   EXISTS (
                     SELECT 1
                       FROM subject_group_teachers scoped_teacher
                      WHERE scoped_teacher."subjectAssignmentId" = sa.id
                        AND scoped_teacher."teacherId" = scope_teacher.id
                        AND scoped_teacher.status = 'active'
                        AND scoped_teacher."effectiveFrom" <= $5::date
                        AND (
                          scoped_teacher."effectiveTo" IS NULL
                          OR $5::date < scoped_teacher."effectiveTo"
                        )
                   )
                   OR (
                     sa."teacherId" = scope_teacher.id
                     AND NOT EXISTS (
                       SELECT 1
                         FROM subject_group_teachers canonical_teacher
                        WHERE canonical_teacher."subjectAssignmentId" = sa.id
                     )
                   )
                   OR EXISTS (
                     SELECT 1
                       FROM class_groups tutor_group
                       JOIN academic_years tutor_year
                         ON tutor_year.id = tutor_group."academicYearId"
                       JOIN class_students tutor_student
                         ON tutor_student."classId" = tutor_group.id
                        AND tutor_student."studentId" = target_student.id
                      WHERE tutor_group."tutorId" = scope_teacher.id
                        AND tutor_group."academicYearId" = sa."academicYearId"
                        AND tutor_year."isCurrent" = true
                        AND tutor_year."isArchived" = false
                        AND $5::date BETWEEN tutor_year."startDate" AND tutor_year."endDate"
                        AND (
                          sa."classGroupId" = tutor_group.id
                          OR EXISTS (
                            SELECT 1
                              FROM subject_assignment_class_groups tutor_link
                             WHERE tutor_link."subjectAssignmentId" = sa.id
                               AND tutor_link."classGroupId" = tutor_group.id
                          )
                        )
                   )
                 )
                 AND (
                   EXISTS (
                     SELECT 1
                       FROM subject_group_memberships membership
                      WHERE membership."subjectAssignmentId" = sa.id
                        AND membership."academicYearId" = sa."academicYearId"
                        AND membership."studentId" = target_student.id
                        AND membership.status = 'active'
                        AND membership."effectiveFrom" <= $5::date
                        AND (
                          membership."effectiveTo" IS NULL
                          OR $5::date < membership."effectiveTo"
                        )
                   )
                   OR (
                     NOT EXISTS (
                       SELECT 1
                         FROM subject_group_memberships canonical_membership
                        WHERE canonical_membership."subjectAssignmentId" = sa.id
                     )
                     AND (
                       EXISTS (
                         SELECT 1
                           FROM subject_assignment_students projected_roster
                          WHERE projected_roster."subjectAssignmentId" = sa.id
                            AND projected_roster."studentId" = target_student.id
                       )
                       OR (
                         NOT EXISTS (
                           SELECT 1
                             FROM subject_assignment_students any_projected_roster
                            WHERE any_projected_roster."subjectAssignmentId" = sa.id
                         )
                         AND (
                           EXISTS (
                             SELECT 1
                               FROM class_students legacy_student
                              WHERE legacy_student."classId" = sa."classGroupId"
                                AND legacy_student."studentId" = target_student.id
                           )
                           OR EXISTS (
                             SELECT 1
                               FROM subject_assignment_class_groups legacy_link
                               JOIN class_students multi_student
                                 ON multi_student."classId" = legacy_link."classGroupId"
                              WHERE legacy_link."subjectAssignmentId" = sa.id
                                AND multi_student."studentId" = target_student.id
                           )
                         )
                       )
                     )
                   )
                 )
            )
       ) AS allowed`,
        [userId, studentId, subjectId, academicYearId, today]
      );
    return rows[0]?.allowed === true;
  }

  async canTeacherAccessClassGroup(
    userId: string,
    classGroupId: string
  ): Promise<boolean> {
    return (await this.getAccessibleClassGroupIds(userId)).includes(
      classGroupId
    );
  }

  async canTeacherAccessSubjectAssignment(
    userId: string,
    assignmentId: string
  ): Promise<boolean> {
    return (await this.getAccessibleSubjectAssignmentIds(userId)).includes(
      assignmentId
    );
  }

  async canTeacherAccessSubject(
    userId: string,
    subjectId: string
  ): Promise<boolean> {
    return (await this.getAccessibleSubjectIds(userId)).includes(subjectId);
  }

  async canTeacherAccessFamily(
    userId: string,
    familyId: string
  ): Promise<boolean> {
    return (await this.getAccessibleFamilyIds(userId)).includes(familyId);
  }

  async canTeacherAccessUser(
    userId: string,
    targetUserId: string
  ): Promise<boolean> {
    return (await this.getAccessibleUserIds(userId)).includes(targetUserId);
  }
}
