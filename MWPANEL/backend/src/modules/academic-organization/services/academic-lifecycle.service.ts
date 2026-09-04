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
import { isAcademicClockIntervalCovered } from '../academic-clock-time.util';
import {
  AcademicAuditQueryDto,
  AssignGroupTeacherDto,
  CloseMembershipDto,
  ConfirmPrimaryTeacherChangeDto,
  EndGroupTeacherDto,
  PreviewPrimaryTeacherChangeDto,
  TeachingAssignmentLifecycleDto,
  TeachingGroupLifecycleDto,
  UpdateGroupTeacherDto,
  UpdateTeachingAssignmentDto,
  UpdateTeachingGroupDto,
} from '../dto/academic-lifecycle.dto';
import {
  AuthenticatedAcademicActor,
  ConflictResourceType,
  GroupTeacherRole,
  TeachingAssignmentStatus,
  TeachingGroupStatus,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  IdempotencyState,
} from './academic-command-support.service';
import {
  AcademicConflictEngineService,
  AcademicConflictRecord,
  ConflictAuthorization,
  EffectiveSchedulePattern,
} from './academic-conflict-engine.service';
import { AcademicOrganizationService } from './academic-organization.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

type AssignmentTargetStatus =
  | TeachingAssignmentStatus.ACTIVE
  | TeachingAssignmentStatus.SUSPENDED
  | TeachingAssignmentStatus.ARCHIVED;

type GroupTargetStatus =
  | TeachingGroupStatus.ACTIVE
  | TeachingGroupStatus.FINALIZED
  | TeachingGroupStatus.ARCHIVED;

interface GroupRow {
  id: string;
  name: string | null;
  subjectId: string;
  teacherId: string;
  academicYearId: string;
  teachingAssignmentId: string | null;
  organizationStatus: TeachingGroupStatus;
  organizationVersion: number;
  validFrom: string;
  validTo: string;
  weeklyHours: number;
  yearStartDate: string;
  yearEndDate: string;
  yearArchived: boolean;
  authorizationStatus: TeachingAssignmentStatus | null;
  authorizationValidFrom: string | null;
  authorizationValidTo: string | null;
  authorizationTeacherUserId: string | null;
  canCreateGroups: boolean | null;
}

interface PrimaryTeacherState {
  id: string | null;
  teacherId: string;
  teacherUserId: string | null;
  teachingAssignmentId: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: 'active' | 'ended' | 'revoked';
  legacy: boolean;
}

export interface PrimaryTeacherChangeImpact {
  groupId: string;
  expectedVersion: number;
  effectiveFrom: string;
  current: {
    teacherId: string;
    teachingAssignmentId: string | null;
    teacherLinkId: string | null;
    effectiveFrom: string;
  };
  target: {
    teacherId: string;
    teachingAssignmentId: string;
    validFrom: string;
    validTo: string;
  };
  conflicts: AcademicConflictRecord[];
  blockingCount: number;
  authorizedCount: number;
  affected: {
    groups: number;
    sessions: number;
    students: number;
    families: number;
    recipientUsers: number;
  };
  warnings: Array<{ code: string; message: string }>;
  previewHash: string;
}

