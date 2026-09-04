import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { academicDateOnly, todayAtSchool } from '../academic-date.util';
import { academicMutationRows } from '../academic-query-result.util';
import {
  SaveSessionAttendanceDto,
  SessionAttendanceItemDto,
  SessionAttendanceStatus,
} from '../dto/academic-session-attendance.dto';
import { AuthenticatedAcademicActor } from '../academic-organization.types';
import { AcademicCommandSupportService } from './academic-command-support.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

interface SessionAttendanceContext {
  sessionId: string;
  subjectAssignmentId: string;
  academicYearId: string;
  primaryTeacherId: string;
  organizationStatus: string;
  groupVersion: number;
  sessionVersion: number;
  groupValidFrom: string | null;
  groupValidTo: string | null;
  sessionStatus: string;
  isActive: boolean;
  yearArchived: boolean;
  yearCurrent: boolean;
  groupName: string;
  subjectName: string;
  classroomId: string;
  classroomName: string;
  startTime: string;
  endTime: string;
}

interface ExistingSessionAttendance {
  id: string;
  studentId: string;
  status: SessionAttendanceStatus;
  justification: string | null;
  arrivalTime: string | null;
  departureTime: string | null;
  occurrenceStartTime: string;
  occurrenceEndTime: string;
  occurrenceClassroomId: string;
  occurrenceTimezone: string;
  responsibleTeacherIds: string[];
  markedByUserId: string;
  responsibleTeacherId: string | null;
  markedAt: Date;
  version: number;
}

interface AttendanceOccurrenceSnapshot {
  startTime: string;
  endTime: string;
  classroomId: string;
  classroomName: string;
  timezone: string;
  teacherIds: string[];
}

