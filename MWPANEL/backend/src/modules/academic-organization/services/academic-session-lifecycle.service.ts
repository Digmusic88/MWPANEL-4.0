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
  ArchiveAcademicSessionDto,
  ArchiveSessionImpactDto,
  UpdateAcademicSessionDto,
} from '../dto/academic-lifecycle.dto';
import {
  AcademicRecurrenceType,
  AuthenticatedAcademicActor,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
} from './academic-command-support.service';
import { AcademicOrganizationService } from './academic-organization.service';
import {
  AcademicQueryExecutor,
  AcademicScheduleQueryService,
} from './academic-schedule-query.service';
import { AcademicSessionCommandService } from './academic-session-command.service';

@Injectable()
export class AcademicSessionLifecycleService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService,
    private readonly organization: AcademicOrganizationService,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly sessionCommands: AcademicSessionCommandService
  ) {}

  async update(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: UpdateAcademicSessionDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La edición del horario corresponde a Administración'
      );
    }
    const reason = this.assertVersioned(dto);
    this.assertSchoolTimezone(dto.timezone);
    const initial = await this.loadSession(
      this.dataSource.manager,
      sessionId,
      false
    );
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'update_academic_session',
        idempotencyKey,
        { sessionId, ...dto, excludeSessionId: sessionId }
      );
      if (idempotency.replay) return idempotency.replay;
      const resourceIds = await this.loadMutationResourceIds(
        manager,
        [initial.subjectAssignmentId, dto.subjectAssignmentId],
        dto.startDate,
        dto.endDate
      );
      await this.commands.lockResources(manager, [
        `session:${sessionId}`,
        `group:${initial.subjectAssignmentId}`,
        `group:${dto.subjectAssignmentId}`,
        `classroom:${initial.classroomId}`,
        `classroom:${dto.classroomId}`,
        ...(initial.timeSlotId ? [`time-slot:${initial.timeSlotId}`] : []),
        ...(dto.timeSlotId ? [`time-slot:${dto.timeSlotId}`] : []),
        `academic-year:${dto.academicYearId}`,
        ...resourceIds.teacherIds.map(id => `teacher:${id}`),
        ...resourceIds.studentIds.map(id => `student:${id}`),
      ]);
      const current = await this.loadSession(manager, sessionId, true);
      this.assertExpectedVersion(dto.expectedVersion, current.version);
      this.assertEditableStatus(current.status);
      if (current.academicYearId !== dto.academicYearId) {
        throw new BadRequestException(
          'Una sesión no puede moverse a otro curso académico'
        );
      }
      if (
        !(await this.organization.canManageSchedule(
          actor,
          current.subjectAssignmentId,
          manager
        ))
      ) {
        throw new ForbiddenException(
          'No tiene permiso para editar la sesión de origen'
        );
      }
      if (
        dto.subjectAssignmentId !== current.subjectAssignmentId &&
        !(await this.organization.canManageSchedule(
          actor,
          dto.subjectAssignmentId,
          manager
        ))
      ) {
        throw new ForbiddenException(
          'No tiene permiso para mover la sesión al grupo destino'
        );
      }
      const groupRows = await manager.query(
        `SELECT id, "teachingAssignmentId", "organizationStatus", "organizationVersion"
         FROM subject_assignments
         WHERE id = ANY($1::uuid[])
         FOR UPDATE`,
        [[current.subjectAssignmentId, dto.subjectAssignmentId]]
      );
      const targetGroup = groupRows.find(
        row => row.id === dto.subjectAssignmentId
      );
      if (!targetGroup)
        throw new NotFoundException('Grupo destino no encontrado');
      if (['archived', 'finalized'].includes(targetGroup.organizationStatus)) {
        throw new ConflictException('El grupo destino es de solo lectura');
      }
      const canonicalClock = await this.schedules.resolveSessionClock(
        dto,
        manager
      );
      await this.sessionCommands.assertAuthorizedScheduleResources(
        manager,
        targetGroup.teachingAssignmentId,
        {
          timeSlotId: dto.timeSlotId || null,
          classroomId: dto.classroomId,
          ...canonicalClock,
        }
      );

      const preview = await this.sessionCommands.previewUpdate(
        actor,
        sessionId,
        dto,
        manager
      );
      if (dto.previewHash !== preview.previewHash) {
        throw new ConflictException({
          message:
            'El impacto del horario ha cambiado. Revise de nuevo la previsualización.',
          code: 'STALE_SESSION_PREVIEW',
          preview,
        });
      }
      if (preview.blockingCount > 0) {
        throw new ConflictException({
          message: 'La sesión produce incompatibilidades que deben resolverse',
          code: 'ACADEMIC_SCHEDULE_CONFLICT',
          conflicts: preview.conflicts,
        });
      }
      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE schedule_sessions
         SET "subjectAssignmentId" = $2, "classroomId" = $3, "timeSlotId" = $4,
             "startTime" = $5, "endTime" = $6,
             "dayOfWeek" = $7, "academicYearId" = $8, "startDate" = $9,
             "endDate" = $10, notes = $11, "recurrenceType" = $12,
             "weekParity" = $13, "recurrenceAnchorDate" = $14,
             "occurrenceDate" = $15, timezone = $16,
             version = version + 1, "updatedAt" = now()
         WHERE id = $1 AND version = $17 AND status IN ('draft','active')
         RETURNING *`,
          [
            sessionId,
            dto.subjectAssignmentId,
            dto.classroomId,
            dto.timeSlotId || null,
            canonicalClock.startTime,
            canonicalClock.endTime,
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
            dto.expectedVersion,
          ]
        )
      );
      if (!updatedRows[0]) this.throwVersionConflict(current.version);
      const groupIds = [
        ...new Set([current.subjectAssignmentId, dto.subjectAssignmentId]),
      ];
      const groupVersionRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
         WHERE id = ANY($1::uuid[])
         RETURNING id, "organizationVersion"`,
          [groupIds]
        )
      );
      const updated = updatedRows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'schedule_session',
        entityId: sessionId,
        action:
          current.subjectAssignmentId === dto.subjectAssignmentId
            ? 'updated'
            : 'moved',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: dto.academicYearId,
        reason,
        previousValue: this.sessionAuditValue(current),
        newValue: this.sessionAuditValue(updated),
        effectiveAt: dto.startDate,
        correlationId,
        subjectAssignmentId: dto.subjectAssignmentId,
        metadata:
          current.subjectAssignmentId === dto.subjectAssignmentId
            ? null
            : { sourceSubjectAssignmentId: current.subjectAssignmentId },
      });
      const response = {
        ...updated,
        groupVersions: Object.fromEntries(
          groupVersionRows.map(row => [row.id, Number(row.organizationVersion)])
        ),
        correlationId,
      };
      await this.commands.enqueue(manager, {
        aggregateType: 'session',
        aggregateId: sessionId,
        eventType:
          current.subjectAssignmentId === dto.subjectAssignmentId
            ? 'academic.session.updated'
            : 'academic.session.moved',
        dedupeKey: `${correlationId}:session:${
          current.subjectAssignmentId === dto.subjectAssignmentId
            ? 'updated'
            : 'moved'
        }`,
        payload: {
          recipientUserIds: await this.loadGroupRecipientIds(manager, groupIds),
          update: {
            entityType: 'session',
            entityId: sessionId,
            action:
              current.subjectAssignmentId === dto.subjectAssignmentId
                ? 'updated'
                : 'moved',
            version: updated.version,
            effectiveAt: dto.startDate,
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  async previewArchive(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: ArchiveSessionImpactDto,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La retirada de sesiones del horario corresponde a Administración'
      );
    }
    if (!dto.effectiveDate)
      throw new BadRequestException('Debe indicar la fecha efectiva');
    const session = await this.loadSession(executor, sessionId, false);
    this.assertEditableStatus(session.status);
    if (
      !(await this.organization.canManageSchedule(
        actor,
        session.subjectAssignmentId,
        executor
      ))
    ) {
      throw new ForbiddenException(
        'No tiene permiso para archivar esta sesión'
      );
    }
    this.assertArchiveDate(actor, session, dto.effectiveDate);
    const affected = await this.loadArchiveAffected(
      executor,
      session,
      dto.effectiveDate
    );
    const normalized = {
      sessionId,
      expectedVersion: Number(session.version),
      status: session.status,
      groupVersion: Number(session.organizationVersion),
      effectiveDate: dto.effectiveDate,
      affected: {
        groupIds: affected.groupIds,
        classroomIds: affected.classroomIds,
        studentIds: affected.studentIds,
        teacherIds: affected.teacherIds,
        occurrences: affected.occurrences,
      },
    };
    return {
      sessionId,
      expectedVersion: Number(session.version),
      effectiveDate: dto.effectiveDate,
      affected: {
        groups: affected.groupIds.length,
        classrooms: affected.classroomIds.length,
        students: affected.studentIds.length,
        teachers: affected.teacherIds.length,
        occurrences: affected.occurrences,
        families: affected.familyCount,
        recipientUsers: affected.recipientUserIds.length,
        groupIds: affected.groupIds,
        classroomIds: affected.classroomIds,
      },
      warnings: [
        ...(affected.occurrences > 0
          ? [
              {
                code: 'SESSION_OCCURRENCES_WILL_BE_ARCHIVED',
                count: affected.occurrences,
                message: 'Se archivarán ocurrencias lectivas de esta serie.',
              },
            ]
          : []),
        ...(dto.effectiveDate < todayAtSchool()
          ? [
              {
                code: 'RETROACTIVE_SESSION_ARCHIVE',
                message:
                  'El archivo tendrá efecto retroactivo y conservará la trazabilidad histórica.',
              },
            ]
          : []),
      ],
      previewHash: hashAcademicPayload(normalized),
    };
  }

  async archive(
    actor: AuthenticatedAcademicActor,
    sessionId: string,
    dto: ArchiveAcademicSessionDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La retirada de sesiones del horario corresponde a Administración'
      );
    }
    const reason = this.assertVersioned(dto);
    const initial = await this.loadSession(
      this.dataSource.manager,
      sessionId,
      false
    );
    this.assertArchiveDate(actor, initial, dto.effectiveDate);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'archive_academic_session',
        idempotencyKey,
        { sessionId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const resources = await this.loadMutationResourceIds(
        manager,
        [initial.subjectAssignmentId],
        academicDateOnly(initial.startDate),
        academicDateOnly(initial.endDate)
      );
      await this.commands.lockResources(manager, [
        `session:${sessionId}`,
        `group:${initial.subjectAssignmentId}`,
        `classroom:${initial.classroomId}`,
        ...(initial.timeSlotId ? [`time-slot:${initial.timeSlotId}`] : []),
        ...resources.teacherIds.map(id => `teacher:${id}`),
        ...resources.studentIds.map(id => `student:${id}`),
      ]);
      const current = await this.loadSession(manager, sessionId, true);
      this.assertExpectedVersion(dto.expectedVersion, current.version);
      this.assertEditableStatus(current.status);
      if (
        !(await this.organization.canManageSchedule(
          actor,
          current.subjectAssignmentId,
          manager
        ))
      ) {
        throw new ForbiddenException(
          'La autorización para archivar la sesión ha cambiado'
        );
      }
      const preview = await this.previewArchive(actor, sessionId, dto, manager);
      if (dto.previewHash !== preview.previewHash) {
        throw new ConflictException({
          message: 'El impacto del archivo ha cambiado. Revise de nuevo.',
          code: 'STALE_SESSION_ARCHIVE_PREVIEW',
          preview,
        });
      }
      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE schedule_sessions
         SET status = 'archived', "isActive" = false, version = version + 1,
             notes = concat(COALESCE(notes, ''), E'\nArchivo: ', $2), "updatedAt" = now()
         WHERE id = $1 AND version = $3 AND status IN ('draft','active')
         RETURNING *`,
          [sessionId, reason, dto.expectedVersion]
        )
      );
      if (!updatedRows[0]) this.throwVersionConflict(current.version);
      const groupRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
         WHERE id = $1 RETURNING "organizationVersion"`,
          [current.subjectAssignmentId]
        )
      );
      const updated = updatedRows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'schedule_session',
        entityId: sessionId,
        action: 'archived',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: this.sessionAuditValue(current),
        newValue: this.sessionAuditValue(updated),
        effectiveAt: dto.effectiveDate,
        correlationId,
        subjectAssignmentId: current.subjectAssignmentId,
      });
      const response = {
        ...updated,
        groupVersion: groupRows[0].organizationVersion,
        correlationId,
      };
      await this.commands.enqueue(manager, {
        aggregateType: 'session',
        aggregateId: sessionId,
        eventType: 'academic.session.archived',
        dedupeKey: `${correlationId}:session:archived`,
        payload: {
          recipientUserIds: await this.loadGroupRecipientIds(manager, [
            current.subjectAssignmentId,
          ]),
          update: {
            entityType: 'session',
            entityId: sessionId,
            action: 'archived',
            version: updated.version,
            effectiveAt: dto.effectiveDate,
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private async loadSession(
    executor: AcademicQueryExecutor,
    sessionId: string,
    lock: boolean
  ) {
    const rows = await executor.query(
      `SELECT ss.*, sa."organizationVersion", sa."organizationStatus"
       FROM schedule_sessions ss
       JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
       WHERE ss.id = $1 ${lock ? 'FOR UPDATE OF ss' : ''}`,
      [sessionId]
    );
    if (!rows[0]) throw new NotFoundException('Sesión no encontrada');
    return rows[0];
  }

  private async loadMutationResourceIds(
    executor: AcademicQueryExecutor,
    groupIds: string[],
    startDate: string,
    endDate: string
  ): Promise<{ teacherIds: string[]; studentIds: string[] }> {
    const groups = [...new Set(groupIds)];
    const [teacherRows, studentRows] = await Promise.all([
      executor.query(
        `SELECT DISTINCT "teacherId" FROM (
           SELECT sa."teacherId", COALESCE(sa."validFrom", ay."startDate") AS "effectiveFrom",
                  COALESCE(sa."validTo" + 1, ay."endDate" + 1) AS "effectiveTo"
           FROM subject_assignments sa JOIN academic_years ay ON ay.id = sa."academicYearId"
           WHERE sa.id = ANY($1::uuid[])
           UNION ALL
           SELECT sgt."teacherId", sgt."effectiveFrom", sgt."effectiveTo"
           FROM subject_group_teachers sgt
           WHERE sgt."subjectAssignmentId" = ANY($1::uuid[]) AND sgt.status = 'active'
         ) scoped
         WHERE scoped."effectiveFrom" <= $3 AND
               (scoped."effectiveTo" IS NULL OR $2 < scoped."effectiveTo")
         ORDER BY "teacherId"`,
        [groups, startDate, endDate]
      ),
      executor.query(
        `SELECT DISTINCT "studentId" FROM subject_group_memberships
         WHERE "subjectAssignmentId" = ANY($1::uuid[]) AND status IN ('active','ended')
           AND "effectiveFrom" <= $3 AND ("effectiveTo" IS NULL OR $2 < "effectiveTo")
         ORDER BY "studentId"`,
        [groups, startDate, endDate]
      ),
    ]);
    return {
      teacherIds: teacherRows.map(row => row.teacherId),
      studentIds: studentRows.map(row => row.studentId),
    };
  }

  private async loadArchiveAffected(
    executor: AcademicQueryExecutor,
    session: any,
    date: string
  ) {
    const resources = await this.loadMutationResourceIds(
      executor,
      [session.subjectAssignmentId],
      date,
      date
    );
    const familyRows = resources.studentIds.length
      ? await executor.query(
          `SELECT count(DISTINCT "familyId")::int AS count
           FROM family_students WHERE "studentId" = ANY($1::uuid[])`,
          [resources.studentIds]
        )
      : [{ count: 0 }];
    const recipientUserIds = await this.loadGroupRecipientIds(executor, [
      session.subjectAssignmentId,
    ]);
    const patterns = await this.schedules.loadPatterns(
      session.academicYearId,
      null,
      [session.subjectAssignmentId],
      executor
    );
    const pattern = patterns.find(item => item.sessionId === session.id);
    const occurrences = pattern
      ? this.schedules.countEffectiveOccurrences(
          pattern,
          date,
          academicDateOnly(session.endDate)
        )
      : 0;
    return {
      groupIds: [session.subjectAssignmentId],
      classroomIds: [session.classroomId],
      teacherIds: resources.teacherIds,
      studentIds: resources.studentIds,
      familyCount: familyRows[0]?.count || 0,
      recipientUserIds,
      occurrences,
    };
  }

  private async loadGroupRecipientIds(
    executor: AcademicQueryExecutor,
    groupIds: string[]
  ): Promise<string[]> {
    const rows = await executor.query(
      `SELECT id FROM (
         SELECT t."userId" AS id FROM subject_assignments sa
           JOIN teachers t ON t.id = sa."teacherId"
         WHERE sa.id = ANY($1::uuid[])
         UNION
         SELECT t."userId" FROM subject_group_teachers sgt
           JOIN teachers t ON t.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = ANY($1::uuid[]) AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= CURRENT_DATE
           AND (sgt."effectiveTo" IS NULL OR CURRENT_DATE < sgt."effectiveTo")
         UNION
         SELECT st."userId" FROM subject_group_memberships m
           JOIN students st ON st.id = m."studentId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
         UNION
         SELECT f."primaryContactId" FROM subject_group_memberships m
           JOIN family_students fs ON fs."studentId" = m."studentId"
           JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
         UNION
         SELECT f."secondaryContactId" FROM subject_group_memberships m
           JOIN family_students fs ON fs."studentId" = m."studentId"
           JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
           AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [groupIds]
    );
    return [...new Set<string>(rows.map(row => String(row.id)))];
  }

  private assertArchiveDate(
    actor: AuthenticatedAcademicActor,
    session: any,
    date: string
  ) {
    if (!date) throw new BadRequestException('Debe indicar la fecha efectiva');
    const start = academicDateOnly(session.startDate);
    const end = academicDateOnly(session.endDate);
    if (date < start || date > end) {
      throw new BadRequestException(
        'La fecha de archivo debe quedar dentro de la sesión'
      );
    }
    const today = todayAtSchool();
    if (date > today) {
      throw new BadRequestException(
        'No se puede programar un archivo futuro sin un planificador de estados'
      );
    }
    if (actor.role === UserRole.TEACHER && date < today) {
      throw new ForbiddenException(
        'Solo administración puede archivar con efecto retroactivo'
      );
    }
  }

  private assertVersioned(dto: { expectedVersion: number; reason: string }) {
    if (!Number.isInteger(dto.expectedVersion) || dto.expectedVersion < 1) {
      throw new BadRequestException('Debe indicar una versión esperada válida');
    }
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 10 || reason.length > 1000) {
      throw new BadRequestException(
        'La operación necesita un motivo de 10 a 1000 caracteres'
      );
    }
    return reason;
  }

  private assertExpectedVersion(expected: number, current: number) {
    if (Number(expected) !== Number(current))
      this.throwVersionConflict(current);
  }

  private throwVersionConflict(currentVersion: number): never {
    throw new ConflictException({
      message: 'La sesión fue modificada por otra persona',
      code: 'VERSION_CONFLICT',
      currentVersion: Number(currentVersion),
    });
  }

  private assertEditableStatus(status: string) {
    if (!['draft', 'active'].includes(status)) {
      throw new ConflictException(
        'La sesión cancelada, completada o archivada es de solo lectura'
      );
    }
  }

  private assertSchoolTimezone(timezone?: string) {
    if (timezone && timezone !== 'Europe/Madrid') {
      throw new BadRequestException(
        'La zona horaria debe coincidir con la del centro: Europe/Madrid'
      );
    }
  }

  private sessionAuditValue(session: any) {
    return {
      subjectAssignmentId: session.subjectAssignmentId,
      classroomId: session.classroomId,
      timeSlotId: session.timeSlotId,
      startTime: session.startTime,
      endTime: session.endTime,
      dayOfWeek: Number(session.dayOfWeek),
      startDate: academicDateOnly(session.startDate),
      endDate: academicDateOnly(session.endDate),
      recurrenceType: session.recurrenceType,
      weekParity: session.weekParity || null,
      recurrenceAnchorDate: session.recurrenceAnchorDate
        ? academicDateOnly(session.recurrenceAnchorDate)
        : null,
      occurrenceDate: session.occurrenceDate
        ? academicDateOnly(session.occurrenceDate)
        : null,
      timezone: session.timezone,
      status: session.status,
      version: Number(session.version),
    };
  }
}
