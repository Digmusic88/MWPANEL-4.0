import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { academicDateOnly, todayAtSchool } from '../academic-date.util';
import { academicMutationRows } from '../academic-query-result.util';
import {
  ConfirmMembershipTransferDto,
  DecideTransferRequestDto,
  MembershipDecision,
  MembershipPreviewDto,
} from '../dto/academic-organization.dto';
import {
  AuthenticatedAcademicActor,
  TransferRequestStatus,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  IdempotencyState,
} from './academic-command-support.service';
import { AcademicOrganizationService } from './academic-organization.service';
import {
  AcademicQueryExecutor,
  AcademicScheduleQueryService,
} from './academic-schedule-query.service';

export interface TransferPreviewResult {
  previewHash: string;
  targetGroup: Record<string, unknown>;
  student: { id: string; displayName: string };
  alreadyMember: boolean;
  conflicts: any[];
  sourceGroupIds: string[];
  sourceGroups: TransferSourceGroup[];
  requiresApproval: boolean;
  directTransferAllowed: boolean;
  targetHistoryOverlaps: Array<{
    id: string;
    version: number;
    effectiveFrom: string;
    effectiveTo: string;
  }>;
  affected: {
    groups: number;
    teachers: number;
    students: number;
    families: number;
  };
}

export type TransferSourceCause = 'same_subject' | 'schedule_conflict' | 'both';

export interface TransferSourceGroup {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  courseName: string | null;
  groupVersion: number;
  teacherId: string;
  teacherUserId: string | null;
  teacherName: string;
  cause: TransferSourceCause;
  memberships: Array<{
    id: string;
    version: number;
    effectiveFrom: string;
    effectiveTo: string | null;
    status: string;
  }>;
}

