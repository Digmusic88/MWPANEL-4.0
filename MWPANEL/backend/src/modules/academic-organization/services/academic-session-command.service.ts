import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { academicDateOnly } from '../academic-date.util';
import { academicMutationRows } from '../academic-query-result.util';
import {
  ACADEMIC_CLOCK_TIME,
  academicClockMinutes,
  isAcademicClockIntervalCovered,
  normalizeAcademicClockTimeString,
} from '../academic-clock-time.util';
import {
  CreateAcademicSessionDto,
  CreateConflictExceptionDto,
  CreateScheduleExceptionDto,
  InternalSessionImpact,
  SessionImpactDto,
} from '../dto/academic-organization.dto';
import {
  AcademicRecurrenceType,
  AuthenticatedAcademicActor,
  ConflictResourceType,
  ScheduleExceptionType,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  normalizeAcademicReason,
} from './academic-command-support.service';
import { EffectiveSchedulePattern } from './academic-conflict-engine.service';
import { AcademicOrganizationService } from './academic-organization.service';
import {
  AcademicQueryExecutor,
  AcademicScheduleQueryService,
  AcademicSessionImpact,
} from './academic-schedule-query.service';

@Injectable()
export class AcademicSessionCommandService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly organization: AcademicOrganizationService,
    private readonly commands: AcademicCommandSupportService
  ) {}

  async preview(
    actor: AuthenticatedAcademicActor,
    dto: SessionImpactDto,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ) {
    if ((dto as InternalSessionImpact).excludeSessionId) {
      throw new BadRequestException(
        'La previsualización de una sesión nueva no puede excluir otras sesiones'
      );
    }
    return this.previewInternal(actor, dto, executor);
  }

  async previewUpdate(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: SessionImpactDto,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ) {
    return this.previewInternal(
      actor,
      { ...dto, excludeSessionId: sessionId },
      executor
    );
  }

  private async previewInternal(
    actor: AuthenticatedAcademicActor,
    dto: InternalSessionImpact,
    executor: AcademicQueryExecutor
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La construcción del horario corresponde a Administración'
      );
    }
    if (
      !(await this.canManageSchedule(actor, dto.subjectAssignmentId, executor))
    ) {
      throw new ForbiddenException(
        'No tiene permiso para modificar el horario de este grupo'
      );
    }
    const group = await this.schedules.getGroup(
      dto.subjectAssignmentId,
      executor
    );
    this.assertGroupCanReceiveActiveSession(group);
    const canonicalClock = await this.schedules.resolveSessionClock(
      dto,
      executor
    );
    await this.assertAuthorizedScheduleResources(
      executor,
      group.teachingAssignmentId,
      {
        timeSlotId: dto.timeSlotId || null,
        classroomId: dto.classroomId,
        ...canonicalClock,
      },
      false
    );
    const impact = await this.schedules.previewSession(dto, executor);
    return this.toPublicImpact(dto, impact);
  }

  private toPublicImpact(
    dto: InternalSessionImpact,
    impact: AcademicSessionImpact
  ) {
    const normalized = {
      groupVersion: impact.groupVersion,
      candidate: {
        subjectAssignmentId: dto.subjectAssignmentId,
        academicYearId: dto.academicYearId,
        classroomId: dto.classroomId,
        timeSlotId: dto.timeSlotId || null,
        startTime: impact.candidate.startTime,
        endTime: impact.candidate.endTime,
        dayOfWeek: dto.dayOfWeek,
        startDate: dto.startDate,
        endDate: dto.endDate,
        recurrenceType: dto.recurrenceType,
        weekParity: dto.weekParity || null,
        recurrenceAnchorDate: dto.recurrenceAnchorDate || null,
        occurrenceDate: dto.occurrenceDate || null,
      },
      conflicts: impact.conflicts.map(item => ({
        type: item.type,
        resourceId: item.resourceId,
        existingSessionId: item.existingSessionId,
        overlapDate: item.overlapDate,
        authorized: item.authorized,
        exceptionId: item.exceptionId || null,
      })),
    };
    const { candidate: _candidate, ...publicImpact } = impact;
    return { ...publicImpact, previewHash: hashAcademicPayload(normalized) };
  }

  async create(
    actor: AuthenticatedAcademicActor,
    dto: CreateAcademicSessionDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La construcción del horario corresponde a Administración'
      );
    }
    if ((dto as InternalSessionImpact).excludeSessionId) {
      throw new BadRequestException(
        'Una sesión nueva no puede excluir otra sesión de la comprobación de conflictos'
      );
    }
    this.assertSchoolTimezone(dto.timezone);
    const normalizedDto = {
      ...dto,
      reason: normalizeAcademicReason(dto.reason),
    };
    if (!(await this.canManageSchedule(actor, dto.subjectAssignmentId))) {
      throw new ForbiddenException(
        'No tiene permiso para modificar el horario de este grupo'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_academic_session',
        idempotencyKey,
        normalizedDto
      );
      if (idempotency.replay) return idempotency.replay;
      const response = await this.createInTransaction(
        manager,
        actor,
        normalizedDto
      );
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  /**
   * Transaction-aware session writer used by the standalone endpoint and the
   * atomic timetable class command. The caller owns idempotency.
   */
  async createInTransaction(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    dto: CreateAcademicSessionDto,
    correlationIdOverride?: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La construcción del horario corresponde a Administración'
      );
    }
    if ((dto as InternalSessionImpact).excludeSessionId) {
      throw new BadRequestException(
        'Una sesión nueva no puede excluir otra sesión de la comprobación de conflictos'
      );
    }
    this.assertSchoolTimezone(dto.timezone);
    const reason = normalizeAcademicReason(dto.reason);
    const [initialTeacherIds, initialStudentIds] = await Promise.all([
      this.loadEffectiveTeacherIds(
        manager,
        dto.subjectAssignmentId,
        dto.startDate,
        dto.endDate
      ),
      this.loadEffectiveStudentIds(
        manager,
        dto.subjectAssignmentId,
        dto.startDate,
        dto.endDate
      ),
    ]);
    await this.commands.lockResources(manager, [
      `group:${dto.subjectAssignmentId}`,
      `classroom:${dto.classroomId}`,
      ...(dto.timeSlotId ? [`time-slot:${dto.timeSlotId}`] : []),
      `academic-year:${dto.academicYearId}`,
      ...initialTeacherIds.map(id => `teacher:${id}`),
      ...initialStudentIds.map(id => `student:${id}`),
    ]);
    const groupRows = await manager.query(
      `SELECT sa."organizationVersion", sa."organizationStatus",
                sa."teachingAssignmentId", sa."academicYearId", sa."teacherId"
         FROM subject_assignments sa WHERE sa.id = $1 FOR UPDATE`,
      [dto.subjectAssignmentId]
    );
    const group = groupRows[0];
    if (!group) throw new NotFoundException('Grupo docente no encontrado');
    this.assertGroupCanReceiveActiveSession(group);
    if (
      !(await this.canManageSchedule(actor, dto.subjectAssignmentId, manager))
    ) {
      throw new ForbiddenException(
        'La autorización para modificar el horario ha cambiado'
      );
    }
    const [lockedTeacherIds, lockedStudentIds] = await Promise.all([
      this.loadEffectiveTeacherIds(
        manager,
        dto.subjectAssignmentId,
        dto.startDate,
        dto.endDate
      ),
      this.loadEffectiveStudentIds(
        manager,
        dto.subjectAssignmentId,
        dto.startDate,
        dto.endDate
      ),
    ]);
    if (
      JSON.stringify(initialTeacherIds) !== JSON.stringify(lockedTeacherIds) ||
      JSON.stringify(initialStudentIds) !== JSON.stringify(lockedStudentIds)
    ) {
      throw new ConflictException(
        'La composición del grupo cambió durante la operación'
      );
    }
    if (Number(group.organizationVersion) !== dto.expectedGroupVersion) {
      throw new ConflictException('El grupo fue modificado por otra persona');
    }
    const canonicalClock = await this.schedules.resolveSessionClock(
      dto,
      manager
    );
    await this.assertAuthorizedScheduleResources(
      manager,
      group.teachingAssignmentId,
      {
        timeSlotId: dto.timeSlotId || null,
        classroomId: dto.classroomId,
        ...canonicalClock,
      }
    );
    const impact = await this.schedules.previewSession(dto, manager);
    const finalPreview = this.toPublicImpact(dto, impact);
    if (dto.previewHash !== finalPreview.previewHash) {
      throw new ConflictException({
        message:
          'El impacto del horario ha cambiado. Revise de nuevo la previsualización.',
        code: 'STALE_SESSION_PREVIEW',
        preview: finalPreview,
      });
    }
    if (impact.blockingCount > 0) {
      throw new ConflictException({
        message: 'La sesión produce incompatibilidades que deben resolverse',
        code: 'ACADEMIC_SCHEDULE_CONFLICT',
        conflicts: impact.conflicts,
      });
    }
    const rows = await manager.query(
      `INSERT INTO schedule_sessions
           ("subjectAssignmentId", "classroomId", "timeSlotId", "startTime", "endTime", "dayOfWeek",
            "academicYearId", "startDate", "endDate", "isActive", notes,
            "recurrenceType", "weekParity", "recurrenceAnchorDate", "occurrenceDate",
            timezone, status, version, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,$12,$13,$14,$15,'active',1,now(),now())
         RETURNING *`,
      [
        dto.subjectAssignmentId,
        dto.classroomId,
        dto.timeSlotId || null,
        impact.candidate.startTime,
        impact.candidate.endTime,
        dto.dayOfWeek,
        dto.academicYearId,
        dto.startDate,
        dto.endDate,
        reason,
        dto.recurrenceType,
        dto.weekParity || null,
        dto.recurrenceType === AcademicRecurrenceType.ONE_OFF
          ? null
          : dto.recurrenceAnchorDate || dto.startDate,
        dto.occurrenceDate || null,
        dto.timezone || 'Europe/Madrid',
      ]
    );
    const session = rows[0];
    const versionRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_assignments SET "organizationVersion" = "organizationVersion" + 1,
                "updatedAt" = now() WHERE id = $1 RETURNING "organizationVersion"`,
        [dto.subjectAssignmentId]
      )
    );
    const correlationId =
      correlationIdOverride || this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'schedule_session',
      entityId: session.id,
      action: 'created',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: dto.academicYearId,
      reason,
      newValue: {
        subjectAssignmentId: dto.subjectAssignmentId,
        classroomId: dto.classroomId,
        timeSlotId: dto.timeSlotId || null,
        startTime: impact.candidate.startTime,
        endTime: impact.candidate.endTime,
        dayOfWeek: dto.dayOfWeek,
        recurrenceType: dto.recurrenceType,
        validFrom: dto.startDate,
        validTo: dto.endDate,
      },
      effectiveAt: dto.startDate,
      correlationId,
      subjectAssignmentId: dto.subjectAssignmentId,
    });
    const recipientUserIds = await this.loadGroupRecipientIds(
      manager,
      dto.subjectAssignmentId
    );
    const response = {
      ...session,
      groupVersion: versionRows[0].organizationVersion,
      correlationId,
    };
    await this.commands.enqueue(manager, {
      aggregateType: 'session',
      aggregateId: session.id,
      eventType: 'academic.session.created',
      // A composed class creation can emit several session events under the
      // same correlation id. The session id keeps every event independently
      // deliverable while preserving their shared audit correlation.
      dedupeKey: `${correlationId}:session:${session.id}:created`,
      payload: {
        recipientUserIds,
        update: {
          entityType: 'session',
          entityId: session.id,
          action: 'created',
          version: session.version,
          effectiveAt: dto.startDate,
          correlationId,
        },
      },
    });
    return response;
  }

  async createException(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: CreateScheduleExceptionDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración puede registrar excepciones horarias'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_schedule_exception',
        idempotencyKey,
        { sessionId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const rows = await manager.query(
        `SELECT ss.*,
                COALESCE(ss."startTime", ts."startTime") AS "startTime",
                COALESCE(ss."endTime", ts."endTime") AS "endTime",
                sa."teachingAssignmentId"
         FROM schedule_sessions ss LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
         JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
         WHERE ss.id = $1 FOR UPDATE OF ss`,
        [sessionId]
      );
      const session = rows[0];
      if (!session) throw new NotFoundException('Sesión no encontrada');
      await this.commands.lockResources(manager, [
        `group:${session.subjectAssignmentId}`,
        `session:${sessionId}`,
        `classroom:${dto.replacementClassroomId || session.classroomId}`,
        ...(dto.replacementTimeSlotId || session.timeSlotId
          ? [`time-slot:${dto.replacementTimeSlotId || session.timeSlotId}`]
          : []),
        ...(dto.replacementTeacherId
          ? [`teacher:${dto.replacementTeacherId}`]
          : []),
      ]);
      this.validateException(dto, session);
      await this.assertRescheduleTargetAvailable(manager, session, dto);
      const replacementClock = await this.resolveExceptionClock(
        manager,
        session,
        dto
      );
      await this.assertExceptionResources(
        manager,
        session,
        dto,
        replacementClock
      );
      if (dto.type !== ScheduleExceptionType.CANCELLATION) {
        const effective = await this.buildExceptionPattern(
          manager,
          session,
          dto,
          replacementClock
        );
        const impact = await this.schedules.previewEffectivePattern(
          effective,
          sessionId,
          manager
        );
        if (impact.blockingCount > 0) {
          throw new ConflictException({
            message: 'La excepción genera incompatibilidades',
            code: 'ACADEMIC_SCHEDULE_EXCEPTION_CONFLICT',
            conflicts: impact.conflicts,
          });
        }
      }
      const inserted = await manager.query(
        `INSERT INTO schedule_session_exceptions
           ("scheduleSessionId", "exceptionDate", type, "replacementDate",
            "replacementTimeSlotId", "replacementStartTime", "replacementEndTime",
            "replacementClassroomId", "replacementTeacherId", status, reason,
            "createdByUserId")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11)
         RETURNING *`,
        [
          sessionId,
          dto.exceptionDate,
          dto.type,
          dto.replacementDate || null,
          dto.replacementTimeSlotId || null,
          replacementClock?.startTime || null,
          replacementClock?.endTime || null,
          dto.replacementClassroomId || null,
          dto.replacementTeacherId || null,
          dto.reason,
          actor.id,
        ]
      );
      const exception = inserted[0];
      await manager.query(
        `UPDATE schedule_sessions SET version = version + 1, "updatedAt" = now() WHERE id = $1`,
        [sessionId]
      );
      const groupVersions = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments SET "organizationVersion" = "organizationVersion" + 1,
                "updatedAt" = now() WHERE id = $1 RETURNING "organizationVersion"`,
          [session.subjectAssignmentId]
        )
      );
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'schedule_session_exception',
        entityId: exception.id,
        action: dto.type,
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: session.academicYearId,
        reason: dto.reason,
        newValue: {
          scheduleSessionId: sessionId,
          exceptionDate: dto.exceptionDate,
          replacementDate: dto.replacementDate || null,
          replacementTimeSlotId: dto.replacementTimeSlotId || null,
          replacementStartTime: replacementClock?.startTime || null,
          replacementEndTime: replacementClock?.endTime || null,
          replacementClassroomId: dto.replacementClassroomId || null,
          replacementTeacherId: dto.replacementTeacherId || null,
        },
        effectiveAt: dto.exceptionDate,
        correlationId,
        subjectAssignmentId: session.subjectAssignmentId,
      });
      const response = {
        ...exception,
        groupVersion: groupVersions[0].organizationVersion,
        correlationId,
      };
      await this.commands.enqueue(manager, {
        aggregateType: 'session',
        aggregateId: sessionId,
        eventType: `academic.session.${dto.type}`,
        dedupeKey: `${correlationId}:session:${dto.type}`,
        payload: {
          recipientUserIds: await this.loadGroupRecipientIds(
            manager,
            session.subjectAssignmentId
          ),
          update: {
            entityType: 'session',
            entityId: sessionId,
            action: dto.type,
            effectiveAt: dto.exceptionDate,
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  async createConflictException(
    actor: AuthenticatedAcademicActor,
    dto: CreateConflictExceptionDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración puede autorizar un solapamiento'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_conflict_exception',
        idempotencyKey,
        dto
      );
      if (idempotency.replay) return idempotency.replay;
      if (dto.validTo < dto.validFrom || dto.reason.trim().length < 10) {
        throw new BadRequestException(
          'La excepción necesita vigencia y justificación válidas'
        );
      }
      await this.commands.lockResources(manager, [
        `${dto.resourceType}:${dto.resourceId}`,
        `group:${dto.subjectAssignmentId}`,
        `group:${dto.conflictingSubjectAssignmentId}`,
      ]);
      await this.assertConflictExceptionScope(manager, dto);
      const rows = await manager.query(
        `INSERT INTO academic_conflict_exceptions
           ("academicYearId", "resourceType", "resourceId", "subjectAssignmentId",
            "conflictingSubjectAssignmentId", "validFrom", "validTo", status,
            reason, "approvedByUserId")
         VALUES ($1,$2,$3,$4,$5,$6,$7,'approved',$8,$9)
         RETURNING *`,
        [
          dto.academicYearId,
          dto.resourceType,
          dto.resourceId,
          dto.subjectAssignmentId,
          dto.conflictingSubjectAssignmentId,
          dto.validFrom,
          dto.validTo,
          dto.reason,
          actor.id,
        ]
      );
      const exception = rows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'academic_conflict_exception',
        entityId: exception.id,
        action: 'approved',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: dto.academicYearId,
        reason: dto.reason,
        newValue: {
          resourceType: dto.resourceType,
          resourceId: dto.resourceId,
          subjectAssignmentId: dto.subjectAssignmentId,
          conflictingSubjectAssignmentId: dto.conflictingSubjectAssignmentId,
          validFrom: dto.validFrom,
          validTo: dto.validTo,
        },
        effectiveAt: dto.validFrom,
        correlationId,
        subjectAssignmentId: dto.subjectAssignmentId,
      });
      const response = { ...exception, correlationId };
      await this.commands.enqueue(manager, {
        aggregateType: 'session',
        aggregateId: dto.subjectAssignmentId,
        eventType: 'academic.conflict_exception.approved',
        dedupeKey: `${correlationId}:conflict_exception:approved`,
        payload: {
          recipientUserIds: await this.loadGroupRecipientIds(
            manager,
            dto.subjectAssignmentId
          ),
          update: {
            entityType: 'session',
            entityId: dto.subjectAssignmentId,
            action: 'conflict_exception_approved',
            effectiveAt: dto.validFrom,
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private async canManageSchedule(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<boolean> {
    return this.organization.canManageSchedule(actor, groupId, executor);
  }

  private async assertConflictExceptionScope(
    manager: EntityManager,
    dto: CreateConflictExceptionDto
  ): Promise<void> {
    if (dto.subjectAssignmentId === dto.conflictingSubjectAssignmentId) {
      throw new BadRequestException(
        'La excepción debe relacionar dos grupos diferentes'
      );
    }
    const groupRows = await manager.query(
      `SELECT sa.id, sa."academicYearId", sa."organizationStatus",
              ay."startDate" AS "yearStartDate", ay."endDate" AS "yearEndDate",
              ay."isArchived" AS "yearArchived"
       FROM subject_assignments sa
       JOIN academic_years ay ON ay.id = sa."academicYearId"
       WHERE sa.id = ANY($1::uuid[])
       FOR SHARE OF sa, ay`,
      [[dto.subjectAssignmentId, dto.conflictingSubjectAssignmentId]]
    );
    if (groupRows.length !== 2)
      throw new NotFoundException('Uno de los grupos no existe');
    if (groupRows.some(row => row.academicYearId !== dto.academicYearId)) {
      throw new BadRequestException(
        'Los dos grupos deben pertenecer al curso indicado'
      );
    }
    if (
      groupRows.some(
        row =>
          row.yearArchived ||
          ['archived', 'finalized'].includes(row.organizationStatus)
      )
    ) {
      throw new ConflictException(
        'No se pueden crear excepciones sobre grupos o cursos cerrados'
      );
    }
    const yearStart = academicDateOnly(groupRows[0].yearStartDate);
    const yearEnd = academicDateOnly(groupRows[0].yearEndDate);
    if (dto.validFrom < yearStart || dto.validTo > yearEnd) {
      throw new BadRequestException(
        'La vigencia de la excepción debe quedar dentro del curso académico'
      );
    }

    const resourceQueries: Record<ConflictResourceType, string> = {
      [ConflictResourceType.STUDENT]: `SELECT 1 FROM students st JOIN users u ON u.id = st."userId" WHERE st.id = $1 AND u."isActive" = true`,
      [ConflictResourceType.TEACHER]: `SELECT 1 FROM teachers t JOIN users u ON u.id = t."userId" WHERE t.id = $1 AND u."isActive" = true`,
      [ConflictResourceType.CLASSROOM]: `SELECT 1 FROM classrooms c WHERE c.id = $1 AND c."isActive" = true`,
    };
    const resourceRows = await manager.query(
      resourceQueries[dto.resourceType],
      [dto.resourceId]
    );
    if (!resourceRows[0])
      throw new NotFoundException('El recurso de la excepción no está activo');

    const existingRows = await manager.query(
      `SELECT 1 FROM academic_conflict_exceptions e
       WHERE e."academicYearId" = $1 AND e."resourceType" = $2 AND e."resourceId" = $3
         AND e.status = 'approved' AND e."validFrom" <= $5 AND $4 <= e."validTo"
         AND ((e."subjectAssignmentId" = $6 AND e."conflictingSubjectAssignmentId" = $7)
           OR (e."subjectAssignmentId" = $7 AND e."conflictingSubjectAssignmentId" = $6))
       LIMIT 1`,
      [
        dto.academicYearId,
        dto.resourceType,
        dto.resourceId,
        dto.validFrom,
        dto.validTo,
        dto.subjectAssignmentId,
        dto.conflictingSubjectAssignmentId,
      ]
    );
    if (existingRows[0])
      throw new ConflictException(
        'Ya existe una excepción activa para ese conflicto y periodo'
      );

    const candidates = await this.schedules.loadPatterns(
      dto.academicYearId,
      null,
      [dto.subjectAssignmentId],
      manager
    );
    let actualConflict = false;
    for (const candidate of candidates) {
      const impact = await this.schedules.previewEffectivePattern(
        candidate,
        candidate.sessionId,
        manager
      );
      actualConflict = impact.conflicts.some(
        item =>
          item.type === dto.resourceType &&
          item.resourceId === dto.resourceId &&
          item.conflictingSubjectAssignmentId ===
            dto.conflictingSubjectAssignmentId &&
          item.overlapDate >= dto.validFrom &&
          item.overlapDate <= dto.validTo
      );
      if (actualConflict) break;
    }
    if (!actualConflict) {
      throw new BadRequestException(
        'No existe un solapamiento real entre esos grupos, recurso y periodo'
      );
    }
  }

  async assertAuthorizedScheduleResources(
    executor: AcademicQueryExecutor,
    teachingAssignmentId: string | null,
    resource: {
      timeSlotId: string | null;
      classroomId: string;
      startTime: string;
      endTime: string;
    },
    lockRows = true
  ): Promise<void> {
    if (!teachingAssignmentId) return; // Compatibilidad legacy: solo admin llega hasta aquí.
    const assignmentRows = await executor.query(
      `SELECT id FROM teaching_assignments WHERE id = $1 ${
        lockRows ? 'FOR UPDATE' : ''
      }`,
      [teachingAssignmentId]
    );
    if (!assignmentRows[0]) {
      throw new NotFoundException('La asignación docente ya no existe');
    }
    const slotScopeRows: Array<{
      timeSlotId: string;
      startTime: string;
      endTime: string;
      isActive: boolean;
    }> = await executor.query(
      `SELECT links."timeSlotId", slot."startTime", slot."endTime", slot."isActive"
         FROM teaching_assignment_time_slots links
         JOIN time_slots slot ON slot.id = links."timeSlotId"
        WHERE links."teachingAssignmentId" = $1
        ORDER BY slot."startTime", slot."endTime"
        ${lockRows ? 'FOR SHARE OF links, slot' : ''}`,
      [teachingAssignmentId]
    );
    if (slotScopeRows.length) {
      if (
        resource.timeSlotId &&
        !slotScopeRows.some(row => row.timeSlotId === resource.timeSlotId)
      ) {
        throw new ForbiddenException(
          'La franja de anclaje no está autorizada para esta asignación'
        );
      }
      const activeSlots = slotScopeRows.filter(row => row.isActive);
      if (
        !isAcademicClockIntervalCovered(
          resource.startTime,
          resource.endTime,
          activeSlots
        )
      ) {
        throw new ForbiddenException(
          'El intervalo completo no está cubierto por las franjas autorizadas de la asignación'
        );
      }
    }

    const roomRows: Array<{ classroomId: string }> = await executor.query(
      `SELECT links."classroomId"
         FROM teaching_assignment_classrooms links
         JOIN classrooms room ON room.id = links."classroomId"
        WHERE links."teachingAssignmentId" = $1
        ${lockRows ? 'FOR SHARE OF links, room' : ''}`,
      [teachingAssignmentId]
    );
    if (
      roomRows.length &&
      !roomRows.some(row => row.classroomId === resource.classroomId)
    ) {
      throw new ForbiddenException(
        'El aula no está autorizada para esta asignación'
      );
    }
  }

  private assertGroupCanReceiveActiveSession(group: {
    organizationStatus?: string | null;
  }): void {
    if (
      ['draft', 'finalized', 'archived'].includes(
        group.organizationStatus || 'legacy'
      )
    ) {
      throw new ConflictException(
        'El grupo debe estar activo antes de crear una sesión de horario'
      );
    }
  }

  private validateException(dto: CreateScheduleExceptionDto, session: any) {
    if (
      dto.exceptionDate < academicDateOnly(session.startDate) ||
      dto.exceptionDate > academicDateOnly(session.endDate)
    ) {
      throw new BadRequestException(
        'La excepción debe referirse a una fecha de vigencia de la sesión'
      );
    }
    if (
      [
        ScheduleExceptionType.ONE_OFF,
        ScheduleExceptionType.RESCHEDULE,
      ].includes(dto.type) &&
      !dto.replacementDate
    ) {
      throw new BadRequestException(
        'La excepción necesita una fecha alternativa'
      );
    }
    if (
      dto.type === ScheduleExceptionType.ROOM_OVERRIDE &&
      !dto.replacementClassroomId
    ) {
      throw new BadRequestException('Debe seleccionar el aula alternativa');
    }
    if (
      dto.type === ScheduleExceptionType.TEACHER_SUBSTITUTION &&
      !dto.replacementTeacherId
    ) {
      throw new BadRequestException('Debe seleccionar el profesor sustituto');
    }
    const hasStart = dto.replacementStartTime !== undefined;
    const hasEnd = dto.replacementEndTime !== undefined;
    if (hasStart !== hasEnd) {
      throw new BadRequestException(
        'Debe indicar juntas las horas alternativas de inicio y finalización'
      );
    }
    if (
      dto.type === ScheduleExceptionType.CANCELLATION &&
      (hasStart || dto.replacementTimeSlotId)
    ) {
      throw new BadRequestException(
        'Una cancelación no puede incluir un intervalo alternativo'
      );
    }
  }

  private async resolveExceptionClock(
    manager: EntityManager,
    session: any,
    dto: CreateScheduleExceptionDto
  ): Promise<{ startTime: string; endTime: string } | null> {
    if (dto.type === ScheduleExceptionType.CANCELLATION) return null;
    const hasExplicitClock =
      dto.replacementStartTime !== undefined &&
      dto.replacementEndTime !== undefined;
    if (!hasExplicitClock && !dto.replacementTimeSlotId) return null;

    const slotRows = dto.replacementTimeSlotId
      ? await manager.query(
          `SELECT "startTime", "endTime", "isActive"
             FROM time_slots WHERE id = $1 FOR SHARE`,
          [dto.replacementTimeSlotId]
        )
      : [];
    const slot = slotRows[0];
    if (dto.replacementTimeSlotId && !slot?.isActive) {
      throw new BadRequestException('La franja alternativa no está activa');
    }
    const startTime = normalizeAcademicClockTimeString(
      hasExplicitClock ? dto.replacementStartTime! : slot.startTime
    );
    const endTime = normalizeAcademicClockTimeString(
      hasExplicitClock ? dto.replacementEndTime! : slot.endTime
    );
    if (
      !ACADEMIC_CLOCK_TIME.test(startTime) ||
      !ACADEMIC_CLOCK_TIME.test(endTime)
    ) {
      throw new BadRequestException(
        'Las horas alternativas deben indicar minutos exactos (HH:mm o HH:mm:00)'
      );
    }
    const durationMinutes =
      academicClockMinutes(endTime) - academicClockMinutes(startTime);
    if (durationMinutes <= 0) {
      throw new BadRequestException(
        'La hora alternativa de finalización debe ser posterior a la de inicio'
      );
    }
    if (durationMinutes < 15 || durationMinutes > 12 * 60) {
      throw new BadRequestException(
        'La sesión alternativa debe durar entre 15 minutos y 12 horas'
      );
    }
    if (
      slot &&
      (academicClockMinutes(startTime) < academicClockMinutes(slot.startTime) ||
        academicClockMinutes(startTime) >= academicClockMinutes(slot.endTime))
    ) {
      throw new BadRequestException(
        'La franja alternativa debe contener la hora de inicio alternativa'
      );
    }
    return { startTime, endTime };
  }

  private async assertRescheduleTargetAvailable(
    manager: EntityManager,
    session: any,
    dto: CreateScheduleExceptionDto
  ): Promise<void> {
    if (dto.type !== ScheduleExceptionType.RESCHEDULE || !dto.replacementDate)
      return;

    // La fila de la sesión ya está bloqueada por createException. Por tanto,
    // dos reprogramaciones concurrentes de la misma serie no pueden superar
    // esta comprobación con una fotografía distinta de sus excepciones.
    const patterns = await this.schedules.loadPatterns(
      session.academicYearId,
      null,
      [session.subjectAssignmentId],
      manager
    );
    const pattern = patterns.find(item => item.sessionId === session.id);
    if (!pattern) {
      throw new ConflictException('La sesión ya no admite reprogramaciones');
    }
    if (
      this.schedules.countEffectiveOccurrences(
        pattern,
        dto.replacementDate,
        dto.replacementDate
      ) > 0
    ) {
      // Solo informa sobre la propia sesión solicitada; no devuelve recursos,
      // alumnado, profesorado ni datos de otros grupos.
      throw new ConflictException(
        'La fecha alternativa ya contiene una ocurrencia efectiva de esta sesión'
      );
    }
  }

  private async assertExceptionResources(
    manager: EntityManager,
    session: any,
    dto: CreateScheduleExceptionDto,
    replacementClock: { startTime: string; endTime: string } | null
  ): Promise<void> {
    if (dto.type === ScheduleExceptionType.CANCELLATION) return;
    const changesClock = Boolean(
      dto.replacementTimeSlotId || dto.replacementStartTime
    );
    const timeSlotId = changesClock
      ? dto.replacementTimeSlotId || null
      : session.timeSlotId || null;
    const classroomId = dto.replacementClassroomId || session.classroomId;
    const [slotRows, roomRows] = await Promise.all([
      dto.replacementTimeSlotId
        ? manager.query(
            `SELECT 1 FROM time_slots WHERE id = $1 AND "isActive" = true`,
            [timeSlotId]
          )
        : Promise.resolve([{ present: true }]),
      dto.replacementClassroomId
        ? manager.query(
            `SELECT 1 FROM classrooms WHERE id = $1 AND "isActive" = true`,
            [classroomId]
          )
        : Promise.resolve([{ present: true }]),
    ]);
    if (!slotRows[0])
      throw new BadRequestException('La franja alternativa no está activa');
    if (!roomRows[0])
      throw new BadRequestException('El aula alternativa no está activa');
    await this.assertAuthorizedScheduleResources(
      manager,
      session.teachingAssignmentId,
      {
        timeSlotId,
        classroomId,
        startTime: replacementClock?.startTime || session.startTime,
        endTime: replacementClock?.endTime || session.endTime,
      }
    );

    if (dto.type === ScheduleExceptionType.TEACHER_SUBSTITUTION) {
      const effectiveDate = dto.replacementDate || dto.exceptionDate;
      const teacherRows = await manager.query(
        `SELECT 1
         FROM subject_group_teachers sgt
         JOIN teachers t ON t.id = sgt."teacherId"
         JOIN users u ON u.id = t."userId"
         WHERE sgt."subjectAssignmentId" = $1 AND sgt."teacherId" = $2
           AND sgt.role IN ('primary','co_teacher','substitute','support')
           AND sgt.status = 'active' AND u."isActive" = true
           AND sgt."effectiveFrom" <= $3::date
           AND (sgt."effectiveTo" IS NULL OR $3::date < sgt."effectiveTo")
         LIMIT 1
         FOR SHARE OF sgt, t, u`,
        [session.subjectAssignmentId, dto.replacementTeacherId, effectiveDate]
      );
      if (!teacherRows[0]) {
        throw new BadRequestException(
          'El profesor sustituto debe estar activo y asignado al grupo en la fecha de la excepción'
        );
      }
    }
  }

  private assertSchoolTimezone(timezone?: string): void {
    if (timezone && timezone !== 'Europe/Madrid') {
      throw new BadRequestException(
        'La zona horaria debe coincidir con la del centro: Europe/Madrid'
      );
    }
  }

  private async buildExceptionPattern(
    manager: EntityManager,
    session: any,
    dto: CreateScheduleExceptionDto,
    replacementClock: { startTime: string; endTime: string } | null
  ): Promise<EffectiveSchedulePattern> {
    const startTime = replacementClock?.startTime || session.startTime;
    const endTime = replacementClock?.endTime || session.endTime;
    const originalPatterns = await this.schedules.loadPatterns(
      session.academicYearId,
      null,
      [session.subjectAssignmentId],
      manager
    );
    const original = originalPatterns.find(
      item => item.sessionId === session.id
    );
    if (!original)
      throw new NotFoundException('No se pudo reconstruir la sesión original');
    const date = dto.replacementDate || dto.exceptionDate;
    return {
      ...original,
      sessionId: `exception:${session.id}:${date}`,
      startDate: date,
      endDate: date,
      occurrenceDate: date,
      recurrenceType: AcademicRecurrenceType.ONE_OFF,
      recurrenceAnchorDate: null,
      dayOfWeek: new Date(`${date}T00:00:00Z`).getUTCDay(),
      startTime,
      endTime,
      classroomId: dto.replacementClassroomId || session.classroomId,
      teacherIds: dto.replacementTeacherId
        ? [dto.replacementTeacherId]
        : original.teacherIds,
      teacherWindows: dto.replacementTeacherId
        ? undefined
        : original.teacherWindows,
      cancelledDates: [],
      occurrenceOverrides: [
        ScheduleExceptionType.ONE_OFF,
        ScheduleExceptionType.RESCHEDULE,
      ].includes(dto.type)
        ? [{ date, allowOnNonTeachingDay: true }]
        : [],
    };
  }

  private async loadEffectiveTeacherIds(
    executor: AcademicQueryExecutor,
    groupId: string,
    startDate: string,
    endDate: string
  ): Promise<string[]> {
    const rows = await executor.query(
      `SELECT DISTINCT "teacherId" FROM (
         SELECT sa."teacherId", COALESCE(sa."validFrom", ay."startDate") AS "effectiveFrom",
                COALESCE(sa."validTo", ay."endDate") AS "effectiveTo"
         FROM subject_assignments sa JOIN academic_years ay ON ay.id = sa."academicYearId"
         WHERE sa.id = $1
         UNION ALL
         SELECT sgt."teacherId", sgt."effectiveFrom", COALESCE(sgt."effectiveTo", $3::date)
         FROM subject_group_teachers sgt
         WHERE sgt."subjectAssignmentId" = $1 AND sgt.status = 'active'
       ) scoped
       WHERE scoped."effectiveFrom" <= $3 AND $2 <= scoped."effectiveTo"
       ORDER BY "teacherId"`,
      [groupId, startDate, endDate]
    );
    return rows.map(row => row.teacherId);
  }

  private async loadEffectiveStudentIds(
    executor: AcademicQueryExecutor,
    groupId: string,
    startDate: string,
    endDate: string
  ): Promise<string[]> {
    const rows = await executor.query(
      `SELECT DISTINCT "studentId" FROM subject_group_memberships
       WHERE "subjectAssignmentId" = $1 AND status IN ('active','ended')
         AND "effectiveFrom" <= $3 AND ("effectiveTo" IS NULL OR $2 < "effectiveTo")
       ORDER BY "studentId"`,
      [groupId, startDate, endDate]
    );
    return rows.map(row => row.studentId);
  }

  private async loadGroupRecipientIds(
    manager: EntityManager,
    groupId: string
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT id FROM (
         SELECT t."userId" AS id FROM subject_assignments sa JOIN teachers t ON t.id = sa."teacherId"
         WHERE sa.id = $1
         UNION
         SELECT t."userId" FROM subject_group_teachers sgt
           JOIN teachers t ON t.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = $1 AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= current_date
           AND (sgt."effectiveTo" IS NULL OR current_date < sgt."effectiveTo")
         UNION
         SELECT st."userId" FROM subject_group_memberships m JOIN students st ON st.id = m."studentId"
         WHERE m."subjectAssignmentId" = $1 AND m.status = 'active'
         UNION
         SELECT f."primaryContactId" FROM subject_group_memberships m
           JOIN family_students fs ON fs."studentId" = m."studentId"
           JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = $1 AND m.status = 'active'
         UNION
         SELECT f."secondaryContactId" FROM subject_group_memberships m
           JOIN family_students fs ON fs."studentId" = m."studentId"
           JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = $1 AND m.status = 'active'
           AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [groupId]
    );
    return rows.map(row => row.id);
  }
}