@Injectable()
export class AcademicSessionAttendanceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService,
    private readonly schedules: AcademicScheduleQueryService
  ) {}

  async getRoster(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    occurrenceDate: string,
    selectedStudentId?: string
  ) {
    const manager = this.dataSource.manager;
    const context = await this.loadContextForActor(
      manager,
      actor,
      sessionId,
      false
    );
    const scopedStudentId = await this.resolveReadScope(
      manager,
      actor,
      context,
      occurrenceDate,
      selectedStudentId
    );
    const roster = await this.loadRoster(
      manager,
      context,
      occurrenceDate,
      scopedStudentId ? [scopedStudentId] : undefined
    );
    if (scopedStudentId && roster.length === 0) {
      throw new ForbiddenException(
        'El alumno no pertenecía a este grupo en esa fecha'
      );
    }
    // Resolver la ocurrencia solo después de autorizar el alcance y, para
    // alumnado/familias, comprobar la pertenencia efectiva. Así una sesión
    // ajena no puede utilizarse como oráculo de calendario o excepciones.
    const occurrence = await this.resolveOccurrenceSnapshot(
      manager,
      context,
      sessionId,
      occurrenceDate,
      true
    );
    return {
      session: {
        id: context.sessionId,
        subjectAssignmentId: context.subjectAssignmentId,
        academicYearId: context.academicYearId,
        groupVersion: Number(context.groupVersion),
        sessionVersion: Number(context.sessionVersion),
        groupName: context.groupName,
        subjectName: context.subjectName,
        classroomName: occurrence.classroomName,
        occurrenceDate,
        startTime: occurrence.startTime,
        endTime: occurrence.endTime,
        classroomId: occurrence.classroomId,
        timezone: occurrence.timezone,
        responsibleTeacherIds: occurrence.teacherIds,
      },
      records: roster,
      total: roster.length,
      canEdit: await this.canEdit(manager, actor, context, occurrenceDate),
    };
  }

  async save(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: SaveSessionAttendanceDto,
    idempotencyKey: string
  ) {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException('Este perfil no puede registrar asistencia');
    }
    this.validateBatch(dto);
    this.validateUniqueStudents(dto.records);
    this.validateStatusDetails(dto.records);
    if (dto.occurrenceDate > todayAtSchool()) {
      throw new BadRequestException(
        'No se puede registrar asistencia de una clase futura'
      );
    }

    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'save_session_attendance',
        idempotencyKey,
        { sessionId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;

      await this.commands.lockResources(manager, [
        `session-attendance:${sessionId}:${dto.occurrenceDate}`,
        ...dto.records.map(record => `student:${record.studentId}`),
      ]);
      const context = await this.loadContextForActor(
        manager,
        actor,
        sessionId,
        true
      );
      this.assertWritableContext(actor, context, dto.occurrenceDate);
      this.assertExpectedContextVersions(dto, context);
      await this.assertTeacherAccess(
        manager,
        actor,
        context,
        dto.occurrenceDate
      );
      await this.assertAttendanceWriteAccess(manager, actor, context);
      const occurrence = await this.resolveOccurrenceSnapshot(
        manager,
        context,
        sessionId,
        dto.occurrenceDate,
        false
      );
      this.validateOccurrenceTimes(dto.records, occurrence);

      const studentIds = dto.records.map(record => record.studentId);
      const roster = await this.loadRoster(
        manager,
        context,
        dto.occurrenceDate,
        studentIds,
        true
      );
      const rosterIds = new Set(roster.map((item: any) => item.studentId));
      const missing = studentIds.filter(studentId => !rosterIds.has(studentId));
      if (missing.length) {
        throw new ForbiddenException(
          'La selección contiene alumnado que no pertenece al grupo en esa fecha'
        );
      }

      const existingRows: ExistingSessionAttendance[] = await manager.query(
        `SELECT id, "studentId", status, justification, "arrivalTime", "departureTime",
                "occurrenceStartTime", "occurrenceEndTime", "occurrenceClassroomId",
                "occurrenceTimezone", "responsibleTeacherIds", "markedByUserId",
                "responsibleTeacherId", "markedAt", version
           FROM attendance_session_records
          WHERE "scheduleSessionId" = $1
            AND "occurrenceDate" = $2::date
            AND "studentId" = ANY($3::uuid[])
          FOR UPDATE`,
        [sessionId, dto.occurrenceDate, studentIds]
      );
      const existingByStudent = new Map(
        existingRows.map(row => [row.studentId, row])
      );
      const teacherId = await this.actorTeacherId(manager, actor);
      const correlationId = this.commands.newCorrelationId();
      const saved: any[] = [];

      for (const item of dto.records) {
        const previous = existingByStudent.get(item.studentId);
        this.assertExpectedVersion(item, previous);
        const values = this.normalizedDetails(item);
        let record: any;
        if (previous) {
          const rows = academicMutationRows<any>(
            await manager.query(
              `UPDATE attendance_session_records
                SET status = $3,
                    justification = $4,
                    "arrivalTime" = $5,
                    "departureTime" = $6,
                    "markedByUserId" = $7,
                    "markedAt" = now(),
                    version = version + 1,
                    "updatedAt" = now()
              WHERE id = $1 AND version = $2
          RETURNING id, "studentId", status, justification, "arrivalTime",
                    "departureTime", "occurrenceStartTime", "occurrenceEndTime",
                    "occurrenceClassroomId", "occurrenceTimezone", "responsibleTeacherIds",
                    "markedByUserId", "responsibleTeacherId", version, "markedAt"`,
              [
                previous.id,
                item.expectedVersion,
                item.status,
                values.justification,
                values.arrivalTime,
                values.departureTime,
                actor.id,
              ]
            )
          );
          if (!rows[0])
            throw new ConflictException(
              'La asistencia cambió; recargue antes de guardar'
            );
          record = rows[0];
        } else {
          const rows = await manager.query(
            `INSERT INTO attendance_session_records
              ("studentId", "subjectAssignmentId", "scheduleSessionId", "academicYearId",
                "occurrenceDate", "occurrenceStartTime", "occurrenceEndTime",
                "occurrenceClassroomId", "occurrenceTimezone", "responsibleTeacherIds",
                status, justification, "arrivalTime", "departureTime",
                "markedByUserId", "responsibleTeacherId", "markedAt")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,now())
             ON CONFLICT ("studentId", "scheduleSessionId", "occurrenceDate") DO NOTHING
             RETURNING id, "studentId", status, justification, "arrivalTime",
                       "departureTime", "occurrenceStartTime", "occurrenceEndTime",
                       "occurrenceClassroomId", "occurrenceTimezone", "responsibleTeacherIds",
                       "markedByUserId", "responsibleTeacherId", version, "markedAt"`,
            [
              item.studentId,
              context.subjectAssignmentId,
              sessionId,
              context.academicYearId,
              dto.occurrenceDate,
              occurrence.startTime,
              occurrence.endTime,
              occurrence.classroomId,
              occurrence.timezone,
              occurrence.teacherIds,
              item.status,
              values.justification,
              values.arrivalTime,
              values.departureTime,
              actor.id,
              teacherId || occurrence.teacherIds[0] || null,
            ]
          );
          if (!rows[0])
            throw new ConflictException(
              'La asistencia cambió; recargue antes de guardar'
            );
          record = rows[0];
        }
        saved.push(record);
        await this.commands.appendAudit(manager, {
          entityType: 'attendance_session_record',
          entityId: record.id,
          action: previous ? 'attendance_corrected' : 'attendance_recorded',
          actorUserId: actor.id,
          actorRole: actor.role,
          academicYearId: context.academicYearId,
          reason: dto.reason,
          previousValue: previous ? this.auditValue(previous) : null,
          newValue: this.auditValue(record),
          effectiveAt: dto.occurrenceDate,
          correlationId,
          studentId: item.studentId,
          subjectAssignmentId: context.subjectAssignmentId,
          metadata: { scheduleSessionId: sessionId },
        });
      }

      const recipients = await this.notificationRecipients(
        manager,
        actor.id,
        context.subjectAssignmentId,
        dto.occurrenceDate,
        dto.records
          .filter(item => {
            const previous = existingByStudent.get(item.studentId);
            return (
              item.status !== SessionAttendanceStatus.PRESENT ||
              (previous && previous.status !== SessionAttendanceStatus.PRESENT)
            );
          })
          .map(item => item.studentId)
      );
      await this.commands.enqueue(manager, {
        aggregateType: 'attendance_session',
        aggregateId: sessionId,
        eventType: 'academic.attendance.session_recorded',
        dedupeKey: `${correlationId}:attendance_session:recorded`,
        payload: {
          recipientUserIds: recipients,
          update: {
            entityType: 'attendance_session',
            entityId: sessionId,
            action: 'attendance_recorded',
            effectiveAt: dto.occurrenceDate,
            correlationId,
          },
        },
      });
      const response = {
        sessionId,
        occurrenceDate: dto.occurrenceDate,
        records: saved,
        correlationId,
      };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private async loadContext(
    manager: EntityManager,
    sessionId: string,
    forUpdate: boolean
  ): Promise<SessionAttendanceContext> {
    const rows = await manager.query(
      `SELECT ss.id AS "sessionId", ss."subjectAssignmentId", ss."academicYearId",
              sa."teacherId" AS "primaryTeacherId",
              sa."organizationStatus", sa."organizationVersion" AS "groupVersion",
              ss.version AS "sessionVersion",
              sa."validFrom" AS "groupValidFrom", sa."validTo" AS "groupValidTo",
              COALESCE(ss.status, 'active') AS "sessionStatus", ss."isActive",
              ay."isArchived" AS "yearArchived", ay."isCurrent" AS "yearCurrent",
              sa.name AS "groupName", subject.name AS "subjectName",
              ss."classroomId", classroom.name AS "classroomName",
              COALESCE(ss."startTime", slot."startTime") AS "startTime",
              COALESCE(ss."endTime", slot."endTime") AS "endTime"
         FROM schedule_sessions ss
         JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
         JOIN academic_years ay ON ay.id = ss."academicYearId"
         JOIN subjects subject ON subject.id = sa."subjectId"
         JOIN classrooms classroom ON classroom.id = ss."classroomId"
         LEFT JOIN time_slots slot ON slot.id = ss."timeSlotId"
        WHERE ss.id = $1
        ${forUpdate ? 'FOR UPDATE OF ss, sa' : ''}`,
      [sessionId]
    );
    if (!rows[0]) throw new NotFoundException('Sesión académica no encontrada');
    return rows[0];
  }

  private async resolveOccurrenceSnapshot(
    manager: EntityManager,
    context: SessionAttendanceContext,
    sessionId: string,
    occurrenceDate: string,
    includeHistorical: boolean
  ): Promise<AttendanceOccurrenceSnapshot> {
    const snapshotRows: Array<{
      startTime: string;
      endTime: string;
      classroomId: string;
      classroomName: string;
      timezone: string;
      teacherIds: string[];
    }> = await manager.query(
      `SELECT DISTINCT
              "occurrenceStartTime" AS "startTime",
              "occurrenceEndTime" AS "endTime",
              "occurrenceClassroomId" AS "classroomId",
              occurrence_classroom.name AS "classroomName",
              "occurrenceTimezone" AS timezone,
              "responsibleTeacherIds" AS "teacherIds"
         FROM attendance_session_records
         JOIN classrooms occurrence_classroom
           ON occurrence_classroom.id = "occurrenceClassroomId"
        WHERE "scheduleSessionId" = $1
          AND "occurrenceDate" = $2::date
          AND "subjectAssignmentId" = $3
          AND "academicYearId" = $4
        LIMIT 2`,
      [
        sessionId,
        occurrenceDate,
        context.subjectAssignmentId,
        context.academicYearId,
      ]
    );
    if (snapshotRows.length > 1) {
      throw new ConflictException(
        'La ocurrencia contiene contextos históricos incoherentes y requiere revisión administrativa'
      );
    }
    if (snapshotRows[0]) return snapshotRows[0];

    const effective = await this.schedules.resolveSessionOccurrence(
      sessionId,
      occurrenceDate,
      manager,
      includeHistorical
    );
    // El array forma parte del snapshot histórico. Se almacena como conjunto
    // canónico para que dos escrituras equivalentes no difieran solo por el
    // orden no garantizado de una consulta SQL.
    const teacherIds = [...new Set(effective.occurrence.teacherIds)].sort();
    if (!effective.occurrence.classroomId || teacherIds.length === 0) {
      throw new ConflictException(
        'La ocurrencia no tiene aula o docentes efectivos y no admite asistencia'
      );
    }
    let classroomName = context.classroomName;
    if (effective.occurrence.classroomId !== context.classroomId) {
      const classroomRows = await manager.query(
        `SELECT name FROM classrooms WHERE id = $1`,
        [effective.occurrence.classroomId]
      );
      if (!classroomRows[0]) {
        throw new ConflictException(
          'No se puede reconstruir el aula efectiva de la ocurrencia'
        );
      }
      classroomName = classroomRows[0].name;
    }
    return {
      startTime: effective.occurrence.startTime,
      endTime: effective.occurrence.endTime,
      classroomId: effective.occurrence.classroomId,
      classroomName,
      timezone: effective.pattern.timezone || 'Europe/Madrid',
      teacherIds,
    };
  }

  private async loadContextForActor(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    forUpdate: boolean
  ): Promise<SessionAttendanceContext> {
    try {
      return await this.loadContext(manager, sessionId, forUpdate);
    } catch (error) {
      // Para perfiles acotados no distinguimos entre un UUID inexistente y una
      // sesión ajena. Evita convertir 404/403 en un oráculo de enumeración.
      if (error instanceof NotFoundException && actor.role !== UserRole.ADMIN) {
        throw new ForbiddenException('No tiene acceso a esta sesión académica');
      }
      throw error;
    }
  }

  private async resolveReadScope(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    context: SessionAttendanceContext,
    occurrenceDate: string,
    selectedStudentId?: string
  ): Promise<string | null> {
    if (actor.role === UserRole.ADMIN) return selectedStudentId || null;
    if (actor.role === UserRole.TEACHER) {
      await this.assertTeacherAccess(manager, actor, context, occurrenceDate);
      return selectedStudentId || null;
    }
    if (actor.role === UserRole.STUDENT) {
      const rows = await manager.query(
        `SELECT id FROM students WHERE "userId" = $1`,
        [actor.id]
      );
      if (!rows[0] || (selectedStudentId && selectedStudentId !== rows[0].id)) {
        throw new ForbiddenException(
          'Solo puede consultar su propia asistencia'
        );
      }
      return rows[0].id;
    }
    if (actor.role === UserRole.FAMILY) {
      if (!selectedStudentId)
        throw new ForbiddenException('Debe seleccionar un alumno vinculado');
      const rows = await manager.query(
        `SELECT 1
           FROM family_students fs
           JOIN families f ON f.id = fs."familyId"
          WHERE fs."studentId" = $1
            AND (f."primaryContactId" = $2 OR f."secondaryContactId" = $2)
          LIMIT 1`,
        [selectedStudentId, actor.id]
      );
      if (!rows[0])
        throw new ForbiddenException(
          'El alumno no está vinculado a esta familia'
        );
      return selectedStudentId;
    }
    throw new ForbiddenException('Este perfil no puede consultar asistencia');
  }

  private async assertTeacherAccess(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    context: SessionAttendanceContext,
    occurrenceDate: string
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) return;
    if (actor.role !== UserRole.TEACHER) {
      throw new ForbiddenException('Este perfil no gestiona la sesión');
    }
    const rows = await manager.query(
      `SELECT t.id
         FROM teachers t
         JOIN users u ON u.id = t."userId" AND u."isActive" = true
        WHERE t."userId" = $1
          AND (
            EXISTS (
              SELECT 1
                FROM schedule_session_exceptions effective_exception
               WHERE effective_exception."scheduleSessionId" = $5
                 AND effective_exception.status = 'active'
                 AND effective_exception.type <> 'cancellation'
                 AND effective_exception."replacementTeacherId" = t.id
                 AND CASE
                       WHEN effective_exception.type IN ('one_off', 'reschedule')
                         THEN effective_exception."replacementDate"
                       ELSE effective_exception."exceptionDate"
                     END = $4::date
            )
            OR (
              NOT EXISTS (
                SELECT 1
                  FROM schedule_session_exceptions replacement_exception
                 WHERE replacement_exception."scheduleSessionId" = $5
                   AND replacement_exception.status = 'active'
                   AND replacement_exception.type <> 'cancellation'
                   AND replacement_exception."replacementTeacherId" IS NOT NULL
                   AND CASE
                         WHEN replacement_exception.type IN ('one_off', 'reschedule')
                           THEN replacement_exception."replacementDate"
                         ELSE replacement_exception."exceptionDate"
                       END = $4::date
              )
              AND (
                EXISTS (
                  SELECT 1 FROM subject_group_teachers sgt
                   WHERE sgt."subjectAssignmentId" = $3
                     AND sgt."teacherId" = t.id
                     AND sgt.status = 'active'
                     AND sgt."effectiveFrom" <= $4::date
                     AND (sgt."effectiveTo" IS NULL OR sgt."effectiveTo" > $4::date)
                )
                OR (
                  t.id = $2
                  AND NOT EXISTS (
                    SELECT 1
                      FROM subject_group_teachers canonical_teacher
                     WHERE canonical_teacher."subjectAssignmentId" = $3
                  )
                )
              )
            )
          )
        LIMIT 1`,
      [
        actor.id,
        context.primaryTeacherId,
        context.subjectAssignmentId,
        occurrenceDate,
        context.sessionId,
      ]
    );
    if (!rows[0])
      throw new ForbiddenException('No es docente efectivo de esta sesión');
  }

  private assertWritableContext(
    actor: AuthenticatedAcademicActor,
    context: SessionAttendanceContext,
    occurrenceDate: string
  ): void {
    if (context.yearArchived)
      throw new ConflictException('El curso académico está archivado');
    if (
      context.organizationStatus !== 'active' ||
      context.sessionStatus !== 'active' ||
      !context.isActive
    ) {
      throw new ConflictException(
        'Solo se registra asistencia en grupos y sesiones activos'
      );
    }
    if (
      (context.groupValidFrom &&
        occurrenceDate < academicDateOnly(context.groupValidFrom)) ||
      (context.groupValidTo &&
        occurrenceDate > academicDateOnly(context.groupValidTo))
    ) {
      throw new ConflictException(
        'La fecha queda fuera de la vigencia del grupo'
      );
    }
    if (actor.role === UserRole.TEACHER && !context.yearCurrent) {
      throw new ForbiddenException(
        'Solo administración puede corregir asistencia de otro curso'
      );
    }
  }

  private async canEdit(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    context: SessionAttendanceContext,
    occurrenceDate: string
  ): Promise<boolean> {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole))
      return false;
    if (occurrenceDate > todayAtSchool()) return false;
    if (context.yearArchived) return false;
    if (
      context.organizationStatus !== 'active' ||
      context.sessionStatus !== 'active' ||
      !context.isActive
    ) {
      return false;
    }
    if (
      (context.groupValidFrom &&
        occurrenceDate < academicDateOnly(context.groupValidFrom)) ||
      (context.groupValidTo &&
        occurrenceDate > academicDateOnly(context.groupValidTo))
    ) {
      return false;
    }
    if (actor.role === UserRole.ADMIN) return true;
    if (!context.yearCurrent) return false;
    return this.isTutorOfEveryLinkedBaseGroup(
      manager,
      actor.id,
      context.subjectAssignmentId,
      context.academicYearId
    );
  }

  /**
   * Impartir la sesión concede lectura, pero no responsabilidad tutorial. El
   * profesor solo puede editar si es tutor de TODOS los grupos base enlazados.
   * Sin trazabilidad de grupo base se mantiene el modo de solo lectura.
   */
  private async isTutorOfEveryLinkedBaseGroup(
    manager: EntityManager,
    actorUserId: string,
    subjectAssignmentId: string,
    academicYearId: string
  ): Promise<boolean> {
    const rows: Array<{
      linkedGroupCount: number | string;
      tutoredGroupCount: number | string;
    }> = await manager.query(
      `WITH linked_groups AS (
         SELECT assignment."classGroupId" AS id
           FROM subject_assignments assignment
          WHERE assignment.id = $2
            AND assignment."classGroupId" IS NOT NULL
         UNION
         SELECT assignment_group."classGroupId" AS id
           FROM subject_assignment_class_groups assignment_group
          WHERE assignment_group."subjectAssignmentId" = $2
       )
       SELECT COUNT(linked_group_ref.id)::int AS "linkedGroupCount",
              COUNT(*) FILTER (
                WHERE linked_group.id IS NOT NULL
                  AND linked_group."tutorId" = actor_teacher.id
              )::int AS "tutoredGroupCount"
         FROM teachers actor_teacher
         LEFT JOIN linked_groups linked_group_ref ON true
         LEFT JOIN class_groups linked_group
           ON linked_group.id = linked_group_ref.id
          AND linked_group."academicYearId" = $3
        WHERE actor_teacher."userId" = $1
        GROUP BY actor_teacher.id`,
      [actorUserId, subjectAssignmentId, academicYearId]
    );
    const linkedGroupCount = Number(rows[0]?.linkedGroupCount || 0);
    const tutoredGroupCount = Number(rows[0]?.tutoredGroupCount || 0);
    return linkedGroupCount > 0 && linkedGroupCount === tutoredGroupCount;
  }

  private async assertAttendanceWriteAccess(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    context: SessionAttendanceContext
  ): Promise<void> {
    if (actor.role !== UserRole.TEACHER) return;
    if (
      !(await this.isTutorOfEveryLinkedBaseGroup(
        manager,
        actor.id,
        context.subjectAssignmentId,
        context.academicYearId
      ))
    ) {
      throw new ForbiddenException(
        'Puede consultar la asistencia de esta clase, pero solo el tutor de todos sus grupos base puede modificarla. Si necesita corregirla, contacte con administración'
      );
    }
  }

  private async loadRoster(
    manager: EntityManager,
    context: SessionAttendanceContext,
    occurrenceDate: string,
    studentIds?: string[],
    requireActiveStudents = false
  ): Promise<any[]> {
    if (studentIds && !studentIds.length) return [];
    const params: unknown[] = [
      context.subjectAssignmentId,
      occurrenceDate,
      context.sessionId,
      context.academicYearId,
    ];
    const studentFilter = studentIds
      ? `AND student.id = ANY($${params.push(studentIds)}::uuid[])`
      : '';
    return manager.query(
      `SELECT student.id AS "studentId", student."enrollmentNumber",
              profile."firstName", profile."lastName",
              record.id, record.status, record.justification,
              record."arrivalTime", record."departureTime", record.version,
              record."occurrenceStartTime", record."occurrenceEndTime",
              record."occurrenceClassroomId", record."occurrenceTimezone",
              record."responsibleTeacherIds", record."markedByUserId",
              record."responsibleTeacherId", record."markedAt"
         FROM subject_group_memberships membership
         JOIN students student ON student.id = membership."studentId"
         JOIN users student_user ON student_user.id = student."userId"
         LEFT JOIN user_profiles profile ON profile."userId" = student_user.id
         LEFT JOIN attendance_session_records record
           ON record."studentId" = student.id
          AND record."scheduleSessionId" = $3
          AND record."occurrenceDate" = $2::date
          AND record."subjectAssignmentId" = $1
          AND record."academicYearId" = $4
        WHERE membership."subjectAssignmentId" = $1
          AND membership."academicYearId" = $4
          AND membership.status IN ('active', 'ended')
          AND membership."effectiveFrom" <= $2::date
          AND (membership."effectiveTo" IS NULL OR membership."effectiveTo" > $2::date)
          ${requireActiveStudents ? 'AND student_user."isActive" = true' : ''}
          ${studentFilter}
        ORDER BY profile."lastName" NULLS LAST, profile."firstName" NULLS LAST, student.id`,
      params
    );
  }

  private validateUniqueStudents(records: SessionAttendanceItemDto[]): void {
    if (
      new Set(records.map(record => record.studentId)).size !== records.length
    ) {
      throw new BadRequestException(
        'No se puede enviar el mismo alumno más de una vez'
      );
    }
  }

  private validateBatch(dto: SaveSessionAttendanceDto): void {
    if (
      !Array.isArray(dto.records) ||
      dto.records.length < 1 ||
      dto.records.length > 100
    ) {
      throw new BadRequestException(
        'Debe registrar entre 1 y 100 alumnos por operación'
      );
    }
    if (!dto.reason || dto.reason.trim().length < 10) {
      throw new BadRequestException(
        'El motivo debe contener al menos 10 caracteres'
      );
    }
    const parsed = new Date(`${dto.occurrenceDate}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dto.occurrenceDate) ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== dto.occurrenceDate
    ) {
      throw new BadRequestException('La fecha de asistencia no es válida');
    }
  }

  private validateStatusDetails(records: SessionAttendanceItemDto[]): void {
    for (const record of records) {
      if (
        [
          SessionAttendanceStatus.JUSTIFIED_LATE,
          SessionAttendanceStatus.JUSTIFIED_ABSENCE,
        ].includes(record.status) &&
        !record.justification?.trim()
      ) {
        throw new BadRequestException(
          'Una incidencia justificada necesita justificación'
        );
      }
      if (
        record.arrivalTime &&
        ![
          SessionAttendanceStatus.LATE,
          SessionAttendanceStatus.JUSTIFIED_LATE,
        ].includes(record.status)
      ) {
        throw new BadRequestException(
          'La hora de llegada solo corresponde a un retraso'
        );
      }
      if (
        record.departureTime &&
        record.status !== SessionAttendanceStatus.EARLY_DEPARTURE
      ) {
        throw new BadRequestException(
          'La hora de salida solo corresponde a una salida anticipada'
        );
      }
    }
  }

  private validateOccurrenceTimes(
    records: SessionAttendanceItemDto[],
    occurrence: { startTime: string; endTime: string }
  ): void {
    const seconds = (value: string): number => {
      const [hour, minute, second = '0'] = value.split(':');
      return Number(hour) * 3600 + Number(minute) * 60 + Number(second);
    };
    const start = seconds(occurrence.startTime);
    const end = seconds(occurrence.endTime);
    for (const record of records) {
      if (record.arrivalTime) {
        const arrival = seconds(record.arrivalTime);
        if (arrival <= start || arrival >= end) {
          throw new BadRequestException(
            'La hora de llegada debe quedar después del inicio y dentro de la sesión'
          );
        }
      }
      if (record.departureTime) {
        const departure = seconds(record.departureTime);
        if (departure < start || departure >= end) {
          throw new BadRequestException(
            'La hora de salida debe quedar dentro de la sesión y antes de su final'
          );
        }
      }
    }
  }

  private assertExpectedContextVersions(
    dto: SaveSessionAttendanceDto,
    context: SessionAttendanceContext
  ): void {
    if (
      dto.expectedSessionVersion !== Number(context.sessionVersion) ||
      dto.expectedGroupVersion !== Number(context.groupVersion)
    ) {
      throw new ConflictException(
        'El horario o el grupo cambiaron; recargue la asistencia antes de guardar'
      );
    }
  }

  private assertExpectedVersion(
    item: SessionAttendanceItemDto,
    previous?: ExistingSessionAttendance
  ): void {
    if (previous && item.expectedVersion !== Number(previous.version)) {
      throw new ConflictException(
        'La asistencia cambió; recargue antes de guardar'
      );
    }
    if (!previous && item.expectedVersion !== undefined) {
      throw new ConflictException(
        'El registro ya no coincide con la versión mostrada'
      );
    }
  }

  private normalizedDetails(item: SessionAttendanceItemDto) {
    return {
      justification: item.justification?.trim() || null,
      arrivalTime: item.arrivalTime || null,
      departureTime: item.departureTime || null,
    };
  }

  private auditValue(record: any) {
    return {
      status: record.status,
      justification: record.justification || null,
      arrivalTime: record.arrivalTime || null,
      departureTime: record.departureTime || null,
      occurrenceStartTime: record.occurrenceStartTime,
      occurrenceEndTime: record.occurrenceEndTime,
      occurrenceClassroomId: record.occurrenceClassroomId,
      occurrenceTimezone: record.occurrenceTimezone,
      responsibleTeacherIds: record.responsibleTeacherIds,
      markedByUserId: record.markedByUserId,
      responsibleTeacherId: record.responsibleTeacherId || null,
      markedAt: record.markedAt,
      version: Number(record.version),
    };
  }

  private async actorTeacherId(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor
  ): Promise<string | null> {
    if (actor.role !== UserRole.TEACHER) return null;
    const rows = await manager.query(
      `SELECT id FROM teachers WHERE "userId" = $1`,
      [actor.id]
    );
    return rows[0]?.id || null;
  }

  private async notificationRecipients(
    manager: EntityManager,
    actorUserId: string,
    subjectAssignmentId: string,
    occurrenceDate: string,
    noteworthyStudentIds: string[]
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT DISTINCT recipient_id AS id
         FROM (
           SELECT $1::uuid AS recipient_id
           UNION ALL
           SELECT teacher."userId"
             FROM teachers teacher
            WHERE teacher.id = (SELECT "teacherId" FROM subject_assignments WHERE id = $2)
              AND NOT EXISTS (
                SELECT 1
                  FROM subject_group_teachers canonical_teacher
                 WHERE canonical_teacher."subjectAssignmentId" = $2
              )
           UNION ALL
           SELECT teacher."userId"
             FROM subject_group_teachers link
             JOIN teachers teacher ON teacher.id = link."teacherId"
            WHERE link."subjectAssignmentId" = $2
              AND link.status = 'active'
              AND link."effectiveFrom" <= $3::date
              AND (link."effectiveTo" IS NULL OR link."effectiveTo" > $3::date)
           UNION ALL
           SELECT student."userId"
             FROM students student
            WHERE student.id = ANY($4::uuid[])
           UNION ALL
           SELECT family."primaryContactId"
             FROM family_students fs
             JOIN families family ON family.id = fs."familyId"
            WHERE fs."studentId" = ANY($4::uuid[])
           UNION ALL
           SELECT family."secondaryContactId"
             FROM family_students fs
             JOIN families family ON family.id = fs."familyId"
            WHERE fs."studentId" = ANY($4::uuid[])
         ) recipients
         JOIN users active_user ON active_user.id = recipient_id AND active_user."isActive" = true
        WHERE recipient_id IS NOT NULL`,
      [actorUserId, subjectAssignmentId, occurrenceDate, noteworthyStudentIds]
    );
    return rows.map(row => row.id);
  }
}
