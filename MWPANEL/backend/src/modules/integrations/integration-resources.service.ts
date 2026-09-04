import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { IntegrationResourceQueryDto } from './dto/integration-resource-query.dto';
import {
  INTEGRATION_RESOURCES,
  IntegrationPrincipal,
  IntegrationResourceName,
  MWPANEL_PLATFORM,
} from './integration.types';

export interface IntegrationResourceDescriptor {
  resource: IntegrationResourceName;
  description: string;
  schemaVersion: '1.0';
  available: boolean;
  requiresTeacherProfile: boolean;
}

@Injectable()
export class IntegrationResourcesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  descriptors(
    principal: IntegrationPrincipal
  ): IntegrationResourceDescriptor[] {
    const descriptions: Record<IntegrationResourceName, string> = {
      tasks:
        'Tareas academicas creadas por el profesor, con contadores agregados de entregas.',
      'staff-tasks':
        'Tareas de claustro creadas por el profesor o asignadas a el.',
      'calendar-events': 'Eventos de calendario visibles para el profesor.',
      schedule: 'Horario lectivo del profesor.',
    };

    return INTEGRATION_RESOURCES.map(resource => {
      const requiresTeacherProfile =
        resource === 'tasks' || resource === 'schedule';
      return {
        resource,
        description: descriptions[resource],
        schemaVersion: '1.0',
        available: !requiresTeacherProfile || Boolean(principal.teacherId),
        requiresTeacherProfile,
      };
    });
  }

  async read(
    resource: string,
    principal: IntegrationPrincipal,
    query: IntegrationResourceQueryDto
  ) {
    if (!INTEGRATION_RESOURCES.includes(resource as IntegrationResourceName)) {
      throw new NotFoundException(
        `Recurso de integracion desconocido: ${resource}`
      );
    }

    const typedResource = resource as IntegrationResourceName;
    const limit = Math.min(Math.max(query.limit || 100, 1), 200);
    let data: any[];

    switch (typedResource) {
      case 'tasks':
        data = await this.readTasks(
          principal.teacherId,
          query.updatedSince,
          limit
        );
        break;
      case 'staff-tasks':
        data = await this.readStaffTasks(
          principal.id,
          query.updatedSince,
          limit
        );
        break;
      case 'calendar-events':
        data = await this.readCalendarEvents(
          principal,
          query.updatedSince,
          limit
        );
        break;
      case 'schedule':
        data = await this.readSchedule(
          principal.teacherId,
          query.updatedSince,
          limit
        );
        break;
    }

    return {
      object: 'list',
      platform: MWPANEL_PLATFORM,
      apiVersion: 'v1',
      resource: typedResource,
      schemaVersion: '1.0',
      data,
      meta: {
        count: data.length,
        limit,
        updatedSince: query.updatedSince || null,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  private async readTasks(
    teacherId: string | null,
    updatedSince: string | undefined,
    limit: number
  ) {
    if (!teacherId) return [];
    const params: any[] = [teacherId];
    const since = this.sinceClause('t."updatedAt"', updatedSince, params);
    params.push(limit);

    return this.dataSource.query(
      `SELECT
         t.id,
         t.title,
         t.description,
         t.instructions,
         t."taskType" AS "taskType",
         t.status,
         t.priority,
         t."assignedDate" AS "assignedAt",
         t."dueDate" AS "dueAt",
         t."publishedAt" AS "publishedAt",
         t."updatedAt" AS "updatedAt",
         s.id AS "subjectId",
         s.name AS "subjectName",
         cg.id AS "classGroupId",
         cg.name AS "classGroupName",
         (SELECT count(*)::int FROM task_submissions ts WHERE ts."taskId" = t.id) AS "submissionCount",
         (SELECT count(*)::int FROM task_submissions ts WHERE ts."taskId" = t.id AND ts."isGraded" = false AND ts."submittedAt" IS NOT NULL) AS "pendingGradingCount"
       FROM tasks t
       LEFT JOIN subject_assignments sa ON sa.id = t."subjectAssignmentId"
       LEFT JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN class_groups cg ON cg.id = sa."classGroupId"
       WHERE t."teacherId" = $1
         AND t."isActive" = true
         ${since}
       ORDER BY t."updatedAt" DESC, t.id DESC
       LIMIT $${params.length}`,
      params
    );
  }

  private async readStaffTasks(
    userId: string,
    updatedSince: string | undefined,
    limit: number
  ) {
    const params: any[] = [userId];
    const since = this.sinceClause('st."updatedAt"', updatedSince, params);
    params.push(limit);

    return this.dataSource.query(
      `SELECT
         st.id,
         st.title,
         st.description,
         st.status,
         st.priority,
         st."dueDate" AS "dueAt",
         st."completedAt" AS "completedAt",
         st."createdAt" AS "createdAt",
         st."updatedAt" AS "updatedAt",
         (st.created_by_id = $1) AS "createdByMe",
         EXISTS (
           SELECT 1 FROM staff_task_assignments sta
           WHERE sta.task_id = st.id AND sta.assigned_to_id = $1
         ) AS "assignedToMe"
       FROM staff_tasks st
       WHERE (
         st.created_by_id = $1
         OR EXISTS (
           SELECT 1 FROM staff_task_assignments sta
           WHERE sta.task_id = st.id AND sta.assigned_to_id = $1
         )
       )
       ${since}
       ORDER BY st."updatedAt" DESC, st.id DESC
       LIMIT $${params.length}`,
      params
    );
  }

  private async readCalendarEvents(
    principal: IntegrationPrincipal,
    updatedSince: string | undefined,
    limit: number
  ) {
    const params: any[] = [principal.id, principal.teacherId];
    const since = this.sinceClause('ce."updatedAt"', updatedSince, params);
    params.push(limit);

    return this.dataSource.query(
      `SELECT
         ce.id,
         ce.title,
         ce.description,
         ce."startDate" AS "startsAt",
         ce."endDate" AS "endsAt",
         ce.type,
         ce.visibility,
         ce."isAllDay" AS "isAllDay",
         ce.location,
         ce.priority,
         ce."relatedTaskId" AS "relatedTaskId",
         ce."updatedAt" AS "updatedAt"
       FROM calendar_events ce
       WHERE ce."isActive" = true
         AND (
           ce.visibility IN ('public', 'teachers_only')
           OR ce."createdById" = $1
           OR (
             $2::uuid IS NOT NULL
             AND ce.visibility = 'class_specific'
             AND EXISTS (
               SELECT 1
               FROM calendar_event_groups ceg
               WHERE ceg."eventId" = ce.id
                 AND (
                   EXISTS (
                     SELECT 1
                     FROM subject_assignments sa
                     WHERE sa."classGroupId" = ceg."classGroupId"
                       AND sa."teacherId" = $2::uuid
                   )
                   OR EXISTS (
                     SELECT 1
                     FROM subject_assignment_class_groups sacg
                     JOIN subject_assignments sa ON sa.id = sacg."subjectAssignmentId"
                     WHERE sacg."classGroupId" = ceg."classGroupId"
                       AND sa."teacherId" = $2::uuid
                   )
                 )
             )
           )
           OR (
             $2::uuid IS NOT NULL
             AND ce.visibility = 'subject_specific'
             AND EXISTS (
               SELECT 1
               FROM calendar_event_subjects ces
               JOIN subject_assignments sa ON sa."subjectId" = ces."subjectId"
               WHERE ces."eventId" = ce.id AND sa."teacherId" = $2::uuid
             )
           )
         )
         ${since}
       ORDER BY ce."updatedAt" DESC, ce.id DESC
       LIMIT $${params.length}`,
      params
    );
  }

  private async readSchedule(
    teacherId: string | null,
    updatedSince: string | undefined,
    limit: number
  ) {
    if (!teacherId) return [];
    const params: any[] = [teacherId];
    const since = this.sinceClause('ss."updatedAt"', updatedSince, params);
    params.push(limit);

    return this.dataSource.query(
      `SELECT
         ss.id,
         ss."dayOfWeek" AS "dayOfWeek",
         COALESCE(ss."startTime", ts."startTime") AS "startTime",
         COALESCE(ss."endTime", ts."endTime") AS "endTime",
         ss."startDate" AS "validFrom",
         ss."endDate" AS "validUntil",
         ss.notes,
         ss."updatedAt" AS "updatedAt",
         s.id AS "subjectId",
         s.name AS "subjectName",
         cg.id AS "classGroupId",
         cg.name AS "classGroupName",
         c.id AS "classroomId",
         c.name AS "classroomName",
         ay.id AS "academicYearId",
         ay.name AS "academicYearName"
       FROM schedule_sessions ss
       JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
       LEFT JOIN subjects s ON s.id = sa."subjectId"
       LEFT JOIN class_groups cg ON cg.id = sa."classGroupId"
       LEFT JOIN classrooms c ON c.id = ss."classroomId"
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       LEFT JOIN academic_years ay ON ay.id = ss."academicYearId"
       WHERE sa."teacherId" = $1
         AND ss."isActive" = true
         ${since}
       ORDER BY ss."dayOfWeek" ASC,
                COALESCE(ss."startTime", ts."startTime") ASC, ss.id ASC
       LIMIT $${params.length}`,
      params
    );
  }

  private sinceClause(
    column: string,
    updatedSince: string | undefined,
    params: any[]
  ): string {
    if (!updatedSince) return '';
    params.push(updatedSince);
    return `AND ${column} >= $${params.length}::timestamptz`;
  }
}
