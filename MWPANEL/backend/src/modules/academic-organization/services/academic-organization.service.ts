import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { FamilyAccessService } from '../../../common/family-access/family-access.service';
import { academicDateOnly, todayAtSchool } from '../academic-date.util';
import {
  CreateTeachingAssignmentDto,
  CreateTeachingGroupDto,
} from '../dto/academic-organization.dto';
import {
  AuthenticatedAcademicActor,
  TeachingAssignmentStatus,
} from '../academic-organization.types';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  normalizeAcademicReason,
} from './academic-command-support.service';
import {
  AcademicQueryExecutor,
  AcademicScheduleQueryService,
} from './academic-schedule-query.service';

interface ListOptions {
  academicYearId: string;
  status?: string;
  selectedStudentId?: string;
  limit?: number;
  offset?: number;
}

/**
 * Internal-only command behavior. Public DTOs cannot suppress notifications;
 * this exists for historical repair transactions that create and immediately
 * finalize context without announcing a new live class to the teacher.
 */
interface AcademicCreationCommandOptions {
  suppressNotifications?: boolean;
}

@Injectable()
export class AcademicOrganizationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService,
    private readonly schedules: AcademicScheduleQueryService,
    private readonly familyAccess: FamilyAccessService
  ) {}

  async getSummary(actor: AuthenticatedAcademicActor, options: ListOptions) {
    const groupIds = await this.getScopedGroupIds(
      actor,
      options.academicYearId,
      options.selectedStudentId
    );
    const groupFilter = groupIds === null ? '' : `AND sa.id = ANY($2::uuid[])`;
    const params =
      groupIds === null
        ? [options.academicYearId]
        : [options.academicYearId, groupIds];
    const countRows = await this.dataSource.query(
      `SELECT count(DISTINCT sa.id)::int AS groups,
         count(DISTINCT m.id) FILTER (WHERE m.status = 'active')::int AS "activeMemberships",
         count(DISTINCT ss.id) FILTER (WHERE COALESCE(ss.status, 'active') IN ('draft','active'))::int AS sessions
       FROM subject_assignments sa
       LEFT JOIN subject_group_memberships m ON m."subjectAssignmentId" = sa.id
       LEFT JOIN schedule_sessions ss ON ss."subjectAssignmentId" = sa.id
       WHERE sa."academicYearId" = $1 AND sa."organizationStatus" <> 'archived' ${groupFilter}`,
      params
    );
    const teachingCountRows =
      actor.role === UserRole.ADMIN
        ? await this.dataSource.query(
            `SELECT count(*)::int AS count FROM teaching_assignments
           WHERE "academicYearId" = $1 AND status <> 'archived'`,
            [options.academicYearId]
          )
        : actor.role === UserRole.TEACHER
        ? await this.dataSource.query(
            `SELECT count(*)::int AS count FROM teaching_assignments ta
           WHERE ta."academicYearId" = $1 AND ta.status <> 'archived'
             AND ta."teacherId" IN (SELECT id FROM teachers WHERE "userId" = $2)`,
            [options.academicYearId, actor.id]
          )
        : [{ count: 0 }];
    const transferParams =
      groupIds === null
        ? [options.academicYearId]
        : [options.academicYearId, groupIds];
    const transferRows = await this.dataSource.query(
      `SELECT count(*)::int AS count
       FROM academic_transfer_requests tr
       WHERE tr."academicYearId" = $1 AND tr.status = 'pending'
       ${
         groupIds === null
           ? ''
           : 'AND tr."targetSubjectAssignmentId" = ANY($2::uuid[])'
       }`,
      transferParams
    );
    const issueRows =
      actor.role === UserRole.ADMIN
        ? await this.dataSource.query(
            `SELECT count(*)::int AS count
               FROM academic_membership_migration_issues issue
               JOIN student_subject_assignments source_row
                 ON source_row.id = issue."sourceRecordId"
                AND issue."sourceTable" = 'student_subject_assignments'
              WHERE issue.status = 'open'
                AND source_row."academicYearId" = $1`,
            [options.academicYearId]
          )
        : [{ count: 0 }];
    const deadLetterRows =
      actor.role === UserRole.ADMIN
        ? await this.dataSource.query(
            `SELECT count(*)::int AS count FROM academic_outbox_events WHERE status = 'dead_letter'`
          )
        : [{ count: 0 }];
    const legacyRows = await this.dataSource.query(
      `SELECT count(*)::int AS count FROM subject_assignments sa
       WHERE sa."academicYearId" = $1 AND sa."organizationStatus" = 'legacy' ${groupFilter}`,
      params
    );
    const counts = {
      ...(countRows[0] || {
        teachingAssignments: 0,
        groups: 0,
        activeMemberships: 0,
        sessions: 0,
      }),
      teachingAssignments: teachingCountRows[0]?.count || 0,
      pendingTransfers: transferRows[0]?.count || 0,
      openMigrationIssues: issueRows[0]?.count || 0,
      deadLetterEvents: deadLetterRows[0]?.count || 0,
    };
    const warnings: Array<{ code: string; count: number; message: string }> =
      [];
    if (legacyRows[0]?.count) {
      warnings.push({
        code: 'LEGACY_GROUPS',
        count: legacyRows[0].count,
        message:
          'Hay grupos conservados en modo compatible pendientes de normalización.',
      });
    }
    if (counts.openMigrationIssues) {
      warnings.push({
        code: 'MEMBERSHIP_MIGRATION_ISSUES',
        count: counts.openMigrationIssues,
        message: 'Existen pertenencias legacy que requieren resolución manual.',
      });
    }
    if (counts.deadLetterEvents) {
      warnings.push({
        code: 'ACADEMIC_OUTBOX_DEAD_LETTER',
        count: counts.deadLetterEvents,
        message:
          'Hay actualizaciones académicas que agotaron sus reintentos y requieren revisión técnica.',
      });
    }
    return { academicYearId: options.academicYearId, counts, warnings };
  }

  async listTeachingAssignments(
    actor: AuthenticatedAcademicActor,
    academicYearId: string,
    options: { limit?: number; offset?: number } = {}
  ) {
    const params: unknown[] = [academicYearId];
    let scope = '';
    if (actor.role === UserRole.TEACHER) {
      params.push(actor.id);
      scope = `AND ta."teacherId" IN (SELECT id FROM teachers WHERE "userId" = $2)`;
    } else if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Este perfil no gestiona asignaciones docentes'
      );
    }
    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total
       FROM teaching_assignments ta
       WHERE ta."academicYearId" = $1 ${scope}`,
      params
    );
    const limit = Math.min(Math.max(options.limit || 50, 1), 100);
    const offset = Math.max(options.offset || 0, 0);
    const paginatedParams = [...params, limit, offset];
    const items = await this.dataSource.query(
      `SELECT ta.*, s.name AS "subjectName", s.color AS "subjectColor",
              s."courseId", c.name AS "courseName",
              t."userId" AS "teacherUserId",
              COALESCE(
                NULLIF(trim(concat(teacher_profile."firstName", ' ', teacher_profile."lastName")), ''),
                teacher_user.email,
                'Profesorado no disponible'
              ) AS "teacherDisplayName",
              COALESCE((SELECT jsonb_agg(x."classGroupId") FROM teaching_assignment_class_groups x
                        WHERE x."teachingAssignmentId" = ta.id), '[]'::jsonb) AS "classGroupIds",
              COALESCE((SELECT jsonb_agg(x."timeSlotId") FROM teaching_assignment_time_slots x
                        WHERE x."teachingAssignmentId" = ta.id), '[]'::jsonb) AS "timeSlotIds",
              COALESCE((SELECT jsonb_agg(x."classroomId") FROM teaching_assignment_classrooms x
                        WHERE x."teachingAssignmentId" = ta.id), '[]'::jsonb) AS "classroomIds"
       FROM teaching_assignments ta
       JOIN subjects s ON s.id = ta."subjectId"
       LEFT JOIN courses c ON c.id = s."courseId"
       JOIN teachers t ON t.id = ta."teacherId"
       JOIN users teacher_user ON teacher_user.id = t."userId"
       LEFT JOIN user_profiles teacher_profile ON teacher_profile."userId" = teacher_user.id
       WHERE ta."academicYearId" = $1 ${scope}
       ORDER BY s.name, ta."createdAt"
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      paginatedParams
    );
    return { items, total: Number(totalRows[0]?.total || 0), limit, offset };
  }

  async createTeachingAssignment(
    actor: AuthenticatedAcademicActor,
    dto: CreateTeachingAssignmentDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración puede autorizar una asignación docente'
      );
    }
    const normalizedDto = {
      ...dto,
      reason: normalizeAcademicReason(dto.reason),
    };
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_teaching_assignment',
        idempotencyKey,
        normalizedDto
      );
      if (idempotency.replay) return idempotency.replay;
      const response = await this.createTeachingAssignmentInTransaction(
        manager,
        actor,
        normalizedDto
      );
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  /**
   * Transaction-aware primitive shared by the standalone assignment command
   * and the atomic "class from timetable" workflow. The caller owns
   * idempotency and the surrounding transaction.
   */
  async createTeachingAssignmentInTransaction(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    dto: CreateTeachingAssignmentDto,
    correlationIdOverride?: string,
    commandOptions: AcademicCreationCommandOptions = {}
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración puede autorizar una asignación docente'
      );
    }
    const reason = normalizeAcademicReason(dto.reason);
    await this.commands.lockResources(manager, [
      `year:${dto.academicYearId}`,
      `teacher:${dto.teacherId}`,
      `subject:${dto.subjectId}`,
    ]);
    const reference = await this.validateTeachingAssignmentReferences(
      manager,
      dto
    );
    const normalizedClassGroupIds = [...(dto.classGroupIds || [])].sort();
    const normalizedTimeSlotIds = [...(dto.timeSlotIds || [])].sort();
    const normalizedClassroomIds = [...(dto.classroomIds || [])].sort();
    await this.assertNoEquivalentTeachingAssignment(manager, dto, {
      classGroupIds: normalizedClassGroupIds,
      timeSlotIds: normalizedTimeSlotIds,
      classroomIds: normalizedClassroomIds,
    });
    const rows = await manager.query(
      `INSERT INTO teaching_assignments
           ("academicYearId", "subjectId", "teacherId", "classGroupId",
            "validFrom", "validTo", status, "canCreateGroups",
            "canManageMemberships", "canManageSchedule", "createdByUserId")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
      [
        dto.academicYearId,
        dto.subjectId,
        dto.teacherId,
        normalizedClassGroupIds[0] || null,
        dto.validFrom,
        dto.validTo,
        dto.status || TeachingAssignmentStatus.DRAFT,
        dto.canCreateGroups || false,
        dto.canManageMemberships || false,
        dto.canManageSchedule || false,
        actor.id,
      ]
    );
    const assignment = rows[0];
    await this.insertLinks(
      manager,
      'teaching_assignment_class_groups',
      'classGroupId',
      assignment.id,
      normalizedClassGroupIds
    );
    await this.insertLinks(
      manager,
      'teaching_assignment_time_slots',
      'timeSlotId',
      assignment.id,
      normalizedTimeSlotIds
    );
    await this.insertLinks(
      manager,
      'teaching_assignment_classrooms',
      'classroomId',
      assignment.id,
      normalizedClassroomIds
    );
    const correlationId =
      correlationIdOverride || this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'teaching_assignment',
      entityId: assignment.id,
      action: 'created',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: dto.academicYearId,
      reason,
      newValue: {
        subjectId: dto.subjectId,
        teacherId: dto.teacherId,
        validFrom: dto.validFrom,
        validTo: dto.validTo,
        capabilities: {
          createGroups: dto.canCreateGroups || false,
          memberships: dto.canManageMemberships || false,
          schedule: dto.canManageSchedule || false,
        },
      },
      effectiveAt: dto.validFrom,
      correlationId,
    });
    const response = { ...assignment, correlationId };
    if (!commandOptions.suppressNotifications) {
      await this.commands.enqueue(manager, {
        aggregateType: 'teaching_assignment',
        aggregateId: assignment.id,
        eventType: 'academic.teaching_assignment.created',
        dedupeKey: `${correlationId}:teaching_assignment:created`,
        payload: {
          recipientUserIds: [...new Set([actor.id, reference.teacherUserId])],
          update: {
            entityType: 'teaching_assignment',
            entityId: assignment.id,
            action: 'created',
            version: assignment.version,
            effectiveAt: dto.validFrom,
            correlationId,
          },
        },
      });
    }
    return response;
  }

  async createGroup(
    actor: AuthenticatedAcademicActor,
    dto: CreateTeachingGroupDto,
    idempotencyKey: string
  ) {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException(
        'Este perfil no puede crear grupos docentes'
      );
    }
    const normalizedDto = {
      ...dto,
      reason: normalizeAcademicReason(dto.reason),
    };
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_teaching_group',
        idempotencyKey,
        normalizedDto
      );
      if (idempotency.replay) return idempotency.replay;
      const response = await this.createGroupInTransaction(
        manager,
        actor,
        normalizedDto
      );
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  /** Transaction-aware primitive; the caller owns idempotency. */
  async createGroupInTransaction(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    dto: CreateTeachingGroupDto,
    correlationIdOverride?: string,
    commandOptions: AcademicCreationCommandOptions = {}
  ) {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException(
        'Este perfil no puede crear grupos docentes'
      );
    }
    const reason = normalizeAcademicReason(dto.reason);
    await this.commands.lockResources(manager, [
      `teaching-assignment:${dto.teachingAssignmentId}`,
    ]);
    const authorization = await this.getTeachingAuthorization(
      manager,
      dto.teachingAssignmentId,
      true
    );
    if (
      [
        TeachingAssignmentStatus.SUSPENDED,
        TeachingAssignmentStatus.ENDED,
        TeachingAssignmentStatus.ARCHIVED,
      ].includes(authorization.status)
    ) {
      throw new ConflictException(
        'No se pueden crear grupos sobre una asignación suspendida, finalizada o archivada'
      );
    }
    if (actor.role === UserRole.TEACHER) {
      const teacherId = await this.getTeacherIdForUser(manager, actor.id);
      if (
        teacherId !== authorization.teacherId ||
        !authorization.canCreateGroups
      ) {
        throw new ForbiddenException(
          'La asignación no autoriza a crear grupos'
        );
      }
      if (authorization.status !== TeachingAssignmentStatus.ACTIVE) {
        throw new ConflictException(
          'La asignación docente todavía no está activa'
        );
      }
      if (dto.validFrom < todayAtSchool()) {
        throw new ForbiddenException(
          'Solo administración puede crear grupos con efecto retroactivo'
        );
      }
    }
    this.assertDateRange(
      dto.validFrom,
      dto.validTo,
      authorization.validFrom,
      authorization.validTo
    );
    const allowedGroupRows = await manager.query(
      `SELECT "classGroupId" FROM teaching_assignment_class_groups WHERE "teachingAssignmentId" = $1`,
      [authorization.id]
    );
    const allowed = new Set(allowedGroupRows.map(row => row.classGroupId));
    if (dto.baseClassGroupIds.some(id => !allowed.has(id))) {
      throw new ForbiddenException(
        'Se ha incluido un grupo base no autorizado'
      );
    }
    const status =
      authorization.status === TeachingAssignmentStatus.ACTIVE
        ? 'active'
        : 'draft';
    const rows = await manager.query(
      `INSERT INTO subject_assignments
           ("teacherId", "subjectId", "classGroupId", name, "academicYearId",
            "weeklyHours", notes, "teachingAssignmentId", "organizationStatus",
            "validFrom", "validTo", "organizationVersion", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,$9,$10,1,now(),now())
         RETURNING id, "teachingAssignmentId", "organizationStatus", "organizationVersion",
                   "academicYearId", "subjectId", "teacherId", name, "validFrom", "validTo"`,
      [
        authorization.teacherId,
        authorization.subjectId,
        dto.baseClassGroupIds[0] || null,
        dto.name.trim(),
        authorization.academicYearId,
        dto.weeklyHours || 0,
        authorization.id,
        status,
        dto.validFrom,
        dto.validTo,
      ]
    );
    const group = rows[0];
    if (dto.baseClassGroupIds.length) {
      await manager.query(
        `INSERT INTO subject_assignment_class_groups ("subjectAssignmentId", "classGroupId")
           SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [group.id, dto.baseClassGroupIds]
      );
    }
    await manager.query(
      `INSERT INTO subject_group_teachers
           ("subjectAssignmentId", "teacherId", role, "effectiveFrom", "effectiveTo",
            status, "createdByUserId")
         VALUES ($1,$2,'primary',$3,NULL,'active',$4)`,
      [group.id, authorization.teacherId, dto.validFrom, actor.id]
    );
    const correlationId =
      correlationIdOverride || this.commands.newCorrelationId();
    await this.commands.appendAudit(manager, {
      entityType: 'subject_assignment',
      entityId: group.id,
      action: 'group_created',
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: authorization.academicYearId,
      reason,
      newValue: {
        teachingAssignmentId: authorization.id,
        name: group.name,
        baseClassGroupIds: dto.baseClassGroupIds,
        teacherId: authorization.teacherId,
      },
      effectiveAt: dto.validFrom,
      correlationId,
      subjectAssignmentId: group.id,
    });
    const response = { ...group, correlationId };
    if (!commandOptions.suppressNotifications) {
      await this.commands.enqueue(manager, {
        aggregateType: 'group',
        aggregateId: group.id,
        eventType: 'academic.group.created',
        dedupeKey: `${correlationId}:group:created`,
        payload: {
          recipientUserIds: [
            ...new Set([actor.id, authorization.teacherUserId]),
          ],
          update: {
            entityType: 'group',
            entityId: group.id,
            action: 'created',
            version: group.organizationVersion,
            effectiveAt: dto.validFrom,
            correlationId,
          },
        },
      });
    }
    return response;
  }

  async listGroups(actor: AuthenticatedAcademicActor, options: ListOptions) {
    const groupIds = await this.getScopedGroupIds(
      actor,
      options.academicYearId,
      options.selectedStudentId
    );
    const params: unknown[] = [options.academicYearId];
    const filters = [`sa."academicYearId" = $1`];
    if (groupIds !== null) {
      params.push(groupIds);
      filters.push(`sa.id = ANY($${params.length}::uuid[])`);
    }
    if (options.status) {
      params.push(options.status);
      filters.push(`sa."organizationStatus" = $${params.length}`);
    }
    const totalRows = await this.dataSource.query(
      `SELECT count(*)::int AS total
       FROM subject_assignments sa
       WHERE ${filters.join(' AND ')}`,
      params
    );
    const limit = Math.min(Math.max(options.limit || 50, 1), 100);
    const offset = Math.max(options.offset || 0, 0);
    params.push(limit);
    const limitIndex = params.length;
    params.push(offset);
    const offsetIndex = params.length;
    const items = await this.dataSource.query(
      `SELECT sa.id, COALESCE(sa.name, s.name) AS name, sa."subjectId", s.name AS "subjectName",
              s.color AS "subjectColor",
              s."courseId", c.name AS "courseName",
              sa."academicYearId", sa."organizationStatus" AS status,
              sa."organizationVersion" AS version, sa."validFrom", sa."validTo",
              sa."teachingAssignmentId", sa."weeklyHours",
              COALESCE((SELECT jsonb_agg(sacg."classGroupId" ORDER BY sacg."classGroupId")
                        FROM subject_assignment_class_groups sacg
                        WHERE sacg."subjectAssignmentId" = sa.id), '[]'::jsonb) AS "baseClassGroupIds",
              COALESCE(ta."canCreateGroups", false) AS "canCreateGroups",
              COALESCE(ta."canManageMemberships", false) AS "canManageMemberships",
              COALESCE(ta."canManageSchedule", false) AS "canManageSchedule",
              authorization_teacher."userId" AS "authorizationTeacherUserId",
              COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'id', teacher_rows."linkId", 'teacherId', teacher_rows."teacherId",
                'role', teacher_rows.role, 'effectiveFrom', teacher_rows."effectiveFrom",
                'effectiveTo', teacher_rows."effectiveTo", 'displayName', teacher_rows."displayName"
              ) ORDER BY teacher_rows.role, teacher_rows."displayName") FROM (
                SELECT DISTINCT sgt.id AS "linkId", sgt."teacherId", sgt.role,
                       sgt."effectiveFrom", sgt."effectiveTo",
                       trim(concat(up."firstName", ' ', up."lastName")) AS "displayName"
                FROM subject_group_teachers sgt
                JOIN teachers t ON t.id = sgt."teacherId"
                LEFT JOIN user_profiles up ON up."userId" = t."userId"
                WHERE sgt."subjectAssignmentId" = sa.id AND sgt.status = 'active'
                  AND sgt."effectiveFrom" <= current_date
                  AND (sgt."effectiveTo" IS NULL OR sgt."effectiveTo" >= current_date)
                UNION ALL
                SELECT NULL::uuid, sa."teacherId", 'primary'::text,
                       COALESCE(sa."validFrom", ay."startDate"), sa."validTo",
                       trim(concat(legacy_up."firstName", ' ', legacy_up."lastName"))
                FROM teachers legacy_t
                LEFT JOIN user_profiles legacy_up ON legacy_up."userId" = legacy_t."userId"
                WHERE legacy_t.id = sa."teacherId"
                  AND NOT EXISTS (
                    SELECT 1 FROM subject_group_teachers existing
                    WHERE existing."subjectAssignmentId" = sa.id
                  )
              ) teacher_rows), '[]'::jsonb) AS teachers,
              (SELECT count(*)::int FROM subject_group_memberships m
               JOIN students stu ON stu.id = m."studentId"
               JOIN users usr ON usr.id = stu."userId"
               WHERE m."subjectAssignmentId" = sa.id AND m.status = 'active' AND usr."isActive" = true) AS "studentCount",
              (SELECT count(*)::int FROM schedule_sessions ss
               WHERE ss."subjectAssignmentId" = sa.id AND ss."isActive" = true
                 AND COALESCE(ss.status, 'active') IN ('draft','active')) AS "sessionCount"
       FROM subject_assignments sa
       JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN courses c ON c.id = s."courseId"
       JOIN academic_years ay ON ay.id = sa."academicYearId"
       LEFT JOIN teaching_assignments ta ON ta.id = sa."teachingAssignmentId"
       LEFT JOIN teachers authorization_teacher ON authorization_teacher.id = ta."teacherId"
       WHERE ${filters.join(' AND ')}
       ORDER BY s.name, COALESCE(sa.name, s.name)
       LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
      params
    );
    const scopedItems = items.map(item => {
      const ownsAuthorization = item.authorizationTeacherUserId === actor.id;
      const admin = actor.role === UserRole.ADMIN;
      const teacher = actor.role === UserRole.TEACHER;
      const capabilities = {
        createGroups: Boolean(item.canCreateGroups),
        manageMemberships: Boolean(item.canManageMemberships),
        manageSchedule: Boolean(item.canManageSchedule),
      };
      const {
        canCreateGroups: _canCreateGroups,
        canManageMemberships: _canManageMemberships,
        canManageSchedule: _canManageSchedule,
        authorizationTeacherUserId: _authorizationTeacherUserId,
        ...publicItem
      } = item;
      return {
        ...publicItem,
        capabilities,
        permissions: {
          view: true,
          viewRoster: admin || teacher,
          createGroups:
            admin ||
            (teacher && ownsAuthorization && capabilities.createGroups),
          manageMemberships:
            admin ||
            (teacher && ownsAuthorization && capabilities.manageMemberships),
          manageSchedule:
            admin ||
            (teacher && ownsAuthorization && capabilities.manageSchedule),
          viewAudit: admin,
        },
      };
    });
    return {
      items: scopedItems,
      total: Number(totalRows[0]?.total || 0),
      limit,
      offset,
    };
  }

  async getGroupContext(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    selectedStudentId?: string
  ) {
    const group = await this.schedules.getGroup(groupId);
    const effectiveStudentId = await this.assertGroupRead(
      actor,
      groupId,
      selectedStudentId
    );
    const teachers = await this.dataSource.query(
      `SELECT teacher_links.id, teacher_links."teacherId", teacher_links.role,
              teacher_links."effectiveFrom", teacher_links."effectiveTo", teacher_links.status,
              teacher_links.version,
              trim(concat(up."firstName", ' ', up."lastName")) AS "displayName"
       FROM (
         SELECT sgt.id, sgt."teacherId", sgt.role, sgt."effectiveFrom", sgt."effectiveTo",
                sgt.status, sa."organizationVersion" AS version
         FROM subject_group_teachers sgt
         JOIN subject_assignments sa ON sa.id = sgt."subjectAssignmentId"
         WHERE sgt."subjectAssignmentId" = $1 AND sgt.status IN ('active','ended','revoked')
         UNION ALL
         SELECT NULL::uuid, sa."teacherId", 'primary'::text,
                COALESCE(sa."validFrom", ay."startDate"), sa."validTo", 'active'::text,
                sa."organizationVersion"
         FROM subject_assignments sa
         JOIN academic_years ay ON ay.id = sa."academicYearId"
         WHERE sa.id = $1 AND NOT EXISTS (
           SELECT 1 FROM subject_group_teachers existing
           WHERE existing."subjectAssignmentId" = sa.id
         )
       ) teacher_links
       JOIN teachers t ON t.id = teacher_links."teacherId"
       LEFT JOIN user_profiles up ON up."userId" = t."userId"
       ORDER BY teacher_links."effectiveFrom", teacher_links.role`,
      [groupId]
    );
    const sessions = await this.dataSource.query(
      `SELECT ss.id, ss."dayOfWeek", ss."startDate", ss."endDate", ss."recurrenceType",
              ss."weekParity", ss."occurrenceDate", ss.timezone, ss.status, ss.version,
              ss."timeSlotId",
              COALESCE(ss."startTime", ts."startTime") AS "startTime",
              COALESCE(ss."endTime", ts."endTime") AS "endTime",
              c.id AS "classroomId", c.name AS "classroomName"
       FROM schedule_sessions ss
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       JOIN classrooms c ON c.id = ss."classroomId"
       WHERE ss."subjectAssignmentId" = $1 AND COALESCE(ss.status, 'active') <> 'archived'
       ORDER BY ss."dayOfWeek", COALESCE(ss."startTime", ts."startTime")`,
      [groupId]
    );
    const canSeeRoster = [UserRole.ADMIN, UserRole.TEACHER].includes(
      actor.role as UserRole
    );
    const membershipParams: unknown[] = [groupId];
    let membershipFilter = '';
    if (!canSeeRoster) {
      membershipParams.push(effectiveStudentId);
      membershipFilter = `AND m."studentId" = $2`;
    }
    const memberships = await this.dataSource.query(
      `SELECT m.id, m."studentId", m."effectiveFrom", m."effectiveTo", m.status,
              m."isInferred", m.version,
              trim(concat(up."firstName", ' ', up."lastName")) AS "displayName"
       FROM subject_group_memberships m
       JOIN students st ON st.id = m."studentId"
       JOIN users u ON u.id = st."userId"
       LEFT JOIN user_profiles up ON up."userId" = st."userId"
       WHERE m."subjectAssignmentId" = $1 AND u."isActive" = true ${membershipFilter}
       ORDER BY m."effectiveFrom" DESC`,
      membershipParams
    );
    return {
      group: {
        id: group.id,
        name: group.name || group.subjectName,
        subjectId: group.subjectId,
        subjectName: group.subjectName,
        courseId: group.courseId,
        courseName: group.courseName,
        academicYearId: group.academicYearId,
        status: group.organizationStatus,
        version: group.organizationVersion,
        validFrom: group.validFrom,
        validTo: group.validTo,
      },
      permissions: {
        viewRoster: canSeeRoster,
        manageMemberships: await this.canManageGroup(actor, groupId),
        manageSchedule: await this.canManageSchedule(actor, groupId),
        viewAudit: actor.role === UserRole.ADMIN,
      },
      summary: {
        studentCount: memberships.filter(item => item.status === 'active')
          .length,
        sessionCount: sessions.length,
      },
      teachers,
      sessions,
      memberships,
    };
  }

  async listSessions(
    actor: AuthenticatedAcademicActor,
    academicYearId: string,
    subjectAssignmentId?: string,
    selectedStudentId?: string
  ) {
    const scoped = await this.getScopedGroupIds(
      actor,
      academicYearId,
      selectedStudentId
    );
    let groupIds = scoped;
    if (subjectAssignmentId) {
      if (scoped !== null && !scoped.includes(subjectAssignmentId)) {
        throw new ForbiddenException('No tiene acceso a este grupo');
      }
      groupIds = [subjectAssignmentId];
    }
    const params: unknown[] = [academicYearId];
    const filter =
      groupIds === null ? '' : 'AND ss."subjectAssignmentId" = ANY($2::uuid[])';
    if (groupIds !== null) params.push(groupIds);
    const items = await this.dataSource.query(
      `SELECT ss.id, ss."subjectAssignmentId", ss."dayOfWeek", ss."startDate", ss."endDate",
              ss."recurrenceType", ss."weekParity", ss."recurrenceAnchorDate",
              ss."occurrenceDate", ss.timezone, ss.status, ss.version,
              ss."timeSlotId",
              COALESCE(ss."startTime", ts."startTime") AS "startTime",
              COALESCE(ss."endTime", ts."endTime") AS "endTime",
              c.id AS "classroomId", c.name AS "classroomName",
              COALESCE(sa.name, s.name) AS "groupName", s.name AS "subjectName",
              s.color AS "subjectColor"
       FROM schedule_sessions ss
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       JOIN classrooms c ON c.id = ss."classroomId"
       JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
       JOIN subjects s ON s.id = sa."subjectId"
       WHERE ss."academicYearId" = $1 AND COALESCE(ss.status, 'active') <> 'archived' ${filter}
       ORDER BY ss."dayOfWeek", COALESCE(ss."startTime", ts."startTime")`,
      params
    );
    // PostgreSQL returns labels from the numeric enum used by
    // schedule_sessions.dayOfWeek as strings ("1", "2", ... ) in raw
    // queries.  The public contract and every schedule grid use a number;
    // leaving the raw value unchanged makes strict weekday comparisons hide
    // otherwise valid sessions from the weekly board.
    const normalizedItems = items.map(item => ({
      ...item,
      dayOfWeek: Number(item.dayOfWeek),
    }));
    return { items: normalizedItems, total: normalizedItems.length };
  }

  async getStudentPool(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    options: {
      query?: string;
      educationalLevelId?: string;
      cycleId?: string;
      courseId?: string;
      classGroupId?: string;
      effectiveFrom?: string;
      limit?: number;
      offset?: number;
    }
  ) {
    let explicitEffectiveFrom: string | undefined;
    if (options.effectiveFrom !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(options.effectiveFrom)) {
        throw new BadRequestException(
          'La fecha efectiva de la bolsa debe tener formato AAAA-MM-DD'
        );
      }
      try {
        explicitEffectiveFrom = academicDateOnly(options.effectiveFrom);
      } catch {
        throw new BadRequestException(
          'La fecha efectiva de la bolsa no es una fecha válida'
        );
      }
    }
    const capabilityDate = explicitEffectiveFrom || todayAtSchool();
    if (
      !(await this.canManageGroup(
        actor,
        groupId,
        this.dataSource.manager,
        capabilityDate
      ))
    ) {
      throw new ForbiddenException(
        'No tiene permiso para gestionar el alumnado de este grupo'
      );
    }
    const group = await this.schedules.getGroup(groupId);
    if (group.yearArchived) {
      throw new ConflictException('El curso académico está archivado');
    }
    if (['archived', 'finalized'].includes(group.organizationStatus)) {
      throw new ConflictException(
        'El grupo está finalizado o archivado y es de solo lectura'
      );
    }
    const lowerBound = [group.yearStartDate, group.validFrom]
      .filter((value): value is string | Date => Boolean(value))
      .map(value => academicDateOnly(value))
      .sort()
      .slice(-1)[0];
    const upperBound = [group.yearEndDate, group.validTo]
      .filter((value): value is string | Date => Boolean(value))
      .map(value => academicDateOnly(value))
      .sort()[0];
    const effectiveFrom =
      explicitEffectiveFrom ||
      (actor.role === UserRole.TEACHER ? capabilityDate : lowerBound);
    if (
      !lowerBound ||
      !upperBound ||
      !effectiveFrom ||
      effectiveFrom < lowerBound ||
      effectiveFrom > upperBound
    ) {
      throw new BadRequestException(
        'La fecha efectiva debe quedar dentro de la vigencia del grupo y del curso académico'
      );
    }
    if (actor.role === UserRole.TEACHER && effectiveFrom < todayAtSchool()) {
      throw new ForbiddenException(
        'Solo administración puede consultar cambios retroactivos'
      );
    }
    const params: unknown[] = [];
    const filters = [`u."isActive" = true`];
    // La autorización se valida contra el grupo destino y su fecha efectiva al
    // inicio del método. Superado ese control, la bolsa docente es la bolsa
    // general del centro: todos los alumnos activos, con únicamente los datos
    // académicos mínimos necesarios para buscarlos y comprobar conflictos.
    // La pertenencia a un grupo base (que puede estar aún vacío durante el
    // cambio de curso) no debe impedir que el profesor forme su grupo docente.
    if (options.query?.trim()) {
      params.push(`%${options.query.trim()}%`);
      filters.push(
        `concat_ws(' ', up."firstName", up."lastName") ILIKE $${params.length}`
      );
    }
    if (options.educationalLevelId) {
      params.push(options.educationalLevelId);
      filters.push(`st."educationalLevelId" = $${params.length}`);
    }
    if (options.cycleId) {
      params.push(options.cycleId);
      filters.push(`c."cycleId" = $${params.length}`);
    }
    if (options.courseId) {
      params.push(options.courseId);
      filters.push(`st."courseId" = $${params.length}`);
    }
    if (options.classGroupId) {
      params.push(options.classGroupId);
      filters.push(`EXISTS (SELECT 1 FROM class_students cs
                            WHERE cs."studentId" = st.id AND cs."classId" = $${params.length})`);
    }
    const fromAndWhere = `FROM students st
       JOIN users u ON u.id = st."userId"
       LEFT JOIN user_profiles up ON up."userId" = u.id
       LEFT JOIN courses c ON c.id = st."courseId"
       WHERE ${filters.join(' AND ')}`;
    const totalRows = await this.dataSource.query(
      `SELECT count(DISTINCT st.id)::int AS total ${fromAndWhere}`,
      params
    );
    const limit = Math.min(Math.max(options.limit || 30, 1), 100);
    const offset = Math.max(options.offset || 0, 0);
    const groupIndex = params.length + 1;
    const limitIndex = params.length + 2;
    const offsetIndex = params.length + 3;
    const rows = await this.dataSource.query(
      `SELECT DISTINCT st.id, st."educationalLevelId", st."courseId", c."cycleId",
              trim(concat(up."firstName", ' ', up."lastName")) AS "displayName",
              COALESCE((SELECT jsonb_agg(cs."classId") FROM class_students cs
                        WHERE cs."studentId" = st.id), '[]'::jsonb) AS "classGroupIds",
              EXISTS (SELECT 1 FROM subject_group_memberships m
                      WHERE m."studentId" = st.id AND m."subjectAssignmentId" = $${groupIndex}
                        AND m.status = 'active') AS "alreadyMember"
       ${fromAndWhere}
       ORDER BY "displayName"
       LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
      [...params, groupId, limit, offset]
    );
    const items = await Promise.all(
      rows.map(async student => {
        if (student.alreadyMember) {
          return {
            ...student,
            available: false,
            conflicts: [],
            unavailableReason: 'already_member',
          };
        }
        const preview = await this.schedules.previewStudentMembership(
          student.id,
          groupId,
          effectiveFrom
        );
        const conflicts = preview.conflicts.filter(item => item.blocking);
        return { ...student, available: conflicts.length === 0, conflicts };
      })
    );
    return { items, total: Number(totalRows[0]?.total || 0), limit, offset };
  }

  async canManageGroup(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    executor: AcademicQueryExecutor = this.dataSource.manager,
    effectiveOn: string = todayAtSchool()
  ): Promise<boolean> {
    return this.hasGroupCapability(
      actor,
      groupId,
      'canManageMemberships',
      executor,
      effectiveOn
    );
  }

  async canManageSchedule(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    executor: AcademicQueryExecutor = this.dataSource.manager
  ): Promise<boolean> {
    return this.hasGroupCapability(
      actor,
      groupId,
      'canManageSchedule',
      executor
    );
  }

  private async hasGroupCapability(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    capability: 'canManageMemberships' | 'canManageSchedule',
    executor: AcademicQueryExecutor,
    effectiveOn: string = todayAtSchool()
  ): Promise<boolean> {
    if (actor.role === UserRole.ADMIN) return true;
    if (actor.role !== UserRole.TEACHER) return false;
    const capabilityColumn =
      capability === 'canManageSchedule'
        ? '"canManageSchedule"'
        : '"canManageMemberships"';
    const rows = await executor.query(
      `SELECT 1
       FROM subject_assignments sa
       JOIN teaching_assignments ta ON ta.id = sa."teachingAssignmentId"
       JOIN teachers t ON t.id = ta."teacherId"
       WHERE sa.id = $1 AND t."userId" = $2 AND ta.${capabilityColumn} = true
         AND ta.status = 'active'
         AND ta."validFrom" <= $3::date AND $3::date <= ta."validTo"
         AND COALESCE(sa."validFrom", ta."validFrom") <= $3::date
         AND $3::date <= COALESCE(sa."validTo", ta."validTo")
       LIMIT 1`,
      [groupId, actor.id, effectiveOn]
    );
    return Boolean(rows[0]);
  }

  private async validateTeachingAssignmentReferences(
    manager: EntityManager,
    dto: CreateTeachingAssignmentDto
  ): Promise<{ teacherUserId: string }> {
    const rows = await manager.query(
      `SELECT ay."startDate", ay."endDate", ay."isArchived",
              t."userId" AS "teacherUserId", u."isActive" AS "teacherActive",
              EXISTS(SELECT 1 FROM subjects s WHERE s.id = $2) AS "subjectExists",
              (SELECT s."courseId" FROM subjects s WHERE s.id = $2) AS "subjectCourseId"
       FROM academic_years ay
       JOIN teachers t ON t.id = $3
       JOIN users u ON u.id = t."userId"
       WHERE ay.id = $1`,
      [dto.academicYearId, dto.subjectId, dto.teacherId]
    );
    const row = rows[0];
    if (!row)
      throw new BadRequestException('Curso académico o profesor no encontrado');
    if (row.isArchived)
      throw new ConflictException('El curso académico está archivado');
    if (!row.teacherActive)
      throw new ConflictException('El profesor no está activo');
    if (!row.subjectExists)
      throw new BadRequestException('Asignatura no encontrada');
    this.assertDateRange(
      dto.validFrom,
      dto.validTo,
      row.startDate,
      row.endDate
    );
    await this.assertIds(
      manager,
      'class_groups',
      dto.classGroupIds,
      'academicYearId',
      dto.academicYearId
    );
    if (row.subjectCourseId && dto.classGroupIds?.length) {
      const compatibleGroups = await manager.query(
        `SELECT count(DISTINCT cg.id)::int AS count
         FROM class_groups cg
         WHERE cg.id = ANY($1::uuid[]) AND cg."academicYearId" = $2
           AND EXISTS (
             SELECT 1 FROM class_group_courses cgc
             WHERE cgc."classGroupId" = cg.id AND cgc."courseId" = $3
           )`,
        [dto.classGroupIds, dto.academicYearId, row.subjectCourseId]
      );
      if (
        Number(compatibleGroups[0]?.count || 0) !== dto.classGroupIds.length
      ) {
        throw new BadRequestException(
          'Todos los grupos base deben pertenecer al curso de la asignatura'
        );
      }
    }
    await this.assertIds(manager, 'time_slots', dto.timeSlotIds);
    await this.assertIds(manager, 'classrooms', dto.classroomIds);
    return { teacherUserId: row.teacherUserId };
  }

  private async assertNoEquivalentTeachingAssignment(
    manager: EntityManager,
    dto: CreateTeachingAssignmentDto,
    scope: {
      classGroupIds: string[];
      timeSlotIds: string[];
      classroomIds: string[];
    }
  ): Promise<void> {
    const rows = await manager.query(
      `SELECT ta.id,
              ARRAY(SELECT x."classGroupId" FROM teaching_assignment_class_groups x
                    WHERE x."teachingAssignmentId" = ta.id ORDER BY x."classGroupId") AS "classGroupIds",
              ARRAY(SELECT x."timeSlotId" FROM teaching_assignment_time_slots x
                    WHERE x."teachingAssignmentId" = ta.id ORDER BY x."timeSlotId") AS "timeSlotIds",
              ARRAY(SELECT x."classroomId" FROM teaching_assignment_classrooms x
                    WHERE x."teachingAssignmentId" = ta.id ORDER BY x."classroomId") AS "classroomIds"
       FROM teaching_assignments ta
       WHERE ta."academicYearId" = $1 AND ta."subjectId" = $2 AND ta."teacherId" = $3
         AND ta.status <> 'archived' AND ta."validFrom" <= $5 AND $4 <= ta."validTo"`,
      [
        dto.academicYearId,
        dto.subjectId,
        dto.teacherId,
        dto.validFrom,
        dto.validTo,
      ]
    );
    const same = rows.some(
      row =>
        JSON.stringify([...(row.classGroupIds || [])].sort()) ===
          JSON.stringify(scope.classGroupIds) &&
        JSON.stringify([...(row.timeSlotIds || [])].sort()) ===
          JSON.stringify(scope.timeSlotIds) &&
        JSON.stringify([...(row.classroomIds || [])].sort()) ===
          JSON.stringify(scope.classroomIds)
    );
    if (same) {
      throw new ConflictException(
        'Ya existe una autorización equivalente con vigencia solapada'
      );
    }
  }

  private async assertIds(
    manager: EntityManager,
    table: 'class_groups' | 'time_slots' | 'classrooms',
    ids?: string[],
    yearColumn?: string,
    yearId?: string
  ) {
    if (!ids?.length) return;
    const rows = await manager.query(
      `SELECT count(*)::int AS count FROM ${table}
       WHERE id = ANY($1::uuid[]) ${
         yearColumn ? `AND "${yearColumn}" = $2` : ''
       }`,
      yearColumn ? [ids, yearId] : [ids]
    );
    if (rows[0]?.count !== ids.length) {
      throw new BadRequestException(
        'La selección contiene elementos inexistentes o de otro curso'
      );
    }
  }

  private async insertLinks(
    manager: EntityManager,
    table: string,
    column: string,
    teachingAssignmentId: string,
    ids?: string[]
  ) {
    if (!ids?.length) return;
    await manager.query(
      `INSERT INTO ${table} ("teachingAssignmentId", "${column}")
       SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
      [teachingAssignmentId, ids]
    );
  }

  private async getTeachingAuthorization(
    manager: EntityManager,
    id: string,
    lock = false
  ): Promise<any> {
    const rows = await manager.query(
      `SELECT ta.*, t."userId" AS "teacherUserId"
       FROM teaching_assignments ta JOIN teachers t ON t.id = ta."teacherId"
       WHERE ta.id = $1 ${lock ? 'FOR UPDATE OF ta' : ''}`,
      [id]
    );
    if (!rows[0])
      throw new NotFoundException('Asignación docente no encontrada');
    return rows[0];
  }

  private assertDateRange(
    start: string,
    end: string,
    outerStart: unknown,
    outerEnd: unknown
  ) {
    const normalizedStart = academicDateOnly(start);
    const normalizedEnd = academicDateOnly(end);
    const normalizedOuterStart = academicDateOnly(outerStart);
    const normalizedOuterEnd = academicDateOnly(outerEnd);
    if (normalizedEnd < normalizedStart)
      throw new BadRequestException(
        'La fecha final debe ser posterior a la inicial'
      );
    if (
      normalizedStart < normalizedOuterStart ||
      normalizedEnd > normalizedOuterEnd
    ) {
      throw new BadRequestException(
        'La vigencia debe quedar dentro del periodo autorizado'
      );
    }
  }

  private async getTeacherIdForUser(
    manager: AcademicQueryExecutor,
    userId: string
  ): Promise<string> {
    const rows = await manager.query(
      `SELECT id FROM teachers WHERE "userId" = $1`,
      [userId]
    );
    if (!rows[0])
      throw new ForbiddenException('La cuenta no tiene perfil docente');
    return rows[0].id;
  }

  private async getScopedGroupIds(
    actor: AuthenticatedAcademicActor,
    academicYearId: string,
    selectedStudentId?: string
  ): Promise<string[] | null> {
    if (actor.role === UserRole.ADMIN) return null;
    if (actor.role === UserRole.TEACHER) {
      const today = todayAtSchool();
      const rows = await this.dataSource.query(
        `SELECT DISTINCT sa.id
         FROM subject_assignments sa
         JOIN teachers t ON t."userId" = $2
         LEFT JOIN subject_group_teachers sgt ON sgt."subjectAssignmentId" = sa.id
           AND sgt."teacherId" = t.id AND sgt.status = 'active'
           AND sgt."effectiveFrom" <= $3::date
           AND (sgt."effectiveTo" IS NULL OR $3::date < sgt."effectiveTo")
         WHERE sa."academicYearId" = $1
           AND (
             (sa."teacherId" = t.id
               AND COALESCE(sa."validFrom", $3::date) <= $3::date)
             OR sgt.id IS NOT NULL
           )`,
        [academicYearId, actor.id, today]
      );
      return rows.map(row => row.id);
    }
    let studentId = selectedStudentId;
    if (actor.role === UserRole.STUDENT) {
      const rows = await this.dataSource.query(
        `SELECT id FROM students WHERE "userId" = $1`,
        [actor.id]
      );
      studentId = rows[0]?.id;
    }
    if (!studentId)
      throw new ForbiddenException('Debe seleccionar un alumno autorizado');
    if (
      actor.role === UserRole.FAMILY &&
      !(await this.familyAccess.canFamilyAccessStudent(actor.id, studentId))
    ) {
      throw new ForbiddenException(
        'El alumno no está legalmente vinculado a esta familia'
      );
    }
    const rows = await this.dataSource.query(
      `SELECT DISTINCT m."subjectAssignmentId" AS id
       FROM subject_group_memberships m
       WHERE m."studentId" = $1 AND m."academicYearId" = $2
         AND m.status IN ('active','ended')`,
      [studentId, academicYearId]
    );
    return rows.map(row => row.id);
  }

  private async assertGroupRead(
    actor: AuthenticatedAcademicActor,
    groupId: string,
    selectedStudentId?: string
  ): Promise<string | undefined> {
    if (actor.role === UserRole.ADMIN) return selectedStudentId;
    const group = await this.schedules.getGroup(groupId);
    const ids = await this.getScopedGroupIds(
      actor,
      group.academicYearId,
      selectedStudentId
    );
    if (!ids?.includes(groupId))
      throw new ForbiddenException('No tiene acceso a este grupo');
    if (actor.role === UserRole.STUDENT) {
      const rows = await this.dataSource.query(
        `SELECT id FROM students WHERE "userId" = $1`,
        [actor.id]
      );
      return rows[0]?.id;
    }
    return selectedStudentId;
  }
}