@Injectable()
export class AcademicLifecycleService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService,
    private readonly organization: AcademicOrganizationService,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly conflictEngine: AcademicConflictEngineService
  ) {}

  async updateTeachingAssignment(
    actor: AuthenticatedAcademicActor,
    assignmentId: string,
    dto: UpdateTeachingAssignmentDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede editar asignaciones docentes'
    );
    const reason = this.assertVersioned(dto);
    this.assertAnyField(dto, [
      'validFrom',
      'validTo',
      'canCreateGroups',
      'canManageMemberships',
      'canManageSchedule',
      'classGroupIds',
      'timeSlotIds',
      'classroomIds',
    ]);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'update_teaching_assignment',
        idempotencyKey,
        { assignmentId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `teaching-assignment:${assignmentId}`,
      ]);
      const current = await this.loadTeachingAssignment(
        manager,
        assignmentId,
        true
      );
      this.assertExpectedVersion(
        dto.expectedVersion,
        current.version,
        'asignación docente'
      );
      if (current.status === TeachingAssignmentStatus.ARCHIVED) {
        throw new ConflictException(
          'La asignación docente archivada es de solo lectura'
        );
      }

      const previousScopes = await this.loadTeachingAssignmentScopes(
        manager,
        assignmentId
      );
      const next = {
        validFrom: dto.validFrom || academicDateOnly(current.validFrom),
        validTo: dto.validTo || academicDateOnly(current.validTo),
        canCreateGroups: dto.canCreateGroups ?? current.canCreateGroups,
        canManageMemberships:
          dto.canManageMemberships ?? current.canManageMemberships,
        canManageSchedule: dto.canManageSchedule ?? current.canManageSchedule,
        classGroupIds:
          dto.classGroupIds === undefined
            ? previousScopes.classGroupIds
            : this.normalizedIds(dto.classGroupIds),
        timeSlotIds:
          dto.timeSlotIds === undefined
            ? previousScopes.timeSlotIds
            : this.normalizedIds(dto.timeSlotIds),
        classroomIds:
          dto.classroomIds === undefined
            ? previousScopes.classroomIds
            : this.normalizedIds(dto.classroomIds),
      };
      this.assertDateRange(
        next.validFrom,
        next.validTo,
        academicDateOnly(current.yearStartDate),
        academicDateOnly(current.yearEndDate)
      );
      if (current.yearArchived)
        throw new ConflictException('El curso académico está archivado');
      await this.assertAssignmentScopeReferences(
        manager,
        current.academicYearId,
        current.subjectId,
        next
      );
      await this.assertAssignmentUsageCompatible(manager, assignmentId, next);

      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE teaching_assignments
         SET "validFrom" = $2, "validTo" = $3, "canCreateGroups" = $4,
             "canManageMemberships" = $5, "canManageSchedule" = $6,
             "classGroupId" = $7, version = version + 1, "updatedAt" = now()
         WHERE id = $1 AND version = $8
         RETURNING *`,
          [
            assignmentId,
            next.validFrom,
            next.validTo,
            next.canCreateGroups,
            next.canManageMemberships,
            next.canManageSchedule,
            next.classGroupIds[0] || null,
            dto.expectedVersion,
          ]
        )
      );
      if (!updatedRows[0])
        this.throwVersionConflict('asignación docente', current.version);
      await this.replaceTeachingAssignmentScope(
        manager,
        assignmentId,
        'class_groups',
        'classGroupId',
        next.classGroupIds
      );
      await this.replaceTeachingAssignmentScope(
        manager,
        assignmentId,
        'time_slots',
        'timeSlotId',
        next.timeSlotIds
      );
      await this.replaceTeachingAssignmentScope(
        manager,
        assignmentId,
        'classrooms',
        'classroomId',
        next.classroomIds
      );
      const updated = updatedRows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'teaching_assignment',
        entityId: assignmentId,
        action: 'updated',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: this.assignmentAuditValue(current, previousScopes),
        newValue: this.assignmentAuditValue(updated, next),
        effectiveAt: next.validFrom,
        correlationId,
      });
      const groupIds = await this.loadAssignmentGroupIds(manager, assignmentId);
      const response = { ...updated, ...next, correlationId };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'teaching_assignment',
        aggregateId: assignmentId,
        eventType: 'academic.teaching_assignment.updated',
        action: 'updated',
        version: updated.version,
        effectiveAt: next.validFrom,
        correlationId,
        recipientUserIds: await this.loadGroupRecipientIds(manager, groupIds, [
          actor.id,
          current.teacherUserId,
        ]),
      });
    });
  }

  async transitionTeachingAssignment(
    actor: AuthenticatedAcademicActor,
    assignmentId: string,
    targetStatus: AssignmentTargetStatus,
    dto: TeachingAssignmentLifecycleDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede cambiar el estado de una asignación docente'
    );
    const reason = this.assertVersioned(dto);
    return this.dataSource.transaction(async manager => {
      const command = `transition_teaching_assignment_${targetStatus}`;
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        command,
        idempotencyKey,
        { assignmentId, targetStatus, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `teaching-assignment:${assignmentId}`,
      ]);
      const current = await this.loadTeachingAssignment(
        manager,
        assignmentId,
        true
      );
      this.assertExpectedVersion(
        dto.expectedVersion,
        current.version,
        'asignación docente'
      );
      this.assertTeachingAssignmentTransition(current.status, targetStatus);
      if (targetStatus === TeachingAssignmentStatus.ACTIVE) {
        if (current.yearArchived || !current.teacherActive) {
          throw new ConflictException(
            'El curso o el profesor ya no están activos'
          );
        }
        if (academicDateOnly(current.validTo) < todayAtSchool()) {
          throw new ConflictException(
            'No se puede activar una asignación cuya vigencia ya terminó'
          );
        }
      }
      const groupIds = await this.loadAssignmentGroupIds(manager, assignmentId);
      if (
        [
          TeachingAssignmentStatus.SUSPENDED,
          TeachingAssignmentStatus.ARCHIVED,
        ].includes(targetStatus)
      ) {
        await this.assertTeachingAssignmentHasNoActiveDependants(
          manager,
          assignmentId
        );
      }
      if (
        targetStatus === TeachingAssignmentStatus.ARCHIVED &&
        groupIds.length
      ) {
        const activeRows = await manager.query(
          `SELECT id FROM subject_assignments
           WHERE id = ANY($1::uuid[]) AND "organizationStatus" <> 'archived'
           LIMIT 1`,
          [groupIds]
        );
        if (activeRows[0]) {
          throw new ConflictException(
            'Archive o finalice los grupos vinculados antes de archivar la asignación'
          );
        }
      }
      const rows = academicMutationRows<any>(
        await manager.query(
          `UPDATE teaching_assignments
         SET status = $2, version = version + 1, "updatedAt" = now()
         WHERE id = $1 AND version = $3
         RETURNING *`,
          [assignmentId, targetStatus, dto.expectedVersion]
        )
      );
      if (!rows[0])
        this.throwVersionConflict('asignación docente', current.version);
      const updated = rows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'teaching_assignment',
        entityId: assignmentId,
        action: targetStatus,
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: { status: current.status, version: current.version },
        newValue: { status: targetStatus, version: updated.version },
        effectiveAt: todayAtSchool(),
        correlationId,
      });
      const response = { ...updated, correlationId };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'teaching_assignment',
        aggregateId: assignmentId,
        eventType: `academic.teaching_assignment.${targetStatus}`,
        action: targetStatus,
        version: updated.version,
        effectiveAt: todayAtSchool(),
        correlationId,
        recipientUserIds: await this.loadGroupRecipientIds(manager, groupIds, [
          actor.id,
          current.teacherUserId,
        ]),
      });
    });
  }

  async deleteTeachingAssignment(
    actor: AuthenticatedAcademicActor,
    assignmentId: string,
    dto: TeachingAssignmentLifecycleDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede eliminar asignaciones docentes'
    );
    const reason = this.assertVersioned(dto);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'delete_teaching_assignment',
        idempotencyKey,
        { assignmentId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `teaching-assignment:${assignmentId}`,
      ]);
      const current = await this.loadTeachingAssignment(
        manager,
        assignmentId,
        true
      );
      this.assertExpectedVersion(
        dto.expectedVersion,
        current.version,
        'asignación docente'
      );
      const groupIds = await this.loadAssignmentGroupIds(manager, assignmentId);
      if (groupIds.length) {
        throw new ConflictException({
          message:
            'Esta asignación ya tiene grupos vinculados y debe conservarse como historial. Archívela cuando todos estén cerrados.',
          code: 'TEACHING_ASSIGNMENT_DELETE_HAS_DEPENDENCIES',
          affected: { groups: groupIds.length },
        });
      }
      const previousScopes = await this.loadTeachingAssignmentScopes(
        manager,
        assignmentId
      );
      await manager.query(
        'DELETE FROM teaching_assignment_class_groups WHERE "teachingAssignmentId" = $1',
        [assignmentId]
      );
      await manager.query(
        'DELETE FROM teaching_assignment_time_slots WHERE "teachingAssignmentId" = $1',
        [assignmentId]
      );
      await manager.query(
        'DELETE FROM teaching_assignment_classrooms WHERE "teachingAssignmentId" = $1',
        [assignmentId]
      );
      const deleted = academicMutationRows<any>(
        await manager.query(
          `DELETE FROM teaching_assignments
         WHERE id = $1 AND version = $2
         RETURNING id`,
          [assignmentId, dto.expectedVersion]
        )
      );
      if (!deleted[0])
        this.throwVersionConflict('asignación docente', current.version);

      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'teaching_assignment',
        entityId: assignmentId,
        action: 'deleted',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: this.assignmentAuditValue(current, previousScopes),
        newValue: { status: 'deleted' },
        effectiveAt: todayAtSchool(),
        correlationId,
      });
      const response = {
        id: assignmentId,
        status: 'deleted',
        version: Number(current.version) + 1,
        correlationId,
      };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'teaching_assignment',
        aggregateId: assignmentId,
        eventType: 'academic.teaching_assignment.deleted',
        action: 'deleted',
        version: response.version,
        effectiveAt: todayAtSchool(),
        correlationId,
        recipientUserIds: [actor.id, current.teacherUserId].filter(Boolean),
      });
    });
  }

  async updateGroup(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    dto: UpdateTeachingGroupDto,
    idempotencyKey: string
  ) {
    const reason = this.assertVersioned(dto);
    this.assertAnyField(dto, [
      'name',
      'weeklyHours',
      'baseClassGroupIds',
      'validFrom',
      'validTo',
    ]);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'update_teaching_group',
        idempotencyKey,
        { groupId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [`group:${groupId}`]);
      const current = await this.loadGroup(manager, groupId, true);
      this.assertExpectedVersion(
        dto.expectedVersion,
        current.organizationVersion,
        'grupo docente'
      );
      await this.assertGroupEditor(manager, actor, current);
      this.assertMutableGroup(current);

      const previousBaseClassGroupIds = await this.loadGroupBaseClassGroupIds(
        manager,
        groupId
      );
      const next = {
        name: dto.name === undefined ? current.name : dto.name.trim(),
        weeklyHours: dto.weeklyHours ?? current.weeklyHours,
        validFrom: dto.validFrom || academicDateOnly(current.validFrom),
        validTo: dto.validTo || academicDateOnly(current.validTo),
        baseClassGroupIds:
          dto.baseClassGroupIds === undefined
            ? previousBaseClassGroupIds
            : this.normalizedIds(dto.baseClassGroupIds),
      };
      if (actor.role === UserRole.TEACHER) {
        const today = todayAtSchool();
        if (
          (dto.validFrom !== undefined && dto.validFrom < today) ||
          (dto.validTo !== undefined && dto.validTo < today)
        ) {
          throw new ForbiddenException(
            'Solo administración puede editar el grupo con efecto retroactivo'
          );
        }
      }
      const outerStart = academicDateOnly(
        current.authorizationValidFrom || current.yearStartDate
      );
      const outerEnd = academicDateOnly(
        current.authorizationValidTo || current.yearEndDate
      );
      this.assertDateRange(next.validFrom, next.validTo, outerStart, outerEnd);
      await this.assertGroupBaseScopes(
        manager,
        current,
        next.baseClassGroupIds
      );
      await this.assertGroupChildrenFitValidity(
        manager,
        groupId,
        next.validFrom,
        next.validTo
      );

      const rows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET name = $2, "weeklyHours" = $3, "validFrom" = $4, "validTo" = $5,
             "classGroupId" = $6, "organizationVersion" = "organizationVersion" + 1,
             "updatedAt" = now()
         WHERE id = $1 AND "organizationVersion" = $7
         RETURNING *`,
          [
            groupId,
            next.name,
            next.weeklyHours,
            next.validFrom,
            next.validTo,
            next.baseClassGroupIds[0] || null,
            dto.expectedVersion,
          ]
        )
      );
      if (!rows[0])
        this.throwVersionConflict('grupo docente', current.organizationVersion);
      if (dto.baseClassGroupIds !== undefined) {
        await manager.query(
          `DELETE FROM subject_assignment_class_groups WHERE "subjectAssignmentId" = $1`,
          [groupId]
        );
        if (next.baseClassGroupIds.length) {
          await manager.query(
            `INSERT INTO subject_assignment_class_groups ("subjectAssignmentId", "classGroupId")
             SELECT $1, unnest($2::uuid[])`,
            [groupId, next.baseClassGroupIds]
          );
        }
      }
      const updated = rows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'subject_assignment',
        entityId: groupId,
        action: 'group_updated',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: {
          name: current.name,
          weeklyHours: current.weeklyHours,
          validFrom: academicDateOnly(current.validFrom),
          validTo: academicDateOnly(current.validTo),
          baseClassGroupIds: previousBaseClassGroupIds,
        },
        newValue: next,
        effectiveAt: next.validFrom,
        correlationId,
        subjectAssignmentId: groupId,
      });
      const response = {
        ...updated,
        version: updated.organizationVersion,
        baseClassGroupIds: next.baseClassGroupIds,
        correlationId,
      };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'group',
        aggregateId: groupId,
        eventType: 'academic.group.updated',
        action: 'updated',
        version: updated.organizationVersion,
        effectiveAt: next.validFrom,
        correlationId,
        recipientUserIds: await this.loadGroupRecipientIds(
          manager,
          [groupId],
          [actor.id]
        ),
      });
    });
  }

  async transitionGroup(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    targetStatus: GroupTargetStatus,
    dto: TeachingGroupLifecycleDto,
    idempotencyKey: string
  ) {
    const reason = this.assertVersioned(dto);
    if (targetStatus !== TeachingGroupStatus.ACTIVE) {
      this.assertAdmin(
        actor,
        'Solo administración puede finalizar o archivar grupos'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        `transition_teaching_group_${targetStatus}`,
        idempotencyKey,
        { groupId, targetStatus, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [`group:${groupId}`]);
      const current = await this.loadGroup(manager, groupId, true);
      this.assertExpectedVersion(
        dto.expectedVersion,
        current.organizationVersion,
        'grupo docente'
      );
      if (targetStatus === TeachingGroupStatus.ACTIVE) {
        await this.assertGroupEditor(manager, actor, current);
        if (
          ![TeachingGroupStatus.DRAFT, TeachingGroupStatus.LEGACY].includes(
            current.organizationStatus
          )
        ) {
          throw new ConflictException(
            'Solo un grupo borrador o legacy puede activarse'
          );
        }
        if (
          current.teachingAssignmentId &&
          current.authorizationStatus !== TeachingAssignmentStatus.ACTIVE
        ) {
          throw new ConflictException(
            'La asignación docente debe estar activa'
          );
        }
        if (
          actor.role === UserRole.TEACHER &&
          academicDateOnly(current.validFrom) < todayAtSchool()
        ) {
          throw new ForbiddenException(
            'Solo administración puede activar un grupo con efecto retroactivo'
          );
        }
      } else if (targetStatus === TeachingGroupStatus.FINALIZED) {
        if (current.organizationStatus !== TeachingGroupStatus.ACTIVE) {
          throw new ConflictException('Solo un grupo activo puede finalizarse');
        }
        await this.assertGroupTerminalReady(manager, groupId);
      } else {
        if (current.organizationStatus !== TeachingGroupStatus.FINALIZED) {
          throw new ConflictException(
            'Solo un grupo finalizado puede archivarse'
          );
        }
        await this.assertGroupTerminalReady(manager, groupId);
      }

      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "organizationStatus" = $2,
             "archivedAt" = CASE WHEN $2 = 'archived' THEN now() ELSE "archivedAt" END,
             "organizationVersion" = "organizationVersion" + 1,
             "updatedAt" = now()
         WHERE id = $1 AND "organizationVersion" = $3
         RETURNING *`,
          [groupId, targetStatus, dto.expectedVersion]
        )
      );
      if (!updatedRows[0])
        this.throwVersionConflict('grupo docente', current.organizationVersion);
      if (
        [TeachingGroupStatus.FINALIZED, TeachingGroupStatus.ARCHIVED].includes(
          targetStatus
        )
      ) {
        const today = todayAtSchool();
        await manager.query(
          `UPDATE subject_group_teachers
           SET status = CASE WHEN "effectiveFrom" < $2 THEN 'ended' ELSE 'revoked' END,
               "effectiveTo" = CASE WHEN "effectiveFrom" < $2 THEN $2::date ELSE NULL END,
               "updatedAt" = now()
           WHERE "subjectAssignmentId" = $1 AND role = 'primary' AND status = 'active'`,
          [groupId, today]
        );
      }
      const updated = updatedRows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'subject_assignment',
        entityId: groupId,
        action: `group_${targetStatus}`,
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: current.academicYearId,
        reason,
        previousValue: {
          status: current.organizationStatus,
          version: current.organizationVersion,
        },
        newValue: {
          status: targetStatus,
          version: updated.organizationVersion,
        },
        effectiveAt: todayAtSchool(),
        correlationId,
        subjectAssignmentId: groupId,
      });
      const response = {
        ...updated,
        status: targetStatus,
        version: updated.organizationVersion,
        correlationId,
      };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'group',
        aggregateId: groupId,
        eventType: `academic.group.${targetStatus}`,
        action: targetStatus,
        version: updated.organizationVersion,
        effectiveAt: todayAtSchool(),
        correlationId,
        recipientUserIds: await this.loadGroupRecipientIds(
          manager,
          [groupId],
          [actor.id]
        ),
      });
    });
  }

  async closeMembership(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    membershipId: string,
    dto: CloseMembershipDto,
    idempotencyKey: string
  ) {
    const reason = this.assertVersioned(dto);
    this.assertImmediateEffectiveDate(actor, dto.effectiveTo);
    const initialRows = await this.dataSource.query(
      `SELECT "studentId" FROM subject_group_memberships
       WHERE id = $1 AND "subjectAssignmentId" = $2`,
      [membershipId, groupId]
    );
    if (!initialRows[0])
      throw new NotFoundException('Pertenencia no encontrada');
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'close_group_membership',
        idempotencyKey,
        { groupId, membershipId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `group:${groupId}`,
        `membership:${membershipId}`,
        `student:${initialRows[0].studentId}`,
      ]);
      const rows = await manager.query(
        `SELECT m.*, sa."organizationStatus", sa."organizationVersion", sa."validTo" AS "groupValidTo"
         FROM subject_group_memberships m
         JOIN subject_assignments sa ON sa.id = m."subjectAssignmentId"
         WHERE m.id = $1 AND m."subjectAssignmentId" = $2
         FOR UPDATE OF m, sa`,
        [membershipId, groupId]
      );
      const membership = rows[0];
      if (!membership) throw new NotFoundException('Pertenencia no encontrada');
      this.assertExpectedVersion(
        dto.expectedVersion,
        membership.version,
        'pertenencia'
      );
      if (!(await this.organization.canManageGroup(actor, groupId, manager))) {
        throw new ForbiddenException(
          'No tiene permiso para cerrar esta pertenencia'
        );
      }
      if (membership.status !== 'active' || membership.effectiveTo) {
        throw new ConflictException('La pertenencia ya no está activa');
      }
      if (['archived', 'finalized'].includes(membership.organizationStatus)) {
        throw new ConflictException('El grupo está finalizado o archivado');
      }
      const effectiveFrom = academicDateOnly(membership.effectiveFrom);
      if (dto.effectiveTo <= effectiveFrom) {
        throw new BadRequestException(
          'La fecha de cierre debe ser posterior al alta'
        );
      }
      if (
        dto.effectiveTo >
        this.dayAfter(academicDateOnly(membership.groupValidTo))
      ) {
        throw new BadRequestException(
          'La fecha de cierre debe quedar dentro de la vigencia del grupo'
        );
      }
      const recipientUserIds = await this.loadMembershipRecipientIds(
        manager,
        groupId,
        membership.studentId,
        actor.id
      );
      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_group_memberships
         SET status = 'ended', "effectiveTo" = $2, reason = concat(reason, E'\nCierre: ', $3::text),
             "changedByUserId" = $4, "changedByRole" = $5,
             version = version + 1, "updatedAt" = now()
         WHERE id = $1 AND version = $6 AND status = 'active' AND "effectiveTo" IS NULL
         RETURNING *`,
          [
            membershipId,
            dto.effectiveTo,
            reason,
            actor.id,
            actor.role,
            dto.expectedVersion,
          ]
        )
      );
      if (!updatedRows[0])
        this.throwVersionConflict('pertenencia', membership.version);
      await manager.query(
        `DELETE FROM subject_assignment_students
         WHERE "subjectAssignmentId" = $1 AND "studentId" = $2`,
        [groupId, membership.studentId]
      );
      const groupRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
         WHERE id = $1 RETURNING "organizationVersion"`,
          [groupId]
        )
      );
      const updated = updatedRows[0];
      const groupVersion = groupRows[0].organizationVersion;
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'subject_group_membership',
        entityId: membershipId,
        action: 'membership_closed',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: membership.academicYearId,
        reason,
        previousValue: {
          status: membership.status,
          effectiveFrom,
          effectiveTo: null,
          version: membership.version,
        },
        newValue: {
          status: updated.status,
          effectiveFrom,
          effectiveTo: dto.effectiveTo,
          version: updated.version,
        },
        effectiveAt: dto.effectiveTo,
        correlationId,
        studentId: membership.studentId,
        subjectAssignmentId: groupId,
      });
      const response = { membership: updated, groupVersion, correlationId };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'membership',
        aggregateId: membershipId,
        eventType: 'academic.membership.closed',
        action: 'closed',
        version: updated.version,
        effectiveAt: dto.effectiveTo,
        correlationId,
        recipientUserIds,
      });
    });
  }

  async assignGroupTeacher(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    dto: AssignGroupTeacherDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede asignar profesorado adicional'
    );
    const reason = this.assertVersioned(dto);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'assign_group_teacher',
        idempotencyKey,
        { groupId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `group:${groupId}`,
        `teacher:${dto.teacherId}`,
      ]);
      const group = await this.loadGroup(manager, groupId, true);
      this.assertMutableGroup(group);
      this.assertExpectedVersion(
        dto.expectedVersion,
        group.organizationVersion,
        'grupo docente'
      );
      await this.assertTeacherActive(manager, dto.teacherId);
      this.assertTeacherWindow(
        group,
        dto.effectiveFrom,
        dto.effectiveTo || null
      );
      await this.assertNoTeacherWindowOverlap(
        manager,
        groupId,
        dto.teacherId,
        dto.role,
        dto.effectiveFrom,
        dto.effectiveTo || null
      );
      const rows = await manager.query(
        `INSERT INTO subject_group_teachers
           ("subjectAssignmentId", "teacherId", role, "effectiveFrom", "effectiveTo",
            status, "createdByUserId")
         VALUES ($1,$2,$3,$4,$5,'active',$6)
         RETURNING *`,
        [
          groupId,
          dto.teacherId,
          dto.role,
          dto.effectiveFrom,
          dto.effectiveTo || null,
          actor.id,
        ]
      );
      const teacherLink = rows[0];
      await this.assertTeacherAssignmentConflicts(
        manager,
        group,
        dto.teacherId,
        dto.effectiveFrom,
        dto.effectiveTo || null
      );
      return this.finishTeacherCommand(
        manager,
        actor,
        group,
        teacherLink,
        null,
        'assigned',
        reason,
        dto.effectiveFrom,
        idempotency
      );
    });
  }

  async previewPrimaryTeacherChange(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    dto: PreviewPrimaryTeacherChangeDto,
    executor: EntityManager = this.dataSource.manager
  ): Promise<PrimaryTeacherChangeImpact> {
    this.assertAdmin(
      actor,
      'Solo administración puede cambiar el profesor principal'
    );
    return this.buildPrimaryTeacherChangeImpact(actor, groupId, dto, executor);
  }

  async confirmPrimaryTeacherChange(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    dto: ConfirmPrimaryTeacherChangeDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede cambiar el profesor principal'
    );
    const reason = this.assertVersioned(dto);
    this.assertImmediateEffectiveDate(actor, dto.effectiveFrom);

    const initialGroup = await this.loadGroup(
      this.dataSource.manager,
      groupId,
      false
    );
    const initialTarget = await this.loadTeachingAssignment(
      this.dataSource.manager,
      dto.targetTeachingAssignmentId,
      false
    );
    const initialPrimary = await this.loadCurrentPrimaryTeacher(
      this.dataSource.manager,
      initialGroup,
      false
    );

    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'change_primary_group_teacher',
        idempotencyKey,
        { groupId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;

      await this.commands.lockResources(manager, [
        `group:${groupId}`,
        `teaching-assignment:${initialGroup.teachingAssignmentId || 'legacy'}`,
        `teaching-assignment:${dto.targetTeachingAssignmentId}`,
        `teacher:${initialPrimary.teacherId}`,
        `teacher:${initialTarget.teacherId}`,
      ]);

      const group = await this.loadGroup(manager, groupId, true);
      this.assertMutableGroup(group);
      this.assertExpectedVersion(
        dto.expectedVersion,
        group.organizationVersion,
        'grupo docente'
      );
      const target = await this.loadTeachingAssignment(
        manager,
        dto.targetTeachingAssignmentId,
        true
      );
      const current = await this.loadCurrentPrimaryTeacher(
        manager,
        group,
        true
      );
      const preview = await this.buildPrimaryTeacherChangeImpact(
        actor,
        groupId,
        dto,
        manager,
        { group, target, current }
      );
      if (dto.previewHash !== preview.previewHash) {
        throw new ConflictException({
          message:
            'El impacto del cambio de profesor ha variado. Revise de nuevo la previsualización.',
          code: 'STALE_PRIMARY_TEACHER_PREVIEW',
          preview,
        });
      }
      if (preview.blockingCount > 0) {
        throw new ConflictException({
          message:
            'El profesor de destino tiene incompatibilidades horarias que deben resolverse',
          code: 'ACADEMIC_GROUP_TEACHER_CONFLICT',
          conflicts: preview.conflicts,
        });
      }

      const closedPrimary = await this.closeCurrentPrimaryTeacher(
        manager,
        actor,
        group,
        current,
        dto.effectiveFrom
      );
      const insertedRows = await manager.query(
        `INSERT INTO subject_group_teachers
           ("subjectAssignmentId", "teacherId", role, "effectiveFrom", "effectiveTo",
            status, "createdByUserId")
         VALUES ($1,$2,'primary',$3,NULL,'active',$4)
         RETURNING *`,
        [groupId, target.teacherId, dto.effectiveFrom, actor.id]
      );
      const primaryTeacherLink = insertedRows[0];

      const groupRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_assignments
         SET "teacherId" = $2, "teachingAssignmentId" = $3,
             "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
         WHERE id = $1 AND "organizationVersion" = $4
         RETURNING id, "teacherId", "teachingAssignmentId", "organizationVersion", "updatedAt"`,
          [groupId, target.teacherId, target.id, dto.expectedVersion]
        )
      );
      if (!groupRows[0])
        this.throwVersionConflict('grupo docente', group.organizationVersion);
      const updatedGroup = groupRows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.commands.appendAudit(manager, {
        entityType: 'subject_assignment',
        entityId: groupId,
        action: 'primary_teacher_changed',
        actorUserId: actor.id,
        actorRole: actor.role,
        academicYearId: group.academicYearId,
        reason,
        previousValue: {
          teacherId: current.teacherId,
          teachingAssignmentId: current.teachingAssignmentId,
          primaryTeacherLink: this.teacherAuditValue(current),
          organizationVersion: Number(group.organizationVersion),
        },
        newValue: {
          teacherId: target.teacherId,
          teachingAssignmentId: target.id,
          primaryTeacherLink: this.teacherAuditValue(primaryTeacherLink),
          organizationVersion: Number(updatedGroup.organizationVersion),
        },
        effectiveAt: dto.effectiveFrom,
        correlationId,
        subjectAssignmentId: groupId,
        metadata: {
          previousPrimaryTeacherLinkId: closedPrimary.id,
          newPrimaryTeacherLinkId: primaryTeacherLink.id,
          previewHash: dto.previewHash,
        },
      });

      const response = {
        groupId,
        teacherId: target.teacherId,
        teachingAssignmentId: target.id,
        previousPrimaryTeacherLink: closedPrimary,
        primaryTeacherLink,
        organizationVersion: Number(updatedGroup.organizationVersion),
        effectiveFrom: dto.effectiveFrom,
        correlationId,
      };
      return this.finishCommand(manager, idempotency, response, {
        aggregateType: 'group',
        aggregateId: groupId,
        eventType: 'academic.group.primary_teacher_changed',
        action: 'primary_teacher_changed',
        version: Number(updatedGroup.organizationVersion),
        effectiveAt: dto.effectiveFrom,
        correlationId,
        recipientUserIds: await this.loadGroupRecipientIds(
          manager,
          [groupId],
          [actor.id, current.teacherUserId, target.teacherUserId]
        ),
      });
    });
  }

  async updateGroupTeacher(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    teacherLinkId: string,
    dto: UpdateGroupTeacherDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede editar profesorado adicional'
    );
    const reason = this.assertVersioned(dto);
    this.assertAnyField(dto, ['role', 'effectiveFrom', 'effectiveTo']);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'update_group_teacher',
        idempotencyKey,
        { groupId, teacherLinkId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const initialRows = await manager.query(
        `SELECT "teacherId" FROM subject_group_teachers
         WHERE id = $1 AND "subjectAssignmentId" = $2`,
        [teacherLinkId, groupId]
      );
      if (!initialRows[0])
        throw new NotFoundException('Asignación adicional no encontrada');
      await this.commands.lockResources(manager, [
        `group:${groupId}`,
        `group-teacher:${teacherLinkId}`,
        `teacher:${initialRows[0].teacherId}`,
      ]);
      const group = await this.loadGroup(manager, groupId, true);
      this.assertMutableGroup(group);
      this.assertExpectedVersion(
        dto.expectedVersion,
        group.organizationVersion,
        'grupo docente'
      );
      const rows = await manager.query(
        `SELECT * FROM subject_group_teachers
         WHERE id = $1 AND "subjectAssignmentId" = $2 FOR UPDATE`,
        [teacherLinkId, groupId]
      );
      const current = rows[0];
      if (!current)
        throw new NotFoundException('Asignación adicional no encontrada');
      if (current.role === GroupTeacherRole.PRIMARY) {
        throw new ForbiddenException(
          'La docencia principal se gestiona mediante la asignación docente'
        );
      }
      if (current.status !== 'active')
        throw new ConflictException('La asignación adicional ya terminó');
      const next = {
        role: dto.role || current.role,
        effectiveFrom:
          dto.effectiveFrom || academicDateOnly(current.effectiveFrom),
        effectiveTo:
          dto.effectiveTo === undefined
            ? current.effectiveTo
              ? academicDateOnly(current.effectiveTo)
              : null
            : dto.effectiveTo,
      };
      this.assertTeacherWindow(group, next.effectiveFrom, next.effectiveTo);
      await this.assertNoTeacherWindowOverlap(
        manager,
        groupId,
        current.teacherId,
        next.role,
        next.effectiveFrom,
        next.effectiveTo,
        teacherLinkId
      );
      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_group_teachers
         SET role = $2, "effectiveFrom" = $3, "effectiveTo" = $4, "updatedAt" = now()
         WHERE id = $1 AND status = 'active'
         RETURNING *`,
          [teacherLinkId, next.role, next.effectiveFrom, next.effectiveTo]
        )
      );
      const teacherLink = updatedRows[0];
      await this.assertTeacherAssignmentConflicts(
        manager,
        group,
        current.teacherId,
        next.effectiveFrom,
        next.effectiveTo
      );
      return this.finishTeacherCommand(
        manager,
        actor,
        group,
        teacherLink,
        current,
        'updated',
        reason,
        next.effectiveFrom,
        idempotency
      );
    });
  }

  async endGroupTeacher(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    teacherLinkId: string,
    dto: EndGroupTeacherDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede finalizar profesorado adicional'
    );
    const reason = this.assertVersioned(dto);
    if (dto.effectiveTo > todayAtSchool()) {
      throw new BadRequestException(
        'No se puede programar un cierre futuro sin un planificador de estados'
      );
    }
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'end_group_teacher',
        idempotencyKey,
        { groupId, teacherLinkId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const initialRows = await manager.query(
        `SELECT "teacherId" FROM subject_group_teachers
         WHERE id = $1 AND "subjectAssignmentId" = $2`,
        [teacherLinkId, groupId]
      );
      if (!initialRows[0])
        throw new NotFoundException('Asignación adicional no encontrada');
      await this.commands.lockResources(manager, [
        `group:${groupId}`,
        `group-teacher:${teacherLinkId}`,
        `teacher:${initialRows[0].teacherId}`,
      ]);
      const group = await this.loadGroup(manager, groupId, true);
      this.assertExpectedVersion(
        dto.expectedVersion,
        group.organizationVersion,
        'grupo docente'
      );
      const rows = await manager.query(
        `SELECT * FROM subject_group_teachers
         WHERE id = $1 AND "subjectAssignmentId" = $2 FOR UPDATE`,
        [teacherLinkId, groupId]
      );
      const current = rows[0];
      if (!current)
        throw new NotFoundException('Asignación adicional no encontrada');
      if (current.role === GroupTeacherRole.PRIMARY) {
        throw new ForbiddenException(
          'La docencia principal termina al finalizar el grupo'
        );
      }
      if (current.status !== 'active')
        throw new ConflictException('La asignación adicional ya terminó');
      const effectiveFrom = academicDateOnly(current.effectiveFrom);
      if (dto.effectiveTo < effectiveFrom) {
        throw new BadRequestException(
          'La fecha final no puede ser anterior al inicio'
        );
      }
      const sameDay = dto.effectiveTo === effectiveFrom;
      const updatedRows = academicMutationRows<any>(
        await manager.query(
          `UPDATE subject_group_teachers
         SET status = $2, "effectiveTo" = $3, "updatedAt" = now()
         WHERE id = $1 AND status = 'active'
         RETURNING *`,
          [
            teacherLinkId,
            sameDay ? 'revoked' : 'ended',
            sameDay ? null : dto.effectiveTo,
          ]
        )
      );
      return this.finishTeacherCommand(
        manager,
        actor,
        group,
        updatedRows[0],
        current,
        'ended',
        reason,
        dto.effectiveTo,
        idempotency
      );
    });
  }

  async listAudit(
    actor: AuthenticatedAcademicActor,
    query: AcademicAuditQueryDto
  ) {
    this.assertAdmin(
      actor,
      'Solo administración puede consultar la auditoría académica'
    );
    if (query.from && query.to && query.to < query.from) {
      throw new BadRequestException(
        'El límite final de auditoría debe ser posterior al inicial'
      );
    }
    const params: unknown[] = [];
    const filters: string[] = [];
    const add = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (query.academicYearId)
      filters.push(`l."academicYearId" = ${add(query.academicYearId)}`);
    if (query.entityType)
      filters.push(`l."entityType" = ${add(query.entityType)}`);
    if (query.entityId) filters.push(`l."entityId" = ${add(query.entityId)}`);
    if (query.action) filters.push(`l.action = ${add(query.action)}`);
    if (query.actorUserId)
      filters.push(`l."actorUserId" = ${add(query.actorUserId)}`);
    if (query.subjectAssignmentId)
      filters.push(
        `c."subjectAssignmentId" = ${add(query.subjectAssignmentId)}`
      );
    if (query.studentId)
      filters.push(`c."studentId" = ${add(query.studentId)}`);
    if (query.correlationId)
      filters.push(`c."correlationId" = ${add(query.correlationId)}`);
    if (query.result) filters.push(`c.result = ${add(query.result)}`);
    if (query.from) filters.push(`l."createdAt" >= ${add(query.from)}::date`);
    if (query.to)
      filters.push(
        `l."createdAt" < (${add(query.to)}::date + interval '1 day')`
      );
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const limit = Math.min(Math.max(query.limit || 50, 1), 100);
    const offset = Math.max(query.offset || 0, 0);
    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total
       FROM academic_audit_logs l
       JOIN academic_audit_contexts c ON c."auditLogId" = l.id
       ${where}`,
      params
    );
    const limitParam = add(limit);
    const offsetParam = add(offset);
    const items = await this.dataSource.query(
      `SELECT l.id, l.sequence, l."entityType", l."entityId", l.action,
              l."actorUserId", l."academicYearId", l.reason,
              l."previousValue", l."newValue", l."previousHash", l.hash, l."createdAt",
              c."actorRole", c."effectiveAt", c."correlationId", c.result,
              c.origin, c."studentId", c."subjectAssignmentId", c.metadata,
              COALESCE(
                NULLIF(trim(concat(actor_profile."firstName", ' ', actor_profile."lastName")), ''),
                actor_user.email,
                CASE WHEN l."actorUserId" IS NULL THEN 'Sistema' ELSE 'Usuario no disponible' END
              ) AS "actorDisplayName"
       FROM academic_audit_logs l
       JOIN academic_audit_contexts c ON c."auditLogId" = l.id
       LEFT JOIN users actor_user ON actor_user.id = l."actorUserId"
       LEFT JOIN user_profiles actor_profile ON actor_profile."userId" = actor_user.id
       ${where}
       ORDER BY l.sequence DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      params
    );
    return { items, total: totalRows[0]?.total || 0, limit, offset };
  }

  private async buildPrimaryTeacherChangeImpact(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    dto: PreviewPrimaryTeacherChangeDto,
    executor: EntityManager,
    prepared?: { group: GroupRow; target: any; current: PrimaryTeacherState }
  ): Promise<PrimaryTeacherChangeImpact> {
    this.assertAdmin(
      actor,
      'Solo administración puede cambiar el profesor principal'
    );
    this.assertImmediateEffectiveDate(actor, dto.effectiveFrom);
    const group =
      prepared?.group || (await this.loadGroup(executor, groupId, false));
    this.assertMutableGroup(group);
    const target =
      prepared?.target ||
      (await this.loadTeachingAssignment(
        executor,
        dto.targetTeachingAssignmentId,
        false
      ));
    const current =
      prepared?.current ||
      (await this.loadCurrentPrimaryTeacher(executor, group, false));
    await this.assertPrimaryTeachingAssignmentCompatible(
      executor,
      group,
      current,
      target,
      dto.effectiveFrom
    );

    const allPatterns = await this.schedules.loadPatterns(
      group.academicYearId,
      null,
      undefined,
      executor
    );
    const conflicts = await this.previewPrimaryTeacherConflicts(
      executor,
      group,
      target.teacherId,
      dto.effectiveFrom,
      allPatterns
    );
    const affectedRows = await executor.query(
      `SELECT
         count(DISTINCT m."studentId")::int AS students,
         count(DISTINCT fs."familyId")::int AS families
       FROM subject_group_memberships m
       LEFT JOIN family_students fs ON fs."studentId" = m."studentId"
       WHERE m."subjectAssignmentId" = $1 AND m.status IN ('active','ended')
         AND m."effectiveFrom" <= $3::date
         AND (m."effectiveTo" IS NULL OR $2::date < m."effectiveTo")`,
      [groupId, dto.effectiveFrom, this.groupEnd(group)]
    );
    const recipients = await this.loadGroupRecipientIds(
      executor,
      [groupId],
      [actor.id, current.teacherUserId, target.teacherUserId]
    );
    const groupPatterns = allPatterns.filter(
      item => item.subjectAssignmentId === groupId
    );
    const affected = {
      groups: 1,
      sessions: groupPatterns.length,
      students: Number(affectedRows[0]?.students || 0),
      families: Number(affectedRows[0]?.families || 0),
      recipientUsers: recipients.length,
    };
    const normalized = {
      groupId,
      expectedVersion: Number(group.organizationVersion),
      effectiveFrom: dto.effectiveFrom,
      current: {
        teacherId: current.teacherId,
        teachingAssignmentId: current.teachingAssignmentId,
        teacherLinkId: current.id,
        effectiveFrom: current.effectiveFrom,
      },
      target: {
        teacherId: target.teacherId,
        teachingAssignmentId: target.id,
        validFrom: academicDateOnly(target.validFrom),
        validTo: academicDateOnly(target.validTo),
      },
      conflicts: conflicts.map(item => ({
        type: item.type,
        resourceId: item.resourceId,
        candidateSessionId: item.candidateSessionId,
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
      affected,
    };
    return {
      groupId,
      expectedVersion: Number(group.organizationVersion),
      effectiveFrom: dto.effectiveFrom,
      current: normalized.current,
      target: normalized.target,
      conflicts,
      blockingCount: conflicts.filter(item => item.blocking).length,
      authorizedCount: conflicts.filter(item => item.authorized).length,
      affected,
      warnings:
        dto.effectiveFrom < todayAtSchool()
          ? [
              {
                code: 'RETROACTIVE_PRIMARY_TEACHER_CHANGE',
                message:
                  'El cambio será retroactivo y conservará el vínculo docente anterior como histórico.',
              },
            ]
          : [],
      previewHash: hashAcademicPayload(normalized),
    };
  }

  private async loadCurrentPrimaryTeacher(
    executor: EntityManager,
    group: GroupRow,
    lock: boolean
  ): Promise<PrimaryTeacherState> {
    const rows = await executor.query(
      `SELECT sgt.*, t."userId" AS "teacherUserId"
       FROM subject_group_teachers sgt
       JOIN teachers t ON t.id = sgt."teacherId"
       WHERE sgt."subjectAssignmentId" = $1 AND sgt.role = 'primary'
       ORDER BY sgt."effectiveFrom" DESC, sgt."createdAt" DESC
       ${lock ? 'FOR UPDATE OF sgt' : ''}`,
      [group.id]
    );
    const activeRows = rows.filter(row => row.status === 'active');
    const currentRows = activeRows.filter(row => !row.effectiveTo);
    if (activeRows.length > 1 || currentRows.length > 1) {
      throw new ConflictException({
        message:
          'El grupo tiene más de un profesor principal vigente y requiere revisión administrativa',
        code: 'MULTIPLE_CURRENT_PRIMARY_TEACHERS',
      });
    }
    if (currentRows[0]) {
      const current = currentRows[0];
      if (current.teacherId !== group.teacherId) {
        throw new ConflictException({
          message:
            'La proyección del profesor principal no coincide con su vínculo histórico',
          code: 'PRIMARY_TEACHER_PROJECTION_INCONSISTENT',
        });
      }
      return {
        id: current.id,
        teacherId: current.teacherId,
        teacherUserId: current.teacherUserId || null,
        teachingAssignmentId: group.teachingAssignmentId,
        effectiveFrom: academicDateOnly(current.effectiveFrom),
        effectiveTo: null,
        status: 'active',
        legacy: false,
      };
    }
    if (rows.length) {
      throw new ConflictException({
        message: 'El grupo no tiene un vínculo de profesor principal vigente',
        code: 'MISSING_CURRENT_PRIMARY_TEACHER',
      });
    }
    const teacherRows = await executor.query(
      `SELECT t."userId" AS "teacherUserId"
       FROM teachers t JOIN users u ON u.id = t."userId"
       WHERE t.id = $1 AND u."isActive" = true`,
      [group.teacherId]
    );
    if (!teacherRows[0]) {
      throw new ConflictException(
        'El profesor principal heredado no está activo'
      );
    }
    return {
      id: null,
      teacherId: group.teacherId,
      teacherUserId: teacherRows[0].teacherUserId,
      teachingAssignmentId: group.teachingAssignmentId,
      effectiveFrom: this.groupStart(group),
      effectiveTo: null,
      status: 'active',
      legacy: true,
    };
  }

  private async assertPrimaryTeachingAssignmentCompatible(
    executor: EntityManager,
    group: GroupRow,
    current: PrimaryTeacherState,
    target: any,
    effectiveFrom: string
  ): Promise<void> {
    const groupStart = this.groupStart(group);
    const groupEnd = this.groupEnd(group);
    if (effectiveFrom < groupStart || effectiveFrom > groupEnd) {
      throw new BadRequestException(
        'La fecha efectiva debe quedar dentro de la vigencia del grupo'
      );
    }
    if (effectiveFrom < current.effectiveFrom) {
      throw new BadRequestException(
        'La fecha efectiva no puede preceder al inicio del profesor principal vigente'
      );
    }
    if (
      target.id === current.teachingAssignmentId ||
      target.teacherId === current.teacherId
    ) {
      throw new ConflictException(
        'El profesor seleccionado ya es el profesor principal del grupo'
      );
    }
    if (target.academicYearId !== group.academicYearId) {
      throw new BadRequestException(
        'La asignación de destino pertenece a otro curso académico'
      );
    }
    if (target.subjectId !== group.subjectId) {
      throw new BadRequestException(
        'La asignación de destino corresponde a otra asignatura'
      );
    }
    if (
      target.status !== TeachingAssignmentStatus.ACTIVE ||
      !target.teacherActive
    ) {
      throw new ConflictException(
        'La asignación de destino y su profesor deben estar activos'
      );
    }
    if (target.yearArchived || group.yearArchived) {
      throw new ConflictException('El curso académico está archivado');
    }
    const targetStart = academicDateOnly(target.validFrom);
    const targetEnd = academicDateOnly(target.validTo);
    if (targetStart > effectiveFrom || targetEnd < groupEnd) {
      throw new ConflictException(
        'La vigencia de la asignación de destino no cubre el cambio y el resto de la vigencia del grupo'
      );
    }

    const [scopes, groupBaseClassGroupIds] = await Promise.all([
      this.loadTeachingAssignmentScopes(executor, target.id),
      this.loadGroupBaseClassGroupIds(executor, group.id),
    ]);
    const allowedBaseGroups = new Set(scopes.classGroupIds);
    if (groupBaseClassGroupIds.some(id => !allowedBaseGroups.has(id))) {
      throw new ConflictException(
        'La asignación de destino no autoriza todos los grupos base vinculados'
      );
    }
    if (scopes.timeSlotIds.length) {
      const [sessionRows, slotRows] = await Promise.all([
        executor.query(
          `SELECT ss."timeSlotId",
                COALESCE(ss."startTime", legacy_slot."startTime") AS "startTime",
                COALESCE(ss."endTime", legacy_slot."endTime") AS "endTime"
         FROM schedule_sessions ss
         LEFT JOIN time_slots legacy_slot ON legacy_slot.id = ss."timeSlotId"
         WHERE ss."subjectAssignmentId" = $1
           AND COALESCE(ss.status, 'active') IN ('draft','active')
           AND ss."isActive" = true AND ss."endDate" >= $2::date
         FOR SHARE OF ss`,
          [group.id, effectiveFrom]
        ),
        executor.query(
          `SELECT id AS "timeSlotId", "startTime", "endTime"
             FROM time_slots
            WHERE id = ANY($1::uuid[]) AND "isActive" = true
            FOR SHARE`,
          [scopes.timeSlotIds]
        ),
      ]);
      const invalidSession = sessionRows.some(
        session =>
          (session.timeSlotId &&
            !scopes.timeSlotIds.includes(session.timeSlotId)) ||
          !isAcademicClockIntervalCovered(
            session.startTime,
            session.endTime,
            slotRows
          )
      );
      if (invalidSession) {
        throw new ConflictException(
          'La asignación de destino no cubre todos los intervalos horarios del grupo'
        );
      }
    }
    if (scopes.classroomIds.length) {
      const rows = await executor.query(
        `SELECT 1 FROM schedule_sessions ss
         WHERE ss."subjectAssignmentId" = $1
           AND COALESCE(ss.status, 'active') IN ('draft','active')
           AND ss."isActive" = true AND ss."endDate" >= $3::date
           AND NOT (ss."classroomId" = ANY($2::uuid[]))
         LIMIT 1`,
        [group.id, scopes.classroomIds, effectiveFrom]
      );
      if (rows[0]) {
        throw new ConflictException(
          'La asignación de destino no autoriza todas las aulas del grupo'
        );
      }
    }
  }

  private async previewPrimaryTeacherConflicts(
    executor: EntityManager,
    group: GroupRow,
    targetTeacherId: string,
    effectiveFrom: string,
    patterns: EffectiveSchedulePattern[]
  ): Promise<AcademicConflictRecord[]> {
    const effectiveTo = this.dayAfter(this.groupEnd(group));
    const relevantPatterns = patterns.filter(
      pattern =>
        pattern.subjectAssignmentId === group.id ||
        pattern.teacherIds.includes(targetTeacherId) ||
        (pattern.teacherWindows || []).some(
          window => window.id === targetTeacherId
        ) ||
        (pattern.occurrenceOverrides || []).some(override =>
          (override.teacherIds || []).includes(targetTeacherId)
        )
    );
    const simulated = relevantPatterns
      .map(pattern => {
        if (pattern.subjectAssignmentId !== group.id) return pattern;
        const teacherWindows = [
          ...(pattern.teacherWindows || []),
          { id: targetTeacherId, effectiveFrom, effectiveTo },
        ].sort((left, right) =>
          `${left.id}:${left.effectiveFrom}:${
            left.effectiveTo || ''
          }`.localeCompare(
            `${right.id}:${right.effectiveFrom}:${right.effectiveTo || ''}`
          )
        );
        return { ...pattern, teacherWindows };
      })
      .sort((left, right) => left.sessionId.localeCompare(right.sessionId));
    const targetPatterns = simulated.filter(
      item => item.subjectAssignmentId === group.id
    );
    const authorizations = await this.loadPrimaryTeacherConflictAuthorizations(
      executor,
      group.academicYearId,
      effectiveFrom
    );
    const conflicts: AcademicConflictRecord[] = [];
    for (const candidate of targetPatterns) {
      conflicts.push(
        ...this.conflictEngine
          .detectConflicts(candidate, simulated, authorizations)
          .filter(
            item =>
              item.type === ConflictResourceType.TEACHER &&
              item.resourceId === targetTeacherId &&
              item.overlapDate >= effectiveFrom &&
              item.overlapDate < effectiveTo
          )
      );
    }
    const deduplicated = new Map<string, AcademicConflictRecord>();
    for (const conflict of conflicts) {
      const sessions = [
        conflict.candidateSessionId,
        conflict.existingSessionId,
      ].sort();
      const key = `${conflict.resourceId}:${sessions.join(':')}:${
        conflict.overlapDate
      }`;
      if (!deduplicated.has(key)) deduplicated.set(key, conflict);
    }
    return [...deduplicated.values()].sort((left, right) =>
      `${left.overlapDate}:${left.startTime}:${left.existingSessionId}:${left.candidateSessionId}`.localeCompare(
        `${right.overlapDate}:${right.startTime}:${right.existingSessionId}:${right.candidateSessionId}`
      )
    );
  }

  private async loadPrimaryTeacherConflictAuthorizations(
    executor: EntityManager,
    academicYearId: string,
    effectiveFrom: string
  ): Promise<ConflictAuthorization[]> {
    const rows = await executor.query(
      `SELECT id, "resourceType", "resourceId", "subjectAssignmentId",
              "conflictingSubjectAssignmentId", "validFrom", "validTo"
       FROM academic_conflict_exceptions
       WHERE "academicYearId" = $1 AND status = 'approved' AND "validTo" >= $2::date`,
      [academicYearId, effectiveFrom]
    );
    return rows.map(row => ({
      ...row,
      validFrom: academicDateOnly(row.validFrom),
      validTo: academicDateOnly(row.validTo),
    }));
  }

  private async closeCurrentPrimaryTeacher(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    group: GroupRow,
    current: PrimaryTeacherState,
    effectiveFrom: string
  ): Promise<any> {
    const sameDay = effectiveFrom === current.effectiveFrom;
    if (current.legacy) {
      const rows = await manager.query(
        `INSERT INTO subject_group_teachers
           ("subjectAssignmentId", "teacherId", role, "effectiveFrom", "effectiveTo",
            status, "createdByUserId")
         VALUES ($1,$2,'primary',$3,$4,$5,$6)
         RETURNING *`,
        [
          group.id,
          current.teacherId,
          current.effectiveFrom,
          sameDay ? null : effectiveFrom,
          sameDay ? 'revoked' : 'ended',
          actor.id,
        ]
      );
      return rows[0];
    }
    const rows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_group_teachers
       SET status = $2, "effectiveTo" = $3, "updatedAt" = now()
       WHERE id = $1 AND role = 'primary' AND status = 'active' AND "effectiveTo" IS NULL
       RETURNING *`,
        [
          current.id,
          sameDay ? 'revoked' : 'ended',
          sameDay ? null : effectiveFrom,
        ]
      )
    );
    if (!rows[0]) {
      throw new ConflictException(
        'El vínculo del profesor principal cambió durante la operación'
      );
    }
    return rows[0];
  }

  private groupStart(group: GroupRow): string {
    return group.validFrom
      ? academicDateOnly(group.validFrom)
      : academicDateOnly(group.yearStartDate);
  }

  private groupEnd(group: GroupRow): string {
    return group.validTo
      ? academicDateOnly(group.validTo)
      : academicDateOnly(group.yearEndDate);
  }

  private async finishTeacherCommand(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    group: GroupRow,
    teacherLink: any,
    previous: any | null,
    action: 'assigned' | 'updated' | 'ended',
    reason: string,
    effectiveAt: string,
    idempotency: IdempotencyState
  ) {
    const groupRows = academicMutationRows<any>(
      await manager.query(
        `UPDATE subject_assignments
       SET "organizationVersion" = "organizationVersion" + 1, "updatedAt" = now()
       WHERE id = $1 AND "organizationVersion" = $2
       RETURNING "organizationVersion"`,
        [group.id, group.organizationVersion]
      )
    );
    if (!groupRows[0])
      this.throwVersionConflict('grupo docente', group.organizationVersion);
    const groupVersion = groupRows[0].organizationVersion;
    const correlationId = this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'subject_group_teacher',
      entityId: teacherLink.id,
      action: `teacher_${action}`,
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: group.academicYearId,
      reason,
      previousValue: previous ? this.teacherAuditValue(previous) : null,
      newValue: this.teacherAuditValue(teacherLink),
      effectiveAt,
      correlationId,
      subjectAssignmentId: group.id,
    });
    const teacherUserRows = await manager.query(
      `SELECT "userId" FROM teachers WHERE id = $1`,
      [teacherLink.teacherId]
    );
    const response = { teacherLink, groupVersion, correlationId };
    return this.finishCommand(manager, idempotency, response, {
      aggregateType: 'group_teacher',
      aggregateId: teacherLink.id,
      eventType: `academic.group_teacher.${action}`,
      action,
      version: groupVersion,
      effectiveAt,
      correlationId,
      recipientUserIds: await this.loadGroupRecipientIds(
        manager,
        [group.id],
        [actor.id, teacherUserRows[0]?.userId]
      ),
    });
  }

  private async assertTeacherAssignmentConflicts(
    manager: EntityManager,
    group: GroupRow,
    teacherId: string,
    effectiveFrom: string,
    effectiveTo: string | null
  ): Promise<void> {
    const patterns = await this.schedules.loadPatterns(
      group.academicYearId,
      null,
      [group.id],
      manager
    );
    for (const pattern of patterns) {
      const impact = await this.schedules.previewEffectivePattern(
        pattern,
        pattern.sessionId,
        manager
      );
      const conflicts = impact.conflicts.filter(
        item =>
          item.type === 'teacher' &&
          item.resourceId === teacherId &&
          item.overlapDate >= effectiveFrom &&
          (!effectiveTo || item.overlapDate < effectiveTo) &&
          item.blocking
      );
      if (conflicts.length) {
        throw new ConflictException({
          message:
            'La asignación del profesor genera incompatibilidades horarias',
          code: 'ACADEMIC_GROUP_TEACHER_CONFLICT',
          conflicts,
        });
      }
    }
  }

  private async assertGroupEditor(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    group: GroupRow
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) return;
    if (
      actor.role !== UserRole.TEACHER ||
      !group.teachingAssignmentId ||
      group.authorizationTeacherUserId !== actor.id ||
      group.authorizationStatus !== TeachingAssignmentStatus.ACTIVE ||
      !group.canCreateGroups
    ) {
      throw new ForbiddenException(
        'La asignación docente no autoriza a editar este grupo'
      );
    }
    const rows = await manager.query(
      `SELECT 1 FROM teaching_assignments ta
       JOIN teachers t ON t.id = ta."teacherId"
       WHERE ta.id = $1 AND t."userId" = $2 AND ta.status = 'active'
         AND ta."canCreateGroups" = true`,
      [group.teachingAssignmentId, actor.id]
    );
    if (!rows[0])
      throw new ForbiddenException(
        'La autorización para editar el grupo ha cambiado'
      );
  }

  private async loadTeachingAssignment(
    manager: EntityManager,
    id: string,
    lock: boolean
  ) {
    const rows = await manager.query(
      `SELECT ta.*, t."userId" AS "teacherUserId", u."isActive" AS "teacherActive",
              ay."startDate" AS "yearStartDate", ay."endDate" AS "yearEndDate",
              ay."isArchived" AS "yearArchived"
       FROM teaching_assignments ta
       JOIN teachers t ON t.id = ta."teacherId"
       JOIN users u ON u.id = t."userId"
       JOIN academic_years ay ON ay.id = ta."academicYearId"
       WHERE ta.id = $1 ${lock ? 'FOR UPDATE OF ta' : ''}`,
      [id]
    );
    if (!rows[0])
      throw new NotFoundException('Asignación docente no encontrada');
    return rows[0];
  }

  private async loadGroup(
    manager: EntityManager,
    id: string,
    lock: boolean
  ): Promise<GroupRow> {
    const rows = await manager.query(
      `SELECT sa.id, sa.name, sa."subjectId", sa."teacherId", sa."academicYearId",
              sa."teachingAssignmentId", sa."organizationStatus", sa."organizationVersion",
              sa."validFrom", sa."validTo", sa."weeklyHours",
              ay."startDate" AS "yearStartDate", ay."endDate" AS "yearEndDate",
              ay."isArchived" AS "yearArchived",
              ta.status AS "authorizationStatus", ta."validFrom" AS "authorizationValidFrom",
              ta."validTo" AS "authorizationValidTo", ta."canCreateGroups",
              authorization_teacher."userId" AS "authorizationTeacherUserId"
       FROM subject_assignments sa
       JOIN academic_years ay ON ay.id = sa."academicYearId"
       LEFT JOIN teaching_assignments ta ON ta.id = sa."teachingAssignmentId"
       LEFT JOIN teachers authorization_teacher ON authorization_teacher.id = ta."teacherId"
       WHERE sa.id = $1 ${lock ? 'FOR UPDATE OF sa' : ''}`,
      [id]
    );
    if (!rows[0]) throw new NotFoundException('Grupo docente no encontrado');
    return rows[0];
  }

  private async loadTeachingAssignmentScopes(
    manager: EntityManager,
    assignmentId: string
  ) {
    const rows = await manager.query(
      `SELECT
         ARRAY(SELECT "classGroupId" FROM teaching_assignment_class_groups
               WHERE "teachingAssignmentId" = $1 ORDER BY "classGroupId") AS "classGroupIds",
         ARRAY(SELECT "timeSlotId" FROM teaching_assignment_time_slots
               WHERE "teachingAssignmentId" = $1 ORDER BY "timeSlotId") AS "timeSlotIds",
         ARRAY(SELECT "classroomId" FROM teaching_assignment_classrooms
               WHERE "teachingAssignmentId" = $1 ORDER BY "classroomId") AS "classroomIds"`,
      [assignmentId]
    );
    return {
      classGroupIds: rows[0]?.classGroupIds || [],
      timeSlotIds: rows[0]?.timeSlotIds || [],
      classroomIds: rows[0]?.classroomIds || [],
    };
  }

  private async replaceTeachingAssignmentScope(
    manager: EntityManager,
    assignmentId: string,
    suffix: 'class_groups' | 'time_slots' | 'classrooms',
    column: 'classGroupId' | 'timeSlotId' | 'classroomId',
    ids: string[]
  ) {
    await manager.query(
      `DELETE FROM teaching_assignment_${suffix} WHERE "teachingAssignmentId" = $1`,
      [assignmentId]
    );
    if (ids.length) {
      await manager.query(
        `INSERT INTO teaching_assignment_${suffix} ("teachingAssignmentId", "${column}")
         SELECT $1, unnest($2::uuid[])`,
        [assignmentId, ids]
      );
    }
  }

  private async assertAssignmentScopeReferences(
    manager: EntityManager,
    academicYearId: string,
    subjectId: string,
    next: any
  ) {
    const classRows = next.classGroupIds.length
      ? await manager.query(
          `SELECT count(*)::int AS count FROM class_groups
           WHERE id = ANY($1::uuid[]) AND "academicYearId" = $2`,
          [next.classGroupIds, academicYearId]
        )
      : [{ count: 0 }];
    if (classRows[0].count !== next.classGroupIds.length) {
      throw new BadRequestException(
        'El alcance contiene grupos base inexistentes o de otro curso'
      );
    }
    if (next.classGroupIds.length) {
      const subjectRows = await manager.query(
        `SELECT "courseId" FROM subjects WHERE id = $1`,
        [subjectId]
      );
      const subjectCourseId = subjectRows[0]?.courseId;
      if (subjectCourseId) {
        const compatibleGroups = await manager.query(
          `SELECT count(DISTINCT cg.id)::int AS count
           FROM class_groups cg
           WHERE cg.id = ANY($1::uuid[]) AND cg."academicYearId" = $2
             AND EXISTS (
               SELECT 1 FROM class_group_courses cgc
               WHERE cgc."classGroupId" = cg.id AND cgc."courseId" = $3
             )`,
          [next.classGroupIds, academicYearId, subjectCourseId]
        );
        if (
          Number(compatibleGroups[0]?.count || 0) !== next.classGroupIds.length
        ) {
          throw new BadRequestException(
            'Todos los grupos base deben pertenecer al curso de la asignatura'
          );
        }
      }
    }
    const slotRows = next.timeSlotIds.length
      ? await manager.query(
          `SELECT count(*)::int AS count FROM time_slots
           WHERE id = ANY($1::uuid[]) AND "isActive" = true`,
          [next.timeSlotIds]
        )
      : [{ count: 0 }];
    if (slotRows[0].count !== next.timeSlotIds.length) {
      throw new BadRequestException(
        'El alcance contiene franjas inactivas o inexistentes'
      );
    }
    const roomRows = next.classroomIds.length
      ? await manager.query(
          `SELECT count(*)::int AS count FROM classrooms
           WHERE id = ANY($1::uuid[]) AND "isActive" = true`,
          [next.classroomIds]
        )
      : [{ count: 0 }];
    if (roomRows[0].count !== next.classroomIds.length) {
      throw new BadRequestException(
        'El alcance contiene aulas inactivas o inexistentes'
      );
    }
  }

  private async assertAssignmentUsageCompatible(
    manager: EntityManager,
    assignmentId: string,
    next: any
  ) {
    const invalidDateRows = await manager.query(
      `SELECT id FROM subject_assignments
       WHERE "teachingAssignmentId" = $1 AND "organizationStatus" <> 'archived'
         AND ("validFrom" < $2 OR "validTo" > $3)
       LIMIT 1`,
      [assignmentId, next.validFrom, next.validTo]
    );
    if (invalidDateRows[0]) {
      throw new ConflictException(
        'La nueva vigencia no contiene todos los grupos vinculados'
      );
    }
    const invalidClassRows = await manager.query(
      `SELECT 1 FROM subject_assignment_class_groups links
       JOIN subject_assignments sa ON sa.id = links."subjectAssignmentId"
       WHERE sa."teachingAssignmentId" = $1 AND sa."organizationStatus" <> 'archived'
         AND NOT (links."classGroupId" = ANY($2::uuid[]))
       LIMIT 1`,
      [assignmentId, next.classGroupIds]
    );
    if (invalidClassRows[0]) {
      throw new ConflictException(
        'El nuevo alcance excluye un grupo base ya utilizado'
      );
    }
    if (next.timeSlotIds.length) {
      // La fila de la asignación docente ya está bloqueada por el flujo que
      // llama a este método. No bloqueamos aquí las sesiones en orden inverso:
      // un escritor de horario toma primero sus recursos/sesión y después esa
      // asignación para revalidar el alcance. Así evitamos un interbloqueo y el
      // último en obtener la asignación siempre valida el estado ya confirmado.
      const [sessionRows, slotRows] = await Promise.all([
        manager.query(
          `SELECT ss."timeSlotId",
                COALESCE(ss."startTime", legacy_slot."startTime") AS "startTime",
                COALESCE(ss."endTime", legacy_slot."endTime") AS "endTime"
         FROM schedule_sessions ss
         JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
         LEFT JOIN time_slots legacy_slot ON legacy_slot.id = ss."timeSlotId"
         WHERE sa."teachingAssignmentId" = $1 AND ss.status IN ('draft','active')`,
          [assignmentId]
        ),
        manager.query(
          `SELECT id AS "timeSlotId", "startTime", "endTime"
             FROM time_slots
            WHERE id = ANY($1::uuid[]) AND "isActive" = true
            FOR SHARE`,
          [next.timeSlotIds]
        ),
      ]);
      const invalidSession = sessionRows.some(
        session =>
          (session.timeSlotId &&
            !next.timeSlotIds.includes(session.timeSlotId)) ||
          !isAcademicClockIntervalCovered(
            session.startTime,
            session.endTime,
            slotRows
          )
      );
      if (invalidSession)
        throw new ConflictException(
          'El nuevo alcance no cubre un intervalo horario ya utilizado'
        );
    }
    if (next.classroomIds.length) {
      const rows = await manager.query(
        `SELECT 1 FROM schedule_sessions ss
         JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
         WHERE sa."teachingAssignmentId" = $1 AND ss.status IN ('draft','active')
           AND NOT (ss."classroomId" = ANY($2::uuid[])) LIMIT 1`,
        [assignmentId, next.classroomIds]
      );
      if (rows[0])
        throw new ConflictException(
          'El nuevo alcance excluye un aula ya utilizada'
        );
    }
  }

  private async assertGroupBaseScopes(
    manager: EntityManager,
    group: GroupRow,
    ids: string[]
  ) {
    if (group.teachingAssignmentId) {
      const allowedRows = await manager.query(
        `SELECT "classGroupId" FROM teaching_assignment_class_groups
         WHERE "teachingAssignmentId" = $1`,
        [group.teachingAssignmentId]
      );
      const allowed = new Set(allowedRows.map(row => row.classGroupId));
      if (ids.some(id => !allowed.has(id))) {
        throw new ForbiddenException(
          'Se ha incluido un grupo base no autorizado'
        );
      }
    }
    if (ids.length) {
      const rows = await manager.query(
        `SELECT count(*)::int AS count FROM class_groups
         WHERE id = ANY($1::uuid[]) AND "academicYearId" = $2`,
        [ids, group.academicYearId]
      );
      if (rows[0].count !== ids.length) {
        throw new BadRequestException(
          'La selección contiene grupos base inexistentes o de otro curso'
        );
      }
    }
  }

  private async assertGroupChildrenFitValidity(
    manager: EntityManager,
    groupId: string,
    validFrom: string,
    validTo: string
  ) {
    const rows = await manager.query(
      `SELECT
         EXISTS(SELECT 1 FROM schedule_sessions ss
                WHERE ss."subjectAssignmentId" = $1 AND ss.status <> 'archived'
                  AND (ss."startDate" < $2 OR ss."endDate" > $3)) AS "sessionOutside",
         EXISTS(SELECT 1 FROM subject_group_memberships m
                WHERE m."subjectAssignmentId" = $1 AND m.status IN ('active','ended')
                  AND (m."effectiveFrom" < $2 OR
                       (m."effectiveTo" IS NOT NULL AND m."effectiveTo" > ($3::date + 1)))) AS "membershipOutside",
         EXISTS(SELECT 1 FROM subject_group_teachers t
                WHERE t."subjectAssignmentId" = $1 AND t.status IN ('active','ended')
                  AND (t."effectiveFrom" < $2 OR
                       (t."effectiveTo" IS NOT NULL AND t."effectiveTo" > ($3::date + 1)))) AS "teacherOutside"`,
      [groupId, validFrom, validTo]
    );
    if (
      rows[0]?.sessionOutside ||
      rows[0]?.membershipOutside ||
      rows[0]?.teacherOutside
    ) {
      throw new ConflictException(
        'La nueva vigencia dejaría actividad histórica fuera del grupo'
      );
    }
  }

  private async assertGroupTerminalReady(
    manager: EntityManager,
    groupId: string
  ) {
    const rows = await manager.query(
      `SELECT
         EXISTS(SELECT 1 FROM subject_group_memberships
                WHERE "subjectAssignmentId" = $1 AND status = 'active') AS "activeMemberships",
         EXISTS(SELECT 1 FROM schedule_sessions
                WHERE "subjectAssignmentId" = $1 AND status IN ('draft','active')) AS "activeSessions",
         EXISTS(SELECT 1 FROM subject_group_teachers
                WHERE "subjectAssignmentId" = $1 AND role <> 'primary' AND status = 'active') AS "activeAdditionalTeachers"`,
      [groupId]
    );
    if (
      rows[0]?.activeMemberships ||
      rows[0]?.activeSessions ||
      rows[0]?.activeAdditionalTeachers
    ) {
      throw new ConflictException({
        message: 'Cierre primero alumnado, sesiones y profesorado adicional',
        code: 'GROUP_NOT_READY_FOR_TERMINAL_STATE',
      });
    }
  }

  private async assertTeachingAssignmentHasNoActiveDependants(
    manager: EntityManager,
    assignmentId: string
  ) {
    const rows = await manager.query(
      `SELECT
         count(DISTINCT sa.id) FILTER (
           WHERE sa."organizationStatus" IN ('legacy','draft','active')
         )::int AS "activeGroups",
         count(DISTINCT ss.id) FILTER (
           WHERE ss."isActive" = true AND COALESCE(ss.status, 'active') IN ('draft','active')
         )::int AS "activeSessions"
       FROM subject_assignments sa
       LEFT JOIN schedule_sessions ss ON ss."subjectAssignmentId" = sa.id
       WHERE sa."teachingAssignmentId" = $1`,
      [assignmentId]
    );
    const activeGroups = Number(rows[0]?.activeGroups || 0);
    const activeSessions = Number(rows[0]?.activeSessions || 0);
    if (activeGroups || activeSessions) {
      throw new ConflictException({
        message:
          'Finalice la actividad dependiente antes de suspender o archivar la asignación',
        code: 'TEACHING_ASSIGNMENT_HAS_ACTIVE_DEPENDENCIES',
        affected: { groups: activeGroups, sessions: activeSessions },
      });
    }
  }

  private async assertTeacherActive(manager: EntityManager, teacherId: string) {
    const rows = await manager.query(
      `SELECT 1 FROM teachers t JOIN users u ON u.id = t."userId"
       WHERE t.id = $1 AND u."isActive" = true`,
      [teacherId]
    );
    if (!rows[0]) throw new NotFoundException('Profesor activo no encontrado');
  }

  private assertTeacherWindow(
    group: GroupRow,
    effectiveFrom: string,
    effectiveTo: string | null
  ) {
    const outerStart = academicDateOnly(group.validFrom);
    const outerEndExclusive = this.dayAfter(academicDateOnly(group.validTo));
    if (effectiveFrom < outerStart || effectiveFrom >= outerEndExclusive) {
      throw new BadRequestException(
        'El inicio docente debe quedar dentro de la vigencia del grupo'
      );
    }
    if (
      effectiveTo &&
      (effectiveTo <= effectiveFrom || effectiveTo > outerEndExclusive)
    ) {
      throw new BadRequestException(
        'El final docente debe ser posterior al inicio y quedar dentro del grupo'
      );
    }
  }

  private async assertNoTeacherWindowOverlap(
    manager: EntityManager,
    groupId: string,
    teacherId: string,
    role: string,
    effectiveFrom: string,
    effectiveTo: string | null,
    excludeId?: string
  ) {
    const rows = await manager.query(
      `SELECT id FROM subject_group_teachers
       WHERE "subjectAssignmentId" = $1 AND "teacherId" = $2 AND role = $3
         AND status = 'active' AND ($6::uuid IS NULL OR id <> $6)
         AND daterange("effectiveFrom", COALESCE("effectiveTo", 'infinity'::date), '[)') &&
             daterange($4::date, COALESCE($5::date, 'infinity'::date), '[)')
       LIMIT 1`,
      [groupId, teacherId, role, effectiveFrom, effectiveTo, excludeId || null]
    );
    if (rows[0])
      throw new ConflictException(
        'Ya existe una asignación docente solapada con el mismo rol'
      );
  }

  private async loadGroupBaseClassGroupIds(
    manager: EntityManager,
    groupId: string
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT "classGroupId" FROM subject_assignment_class_groups
       WHERE "subjectAssignmentId" = $1 ORDER BY "classGroupId"`,
      [groupId]
    );
    return rows.map(row => row.classGroupId);
  }

  private async loadAssignmentGroupIds(
    manager: EntityManager,
    assignmentId: string
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT id FROM subject_assignments WHERE "teachingAssignmentId" = $1 ORDER BY id`,
      [assignmentId]
    );
    return rows.map(row => row.id);
  }

  private async loadGroupRecipientIds(
    manager: EntityManager,
    groupIds: string[],
    extras: Array<string | null | undefined> = []
  ): Promise<string[]> {
    const cleanExtras = extras.filter(Boolean) as string[];
    if (!groupIds.length) return [...new Set(cleanExtras)];
    const rows = await manager.query(
      `SELECT id FROM (
         SELECT t."userId" AS id
         FROM subject_assignments sa JOIN teachers t ON t.id = sa."teacherId"
         WHERE sa.id = ANY($1::uuid[])
         UNION
         SELECT t."userId"
         FROM subject_group_teachers sgt JOIN teachers t ON t.id = sgt."teacherId"
         WHERE sgt."subjectAssignmentId" = ANY($1::uuid[]) AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= current_date
           AND (sgt."effectiveTo" IS NULL OR current_date < sgt."effectiveTo")
         UNION
         SELECT st."userId"
         FROM subject_group_memberships m JOIN students st ON st.id = m."studentId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
         UNION
         SELECT f."primaryContactId"
         FROM subject_group_memberships m
         JOIN family_students fs ON fs."studentId" = m."studentId"
         JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
         UNION
         SELECT f."secondaryContactId"
         FROM subject_group_memberships m
         JOIN family_students fs ON fs."studentId" = m."studentId"
         JOIN families f ON f.id = fs."familyId"
         WHERE m."subjectAssignmentId" = ANY($1::uuid[]) AND m.status = 'active'
           AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [groupIds]
    );
    return [...new Set([...cleanExtras, ...rows.map(row => row.id)])];
  }

  private async loadMembershipRecipientIds(
    manager: EntityManager,
    groupId: string,
    studentId: string,
    actorId: string
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT id FROM (
         SELECT st."userId" AS id FROM students st WHERE st.id = $1
         UNION
         SELECT f."primaryContactId" FROM family_students fs
           JOIN families f ON f.id = fs."familyId" WHERE fs."studentId" = $1
         UNION
         SELECT f."secondaryContactId" FROM family_students fs
           JOIN families f ON f.id = fs."familyId" WHERE fs."studentId" = $1
           AND f."secondaryContactId" IS NOT NULL
       ) recipients WHERE id IS NOT NULL`,
      [studentId]
    );
    return this.loadGroupRecipientIds(
      manager,
      [groupId],
      [actorId, ...rows.map(row => row.id)]
    );
  }

  private async finishCommand(
    manager: EntityManager,
    idempotency: IdempotencyState,
    response: any,
    event: {
      aggregateType: string;
      aggregateId: string;
      eventType: string;
      action: string;
      version: number;
      effectiveAt: string;
      correlationId: string;
      recipientUserIds: string[];
    }
  ) {
    await this.commands.enqueue(manager, {
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      dedupeKey: `${event.correlationId}:${event.aggregateType}:${event.action}`,
      payload: {
        recipientUserIds: event.recipientUserIds,
        update: {
          entityType: event.aggregateType,
          entityId: event.aggregateId,
          action: event.action,
          version: event.version,
          effectiveAt: event.effectiveAt,
          correlationId: event.correlationId,
        },
      },
    });
    await this.commands.completeIdempotent(manager, idempotency, response);
    return response;
  }

  private assignmentAuditValue(value: any, scopes: any) {
    return {
      status: value.status,
      validFrom: academicDateOnly(value.validFrom),
      validTo: academicDateOnly(value.validTo),
      canCreateGroups: Boolean(value.canCreateGroups),
      canManageMemberships: Boolean(value.canManageMemberships),
      canManageSchedule: Boolean(value.canManageSchedule),
      classGroupIds: scopes.classGroupIds,
      timeSlotIds: scopes.timeSlotIds,
      classroomIds: scopes.classroomIds,
      version: value.version,
    };
  }

  private teacherAuditValue(value: any) {
    return {
      teacherId: value.teacherId,
      role: value.role,
      effectiveFrom: academicDateOnly(value.effectiveFrom),
      effectiveTo: value.effectiveTo
        ? academicDateOnly(value.effectiveTo)
        : null,
      status: value.status,
    };
  }

  private assertTeachingAssignmentTransition(
    current: TeachingAssignmentStatus,
    target: AssignmentTargetStatus
  ) {
    const allowed: Record<AssignmentTargetStatus, TeachingAssignmentStatus[]> =
      {
        [TeachingAssignmentStatus.ACTIVE]: [
          TeachingAssignmentStatus.DRAFT,
          TeachingAssignmentStatus.SUSPENDED,
        ],
        [TeachingAssignmentStatus.SUSPENDED]: [TeachingAssignmentStatus.ACTIVE],
        [TeachingAssignmentStatus.ARCHIVED]: [
          TeachingAssignmentStatus.DRAFT,
          TeachingAssignmentStatus.SUSPENDED,
          TeachingAssignmentStatus.ENDED,
        ],
      };
    if (!allowed[target].includes(current)) {
      throw new ConflictException(
        `La transición ${current} → ${target} no está permitida`
      );
    }
  }

  private assertMutableGroup(group: GroupRow) {
    if (group.yearArchived)
      throw new ConflictException('El curso académico está archivado');
    if (
      [TeachingGroupStatus.FINALIZED, TeachingGroupStatus.ARCHIVED].includes(
        group.organizationStatus
      )
    ) {
      throw new ConflictException(
        'El grupo finalizado o archivado es de solo lectura'
      );
    }
  }

  private assertVersioned(dto: {
    expectedVersion: number;
    reason: string;
  }): string {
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

  private assertAnyField(dto: object, fields: string[]) {
    const values = dto as Record<string, unknown>;
    if (!fields.some(field => values[field] !== undefined)) {
      throw new BadRequestException('No se ha indicado ningún cambio');
    }
  }

  private assertExpectedVersion(
    expected: number,
    current: number,
    entity: string
  ) {
    if (Number(expected) !== Number(current))
      this.throwVersionConflict(entity, current);
  }

  private throwVersionConflict(entity: string, currentVersion: number): never {
    throw new ConflictException({
      message: `La ${entity} fue modificada por otra persona`,
      code: 'VERSION_CONFLICT',
      currentVersion: Number(currentVersion),
    });
  }

  private assertAdmin(actor: AuthenticatedAcademicActor, message: string) {
    if (actor.role !== UserRole.ADMIN) throw new ForbiddenException(message);
  }

  private assertDateRange(
    start: string,
    end: string,
    outerStart: string,
    outerEnd: string
  ) {
    if (!start || !end || end < start)
      throw new BadRequestException('La vigencia no es válida');
    if (start < outerStart || end > outerEnd) {
      throw new BadRequestException(
        'La vigencia debe quedar dentro del periodo autorizado'
      );
    }
  }

  private assertImmediateEffectiveDate(
    actor: AuthenticatedAcademicActor,
    value: string
  ) {
    if (!value) throw new BadRequestException('Debe indicar la fecha efectiva');
    const today = todayAtSchool();
    if (value > today) {
      throw new BadRequestException(
        'No se puede programar un cambio futuro sin un planificador de estados'
      );
    }
    if (actor.role === UserRole.TEACHER && value < today) {
      throw new ForbiddenException(
        'Solo administración puede realizar cambios retroactivos'
      );
    }
  }

  private normalizedIds(ids: string[]): string[] {
    return [...new Set(ids || [])].sort();
  }

  private dayAfter(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  }
}
