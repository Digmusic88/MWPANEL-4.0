import {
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
  MembershipMigrationIssueQueryDto,
  MembershipMigrationResolutionAction,
  PreviewMembershipMigrationResolutionDto,
  ResolveMembershipMigrationIssueDto,
} from '../dto/academic-membership-migration.dto';
import {
  AuthenticatedAcademicActor,
  TeachingAssignmentStatus,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  normalizeAcademicReason,
} from './academic-command-support.service';
import { AcademicOrganizationService } from './academic-organization.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

type AcademicExecutor = Pick<EntityManager, 'query'>;

interface MigrationIssueRow {
  id: string;
  sourceTable: string;
  sourceRecordId: string;
  issueReason: string;
  details: Record<string, unknown>;
  status: 'open' | 'resolved' | 'ignored_with_reason';
  createdAt: Date | string;
  studentId: string;
  studentName: string;
  studentUserId: string;
  studentAccountActive: boolean;
  teacherId: string;
  teacherName: string;
  teacherUserId: string;
  subjectId: string;
  subjectName: string;
  courseName: string | null;
  classGroupId: string;
  classGroupName: string;
  academicYearId: string;
  academicYearName: string;
  academicYearStart: Date | string;
  academicYearEnd: Date | string;
  sourceCreatedAt: Date | string;
  sourceUpdatedAt: Date | string;
  weeklyHours: number;
}

export interface CompatibleGroup {
  id: string;
  name: string;
  organizationStatus: string;
  organizationVersion: number;
  validFrom: string;
  validTo: string;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subjectName: string;
  courseName: string | null;
  classGroupId: string;
  classGroupName: string;
  academicYearId: string;
}

interface ResolutionBlocker {
  code: string;
  message: string;
  studentId?: string;
  studentName?: string;
}

export interface PresentedMigrationIssue {
  id: string;
  sourceTable: string;
  sourceRecordId: string;
  reason: string;
  status: 'open' | 'resolved' | 'ignored_with_reason';
  createdAt: Date | string;
  sourceCreatedAt: Date | string;
  weeklyHours: number;
  student: { id: string; name: string; accountActive: boolean };
  teacher: { id: string; name: string };
  subject: { id: string; name: string; courseName: string | null };
  baseClassGroup: { id: string; name: string };
  academicYear: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  };
}

export interface MigrationResolutionPreview {
  previewHash: string;
  action: MembershipMigrationResolutionAction;
  issue: PresentedMigrationIssue;
  equivalentIssues: PresentedMigrationIssue[];
  compatibleGroups: CompatibleGroup[];
  targetGroup: CompatibleGroup | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  historicalResolution: boolean;
  affected: {
    issues: number;
    students: number;
    inactiveStudentAccounts: number;
    membershipsToCreate: number;
    createsTeachingAssignment: boolean;
    createsTeachingGroup: boolean;
  };
  blockers: ResolutionBlocker[];
  warnings: string[];
  canConfirm: boolean;
}