@Injectable()
export class AcademicTransferService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly organization: AcademicOrganizationService,
    private readonly commands: AcademicCommandSupportService
  ) {}

  async preview(
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: MembershipPreviewDto,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<TransferPreviewResult> {
    if (
      actor.role === UserRole.TEACHER &&
      dto.effectiveFrom < todayAtSchool()
    ) {
      throw new ForbiddenException(
        'Solo administración puede realizar cambios retroactivos'
      );
    }
    if (
      !(await this.organization.canManageGroup(
        actor,
        targetGroupId,
        executor,
        dto.effectiveFrom
      ))
    ) {
      throw new ForbiddenException(
        'No tiene permiso para gestionar este grupo'
      );
    }
    const group = await this.schedules.getGroup(targetGroupId, executor);
    if (group.yearArchived) {
      throw new ConflictException('El curso académico está archivado');
    }
    if (['archived', 'finalized'].includes(group.organizationStatus)) {
      throw new ConflictException('El grupo está finalizado o archivado');
    }
    this.assertEffectiveDateWithinGroup(group, dto.effectiveFrom);
    const student = await this.assertActiveStudent(dto.studentId, executor);
    const targetRows = await executor.query(
      `SELECT id, version, status, "effectiveFrom", "effectiveTo"
       FROM subject_group_memberships
       WHERE "studentId" = $1 AND "subjectAssignmentId" = $2
         AND status IN ('active','ended')
         AND ("effectiveTo" IS NULL OR $3::date < "effectiveTo")
       ORDER BY "effectiveFrom", id`,
      [dto.studentId, targetGroupId, dto.effectiveFrom]
    );
    const activeRows = targetRows.filter(
      row => row.status === 'active' && !row.effectiveTo
    );
    const targetHistoryOverlaps = targetRows
      .filter(row => row.status === 'ended')
      .map(row => ({
        id: String(row.id),
        version: Number(row.version),
        effectiveFrom: academicDateOnly(row.effectiveFrom),
        effectiveTo: academicDateOnly(row.effectiveTo),
      }));
    const schedulePreview = await this.schedules.previewStudentMembership(
      dto.studentId,
      targetGroupId,
      dto.effectiveFrom,
      executor
    );
    const scheduleConflictSourceIds = [
      ...new Set(
        schedulePreview.conflicts
          .filter(item => item.blocking)
          .map(item => item.conflictingSubjectAssignmentId)
      ),
    ].sort();
    const sourceDetails = await this.loadTransferSources(
      dto.studentId,
      group,
      dto.effectiveFrom,
      scheduleConflictSourceIds,
      executor
    );
    const sourceGroupIds = sourceDetails.map(item => item.id).sort();
    const detailsById = new Map(sourceDetails.map(item => [item.id, item]));
    const conflicts = schedulePreview.conflicts
      .map(item => ({
        ...item,
        sourceGroup:
          detailsById.get(item.conflictingSubjectAssignmentId) || null,
      }))
      .sort((a, b) =>
        `${a.overlapDate}:${a.existingSessionId}:${a.resourceId}`.localeCompare(
          `${b.overlapDate}:${b.existingSessionId}:${b.resourceId}`
        )
      );
    const directTransferAllowed = await this.canDirectlyTransfer(
      actor,
      sourceDetails
    );
    const familyRows = await executor.query(
      `SELECT count(DISTINCT fs."familyId")::int AS count FROM family_students fs WHERE fs."studentId" = $1`,
      [dto.studentId]
    );
    const normalized = {
      targetGroupId,
      targetVersion: Number(group.organizationVersion || 1),
      studentId: dto.studentId,
      effectiveFrom: dto.effectiveFrom,
      alreadyMember: Boolean(activeRows[0]),
      targetHistoryOverlaps,
      conflicts: conflicts.map(item => ({
        type: item.type,
        resourceId: item.resourceId,
        existingSessionId: item.existingSessionId,
        conflictingSubjectAssignmentId: item.conflictingSubjectAssignmentId,
        overlapDate: item.overlapDate,
        startTime: item.startTime,
        endTime: item.endTime,
        conflictingStartTime: item.conflictingStartTime,
        conflictingEndTime: item.conflictingEndTime,
        authorized: item.authorized,
        exceptionId: item.exceptionId || null,
      })),
      sourceGroups: sourceDetails.map(source => ({
        id: source.id,
        subjectId: source.subjectId,
        groupVersion: source.groupVersion,
        teacherUserId: source.teacherUserId,
        cause: source.cause,
        memberships: source.memberships,
      })),
    };
    return {
      previewHash: hashAcademicPayload(normalized),
      targetGroup: {
        id: group.id,
        name: group.name || group.subjectName,
        subjectId: group.subjectId,
        subjectName: group.subjectName,
        courseName: group.courseName || null,
        version: Number(group.organizationVersion || 1),
        academicYearId: group.academicYearId,
      },
      student,
      alreadyMember: Boolean(activeRows[0]),
      conflicts,
      sourceGroupIds,
      sourceGroups: sourceDetails,
      requiresApproval: sourceGroupIds.length > 0 && !directTransferAllowed,
      directTransferAllowed,
      targetHistoryOverlaps,
      affected: {
        groups: new Set([targetGroupId, ...sourceGroupIds]).size,
        teachers: new Set(
          [
            group.teacherId,
            ...sourceDetails.map(item => item.teacherId),
          ].filter(Boolean)
        ).size,
        students: 1,
        families: familyRows[0]?.count || 0,
      },
    };
  }

  async confirm(
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: ConfirmMembershipTransferDto,
    idempotencyKey: string
  ) {
    if (dto.decision === MembershipDecision.CANCEL) {
      return { status: 'cancelled' as const };
    }
    const initial = await this.preview(actor, targetGroupId, dto);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'confirm_membership_transfer',
        idempotencyKey,
        { targetGroupId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.lockStudentAcademicContext(
        manager,
        dto.studentId,
        targetGroupId,
        String((initial.targetGroup as any).academicYearId),
        initial.sourceGroupIds
      );
      const fresh = await this.preview(actor, targetGroupId, dto, manager);
      if (fresh.previewHash !== dto.previewHash) {
        throw new ConflictException({
          message:
            'La situación académica ha cambiado. Revise de nuevo el impacto.',
          code: 'STALE_TRANSFER_PREVIEW',
          preview: fresh,
        });
      }
      if (fresh.alreadyMember) {
        throw new ConflictException(
          'El alumno ya pertenece al grupo de destino'
        );
      }
      if (
        Number((fresh.targetGroup as any).version) !== dto.expectedTargetVersion
      ) {
        throw new ConflictException('El grupo fue modificado por otra persona');
      }
      if (fresh.requiresApproval) {
        return this.createApprovalRequest(
          manager,
          actor,
          targetGroupId,
          dto,
          fresh,
          idempotency
        );
      }
      return this.applyTransfer(
        manager,
        actor,
        targetGroupId,
        dto,
        fresh,
        idempotency
      );
    });
  }

  async listRequests(
    actor: AuthenticatedAcademicActor,
    options: {
      academicYearId: string;
      status?: TransferRequestStatus;
      limit?: number;
      offset?: number;
    }
  ) {
    if (!options.academicYearId)
      throw new BadRequestException('Debe seleccionar un curso académico');
    const params: unknown[] = [options.academicYearId];
    const filters: string[] = [`tr."academicYearId" = $1`];
    if (options.status) {
      params.push(options.status);
      filters.push(`tr.status = $${params.length}`);
    }
    if (actor.role === UserRole.TEACHER) {
      params.push(actor.id);
      filters.push(`(tr."requestedByUserId" = $${params.length} OR EXISTS (
        SELECT 1 FROM subject_assignments sa JOIN teachers t ON t.id = sa."teacherId"
        WHERE sa.id = tr."targetSubjectAssignmentId" AND t."userId" = $${params.length}
      ) OR EXISTS (
        SELECT 1 FROM subject_group_teachers sgt JOIN teachers t ON t.id = sgt."teacherId"
        WHERE sgt."subjectAssignmentId" = tr."targetSubjectAssignmentId"
          AND t."userId" = $${params.length} AND sgt.status = 'active'
          AND sgt."effectiveFrom" <= current_date
          AND (sgt."effectiveTo" IS NULL OR current_date < sgt."effectiveTo")
      ) OR EXISTS (
        SELECT 1 FROM academic_transfer_request_source_decisions source_decision
        WHERE source_decision."transferRequestId" = tr.id
          AND source_decision."requestedApproverUserId" = $${params.length}
      ))`);
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Este perfil no puede consultar transferencias'
      );
    }
    const where = `WHERE ${filters.join(' AND ')}`;
    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total FROM academic_transfer_requests tr ${where}`,
      params
    );
    const limit = Math.min(Math.max(options.limit || 50, 1), 100);
    const offset = Math.max(options.offset || 0, 0);
    params.push(limit);
    const limitIndex = params.length;
    params.push(offset);
    const offsetIndex = params.length;
    const items = await this.dataSource.query(
      `SELECT tr.*, COALESCE(sa.name, s.name) AS "targetGroupName", s.name AS "subjectName",
              target_course.name AS "targetCourseName",
              trim(concat(up."firstName", ' ', up."lastName")) AS "studentName",
              COALESCE(NULLIF(trim(concat(requester_profile."firstName", ' ', requester_profile."lastName")), ''),
                       requester.email) AS "requestedByName",
              COALESCE(NULLIF(trim(concat(decider_profile."firstName", ' ', decider_profile."lastName")), ''),
                       decider.email) AS "decidedByName",
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'id', source_group.id,
                  'name', COALESCE(source_group.name, source_subject.name),
                  'subjectName', source_subject.name,
                  'courseName', source_course.name,
                  'teacherName', trim(concat(source_profile."firstName", ' ', source_profile."lastName"))
                ) ORDER BY COALESCE(source_group.name, source_subject.name))
                FROM unnest(tr."sourceSubjectAssignmentIds") AS source_id(id)
                JOIN subject_assignments source_group ON source_group.id = source_id.id
                JOIN subjects source_subject ON source_subject.id = source_group."subjectId"
                LEFT JOIN courses source_course ON source_course.id = source_subject."courseId"
                JOIN teachers source_teacher ON source_teacher.id = source_group."teacherId"
                LEFT JOIN user_profiles source_profile ON source_profile."userId" = source_teacher."userId"
              ), '[]'::jsonb) AS "sourceGroups",
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'id', source_decision.id,
                  'sourceSubjectAssignmentId', source_decision."sourceSubjectAssignmentId",
                  'sourceGroupName', COALESCE(decision_group.name, decision_subject.name),
                  'subjectName', decision_subject.name,
                  'courseName', decision_course.name,
                  'teacherName', COALESCE(
                    NULLIF(trim(concat(approver_profile."firstName", ' ', approver_profile."lastName")), ''),
                    approver.email
                  ),
                  'requestedApproverUserId', source_decision."requestedApproverUserId",
                  'cause', source_decision.cause,
                  'status', source_decision.status,
                  'decisionReason', source_decision."decisionReason",
                  'decidedByUserId', source_decision."decidedByUserId",
                  'version', source_decision.version,
                  'decidedAt', source_decision."decidedAt"
                ) ORDER BY COALESCE(decision_group.name, decision_subject.name))
                FROM academic_transfer_request_source_decisions source_decision
                JOIN subject_assignments decision_group
                  ON decision_group.id = source_decision."sourceSubjectAssignmentId"
                JOIN subjects decision_subject ON decision_subject.id = decision_group."subjectId"
                LEFT JOIN courses decision_course ON decision_course.id = decision_subject."courseId"
                JOIN users approver ON approver.id = source_decision."requestedApproverUserId"
                LEFT JOIN user_profiles approver_profile ON approver_profile."userId" = approver.id
                WHERE source_decision."transferRequestId" = tr.id
              ), '[]'::jsonb) AS "sourceDecisions"
       FROM academic_transfer_requests tr
       JOIN subject_assignments sa ON sa.id = tr."targetSubjectAssignmentId"
       JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN courses target_course ON target_course.id = s."courseId"
       JOIN students st ON st.id = tr."studentId"
       LEFT JOIN user_profiles up ON up."userId" = st."userId"
       JOIN users requester ON requester.id = tr."requestedByUserId"
       LEFT JOIN user_profiles requester_profile ON requester_profile."userId" = requester.id
       LEFT JOIN users decider ON decider.id = tr."decidedByUserId"
       LEFT JOIN user_profiles decider_profile ON decider_profile."userId" = decider.id
       ${where}
       ORDER BY tr."createdAt" DESC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
      params
    );
    return { items, total: totalRows[0]?.total || 0, limit, offset };
  }

  async approve(
    actor: AuthenticatedAcademicActor,
    requestId: string,
    dto: DecideTransferRequestDto,
    idempotencyKey: string
  ) {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException(
        'Este perfil no puede aprobar transferencias'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'approve_transfer_request',
        idempotencyKey,
        { requestId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const rows = await manager.query(
        `SELECT * FROM academic_transfer_requests WHERE id = $1 FOR UPDATE`,
        [requestId]
      );
      const request = rows[0];
      if (!request)
        throw new NotFoundException('Solicitud de transferencia no encontrada');
      if (request.status !== TransferRequestStatus.PENDING) {
        throw new ConflictException('La solicitud ya fue resuelta');
      }
      if (Number(request.version) !== dto.expectedVersion) {
        throw new ConflictException(
          'La solicitud fue modificada por otra persona'
        );
      }

      const decisions = await this.loadSourceDecisions(
        manager,
        requestId,
        true
      );
      if (!decisions.length) {
        throw new ConflictException(
          'La solicitud no contiene decisiones de los grupos de origen. Debe volver a crearse.'
        );
      }
      const actorDecisions =
        actor.role === UserRole.ADMIN
          ? decisions.filter(decision => decision.status === 'pending')
          : decisions.filter(
              decision =>
                decision.status === 'pending' &&
                decision.requestedApproverUserId === actor.id
            );
      if (
        actor.role === UserRole.TEACHER &&
        request.requestedByUserId === actor.id
      ) {
        throw new ForbiddenException(
          'El profesor solicitante no puede aprobar su propia transferencia'
        );
      }
      if (!actorDecisions.length) {
        throw new ForbiddenException(
          'No tiene una decisión pendiente sobre ningún grupo de origen de esta solicitud'
        );
      }
      const approvedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE academic_transfer_request_source_decisions
         SET status = 'approved', "decidedByUserId" = $2, "decisionReason" = $3,
             "decidedAt" = now(), version = version + 1, "updatedAt" = now()
         WHERE id = ANY($1::uuid[]) AND status = 'pending'
         RETURNING *`,
          [actorDecisions.map(decision => decision.id), actor.id, dto.reason]
        )
      );
      if (approvedRows.length !== actorDecisions.length) {
        throw new ConflictException(
          'Otra persona resolvió uno de los grupos de origen'
        );
      }
      const pendingRows = decisions.filter(
        decision =>
          decision.status === 'pending' &&
          !actorDecisions.some(approved => approved.id === decision.id)
      );
      const decisionCorrelationId = this.commands.newCorrelationId();
      await this.appendSourceDecisionAudits(
        manager,
        actor,
        request,
        approvedRows,
        'approved',
        dto.reason,
        decisionCorrelationId
      );
      if (pendingRows.length) {
        const versionRows = academicMutationRows<any>(
          await manager.query(
            `UPDATE academic_transfer_requests
           SET version = version + 1, "updatedAt" = now()
           WHERE id = $1 AND status = 'pending' AND version = $2
           RETURNING version`,
            [requestId, dto.expectedVersion]
          )
        );
        if (!versionRows[0]) {
          throw new ConflictException(
            'La solicitud fue modificada por otra persona'
          );
        }
        const response = {
          status: 'pending_approval' as const,
          requestId,
          approvedSourceGroupIds: approvedRows.map(
            decision => decision.sourceSubjectAssignmentId
          ),
          pendingSourceGroupIds: pendingRows.map(
            decision => decision.sourceSubjectAssignmentId
          ),
          version: Number(versionRows[0].version),
          correlationId: decisionCorrelationId,
        };
        await this.commands.enqueue(manager, {
          aggregateType: 'transfer',
          aggregateId: requestId,
          eventType: 'academic.transfer.source_approved',
          dedupeKey: `${decisionCorrelationId}:transfer:source_approved`,
          payload: {
            recipientUserIds: [
              ...new Set([
                request.requestedByUserId,
                ...pendingRows.map(
                  decision => decision.requestedApproverUserId
                ),
              ]),
            ],
            update: {
              entityType: 'transfer',
              entityId: requestId,
              action: 'source_approved',
              version: Number(versionRows[0].version),
              effectiveAt: academicDateOnly(request.effectiveFrom),
              correlationId: decisionCorrelationId,
            },
          },
        });
        await this.commands.completeIdempotent(manager, idempotency, response);
        return response;
      }

      await this.lockStudentAcademicContext(
        manager,
        request.studentId,
        request.targetSubjectAssignmentId,
        request.academicYearId,
        decisions.map(decision => decision.sourceSubjectAssignmentId)
      );
      const preview = await this.preview(
        { id: actor.id, role: UserRole.ADMIN },
        request.targetSubjectAssignmentId,
        {
          studentId: request.studentId,
          effectiveFrom: academicDateOnly(request.effectiveFrom),
        },
        manager
      );
      if (preview.previewHash !== request.previewHash) {
        return this.markRequestStale(
          manager,
          actor,
          request,
          preview,
          dto.reason,
          idempotency
        );
      }
      const transferDto: ConfirmMembershipTransferDto = {
        studentId: request.studentId,
        effectiveFrom: academicDateOnly(request.effectiveFrom),
        previewHash: preview.previewHash,
        expectedTargetVersion: Number((preview.targetGroup as any).version),
        decision: MembershipDecision.TRANSFER,
        reason: dto.reason,
      };
      const response = await this.applyTransfer(
        manager,
        actor,
        request.targetSubjectAssignmentId,
        transferDto,
        preview,
        idempotency,
        requestId
      );
      await manager.query(
        `UPDATE academic_transfer_requests
         SET status = 'completed', "decidedByUserId" = $2, "decisionReason" = $3,
             "decidedAt" = now(), version = version + 1, "updatedAt" = now()
         WHERE id = $1`,
        [requestId, actor.id, dto.reason]
      );
      return response;
    });
  }

  async reject(
    actor: AuthenticatedAcademicActor,
    requestId: string,
    dto: DecideTransferRequestDto,
    idempotencyKey: string
  ) {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException(
        'Este perfil no puede rechazar transferencias'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'reject_transfer_request',
        idempotencyKey,
        { requestId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const requestRows = await manager.query(
        `SELECT * FROM academic_transfer_requests WHERE id = $1 FOR UPDATE`,
        [requestId]
      );
      const request = requestRows[0];
      if (!request)
        throw new NotFoundException('Solicitud de transferencia no encontrada');
      if (request.status !== TransferRequestStatus.PENDING) {
        throw new ConflictException('La solicitud ya fue resuelta');
      }
      if (Number(request.version) !== dto.expectedVersion) {
        throw new ConflictException(
          'La solicitud fue modificada por otra persona'
        );
      }
      const decisions = await this.loadSourceDecisions(
        manager,
        requestId,
        true
      );
      if (
        actor.role === UserRole.TEACHER &&
        request.requestedByUserId === actor.id
      ) {
        throw new ForbiddenException(
          'El profesor solicitante no puede rechazar su propia transferencia'
        );
      }
      const rejectable =
        actor.role === UserRole.ADMIN
          ? decisions.filter(decision => decision.status === 'pending')
          : decisions.filter(
              decision =>
                decision.status === 'pending' &&
                decision.requestedApproverUserId === actor.id
            );
      if (actor.role === UserRole.TEACHER && !rejectable.length) {
        throw new ForbiddenException(
          'No tiene una decisión pendiente sobre ningún grupo de origen de esta solicitud'
        );
      }
      const rejectedRows = rejectable.length
        ? academicMutationRows<any>(
            await manager.query(
              `UPDATE academic_transfer_request_source_decisions
             SET status = 'rejected', "decidedByUserId" = $2, "decisionReason" = $3,
                 "decidedAt" = now(), version = version + 1, "updatedAt" = now()
             WHERE id = ANY($1::uuid[]) AND status = 'pending'
             RETURNING *`,
              [rejectable.map(decision => decision.id), actor.id, dto.reason]
            )
          )
        : [];
      if (rejectedRows.length !== rejectable.length) {
        throw new ConflictException(
          'Otra persona resolvió uno de los grupos de origen'
        );
      }
      await manager.query(
        `UPDATE academic_transfer_request_source_decisions
         SET status = 'cancelled', version = version + 1, "updatedAt" = now()
         WHERE "transferRequestId" = $1 AND status = 'pending'`,
        [requestId]
      );
      const rows = academicMutationRows<any>(
        await manager.query(
          `UPDATE academic_transfer_requests
         SET status = 'rejected', "decidedByUserId" = $2, "decisionReason" = $3,
             "decidedAt" = now(), version = version + 1, "updatedAt" = now()
         WHERE id = $1 AND status = 'pending' AND version = $4
         RETURNING *`,
          [requestId, actor.id, dto.reason, dto.expectedVersion]
        )
      );
      if (!rows[0])
        throw new ConflictException(
          'La solicitud fue modificada por otra persona'
        );
      const correlationId = this.commands.newCorrelationId();
      await this.appendSourceDecisionAudits(
        manager,
        actor,
        request,
        rejectedRows,
        'rejected',
        dto.reason,
        correlationId
      );
      await this.commands.appendAudit(manager, {
        entityType: 'academic_transfer_request',
        entityId: requestId,
        action: 'rejected',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: rows[0].academicYearId,
        reason: dto.reason,
        previousValue: { status: 'pending' },
        newValue: { status: 'rejected' },
        effectiveAt: String(rows[0].effectiveFrom),
        correlationId,
        studentId: rows[0].studentId,
        subjectAssignmentId: rows[0].targetSubjectAssignmentId,
        result: 'rejected',
      });
      const response = { status: 'rejected', requestId, correlationId };
      await this.commands.enqueue(manager, {
        aggregateType: 'transfer',
        aggregateId: requestId,
        eventType: 'academic.transfer.rejected',
        dedupeKey: `${correlationId}:transfer:rejected`,
        payload: {
          recipientUserIds: [
            ...new Set([
              rows[0].requestedByUserId,
              ...decisions.map(decision => decision.requestedApproverUserId),
            ]),
          ],
          update: {
            entityType: 'transfer',
            entityId: requestId,
            action: 'rejected',
            version: Number(rows[0].version),
            effectiveAt: academicDateOnly(rows[0].effectiveFrom),
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private async insertSourceDecisionRows(
    manager: EntityManager,
    requestId: string,
    sources: TransferSourceGroup[],
    fallbackApproverUserId: string | null
  ): Promise<any[]> {
    if (!sources.length) {
      throw new ConflictException(
        'No se puede solicitar aprobación sin identificar los grupos de origen'
      );
    }
    for (const source of sources) {
      const approverUserId = source.teacherUserId || fallbackApproverUserId;
      if (!approverUserId) {
        throw new ConflictException(
          `El grupo ${source.name} no tiene un profesor con cuenta activa ni una cuenta administrativa disponible`
        );
      }
      await manager.query(
        `INSERT INTO academic_transfer_request_source_decisions
           ("transferRequestId", "sourceSubjectAssignmentId",
            "requestedApproverUserId", cause)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT ("transferRequestId", "sourceSubjectAssignmentId") DO NOTHING`,
        [requestId, source.id, approverUserId, source.cause]
      );
    }
    const rows = await this.loadSourceDecisions(manager, requestId, true);
    const actualSourceIds = new Set(
      rows.map(decision => String(decision.sourceSubjectAssignmentId))
    );
    if (
      rows.length !== sources.length ||
      sources.some(source => !actualSourceIds.has(source.id))
    ) {
      throw new ConflictException(
        'No se pudieron registrar todas las decisiones de los grupos de origen'
      );
    }
    return rows;
  }

  private async loadSourceDecisions(
    executor: AcademicQueryExecutor,
    requestId: string,
    lock = false
  ): Promise<any[]> {
    return executor.query(
      `SELECT * FROM academic_transfer_request_source_decisions
       WHERE "transferRequestId" = $1
       ORDER BY "sourceSubjectAssignmentId", id
       ${lock ? 'FOR UPDATE' : ''}`,
      [requestId]
    );
  }

  private async appendSourceDecisionAudits(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    request: any,
    decisions: any[],
    action: 'approved' | 'rejected',
    reason: string,
    correlationId: string
  ): Promise<void> {
    for (const decision of decisions) {
      await this.commands.appendAudit(manager, {
        entityType: 'academic_transfer_request_source_decision',
        entityId: decision.id,
        action,
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: request.academicYearId,
        reason,
        previousValue: { status: 'pending' },
        newValue: {
          status: action,
          sourceSubjectAssignmentId: decision.sourceSubjectAssignmentId,
          requestedApproverUserId: decision.requestedApproverUserId,
          decidedByUserId: actor.id,
        },
        effectiveAt: academicDateOnly(request.effectiveFrom),
        correlationId,
        studentId: request.studentId,
        subjectAssignmentId: decision.sourceSubjectAssignmentId,
        result: action === 'rejected' ? 'rejected' : 'success',
      });
    }
  }

  private async markRequestStale(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    request: any,
    preview: TransferPreviewResult,
    reason: string,
    idempotency: IdempotencyState
  ) {
    const correlationId = this.commands.newCorrelationId();
    const response = {
      status: 'stale' as const,
      requestId: request.id,
      preview,
      correlationId,
    };
    await manager.query(
      `UPDATE academic_transfer_request_source_decisions
       SET status = 'stale', version = version + 1, "updatedAt" = now()
       WHERE "transferRequestId" = $1 AND status IN ('pending','approved')`,
      [request.id]
    );
    await manager.query(
      `UPDATE academic_transfer_requests
       SET status = 'stale', "decidedByUserId" = $2, "decisionReason" = $3,
           "decidedAt" = now(), version = version + 1, "updatedAt" = now()
       WHERE id = $1 AND status = 'pending'`,
      [request.id, actor.id, reason]
    );
    await this.commands.appendAudit(manager, {
      entityType: 'academic_transfer_request',
      entityId: request.id,
      action: 'stale',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: request.academicYearId,
      reason,
      previousValue: { status: 'pending', previewHash: request.previewHash },
      newValue: { status: 'stale', previewHash: preview.previewHash },
      effectiveAt: academicDateOnly(request.effectiveFrom),
      correlationId,
      studentId: request.studentId,
      subjectAssignmentId: request.targetSubjectAssignmentId,
      result: 'rejected',
    });
    const decisions = await this.loadSourceDecisions(manager, request.id);
    await this.commands.enqueue(manager, {
      aggregateType: 'transfer',
      aggregateId: request.id,
      eventType: 'academic.transfer.stale',
      dedupeKey: `${correlationId}:transfer:stale`,
      payload: {
        recipientUserIds: [
          ...new Set([
            request.requestedByUserId,
            ...decisions.map(decision => decision.requestedApproverUserId),
          ]),
        ],
        update: {
          entityType: 'transfer',
          entityId: request.id,
          action: 'stale',
          effectiveAt: academicDateOnly(request.effectiveFrom),
          correlationId,
        },
      },
    });
    await this.commands.completeIdempotent(manager, idempotency, response);
    return response;
  }

  private async createApprovalRequest(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: ConfirmMembershipTransferDto,
    preview: TransferPreviewResult,
    idempotency: IdempotencyState
  ) {
    const rows = await manager.query(
      `INSERT INTO academic_transfer_requests
         ("studentId", "targetSubjectAssignmentId", "sourceSubjectAssignmentIds",
          "academicYearId", "effectiveFrom", reason, "previewHash", "requestedByUserId")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT ("studentId", "targetSubjectAssignmentId", "effectiveFrom")
         WHERE status = 'pending' DO NOTHING
       RETURNING *`,
      [
        dto.studentId,
        targetGroupId,
        preview.sourceGroupIds,
        (preview.targetGroup as any).academicYearId,
        dto.effectiveFrom,
        dto.reason,
        preview.previewHash,
        actor.id,
      ]
    );
    const request =
      rows[0] ||
      (
        await manager.query(
          `SELECT * FROM academic_transfer_requests
       WHERE "studentId" = $1 AND "targetSubjectAssignmentId" = $2
         AND "effectiveFrom" = $3 AND status = 'pending' FOR UPDATE`,
          [dto.studentId, targetGroupId, dto.effectiveFrom]
        )
      )[0];
    if (!request)
      throw new ConflictException(
        'No se pudo registrar la solicitud de aprobación'
      );
    if (!rows[0] && request.previewHash !== preview.previewHash) {
      throw new ConflictException(
        'Ya existe una solicitud pendiente, pero la situación académica ha cambiado. Debe revisarse antes de continuar.'
      );
    }
    const adminRows = await manager.query(
      `SELECT id FROM users WHERE role = 'admin' AND "isActive" = true ORDER BY id`
    );
    const sourceDecisions = await this.insertSourceDecisionRows(
      manager,
      request.id,
      preview.sourceGroups,
      adminRows[0]?.id || null
    );
    if (!rows[0]) {
      const response = {
        status: 'pending_approval' as const,
        requestId: request.id,
        correlationId: null,
        duplicate: true,
      };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    }
    const correlationId = this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'academic_transfer_request',
      entityId: request.id,
      action: 'requested',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: request.academicYearId,
      reason: dto.reason,
      newValue: {
        status: 'pending',
        sourceGroups: preview.sourceGroups.map(source => ({
          id: source.id,
          cause: source.cause,
          requestedApproverUserId: sourceDecisions.find(
            decision => decision.sourceSubjectAssignmentId === source.id
          )?.requestedApproverUserId,
        })),
        targetSubjectAssignmentId: targetGroupId,
      },
      effectiveAt: dto.effectiveFrom,
      correlationId,
      studentId: dto.studentId,
      subjectAssignmentId: targetGroupId,
      result: 'pending_approval',
    });
    const response = {
      status: 'pending_approval' as const,
      requestId: request.id,
      correlationId,
    };
    await this.commands.enqueue(manager, {
      aggregateType: 'transfer',
      aggregateId: request.id,
      eventType: 'academic.transfer.approval_requested',
      dedupeKey: `${correlationId}:transfer:approval_requested`,
      payload: {
        recipientUserIds: [
          ...new Set([
            actor.id,
            ...sourceDecisions.map(
              decision => decision.requestedApproverUserId
            ),
            ...adminRows.map(row => row.id),
          ]),
        ],
        update: {
          entityType: 'transfer',
          entityId: request.id,
          action: 'approval_requested',
          version: request.version,
          effectiveAt: dto.effectiveFrom,
          correlationId,
        },
      },
    });
    await this.commands.completeIdempotent(manager, idempotency, response);
    return response;
  }

  private async applyTransfer(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: ConfirmMembershipTransferDto,
    preview: TransferPreviewResult,
    idempotency: IdempotencyState,
    approvedRequestId?: string
  ) {
    const transferId = approvedRequestId || randomUUID();
    const sourceIds = preview.sourceGroupIds;
    const correctedTargetHistory = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_group_memberships
       SET status = CASE WHEN "effectiveFrom" < $3::date THEN 'ended' ELSE 'rejected' END,
           "effectiveTo" = CASE WHEN "effectiveFrom" < $3::date THEN $3::date ELSE NULL END,
           reason = concat(reason, E'\nCorrección retroactiva por transferencia: ', $4::text),
           "changedByUserId" = $5, "changedByRole" = $6,
           "sourceSubjectAssignmentId" = "subjectAssignmentId",
           "destinationSubjectAssignmentId" = $2, "transferId" = $7,
           version = version + 1, "updatedAt" = now()
       WHERE "studentId" = $1 AND "subjectAssignmentId" = $2
         AND status = 'ended' AND $3::date < "effectiveTo"
       RETURNING id, "subjectAssignmentId"`,
        [
          dto.studentId,
          targetGroupId,
          dto.effectiveFrom,
          dto.reason,
          actor.id,
          actor.role,
          transferId,
        ]
      )
    );
    const closed = sourceIds.length
      ? academicMutationRows<any>(
          await manager.query(
            `UPDATE subject_group_memberships
           SET status = CASE WHEN "effectiveFrom" < $3::date THEN 'ended' ELSE 'rejected' END,
               "effectiveTo" = CASE WHEN "effectiveFrom" < $3::date THEN $3::date ELSE NULL END,
               reason = concat(reason, E'\nTransferencia: ', $4::text),
               "changedByUserId" = $5, "changedByRole" = $6,
               "destinationSubjectAssignmentId" = $2, "transferId" = $7,
               version = version + 1, "updatedAt" = now()
           WHERE "studentId" = $1 AND "subjectAssignmentId" = ANY($8::uuid[])
             AND status IN ('active','ended')
             AND ("effectiveTo" IS NULL OR $3::date < "effectiveTo")
           RETURNING id, "subjectAssignmentId"`,
            [
              dto.studentId,
              targetGroupId,
              dto.effectiveFrom,
              dto.reason,
              actor.id,
              actor.role,
              transferId,
              sourceIds,
            ]
          )
        )
      : [];
    if (
      sourceIds.length &&
      new Set(closed.map(item => item.subjectAssignmentId)).size !==
        sourceIds.length
    ) {
      throw new ConflictException(
        'Una pertenencia de origen cambió durante la transferencia'
      );
    }
    const membershipRows = await manager.query(
      `INSERT INTO subject_group_memberships
         ("studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
          status, reason, source, "changedByUserId", "changedByRole",
          "sourceSubjectAssignmentId", "destinationSubjectAssignmentId", "transferId")
       VALUES ($1,$2,$3,$4,'active',$5,'academic_organization',$6,$7,$8,$2,$9)
       RETURNING *`,
      [
        dto.studentId,
        targetGroupId,
        (preview.targetGroup as any).academicYearId,
        dto.effectiveFrom,
        dto.reason,
        actor.id,
        actor.role,
        sourceIds[0] || null,
        transferId,
      ]
    );
    const membership = membershipRows[0];
    // Proyección de compatibilidad: nunca contiene historial y solo puede
    // escribirse dentro de la misma transacción que la fuente canónica.
    if (sourceIds.length) {
      await manager.query(
        `DELETE FROM subject_assignment_students
         WHERE "studentId" = $1 AND "subjectAssignmentId" = ANY($2::uuid[])`,
        [dto.studentId, sourceIds]
      );
    }
    await manager.query(
      `INSERT INTO subject_assignment_students ("subjectAssignmentId", "studentId")
       VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [targetGroupId, dto.studentId]
    );
    const versionRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_assignments
       SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
       WHERE id = ANY($1::uuid[])
       RETURNING id, "organizationVersion"`,
        [[targetGroupId, ...sourceIds]]
      )
    );
    const targetVersion = versionRows.find(
      row => row.id === targetGroupId
    )?.organizationVersion;
    const correlationId = this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'subject_group_membership',
      entityId: membership.id,
      action: sourceIds.length ? 'student_transferred' : 'student_added',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: membership.academicYearId,
      reason: dto.reason,
      previousValue: {
        sourceSubjectAssignmentIds: sourceIds,
        correctedTargetMembershipIds: correctedTargetHistory.map(row => row.id),
      },
      newValue: {
        membershipId: membership.id,
        targetSubjectAssignmentId: targetGroupId,
        transferId,
      },
      effectiveAt: dto.effectiveFrom,
      correlationId,
      studentId: dto.studentId,
      subjectAssignmentId: targetGroupId,
      metadata: { approvedRequestId: approvedRequestId || null },
    });
    const recipientUserIds = await this.loadRecipientUserIds(
      manager,
      dto.studentId,
      [targetGroupId, ...sourceIds]
    );
    const response = {
      status: 'completed' as const,
      transferId,
      requestId: approvedRequestId || undefined,
      closedMembershipIds: closed.map(item => item.id),
      correctedTargetMembershipIds: correctedTargetHistory.map(item => item.id),
      membershipId: membership.id,
      correlationId,
      targetVersion,
    };
    await this.commands.enqueue(manager, {
      aggregateType: 'membership',
      aggregateId: membership.id,
      eventType: sourceIds.length
        ? 'academic.membership.transferred'
        : 'academic.membership.added',
      dedupeKey: `${correlationId}:membership:completed`,
      payload: {
        recipientUserIds,
        update: {
          entityType: 'membership',
          entityId: membership.id,
          action: sourceIds.length ? 'transferred' : 'added',
          version: membership.version,
          effectiveAt: dto.effectiveFrom,
          correlationId,
        },
      },
    });
    await this.commands.completeIdempotent(manager, idempotency, response);
    return response;
  }

  private async canDirectlyTransfer(
    actor: AuthenticatedAcademicActor,
    sources: TransferSourceGroup[]
  ): Promise<boolean> {
    if (!sources.length || actor.role === UserRole.ADMIN) return true;
    if (actor.role !== UserRole.TEACHER) return false;
    // loadTransferSources resolves the primary teacher effective on the
    // requested date before falling back to the legacy assignment owner.
    // A missing account is deliberately not treated as direct authority.
    return sources.every(source => source.teacherUserId === actor.id);
  }

  private async assertActiveStudent(
    studentId: string,
    executor: AcademicQueryExecutor
  ): Promise<{ id: string; displayName: string }> {
    const rows = await executor.query(
      `SELECT st.id, trim(concat(up."firstName", ' ', up."lastName")) AS "displayName",
              u."isActive"
       FROM students st JOIN users u ON u.id = st."userId"
       LEFT JOIN user_profiles up ON up."userId" = u.id
       WHERE st.id = $1`,
      [studentId]
    );
    if (!rows[0] || !rows[0].isActive)
      throw new NotFoundException('Alumno activo no encontrado');
    return { id: rows[0].id, displayName: rows[0].displayName };
  }

  private async loadTransferSources(
    studentId: string,
    targetGroup: any,
    effectiveFrom: string,
    scheduleConflictSourceIds: string[],
    executor: AcademicQueryExecutor
  ): Promise<TransferSourceGroup[]> {
    const targetEnd = academicDateOnly(
      targetGroup.validTo || targetGroup.yearEndDate
    );
    const rows = await executor.query(
      `SELECT m.id AS "membershipId", m.version AS "membershipVersion",
              m.status AS "membershipStatus", m."effectiveFrom" AS "membershipEffectiveFrom",
              m."effectiveTo" AS "membershipEffectiveTo",
              sa.id, COALESCE(sa.name, s.name) AS name, sa."subjectId", s.name AS "subjectName",
              c.name AS "courseName",
              sa."organizationVersion" AS "groupVersion",
              COALESCE(effective_teacher.id, fallback_teacher.id) AS "teacherId",
              COALESCE(effective_teacher."userId", fallback_teacher."userId") AS "teacherUserId",
              COALESCE(
                NULLIF(trim(concat(effective_profile."firstName", ' ', effective_profile."lastName")), ''),
                NULLIF(trim(concat(fallback_profile."firstName", ' ', fallback_profile."lastName")), ''),
                effective_user.email,
                fallback_user.email,
                'Profesorado sin nombre disponible'
              ) AS "teacherName",
              (sa."subjectId" = $3::uuid) AS "sameSubject",
              (sa.id = ANY($4::uuid[])) AS "scheduleConflict"
       FROM subject_group_memberships m
       JOIN subject_assignments sa ON sa.id = m."subjectAssignmentId"
       JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN courses c ON c.id = s."courseId"
       JOIN teachers fallback_teacher ON fallback_teacher.id = sa."teacherId"
       LEFT JOIN users fallback_user ON fallback_user.id = fallback_teacher."userId"
       LEFT JOIN user_profiles fallback_profile ON fallback_profile."userId" = fallback_user.id
       LEFT JOIN LATERAL (
         SELECT linked_teacher.id, linked_teacher."userId"
         FROM subject_group_teachers sgt
         JOIN teachers linked_teacher ON linked_teacher.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = sa.id AND sgt.role = 'primary'
           AND sgt.status IN ('active','ended')
           AND sgt."effectiveFrom" <= $5::date
           AND (sgt."effectiveTo" IS NULL OR $5::date < sgt."effectiveTo")
         ORDER BY sgt."effectiveFrom" DESC, sgt.id
         LIMIT 1
       ) effective_teacher ON true
       LEFT JOIN users effective_user ON effective_user.id = effective_teacher."userId"
       LEFT JOIN user_profiles effective_profile ON effective_profile."userId" = effective_user.id
       WHERE m."studentId" = $1 AND m."academicYearId" = $2
         AND m."subjectAssignmentId" <> $6
         AND m.status IN ('active','ended')
         AND (m."effectiveTo" IS NULL OR $5::date < m."effectiveTo")
         AND m."effectiveFrom" <= $7::date
         AND (sa."subjectId" = $3::uuid OR sa.id = ANY($4::uuid[]))
       ORDER BY sa.id, m."effectiveFrom", m.id`,
      [
        studentId,
        targetGroup.academicYearId,
        targetGroup.subjectId,
        scheduleConflictSourceIds,
        effectiveFrom,
        targetGroup.id,
        targetEnd,
      ]
    );

    const foundIds = new Set(rows.map(row => String(row.id)));
    const missingConflictSources = scheduleConflictSourceIds.filter(
      id => !foundIds.has(id)
    );
    if (missingConflictSources.length) {
      throw new ConflictException({
        message:
          'Hay un conflicto con un grupo cuya pertenencia todavía no está normalizada. Administración debe revisar el historial antes de transferir.',
        code: 'SOURCE_MEMBERSHIP_NOT_NORMALIZED',
        sourceGroupIds: missingConflictSources,
      });
    }

    const grouped = new Map<string, TransferSourceGroup>();
    for (const row of rows) {
      const id = String(row.id);
      const sameSubject = Boolean(row.sameSubject);
      const scheduleConflict = Boolean(row.scheduleConflict);
      const cause: TransferSourceCause =
        sameSubject && scheduleConflict
          ? 'both'
          : sameSubject
          ? 'same_subject'
          : 'schedule_conflict';
      const source = grouped.get(id) || {
        id,
        name: row.name,
        subjectId: String(row.subjectId),
        subjectName: row.subjectName,
        courseName: row.courseName || null,
        groupVersion: Number(row.groupVersion || 1),
        teacherId: String(row.teacherId),
        teacherUserId: row.teacherUserId ? String(row.teacherUserId) : null,
        teacherName: row.teacherName,
        cause,
        memberships: [],
      };
      source.memberships.push({
        id: String(row.membershipId),
        version: Number(row.membershipVersion),
        effectiveFrom: academicDateOnly(row.membershipEffectiveFrom),
        effectiveTo: row.membershipEffectiveTo
          ? academicDateOnly(row.membershipEffectiveTo)
          : null,
        status: String(row.membershipStatus),
      });
      grouped.set(id, source);
    }
    return [...grouped.values()].sort((left, right) =>
      left.id.localeCompare(right.id)
    );
  }

  private async loadRecipientUserIds(
    manager: EntityManager,
    studentId: string,
    groupIds: string[]
  ) {
    const rows = await manager.query(
      `SELECT id FROM (
         SELECT st."userId" AS id FROM students st WHERE st.id = $1
         UNION
         SELECT t."userId" FROM subject_assignments sa JOIN teachers t ON t.id = sa."teacherId"
         WHERE sa.id = ANY($2::uuid[])
         UNION
         SELECT t."userId" FROM subject_group_teachers sgt JOIN teachers t ON t.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = ANY($2::uuid[]) AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= current_date
           AND (sgt."effectiveTo" IS NULL OR current_date < sgt."effectiveTo")
         UNION
         SELECT f."primaryContactId" FROM family_students fs JOIN families f ON f.id = fs."familyId"
         WHERE fs."studentId" = $1
         UNION
         SELECT f."secondaryContactId" FROM family_students fs JOIN families f ON f.id = fs."familyId"
         WHERE fs."studentId" = $1 AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [studentId, groupIds]
    );
    return rows.map(row => row.id);
  }

  private async lockStudentAcademicContext(
    manager: EntityManager,
    studentId: string,
    targetGroupId: string,
    academicYearId: string,
    sourceGroupIds: string[] = []
  ): Promise<void> {
    const beforeRows = await manager.query(
      `SELECT DISTINCT "subjectAssignmentId" AS id
       FROM subject_group_memberships
       WHERE "studentId" = $1 AND "academicYearId" = $2 AND status = 'active'
       ORDER BY id`,
      [studentId, academicYearId]
    );
    const before = beforeRows.map(row => row.id);
    await this.commands.lockResources(manager, [
      `student:${studentId}`,
      `group:${targetGroupId}`,
      ...sourceGroupIds.map(id => `group:${id}`),
      ...before.map(id => `group:${id}`),
    ]);
    const afterRows = await manager.query(
      `SELECT DISTINCT "subjectAssignmentId" AS id
       FROM subject_group_memberships
       WHERE "studentId" = $1 AND "academicYearId" = $2 AND status = 'active'
       ORDER BY id`,
      [studentId, academicYearId]
    );
    const after = afterRows.map(row => row.id);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new ConflictException(
        'La pertenencia del alumno cambió durante la operación'
      );
    }
  }

  private assertEffectiveDateWithinGroup(
    group: {
      validFrom?: string | Date | null;
      validTo?: string | Date | null;
      yearStartDate: string | Date;
      yearEndDate: string | Date;
    },
    effectiveFrom: string
  ): void {
    const lowerBound = [group.yearStartDate, group.validFrom]
      .filter((value): value is string | Date => Boolean(value))
      .map(value => academicDateOnly(value))
      .sort()
      .slice(-1)[0];
    const upperBound = [group.yearEndDate, group.validTo]
      .filter((value): value is string | Date => Boolean(value))
      .map(value => academicDateOnly(value))
      .sort()[0];
    if (
      !lowerBound ||
      !upperBound ||
      effectiveFrom < lowerBound ||
      effectiveFrom > upperBound
    ) {
      throw new BadRequestException(
        'La fecha efectiva debe quedar dentro de la vigencia del grupo y del curso académico'
      );
    }
  }
}
