import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { todayAtSchool } from '../academic-date.util';
import { academicMutationRows } from '../academic-query-result.util';
import {
  BulkMembershipPreviewDto,
  ConfirmBulkMembershipDto,
} from '../dto/academic-lifecycle.dto';
import { AuthenticatedAcademicActor } from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
} from './academic-command-support.service';
import { AcademicQueryExecutor } from './academic-schedule-query.service';
import {
  AcademicTransferService,
  TransferPreviewResult,
} from './academic-transfer.service';

export interface BulkPreviewItem extends TransferPreviewResult {
  studentId: string;
}

@Injectable()
export class AcademicBulkMembershipService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transfers: AcademicTransferService,
    private readonly commands: AcademicCommandSupportService
  ) {}

  async preview(
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: BulkMembershipPreviewDto,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ) {
    const studentIds = this.validateStudentIds(dto.studentIds);
    if (!dto.effectiveFrom)
      throw new BadRequestException('Debe indicar la fecha efectiva');
    if (
      actor.role === UserRole.TEACHER &&
      dto.effectiveFrom < todayAtSchool()
    ) {
      throw new ForbiddenException(
        'Solo administración puede realizar cambios retroactivos'
      );
    }
    const items: BulkPreviewItem[] = [];
    for (const studentId of studentIds) {
      const item = await this.transfers.preview(
        actor,
        targetGroupId,
        { studentId, effectiveFrom: dto.effectiveFrom },
        executor
      );
      items.push({ ...item, studentId });
    }
    const targetGroup = items[0].targetGroup;
    const normalized = this.normalizedPreview(
      targetGroupId,
      dto.effectiveFrom,
      targetGroup,
      items
    );
    const requiringApproval = items
      .filter(item => item.requiresApproval)
      .map(item => item.studentId);
    const alreadyMembers = items
      .filter(item => item.alreadyMember)
      .map(item => item.studentId);
    return {
      previewHash: hashAcademicPayload(normalized),
      targetGroup,
      items,
      summary: {
        requested: items.length,
        actionable:
          items.length - requiringApproval.length - alreadyMembers.length,
        requiringApproval: requiringApproval.length,
        alreadyMembers: alreadyMembers.length,
      },
      requiresApproval: requiringApproval.length > 0,
      canConfirm: requiringApproval.length === 0 && alreadyMembers.length === 0,
      requiringApprovalStudentIds: requiringApproval,
      alreadyMemberStudentIds: alreadyMembers,
    };
  }

  async confirm(
    actor: AuthenticatedAcademicActor,
    targetGroupId: string,
    dto: ConfirmBulkMembershipDto,
    idempotencyKey: string
  ) {
    const studentIds = this.validateStudentIds(dto.studentIds);
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 10 || reason.length > 1000) {
      throw new BadRequestException(
        'La operación necesita un motivo de 10 a 1000 caracteres'
      );
    }
    if (
      !Number.isInteger(dto.expectedTargetVersion) ||
      dto.expectedTargetVersion < 1
    ) {
      throw new BadRequestException(
        'Debe indicar la versión esperada del grupo destino'
      );
    }
    const initial = await this.preview(actor, targetGroupId, dto);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'confirm_bulk_memberships',
        idempotencyKey,
        { targetGroupId, ...dto, studentIds }
      );
      if (idempotency.replay) return idempotency.replay;
      const sourceGroupIds = [
        ...new Set(initial.items.flatMap(item => item.sourceGroupIds)),
      ].sort();
      await this.commands.lockResources(manager, [
        `group:${targetGroupId}`,
        ...sourceGroupIds.map(id => `group:${id}`),
        ...studentIds.map(id => `student:${id}`),
      ]);
      await manager.query(
        `SELECT id FROM subject_assignments
         WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [[targetGroupId, ...sourceGroupIds]]
      );
      await manager.query(
        `SELECT id FROM subject_group_memberships
         WHERE "studentId" = ANY($1::uuid[])
         ORDER BY "studentId", "subjectAssignmentId", "effectiveFrom" FOR UPDATE`,
        [studentIds]
      );
      const fresh = await this.preview(actor, targetGroupId, dto, manager);
      if (fresh.previewHash !== dto.previewHash) {
        throw new ConflictException({
          message: 'La situación de la bolsa cambió. Revise de nuevo el lote.',
          code: 'STALE_BATCH_PREVIEW',
          preview: fresh,
        });
      }
      const currentTargetVersion = Number((fresh.targetGroup as any).version);
      if (currentTargetVersion !== dto.expectedTargetVersion) {
        throw new ConflictException({
          message: 'El grupo destino fue modificado por otra persona',
          code: 'VERSION_CONFLICT',
          currentVersion: currentTargetVersion,
        });
      }
      if (fresh.requiresApproval) {
        throw new ConflictException({
          message:
            'El lote contiene alumnos que necesitan aprobación individual',
          code: 'BATCH_REQUIRES_APPROVAL',
          studentIds: fresh.requiringApprovalStudentIds,
        });
      }
      if (fresh.alreadyMemberStudentIds.length) {
        throw new ConflictException({
          message:
            'El lote contiene alumnos que ya pertenecen al grupo destino',
          code: 'BATCH_NOT_ACTIONABLE',
          studentIds: fresh.alreadyMemberStudentIds,
        });
      }

      const correlationId = this.commands.newCorrelationId();
      const membershipIds: string[] = [];
      const closedMembershipIds: string[] = [];
      const correctedTargetMembershipIds: string[] = [];
      const transferIds: string[] = [];
      const affectedGroupIds = new Set<string>([targetGroupId]);
      const recipientUserIds = new Set<string>([actor.id]);

      for (const item of fresh.items) {
        const transferId = randomUUID();
        transferIds.push(transferId);
        item.sourceGroupIds.forEach(id => affectedGroupIds.add(id));
        const correctedTarget = academicMutationRows<any>(
          await manager.query(
            `UPDATE subject_group_memberships
           SET status = CASE WHEN "effectiveFrom" < $3::date THEN 'ended' ELSE 'rejected' END,
               "effectiveTo" = CASE WHEN "effectiveFrom" < $3::date THEN $3::date ELSE NULL END,
               reason = concat(reason, E'\nCorrección retroactiva por lote: ', $4::text),
               "changedByUserId" = $5, "changedByRole" = $6,
               "sourceSubjectAssignmentId" = "subjectAssignmentId",
               "destinationSubjectAssignmentId" = $2, "transferId" = $7,
               version = version + 1, "updatedAt" = now()
           WHERE "studentId" = $1 AND "subjectAssignmentId" = $2
             AND status = 'ended' AND $3::date < "effectiveTo"
           RETURNING id`,
            [
              item.studentId,
              targetGroupId,
              dto.effectiveFrom,
              reason,
              actor.id,
              actor.role,
              transferId,
            ]
          )
        );
        correctedTargetMembershipIds.push(
          ...correctedTarget.map(row => row.id)
        );
        const closed = item.sourceGroupIds.length
          ? academicMutationRows<any>(
              await manager.query(
                `UPDATE subject_group_memberships
               SET status = CASE WHEN "effectiveFrom" < $3::date THEN 'ended' ELSE 'rejected' END,
                   "effectiveTo" = CASE WHEN "effectiveFrom" < $3::date THEN $3::date ELSE NULL END,
                   reason = concat(reason, E'\nTransferencia por lote: ', $4::text),
                   "changedByUserId" = $5, "changedByRole" = $6,
                   "destinationSubjectAssignmentId" = $2, "transferId" = $7,
                   version = version + 1, "updatedAt" = now()
               WHERE "studentId" = $1 AND "subjectAssignmentId" = ANY($8::uuid[])
                 AND status IN ('active','ended')
                 AND ("effectiveTo" IS NULL OR $3::date < "effectiveTo")
               RETURNING id, "subjectAssignmentId"`,
                [
                  item.studentId,
                  targetGroupId,
                  dto.effectiveFrom,
                  reason,
                  actor.id,
                  actor.role,
                  transferId,
                  item.sourceGroupIds,
                ]
              )
            )
          : [];
        if (
          item.sourceGroupIds.length &&
          new Set(closed.map(row => row.subjectAssignmentId)).size !==
            item.sourceGroupIds.length
        ) {
          throw new ConflictException({
            message:
              'Una pertenencia de origen cambió durante el lote; no se aplicó ningún alumno',
            code: 'BATCH_SOURCE_MEMBERSHIP_CHANGED',
            studentIds: [item.studentId],
          });
        }
        closedMembershipIds.push(...closed.map(row => row.id));
        const membershipRows = await manager.query(
          `INSERT INTO subject_group_memberships
             ("studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
              status, reason, source, "changedByUserId", "changedByRole",
              "sourceSubjectAssignmentId", "destinationSubjectAssignmentId", "transferId")
           VALUES ($1,$2,$3,$4,'active',$5,'academic_organization_batch',$6,$7,$8,$2,$9)
           RETURNING *`,
          [
            item.studentId,
            targetGroupId,
            (fresh.targetGroup as any).academicYearId,
            dto.effectiveFrom,
            reason,
            actor.id,
            actor.role,
            item.sourceGroupIds[0] || null,
            transferId,
          ]
        );
        const membership = membershipRows[0];
        membershipIds.push(membership.id);
        if (item.sourceGroupIds.length) {
          await manager.query(
            `DELETE FROM subject_assignment_students
             WHERE "studentId" = $1 AND "subjectAssignmentId" = ANY($2::uuid[])`,
            [item.studentId, item.sourceGroupIds]
          );
        }
        await manager.query(
          `INSERT INTO subject_assignment_students ("subjectAssignmentId", "studentId")
           VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [targetGroupId, item.studentId]
        );
        await this.commands.appendAudit(manager, {
          entityType: 'subject_group_membership',
          entityId: membership.id,
          action: item.sourceGroupIds.length
            ? 'student_transferred_batch'
            : 'student_added_batch',
          actorUserId: actor.id,
          actorRole: actor.role,
          academicYearId: membership.academicYearId,
          reason,
          previousValue: { sourceSubjectAssignmentIds: item.sourceGroupIds },
          newValue: {
            membershipId: membership.id,
            targetSubjectAssignmentId: targetGroupId,
            transferId,
            correctedTargetMembershipIds: correctedTarget.map(row => row.id),
          },
          effectiveAt: dto.effectiveFrom,
          correlationId,
          studentId: item.studentId,
          subjectAssignmentId: targetGroupId,
          metadata: { batchSize: fresh.items.length },
        });
        const recipients = await this.loadStudentRecipients(
          manager,
          item.studentId,
          [targetGroupId, ...item.sourceGroupIds]
        );
        recipients.forEach(id => recipientUserIds.add(id));
      }

      const versionRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
         WHERE id = ANY($1::uuid[])
         RETURNING id, "organizationVersion"`,
          [[...affectedGroupIds]]
        )
      );
      const targetVersion = Number(
        versionRows.find(row => row.id === targetGroupId)?.organizationVersion
      );
      const response = {
        status: 'completed' as const,
        targetGroupId,
        membershipIds,
        closedMembershipIds,
        correctedTargetMembershipIds,
        transferIds,
        targetVersion,
        correlationId,
      };
      await this.commands.enqueue(manager, {
        aggregateType: 'group',
        aggregateId: targetGroupId,
        eventType: 'academic.memberships.batch_completed',
        dedupeKey: `${correlationId}:memberships:batch_completed`,
        payload: {
          recipientUserIds: [...recipientUserIds],
          update: {
            entityType: 'membership',
            entityId: targetGroupId,
            action: 'batch_completed',
            version: targetVersion,
            effectiveAt: dto.effectiveFrom,
            correlationId,
          },
        },
      });
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private normalizedPreview(
    targetGroupId: string,
    effectiveFrom: string,
    targetGroup: Record<string, unknown>,
    items: BulkPreviewItem[]
  ) {
    return {
      targetGroupId,
      targetVersion: Number((targetGroup as any).version),
      effectiveFrom,
      items: items.map(item => ({
        studentId: item.studentId,
        alreadyMember: item.alreadyMember,
        targetHistoryOverlaps: item.targetHistoryOverlaps,
        sourceGroupIds: [...item.sourceGroupIds].sort(),
        requiresApproval: item.requiresApproval,
        directTransferAllowed: item.directTransferAllowed,
        conflicts: item.conflicts.map(conflict => ({
          type: conflict.type,
          resourceId: conflict.resourceId,
          existingSessionId: conflict.existingSessionId,
          conflictingSubjectAssignmentId:
            conflict.conflictingSubjectAssignmentId,
          overlapDate: conflict.overlapDate,
          authorized: conflict.authorized,
          exceptionId: conflict.exceptionId || null,
        })),
      })),
    };
  }

  private validateStudentIds(studentIds?: string[]): string[] {
    if (
      !Array.isArray(studentIds) ||
      studentIds.length < 1 ||
      studentIds.length > 100
    ) {
      throw new BadRequestException(
        'El lote debe contener entre 1 y 100 alumnos'
      );
    }
    const normalized = [...new Set(studentIds)].sort();
    if (normalized.length !== studentIds.length) {
      throw new BadRequestException(
        'El lote no puede contener alumnos duplicados'
      );
    }
    return normalized;
  }

  private async loadStudentRecipients(
    manager: EntityManager,
    studentId: string,
    groupIds: string[]
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT id FROM (
         SELECT st."userId" AS id FROM students st WHERE st.id = $1
         UNION
         SELECT t."userId" FROM subject_assignments sa JOIN teachers t ON t.id = sa."teacherId"
         WHERE sa.id = ANY($2::uuid[])
         UNION
         SELECT t."userId" FROM subject_group_teachers sgt JOIN teachers t ON t.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = ANY($2::uuid[]) AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= CURRENT_DATE
           AND (sgt."effectiveTo" IS NULL OR CURRENT_DATE < sgt."effectiveTo")
         UNION
         SELECT f."primaryContactId" FROM family_students fs JOIN families f ON f.id = fs."familyId"
         WHERE fs."studentId" = $1
         UNION
         SELECT f."secondaryContactId" FROM family_students fs JOIN families f ON f.id = fs."familyId"
         WHERE fs."studentId" = $1 AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [studentId, groupIds]
    );
    return [...new Set<string>(rows.map(row => String(row.id)))];
  }
}