@Injectable()
export class AcademicMembershipMigrationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly organization: AcademicOrganizationService
  ) {}

  async list(
    actor: AuthenticatedAcademicActor,
    query: MembershipMigrationIssueQueryDto
  ) {
    this.assertAdmin(actor);
    const status = query.status || 'open';
    const limit = Math.min(Math.max(query.limit || 50, 1), 100);
    const offset = Math.max(query.offset || 0, 0);
    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM academic_membership_migration_issues issue
         JOIN student_subject_assignments source_row
           ON source_row.id = issue."sourceRecordId"
        WHERE issue."sourceTable" = 'student_subject_assignments'
          AND issue.status = $1
          AND source_row."academicYearId" = $2`,
      [status, query.academicYearId]
    );
    const rows = await this.loadIssueRows(
      this.dataSource.manager,
      `issue.status = $1 AND source_row."academicYearId" = $2`,
      [status, query.academicYearId],
      `ORDER BY subject.name, class_group.name, "studentName"
       LIMIT $3 OFFSET $4`,
      [limit, offset]
    );
    const items = await Promise.all(
      rows.map(async issue => {
        const equivalents =
          status === 'open'
            ? await this.loadEquivalentIssues(issue, this.dataSource.manager)
            : [issue];
        return {
          ...this.presentIssue(issue),
          compatibleGroups: await this.loadCompatibleGroups(issue),
          equivalentOpenIssueCount: equivalents.length,
          equivalentStudentCount: new Set(equivalents.map(row => row.studentId))
            .size,
          equivalentInactiveStudentCount: equivalents.filter(
            row => !row.studentAccountActive
          ).length,
        };
      })
    );
    return {
      items,
      total: Number(totalRows[0]?.total || 0),
      limit,
      offset,
    };
  }

  async get(actor: AuthenticatedAcademicActor, issueId: string) {
    this.assertAdmin(actor);
    const issue = await this.loadIssue(issueId, this.dataSource.manager);
    const equivalents = await this.loadEquivalentIssues(
      issue,
      this.dataSource.manager
    );
    return {
      ...this.presentIssue(issue),
      compatibleGroups: await this.loadCompatibleGroups(
        issue,
        this.dataSource.manager
      ),
      equivalentIssues: equivalents.map(row => this.presentIssue(row)),
    };
  }

  async preview(
    actor: AuthenticatedAcademicActor,
    issueId: string,
    dto: PreviewMembershipMigrationResolutionDto,
    executor: AcademicExecutor = this.dataSource.manager
  ): Promise<MigrationResolutionPreview> {
    this.assertAdmin(actor);
    return this.buildPreview(
      actor,
      issueId,
      {
        ...dto,
        reason: normalizeAcademicReason(dto.reason),
      },
      executor
    );
  }

  async resolve(
    actor: AuthenticatedAcademicActor,
    issueId: string,
    dto: ResolveMembershipMigrationIssueDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(actor);
    const normalizedDto = {
      ...dto,
      reason: normalizeAcademicReason(dto.reason),
    };
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'resolve_membership_migration_issue',
        idempotencyKey,
        { issueId, ...normalizedDto }
      );
      if (idempotency.replay) return idempotency.replay;

      const initialIssue = await this.loadIssue(issueId, manager);
      await this.commands.lockResources(manager, [
        `migration-issue:${issueId}`,
        `migration-tuple:${initialIssue.academicYearId}:${initialIssue.subjectId}:${initialIssue.teacherId}:${initialIssue.classGroupId}:${initialIssue.weeklyHours}`,
      ]);
      const lockedEquivalentIssues =
        normalizedDto.action ===
        MembershipMigrationResolutionAction.IGNORE_WITH_REASON
          ? [initialIssue]
          : await this.loadEquivalentIssues(initialIssue, manager, true);
      await this.commands.lockResources(manager, [
        ...lockedEquivalentIssues.map(issue => `student:${issue.studentId}`),
        ...(normalizedDto.targetSubjectAssignmentId
          ? [`group:${normalizedDto.targetSubjectAssignmentId}`]
          : []),
      ]);
      const fresh = await this.buildPreview(
        actor,
        issueId,
        normalizedDto,
        manager
      );
      if (fresh.previewHash !== dto.previewHash) {
        throw new ConflictException({
          code: 'STALE_MEMBERSHIP_MIGRATION_PREVIEW',
          message:
            'La incidencia o su contexto académico ha cambiado. Revise de nuevo el impacto.',
          preview: fresh,
        });
      }
      if (!fresh.canConfirm) {
        throw new ConflictException({
          code: 'MEMBERSHIP_MIGRATION_NOT_ACTIONABLE',
          message:
            'La incidencia no puede resolverse mientras existan los bloqueos indicados.',
          preview: fresh,
        });
      }
      const lockedIssueIds = lockedEquivalentIssues
        .map(issue => issue.id)
        .sort();
      const previewIssueIds = fresh.equivalentIssues
        .map(issue => issue.id)
        .sort();
      if (JSON.stringify(lockedIssueIds) !== JSON.stringify(previewIssueIds)) {
        throw new ConflictException({
          code: 'STALE_MEMBERSHIP_MIGRATION_PREVIEW',
          message:
            'El conjunto de incidencias equivalentes ha cambiado. Revise de nuevo el impacto.',
          preview: fresh,
        });
      }

      const correlationId = this.commands.newCorrelationId();
      if (
        normalizedDto.action ===
        MembershipMigrationResolutionAction.IGNORE_WITH_REASON
      ) {
        const response = await this.ignoreIssue(
          manager,
          actor,
          initialIssue,
          normalizedDto.reason,
          correlationId
        );
        await this.commands.completeIdempotent(manager, idempotency, response);
        return response;
      }

      const equivalentIssues = lockedEquivalentIssues;
      let targetGroup = fresh.targetGroup;
      let teachingAssignmentId: string | null = null;
      if (
        normalizedDto.action ===
        MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP
      ) {
        const reconstructed = await this.reconstructMissingGroup(
          manager,
          actor,
          initialIssue,
          normalizedDto.reason,
          correlationId
        );
        targetGroup = reconstructed.group;
        teachingAssignmentId = reconstructed.teachingAssignmentId;
      }
      if (!targetGroup) {
        throw new ConflictException(
          'El grupo docente de destino ya no está disponible'
        );
      }

      const membershipIds: string[] = [];
      for (const issue of equivalentIssues) {
        const membership = await this.createHistoricalMembership(
          manager,
          actor,
          issue,
          targetGroup.id,
          normalizedDto.effectiveFrom!,
          fresh.effectiveTo,
          normalizedDto.reason,
          correlationId
        );
        membershipIds.push(membership.id);
      }

      if (
        normalizedDto.action ===
          MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP &&
        fresh.historicalResolution &&
        teachingAssignmentId
      ) {
        await this.finalizeReconstructedHistoricalContext(
          manager,
          actor,
          targetGroup.id,
          teachingAssignmentId,
          initialIssue,
          fresh.effectiveTo!,
          normalizedDto.reason,
          correlationId
        );
      }

      // A grouped migration changes the roster aggregate just like a regular
      // batch membership operation. Advance and publish the real group
      // version after every membership and lifecycle change in this command.
      const versionRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
              SET "organizationVersion" = "organizationVersion" + 1,
                  "updatedAt" = now()
            WHERE id = $1
            RETURNING "organizationVersion"`,
          [targetGroup.id]
        )
      );
      if (!versionRows[0]) {
        throw new ConflictException(
          'El grupo docente de destino cambió durante la reparación'
        );
      }
      const targetVersion = Number(versionRows[0].organizationVersion);

      await this.commands.enqueue(manager, {
        aggregateType: 'group',
        aggregateId: targetGroup.id,
        eventType: 'academic.membership_migration.resolved',
        dedupeKey: `${correlationId}:membership-migration:resolved`,
        payload: {
          recipientUserIds: [actor.id],
          update: {
            entityType: 'membership',
            entityId: targetGroup.id,
            action: 'migration_resolved',
            version: targetVersion,
            effectiveAt: normalizedDto.effectiveFrom,
            correlationId,
          },
        },
      });
      const response = {
        status: 'resolved' as const,
        issueIds: equivalentIssues.map(issue => issue.id),
        membershipIds,
        targetSubjectAssignmentId: targetGroup.id,
        targetVersion,
        reconstructed:
          normalizedDto.action ===
          MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
        correlationId,
      };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private async buildPreview(
    actor: AuthenticatedAcademicActor,
    issueId: string,
    dto: PreviewMembershipMigrationResolutionDto,
    executor: AcademicExecutor
  ): Promise<MigrationResolutionPreview> {
    this.assertAdmin(actor);
    const issue = await this.loadIssue(issueId, executor);
    if (issue.status !== 'open') {
      throw new ConflictException('La incidencia ya ha sido resuelta');
    }
    const compatibleGroups = await this.loadCompatibleGroups(issue, executor);
    const ignore =
      dto.action === MembershipMigrationResolutionAction.IGNORE_WITH_REASON;
    const equivalentIssues = ignore
      ? [issue]
      : await this.loadEquivalentIssues(issue, executor);
    const academicYearStart = academicDateOnly(issue.academicYearStart);
    const academicYearEnd = academicDateOnly(issue.academicYearEnd);
    const historicalResolution = academicYearEnd < todayAtSchool();
    const effectiveFrom = ignore ? null : dto.effectiveFrom || null;
    const effectiveTo =
      ignore || !historicalResolution ? null : this.dayAfter(academicYearEnd);
    const blockers: ResolutionBlocker[] = [];
    const warnings: string[] = [];
    let targetGroup: CompatibleGroup | null = null;

    if (!ignore) {
      if (
        !effectiveFrom ||
        effectiveFrom < academicYearStart ||
        effectiveFrom > academicYearEnd
      ) {
        blockers.push({
          code: 'EFFECTIVE_DATE_OUTSIDE_ACADEMIC_YEAR',
          message: `La fecha efectiva debe estar entre ${academicYearStart} y ${academicYearEnd}.`,
        });
      }
      if (
        dto.action === MembershipMigrationResolutionAction.ASSIGN_EXISTING_GROUP
      ) {
        targetGroup =
          compatibleGroups.find(
            group => group.id === dto.targetSubjectAssignmentId
          ) || null;
        if (!targetGroup) {
          blockers.push({
            code: 'INCOMPATIBLE_TARGET_GROUP',
            message:
              'El grupo elegido no reproduce la asignatura, profesor, grupo base y curso del registro original.',
          });
        } else if (
          effectiveFrom &&
          (effectiveFrom < targetGroup.validFrom ||
            effectiveFrom > targetGroup.validTo ||
            (effectiveTo !== null &&
              effectiveTo > this.dayAfter(targetGroup.validTo)))
        ) {
          blockers.push({
            code: 'EFFECTIVE_DATE_OUTSIDE_TARGET_GROUP',
            message:
              'Todo el intervalo efectivo debe quedar dentro de la vigencia del grupo docente de destino.',
          });
        }
      } else if (
        dto.action ===
          MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP &&
        compatibleGroups.length
      ) {
        blockers.push({
          code: 'COMPATIBLE_GROUP_ALREADY_EXISTS',
          message:
            'Ya existe un grupo compatible. Selecciónelo para evitar reconstruir un duplicado.',
        });
      }

      const inactive = equivalentIssues.filter(
        row => !row.studentAccountActive
      );
      if (inactive.length && !historicalResolution) {
        blockers.push(
          ...inactive.map(row => ({
            code: 'INACTIVE_STUDENT_ACCOUNT',
            message:
              'Una cuenta inactiva no puede recibir una pertenencia vigente.',
            studentId: row.studentId,
            studentName: row.studentName,
          }))
        );
      } else if (inactive.length) {
        warnings.push(
          `${inactive.length} cuenta(s) de alumno están inactivas. Se conservará su historial finalizado sin reactivar ninguna cuenta.`
        );
      }

      if (effectiveFrom) {
        blockers.push(
          ...(await this.findMembershipBlockers(
            equivalentIssues,
            issue.subjectId,
            issue.academicYearId,
            effectiveFrom,
            effectiveTo,
            executor
          ))
        );
        if (targetGroup) {
          blockers.push(
            ...(await this.findScheduleBlockers(
              equivalentIssues,
              targetGroup.id,
              effectiveFrom,
              executor
            ))
          );
        }
      }
      if (historicalResolution) {
        warnings.push(
          `El curso terminó el ${academicYearEnd}. Las pertenencias se crearán como historial finalizado, no como matrículas activas.`
        );
      }
    } else {
      warnings.push(
        'Se cerrará únicamente esta incidencia sin crear una pertenencia. El registro legacy original se conservará.'
      );
    }

    const hashInput = {
      action: dto.action,
      reason: dto.reason,
      targetGroup: targetGroup
        ? {
            id: targetGroup.id,
            organizationStatus: targetGroup.organizationStatus,
            organizationVersion: targetGroup.organizationVersion,
            validFrom: targetGroup.validFrom,
            validTo: targetGroup.validTo,
          }
        : null,
      effectiveFrom,
      effectiveTo,
      issueIds: equivalentIssues.map(row => row.id).sort(),
      sourceSnapshots: equivalentIssues
        .map(row => ({
          issueId: row.id,
          sourceRecordId: row.sourceRecordId,
          studentId: row.studentId,
          teacherId: row.teacherId,
          subjectId: row.subjectId,
          classGroupId: row.classGroupId,
          academicYearId: row.academicYearId,
          weeklyHours: Number(row.weeklyHours),
          sourceCreatedAt: new Date(row.sourceCreatedAt).toISOString(),
          sourceUpdatedAt: new Date(row.sourceUpdatedAt).toISOString(),
          studentAccountActive: Boolean(row.studentAccountActive),
        }))
        .sort((left, right) => left.issueId.localeCompare(right.issueId)),
      academicYear: {
        startDate: academicYearStart,
        endDate: academicYearEnd,
      },
      blockers: blockers.map(item => ({
        code: item.code,
        studentId: item.studentId || null,
      })),
    };
    const previewHash = hashAcademicPayload(hashInput);
    return {
      previewHash,
      action: dto.action,
      issue: this.presentIssue(issue),
      equivalentIssues: equivalentIssues.map(row => this.presentIssue(row)),
      compatibleGroups,
      targetGroup,
      effectiveFrom,
      effectiveTo,
      historicalResolution,
      affected: {
        issues: equivalentIssues.length,
        students: new Set(equivalentIssues.map(row => row.studentId)).size,
        inactiveStudentAccounts: equivalentIssues.filter(
          row => !row.studentAccountActive
        ).length,
        membershipsToCreate: ignore ? 0 : equivalentIssues.length,
        createsTeachingAssignment:
          dto.action ===
          MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
        createsTeachingGroup:
          dto.action ===
          MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
      },
      blockers,
      warnings,
      canConfirm: blockers.length === 0,
    };
  }

  private async reconstructMissingGroup(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    issue: MigrationIssueRow,
    reason: string,
    correlationId: string
  ) {
    const validFrom = academicDateOnly(issue.academicYearStart);
    const validTo = academicDateOnly(issue.academicYearEnd);
    const authorization =
      await this.organization.createTeachingAssignmentInTransaction(
        manager,
        actor,
        {
          academicYearId: issue.academicYearId,
          subjectId: issue.subjectId,
          teacherId: issue.teacherId,
          classGroupIds: [issue.classGroupId],
          timeSlotIds: [],
          classroomIds: [],
          validFrom,
          validTo,
          status: TeachingAssignmentStatus.ACTIVE,
          canCreateGroups: true,
          canManageMemberships: true,
          canManageSchedule: false,
          reason,
        },
        correlationId,
        { suppressNotifications: true }
      );
    const group = await this.organization.createGroupInTransaction(
      manager,
      actor,
      {
        teachingAssignmentId: authorization.id,
        name: this.reconstructedGroupName(issue),
        baseClassGroupIds: [issue.classGroupId],
        weeklyHours: issue.weeklyHours,
        validFrom,
        validTo,
        reason,
      },
      correlationId,
      { suppressNotifications: true }
    );
    return {
      teachingAssignmentId: authorization.id as string,
      group: {
        id: group.id as string,
        name: group.name as string,
        organizationStatus: group.organizationStatus as string,
        organizationVersion: Number(group.organizationVersion || 1),
        validFrom,
        validTo,
        teacherId: issue.teacherId,
        teacherName: issue.teacherName,
        subjectId: issue.subjectId,
        subjectName: issue.subjectName,
        courseName: issue.courseName,
        classGroupId: issue.classGroupId,
        classGroupName: issue.classGroupName,
        academicYearId: issue.academicYearId,
      } satisfies CompatibleGroup,
    };
  }

  private async createHistoricalMembership(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    issue: MigrationIssueRow,
    targetGroupId: string,
    effectiveFrom: string,
    effectiveTo: string | null,
    reason: string,
    correlationId: string
  ) {
    await this.commands.lockResources(manager, [
      `student:${issue.studentId}`,
      `group:${targetGroupId}`,
      `legacy-source:${issue.sourceRecordId}`,
    ]);
    const status = effectiveTo ? 'ended' : 'active';
    const rows = await manager.query(
      `INSERT INTO subject_group_memberships
         ("studentId", "subjectAssignmentId", "academicYearId",
          "effectiveFrom", "effectiveTo", status, reason, source,
          "sourceRecordId", "isInferred", "changedByUserId", "changedByRole",
          "destinationSubjectAssignmentId")
       VALUES ($1::uuid,$2::uuid,$3::uuid,$4::date,$5::date,$6::varchar,$7::text,
               'legacy_student_subject_assignment',$8::uuid,true,$9::uuid,$10::varchar,$2::uuid)
       ON CONFLICT (source, "sourceRecordId")
         WHERE "sourceRecordId" IS NOT NULL DO NOTHING
       RETURNING id, version`,
      [
        issue.studentId,
        targetGroupId,
        issue.academicYearId,
        effectiveFrom,
        effectiveTo,
        status,
        reason,
        issue.sourceRecordId,
        actor.id,
        actor.role,
      ]
    );
    if (!rows[0]) {
      throw new ConflictException(
        'El registro legacy ya fue normalizado por otra operación'
      );
    }
    // Esta tabla es únicamente la proyección del roster vigente. El histórico
    // finalizado permanece en subject_group_memberships y no debe reaparecer
    // como alumnado activo en consumidores legacy.
    if (status === 'active') {
      await manager.query(
        `INSERT INTO subject_assignment_students
           ("subjectAssignmentId", "studentId")
         VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [targetGroupId, issue.studentId]
      );
    }
    const updatedIssues = academicMutationRows<any>(
      await manager.query(
        `UPDATE academic_membership_migration_issues
          SET status = 'resolved', "resolvedByUserId" = $2,
              "resolvedAt" = now(),
              details = details || jsonb_build_object(
                'resolution', jsonb_build_object(
                  'action', 'canonical_membership_created',
                  'reason', $3::text,
                  'targetSubjectAssignmentId', $4::uuid,
                  'membershipId', $5::uuid,
                  'effectiveFrom', $6::date,
                  'effectiveTo', $7::date,
                  'correlationId', $8::uuid,
                  'resolvedAt', now()
                )
              )
        WHERE id = $1 AND status = 'open'
        RETURNING id`,
        [
          issue.id,
          actor.id,
          reason,
          targetGroupId,
          rows[0].id,
          effectiveFrom,
          effectiveTo,
          correlationId,
        ]
      )
    );
    if (!updatedIssues[0]) {
      throw new ConflictException(
        'La incidencia fue resuelta por otra operación'
      );
    }
    await this.commands.appendAudit(manager, {
      entityType: 'subject_group_membership',
      entityId: rows[0].id,
      action: 'legacy_membership_resolved',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: issue.academicYearId,
      reason,
      newValue: {
        migrationIssueId: issue.id,
        sourceTable: issue.sourceTable,
        sourceRecordId: issue.sourceRecordId,
        targetSubjectAssignmentId: targetGroupId,
        effectiveFrom,
        effectiveTo,
        status,
        accountReactivated: false,
      },
      effectiveAt: effectiveFrom,
      correlationId,
      studentId: issue.studentId,
      subjectAssignmentId: targetGroupId,
      metadata: {
        migrationIssueId: issue.id,
        resolution: 'canonical_membership_created',
      },
    });
    return rows[0];
  }

  private async ignoreIssue(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    issue: MigrationIssueRow,
    reason: string,
    correlationId: string
  ) {
    const rows = academicMutationRows<any>(
      await manager.query(
        `UPDATE academic_membership_migration_issues
          SET status = 'ignored_with_reason', "resolvedByUserId" = $2,
              "resolvedAt" = now(),
              details = details || jsonb_build_object(
                'resolution', jsonb_build_object(
                  'action', 'ignored_with_reason',
                  'reason', $3,
                  'correlationId', $4,
                  'resolvedAt', now()
                )
              )
        WHERE id = $1 AND status = 'open'
        RETURNING id`,
        [issue.id, actor.id, reason, correlationId]
      )
    );
    if (!rows[0]) {
      throw new ConflictException(
        'La incidencia fue resuelta por otra operación'
      );
    }
    await this.commands.appendAudit(manager, {
      entityType: 'academic_membership_migration_issue',
      entityId: issue.id,
      action: 'ignored_with_reason',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: issue.academicYearId,
      reason,
      previousValue: { status: 'open' },
      newValue: {
        status: 'ignored_with_reason',
        sourceTable: issue.sourceTable,
        sourceRecordId: issue.sourceRecordId,
      },
      correlationId,
      studentId: issue.studentId,
      metadata: { resolution: 'ignored_with_reason' },
    });
    // Aunque descartar no crea una pertenencia, sí cambia la revisión visible
    // del roster legacy. Se publica con un tipo reconocido y con el ID real de
    // la relación legacy, cuya única transición de resolución tiene versión 1.
    await this.commands.enqueue(manager, {
      aggregateType: 'membership',
      aggregateId: issue.sourceRecordId,
      eventType: 'academic.membership_migration.ignored',
      dedupeKey: `${correlationId}:membership-migration:ignored`,
      payload: {
        recipientUserIds: [actor.id],
        update: {
          entityType: 'membership',
          entityId: issue.sourceRecordId,
          action: 'migration_ignored',
          version: 1,
          correlationId,
        },
      },
    });
    return {
      status: 'ignored_with_reason' as const,
      issueIds: [issue.id],
      correlationId,
    };
  }

  private async finalizeReconstructedHistoricalContext(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    groupId: string,
    teachingAssignmentId: string,
    issue: MigrationIssueRow,
    effectiveTo: string,
    reason: string,
    correlationId: string
  ) {
    const groupTeacherRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_group_teachers
          SET status = 'ended', "effectiveTo" = $2, "updatedAt" = now()
        WHERE "subjectAssignmentId" = $1 AND status = 'active'
        RETURNING "teacherId", status, "effectiveTo"`,
        [groupId, effectiveTo]
      )
    );
    if (!groupTeacherRows[0]) {
      throw new ConflictException(
        'El profesorado del grupo reconstruido cambió antes de poder finalizarlo'
      );
    }
    const groupRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_assignments
          SET "organizationStatus" = 'finalized',
              "organizationVersion" = "organizationVersion" + 1,
              "updatedAt" = now()
        WHERE id = $1 AND "organizationStatus" IN ('draft','active')
        RETURNING id, "organizationStatus", "organizationVersion"`,
        [groupId]
      )
    );
    if (!groupRows[0]) {
      throw new ConflictException(
        'El grupo reconstruido cambió antes de poder finalizarlo'
      );
    }
    const teachingAssignmentRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE teaching_assignments
          SET status = 'ended', version = version + 1, "updatedAt" = now()
        WHERE id = $1 AND status IN ('draft','active')
        RETURNING id, status, version`,
        [teachingAssignmentId]
      )
    );
    if (!teachingAssignmentRows[0]) {
      throw new ConflictException(
        'La asignación docente reconstruida cambió antes de poder finalizarla'
      );
    }
    await this.commands.appendAudit(manager, {
      entityType: 'teaching_assignment',
      entityId: teachingAssignmentId,
      action: 'legacy_assignment_rebuilt_ended',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: issue.academicYearId,
      reason,
      previousValue: {
        status: 'active',
        version: Number(teachingAssignmentRows[0].version) - 1,
      },
      newValue: {
        status: teachingAssignmentRows[0].status,
        version: Number(teachingAssignmentRows[0].version),
        effectiveTo,
        subjectAssignmentId: groupId,
      },
      effectiveAt: academicDateOnly(issue.academicYearEnd),
      correlationId,
      subjectAssignmentId: groupId,
      metadata: { migrationResolution: true },
    });
    await this.commands.appendAudit(manager, {
      entityType: 'subject_assignment',
      entityId: groupId,
      action: 'legacy_group_rebuilt_finalized',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: issue.academicYearId,
      reason,
      previousValue: {
        organizationStatus: 'active',
        organizationVersion: Number(groupRows[0].organizationVersion) - 1,
      },
      newValue: {
        organizationStatus: groupRows[0].organizationStatus,
        organizationVersion: Number(groupRows[0].organizationVersion),
        teachingAssignmentId,
        effectiveTo,
      },
      effectiveAt: academicDateOnly(issue.academicYearEnd),
      correlationId,
      subjectAssignmentId: groupId,
      metadata: { migrationResolution: true },
    });
  }

  private async findMembershipBlockers(
    issues: MigrationIssueRow[],
    subjectId: string,
    academicYearId: string,
    effectiveFrom: string,
    effectiveTo: string | null,
    executor: AcademicExecutor
  ): Promise<ResolutionBlocker[]> {
    const studentIds = [...new Set(issues.map(issue => issue.studentId))];
    if (!studentIds.length) return [];
    const rows = await executor.query(
      `SELECT membership."studentId", membership.id,
              membership."subjectAssignmentId"
         FROM subject_group_memberships membership
        WHERE membership."studentId" = ANY($1::uuid[])
          AND membership."academicYearId" = $2
          AND membership."subjectId" = $3
          AND membership.status IN ('active','ended')
          AND daterange(
                membership."effectiveFrom",
                COALESCE(membership."effectiveTo", 'infinity'::date), '[)'
              ) && daterange(
                $4::date, COALESCE($5::date, 'infinity'::date), '[)'
              )`,
      [studentIds, academicYearId, subjectId, effectiveFrom, effectiveTo]
    );
    const issueByStudent = new Map(
      issues.map(issue => [issue.studentId, issue])
    );
    return rows.map(row => ({
      code: 'OVERLAPPING_SUBJECT_MEMBERSHIP',
      message:
        'Ya existe una pertenencia de la misma asignatura que solapa el periodo propuesto.',
      studentId: row.studentId,
      studentName: issueByStudent.get(row.studentId)?.studentName,
    }));
  }

  private async findScheduleBlockers(
    issues: MigrationIssueRow[],
    targetGroupId: string,
    effectiveFrom: string,
    executor: AcademicExecutor
  ): Promise<ResolutionBlocker[]> {
    const blockers: ResolutionBlocker[] = [];
    for (const issue of issues) {
      const preview = await this.schedules.previewStudentMembership(
        issue.studentId,
        targetGroupId,
        effectiveFrom,
        executor,
        { allowHistoricalFinalized: true }
      );
      const blockingCount = preview.conflicts.filter(
        conflict => conflict.blocking
      ).length;
      if (blockingCount) {
        blockers.push({
          code: 'SCHEDULE_CONFLICT',
          message: `${blockingCount} solapamiento(s) horario(s) impiden crear la pertenencia.`,
          studentId: issue.studentId,
          studentName: issue.studentName,
        });
      }
    }
    return blockers;
  }

  private async loadCompatibleGroups(
    issue: MigrationIssueRow,
    executor: AcademicExecutor = this.dataSource.manager
  ): Promise<CompatibleGroup[]> {
    const rows = await executor.query(
      `SELECT assignment.id, assignment.name,
              assignment."organizationStatus",
              assignment."organizationVersion",
              COALESCE(assignment."validFrom", year."startDate") AS "validFrom",
              COALESCE(assignment."validTo", year."endDate") AS "validTo",
              assignment."teacherId", assignment."subjectId",
              assignment."academicYearId", source_group.id AS "classGroupId",
              source_group.name AS "classGroupName", subject.name AS "subjectName",
              course.name AS "courseName",
              COALESCE(NULLIF(trim(concat(teacher_profile."firstName", ' ', teacher_profile."lastName")), ''),
                       teacher_user.email, 'Profesorado no disponible') AS "teacherName"
         FROM subject_assignments assignment
         JOIN academic_years year ON year.id = assignment."academicYearId"
         JOIN subjects subject ON subject.id = assignment."subjectId"
         LEFT JOIN courses course ON course.id = subject."courseId"
         JOIN teachers teacher ON teacher.id = assignment."teacherId"
         JOIN users teacher_user ON teacher_user.id = teacher."userId"
         LEFT JOIN user_profiles teacher_profile
           ON teacher_profile."userId" = teacher_user.id
         JOIN class_groups source_group ON source_group.id = $4
        WHERE assignment."academicYearId" = $1
          AND assignment."subjectId" = $2
          AND assignment."teacherId" = $3
          AND (
            assignment."organizationStatus" IN ('legacy','draft','active')
            OR (
              assignment."organizationStatus" = 'finalized'
              AND year."endDate" < $5::date
            )
          )
          AND (
            assignment."classGroupId" = $4 OR EXISTS (
              SELECT 1 FROM subject_assignment_class_groups link
               WHERE link."subjectAssignmentId" = assignment.id
                 AND link."classGroupId" = $4
            )
          )
        ORDER BY CASE assignment."organizationStatus"
                   WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
                 assignment.name, assignment.id`,
      [
        issue.academicYearId,
        issue.subjectId,
        issue.teacherId,
        issue.classGroupId,
        todayAtSchool(),
      ]
    );
    return rows.map(row => ({
      ...row,
      organizationVersion: Number(row.organizationVersion || 1),
      validFrom: academicDateOnly(row.validFrom),
      validTo: academicDateOnly(row.validTo),
    }));
  }

  private async loadIssue(
    issueId: string,
    executor: AcademicExecutor
  ): Promise<MigrationIssueRow> {
    const rows = await this.loadIssueRows(executor, 'issue.id = $1', [issueId]);
    const issue = rows[0];
    if (!issue) throw new NotFoundException('Incidencia no encontrada');
    this.assertSourceSnapshot(issue);
    return issue;
  }

  private async loadEquivalentIssues(
    issue: MigrationIssueRow,
    executor: AcademicExecutor,
    lock = false
  ): Promise<MigrationIssueRow[]> {
    const rows = await this.loadIssueRows(
      executor,
      `issue.status = 'open'
       AND source_row."academicYearId" = $1
       AND source_row."subjectId" = $2
       AND source_row."teacherId" = $3
       AND source_row."classGroupId" = $4
       AND source_row."weeklyHours" IS NOT DISTINCT FROM $5::int`,
      [
        issue.academicYearId,
        issue.subjectId,
        issue.teacherId,
        issue.classGroupId,
        issue.weeklyHours,
      ],
      `ORDER BY issue.id ${lock ? 'FOR UPDATE OF issue' : ''}`
    );
    rows.forEach(row => this.assertSourceSnapshot(row));
    return rows;
  }

  private async loadIssueRows(
    executor: AcademicExecutor,
    condition: string,
    conditionParams: unknown[],
    suffix = '',
    suffixParams: unknown[] = []
  ): Promise<MigrationIssueRow[]> {
    return executor.query(
      `SELECT issue.id, issue."sourceTable", issue."sourceRecordId",
              issue.reason AS "issueReason", issue.details, issue.status,
              issue."createdAt", source_row."studentId",
              source_row."teacherId", source_row."subjectId",
              source_row."classGroupId", source_row."academicYearId",
              source_row."weeklyHours",
              source_row."createdAt" AS "sourceCreatedAt",
              source_row."updatedAt" AS "sourceUpdatedAt",
              student."userId" AS "studentUserId",
              student_user."isActive" AS "studentAccountActive",
              COALESCE(NULLIF(trim(concat(student_profile."firstName", ' ', student_profile."lastName")), ''),
                       'Alumno no disponible') AS "studentName",
              teacher."userId" AS "teacherUserId",
              COALESCE(NULLIF(trim(concat(teacher_profile."firstName", ' ', teacher_profile."lastName")), ''),
                       teacher_user.email, 'Profesorado no disponible') AS "teacherName",
              subject.name AS "subjectName", course.name AS "courseName",
              class_group.name AS "classGroupName",
              year.name AS "academicYearName", year."startDate" AS "academicYearStart",
              year."endDate" AS "academicYearEnd"
         FROM academic_membership_migration_issues issue
         JOIN student_subject_assignments source_row
           ON source_row.id = issue."sourceRecordId"
          AND issue."sourceTable" = 'student_subject_assignments'
         JOIN students student ON student.id = source_row."studentId"
         JOIN users student_user ON student_user.id = student."userId"
         LEFT JOIN user_profiles student_profile
           ON student_profile."userId" = student_user.id
         JOIN teachers teacher ON teacher.id = source_row."teacherId"
         JOIN users teacher_user ON teacher_user.id = teacher."userId"
         LEFT JOIN user_profiles teacher_profile
           ON teacher_profile."userId" = teacher_user.id
         JOIN subjects subject ON subject.id = source_row."subjectId"
         LEFT JOIN courses course ON course.id = subject."courseId"
         JOIN class_groups class_group ON class_group.id = source_row."classGroupId"
         JOIN academic_years year ON year.id = source_row."academicYearId"
        WHERE ${condition}
        ${suffix}`,
      [...conditionParams, ...suffixParams]
    );
  }

  private assertSourceSnapshot(issue: MigrationIssueRow) {
    const details = issue.details || {};
    const expected: Array<[string, string]> = [
      ['studentId', issue.studentId],
      ['teacherId', issue.teacherId],
      ['subjectId', issue.subjectId],
      ['classGroupId', issue.classGroupId],
      ['academicYearId', issue.academicYearId],
    ];
    if (
      issue.sourceTable !== 'student_subject_assignments' ||
      expected.some(([key, value]) => String(details[key] || '') !== value)
    ) {
      throw new ConflictException(
        'La fuente legacy no coincide con la instantánea de la incidencia; requiere revisión técnica antes de resolverla.'
      );
    }
  }

  private presentIssue(issue: MigrationIssueRow): PresentedMigrationIssue {
    return {
      id: issue.id,
      sourceTable: issue.sourceTable,
      sourceRecordId: issue.sourceRecordId,
      reason: issue.issueReason,
      status: issue.status,
      createdAt: issue.createdAt,
      sourceCreatedAt: issue.sourceCreatedAt,
      weeklyHours: Number(issue.weeklyHours || 0),
      student: {
        id: issue.studentId,
        name: issue.studentName,
        accountActive: Boolean(issue.studentAccountActive),
      },
      teacher: {
        id: issue.teacherId,
        name: issue.teacherName,
      },
      subject: {
        id: issue.subjectId,
        name: issue.subjectName,
        courseName: issue.courseName,
      },
      baseClassGroup: {
        id: issue.classGroupId,
        name: issue.classGroupName,
      },
      academicYear: {
        id: issue.academicYearId,
        name: issue.academicYearName,
        startDate: academicDateOnly(issue.academicYearStart),
        endDate: academicDateOnly(issue.academicYearEnd),
      },
    };
  }

  private dayAfter(value: string): string {
    const date = new Date(`${value}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  }

  private reconstructedGroupName(issue: MigrationIssueRow): string {
    const subjectName = issue.subjectName.trim();
    const baseGroupName = issue.classGroupName.trim();
    return subjectName
      .toLocaleLowerCase('es')
      .includes(baseGroupName.toLocaleLowerCase('es'))
      ? subjectName
      : `${subjectName} - ${baseGroupName}`;
  }

  private assertAdmin(actor: AuthenticatedAcademicActor) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración puede resolver incidencias de migración académica'
      );
    }
  }
}
