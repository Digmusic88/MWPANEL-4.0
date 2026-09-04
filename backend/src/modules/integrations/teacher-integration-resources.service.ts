import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import {
  IntegrationPrincipal,
  TEACHER_PANEL_READ_SCOPE,
} from "./integration-api-key.service";

export const TEACHER_INTEGRATION_RESOURCES = [
  "agenda",
  "task-records",
  "groups",
  "meetings",
  "todo",
] as const;

export type TeacherIntegrationResource =
  (typeof TEACHER_INTEGRATION_RESOURCES)[number];

export interface TeacherResourceQuery {
  from?: string;
  to?: string;
  limit?: number;
}

interface ResourceDescriptor {
  name: TeacherIntegrationResource;
  description: string;
}

const DESCRIPTORS: ResourceDescriptor[] = [
  {
    name: "agenda",
    description:
      "Agenda docente: eventos, clases, convocatorias, pruebas y días no lectivos.",
  },
  {
    name: "task-records",
    description:
      "Registro de tareas de los alumnos de los grupos del profesor.",
  },
  {
    name: "groups",
    description: "Grupos y horario semanal asignados al profesor.",
  },
  {
    name: "meetings",
    description: "Reuniones de coordinación visibles para el equipo docente.",
  },
  {
    name: "todo",
    description:
      "Puntos de reunión asignados al profesor y todavía pendientes.",
  },
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function todayIsoInMadrid(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function shiftIso(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function validIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function boundedDateRange(
  query: TeacherResourceQuery,
  defaultFrom: string,
  defaultTo: string,
): { from: string; to: string } {
  const from = query.from || defaultFrom;
  const to = query.to || defaultTo;
  if (!validIsoDate(from) || !validIsoDate(to)) {
    throw new BadRequestException("from y to deben usar el formato YYYY-MM-DD");
  }
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  const days = Math.floor((toMs - fromMs) / 86_400_000);
  if (days < 0)
    throw new BadRequestException("from no puede ser posterior a to");
  if (days > 366)
    throw new BadRequestException("El rango máximo es de 366 días");
  return { from, to };
}

function boundedLimit(value?: number): number {
  if (value == null || !Number.isFinite(value)) return 200;
  return Math.min(Math.max(Math.trunc(value), 1), 500);
}

@Injectable()
export class TeacherIntegrationResourcesService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  manifest(principal: IntegrationPrincipal) {
    const available = !!principal.secretariaTeacherId;
    return {
      apiVersion: "v1",
      platform: "secretaria",
      requiredScope: TEACHER_PANEL_READ_SCOPE,
      readOnly: true,
      authentication: {
        schemes: ["Authorization: Bearer <apiKey>", "X-API-Key: <apiKey>"],
        keyFormat: "mwpk_v1_<uuid>_<base64url32>",
      },
      resources: DESCRIPTORS.map((resource) => ({
        ...resource,
        available,
        endpoint: `/api/secretaria/integrations/v1/resources/${resource.name}`,
      })),
    };
  }

  me(principal: IntegrationPrincipal) {
    const available = !!principal.secretariaTeacherId;
    return {
      platform: "secretaria",
      userId: principal.ownerUserId,
      email: principal.email,
      secretariaTeacherId: principal.secretariaTeacherId,
      scopes: principal.scopes,
      available,
      unavailableReason: available ? null : "teacher_profile_not_mapped",
    };
  }

  async listAll(principal: IntegrationPrincipal, query: TeacherResourceQuery) {
    if (!principal.secretariaTeacherId) {
      return {
        platform: "secretaria",
        apiVersion: "v1",
        available: false,
        unavailableReason: "teacher_profile_not_mapped",
        resources: Object.fromEntries(
          TEACHER_INTEGRATION_RESOURCES.map((name) => [name, []]),
        ),
      };
    }

    const pages = await Promise.all(
      TEACHER_INTEGRATION_RESOURCES.map(
        async (name) =>
          [name, await this.load(name, principal, query)] as const,
      ),
    );
    return {
      platform: "secretaria",
      apiVersion: "v1",
      available: true,
      generatedAt: new Date().toISOString(),
      resources: Object.fromEntries(pages),
    };
  }

  async one(
    resource: string,
    principal: IntegrationPrincipal,
    query: TeacherResourceQuery,
  ) {
    if (
      !TEACHER_INTEGRATION_RESOURCES.includes(
        resource as TeacherIntegrationResource,
      )
    ) {
      throw new NotFoundException("Recurso de integración no disponible");
    }
    if (!principal.secretariaTeacherId) {
      return {
        platform: "secretaria",
        apiVersion: "v1",
        resource,
        available: false,
        unavailableReason: "teacher_profile_not_mapped",
        items: [],
      };
    }
    const items = await this.load(
      resource as TeacherIntegrationResource,
      principal,
      query,
    );
    return {
      platform: "secretaria",
      apiVersion: "v1",
      resource,
      available: true,
      generatedAt: new Date().toISOString(),
      count: items.length,
      items,
    };
  }

  private load(
    resource: TeacherIntegrationResource,
    principal: IntegrationPrincipal,
    query: TeacherResourceQuery,
  ): Promise<any[]> {
    switch (resource) {
      case "agenda":
        return this.agenda(principal.ownerUserId, query);
      case "task-records":
        return this.taskRecords(principal.ownerUserId, query);
      case "groups":
        return this.groups(principal.ownerUserId, query);
      case "meetings":
        return this.meetings(principal.ownerUserId, query);
      case "todo":
        return this.todo(principal.ownerUserId, query);
    }
  }

  private async agenda(
    userId: string,
    query: TeacherResourceQuery,
  ): Promise<any[]> {
    const today = todayIsoInMadrid();
    const { from, to } = boundedDateRange(query, today, shiftIso(today, 45));
    const limit = boundedLimit(query.limit);

    const [events, classes, exams, levelTests, nonClass] = await Promise.all([
      this.ds.query(
        `
        WITH me AS (
          SELECT id FROM secretaria.teachers WHERE user_id=$3 AND is_active=true ORDER BY created_at, id LIMIT 1
        )
        SELECT ('event-'||e.id) AS id, 'evento' AS source, e.event_type AS type, e.title,
               to_char(e.event_date,'YYYY-MM-DD') AS date, e.event_time AS time,
               e.end_time AS "endTime", e.location, e.description,
               e.group_id AS "groupId", g.name AS "groupName", g.color AS color
          FROM secretaria.events e
          CROSS JOIN me
          LEFT JOIN secretaria.groups g ON g.id=e.group_id
         WHERE e.event_date BETWEEN $1 AND $2
           AND (e.group_id IS NULL OR EXISTS (
             SELECT 1 FROM secretaria.v_group_all_teachers vgt
             WHERE vgt.group_id=g.id AND vgt.teacher_id=me.id
           ))`,
        [from, to, userId],
      ),
      this.ds.query(
        `
        WITH me AS (
          SELECT id FROM secretaria.teachers WHERE user_id=$3 AND is_active=true ORDER BY created_at, id LIMIT 1
        )
        SELECT ('class-'||ss.id||'-'||to_char(d,'YYYYMMDD')) AS id, 'horario' AS source,
               'clase' AS type, g.name AS title, to_char(d,'YYYY-MM-DD') AS date,
               to_char(ss.start_time,'HH24:MI') AS time, to_char(ss.end_time,'HH24:MI') AS "endTime",
               COALESCE(ss.room, g.room) AS location, NULL::text AS description,
               g.id AS "groupId", g.name AS "groupName", g.color AS color
          FROM secretaria.schedule_slots ss
          JOIN secretaria.groups g ON g.id=ss.group_id
          JOIN secretaria.v_group_all_teachers vgt ON vgt.group_id=g.id
          JOIN me ON me.id=vgt.teacher_id
          CROSS JOIN generate_series($1::date, $2::date, '1 day') d
         WHERE extract(isodow from d)=ss.weekday
           AND (NOT EXISTS (SELECT 1 FROM secretaria.academic_terms at2 WHERE at2.academic_year_id=g.academic_year_id)
                OR EXISTS (SELECT 1 FROM secretaria.academic_terms at2
                           LEFT JOIN secretaria.group_term_dates gtd
                             ON gtd.academic_term_id=at2.id AND gtd.group_id=g.id
                          WHERE at2.academic_year_id=g.academic_year_id
                            AND d::date BETWEEN COALESCE(gtd.start_date, at2.start_date)
                                            AND COALESCE(gtd.end_date, at2.end_date)))
           AND NOT EXISTS (SELECT 1 FROM secretaria.non_class_days nc
                            WHERE nc.academic_year_id=g.academic_year_id
                              AND d::date BETWEEN nc.date AND COALESCE(nc.end_date, nc.date))`,
        [from, to, userId],
      ),
      this.ds.query(
        `
        WITH me AS (
          SELECT id FROM secretaria.teachers WHERE user_id=$3 AND is_active=true ORDER BY created_at, id LIMIT 1
        )
        SELECT ('exam-'||es.id) AS id, 'examenes' AS source, 'convocatoria' AS type,
               (es.name||' ('||es.level||')') AS title, to_char(es.exam_date,'YYYY-MM-DD') AS date,
               NULL::text AS time, NULL::text AS "endTime", NULL::text AS location,
               es.notes AS description, NULL::uuid AS "groupId", NULL::text AS "groupName", NULL::text AS color
          FROM secretaria.exam_sessions es
          CROSS JOIN me
         WHERE es.exam_date BETWEEN $1 AND $2`,
        [from, to, userId],
      ),
      this.ds.query(
        `
        WITH me AS (
          SELECT id FROM secretaria.teachers WHERE user_id=$3 AND is_active=true ORDER BY created_at, id LIMIT 1
        )
        SELECT ('level-test-'||lt.id) AS id, 'pruebas_nivel' AS source, 'prueba_nivel' AS type,
               ('Prueba de nivel — '||COALESCE(NULLIF(TRIM(COALESCE(st.first_name,'')||' '||COALESCE(st.last_name,'')),''), lt.candidate_name, 'Candidato')) AS title,
               to_char(lt.test_date,'YYYY-MM-DD') AS date, lt.test_time AS time,
               NULL::text AS "endTime", NULL::text AS location, lt.notes AS description,
               NULL::uuid AS "groupId", NULL::text AS "groupName", NULL::text AS color
          FROM secretaria.level_tests lt
          JOIN me ON me.id=lt.evaluator_teacher_id
          LEFT JOIN secretaria.students st ON st.id=lt.student_id
         WHERE lt.test_date BETWEEN $1 AND $2`,
        [from, to, userId],
      ),
      this.ds.query(
        `
        WITH me AS (
          SELECT id FROM secretaria.teachers WHERE user_id=$3 AND is_active=true ORDER BY created_at, id LIMIT 1
        )
        SELECT ('non-class-'||nc.id||'-'||to_char(d,'YYYYMMDD')) AS id, 'calendario_escolar' AS source,
               'festivo' AS type, (nc.label||CASE WHEN nc.kind<>'festivo' THEN ' ('||nc.kind||')' ELSE '' END) AS title,
               to_char(d,'YYYY-MM-DD') AS date, NULL::text AS time, NULL::text AS "endTime",
               NULL::text AS location, NULL::text AS description, NULL::uuid AS "groupId",
               NULL::text AS "groupName", NULL::text AS color
          FROM secretaria.non_class_days nc
          CROSS JOIN me
          CROSS JOIN generate_series(GREATEST(nc.date, $1::date), LEAST(COALESCE(nc.end_date, nc.date), $2::date), '1 day') d
         WHERE nc.academic_year_id IN (SELECT id FROM secretaria.academic_years WHERE is_active=true)`,
        [from, to, userId],
      ),
    ]);

    return [...events, ...classes, ...exams, ...levelTests, ...nonClass]
      .sort((a, b) =>
        `${a.date || ""} ${a.time || ""} ${a.id}`.localeCompare(
          `${b.date || ""} ${b.time || ""} ${b.id}`,
        ),
      )
      .slice(0, limit);
  }

  private taskRecords(
    userId: string,
    query: TeacherResourceQuery,
  ): Promise<any[]> {
    const today = todayIsoInMadrid();
    const { from, to } = boundedDateRange(query, shiftIso(today, -30), today);
    const limit = boundedLimit(query.limit);
    return this.ds.query(
      `
      SELECT tr.id, to_char(tr.date,'YYYY-MM-DD') AS date, tr.level::text AS level, tr.notes,
             tr.updated_at AS "updatedAt", e.id AS "enrollmentId", st.id AS "studentId",
             COALESCE(NULLIF(TRIM(COALESCE(st.first_name,'')||' '||COALESCE(st.last_name,'')),''),
                      va.first_name||' '||va.last_name) AS "studentName",
             g.id AS "groupId", g.name AS "groupName"
        FROM secretaria.task_records tr
        JOIN secretaria.enrollments e ON e.id=tr.enrollment_id
        JOIN secretaria.groups g ON g.id=e.group_id
        JOIN secretaria.v_group_all_teachers vgt ON vgt.group_id=g.id
        JOIN secretaria.teachers me ON me.id=vgt.teacher_id AND me.user_id=$1 AND me.is_active=true
        JOIN secretaria.students st ON st.id=e.student_id
        LEFT JOIN secretaria.v_alumnos_escuela va ON va.mwpanel_student_id=st.mwpanel_student_id
       WHERE tr.date BETWEEN $2 AND $3
       ORDER BY tr.date DESC, g.name, "studentName", tr.id
       LIMIT $4`,
      [userId, from, to, limit],
    );
  }

  private groups(userId: string, query: TeacherResourceQuery): Promise<any[]> {
    const limit = boundedLimit(query.limit);
    return this.ds.query(
      `
      SELECT g.id, g.name, g.academic_year_id AS "academicYearId", ay.label AS "academicYear",
             pr.name AS "programName", sv.name AS "serviceName", g.room, g.color,
             (SELECT count(*)::int FROM secretaria.enrollments e
               WHERE e.group_id=g.id AND e.status='matriculado') AS "studentCount",
             (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'id', ss.id, 'weekday', ss.weekday,
                       'startTime', to_char(ss.start_time,'HH24:MI'),
                       'endTime', to_char(ss.end_time,'HH24:MI'),
                       'room', COALESCE(ss.room,g.room)
                     ) ORDER BY ss.weekday, ss.start_time, ss.id), '[]'::jsonb)
                FROM secretaria.schedule_slots ss WHERE ss.group_id=g.id) AS schedule
        FROM secretaria.groups g
        JOIN secretaria.v_group_all_teachers vgt ON vgt.group_id=g.id
        JOIN secretaria.teachers me ON me.id=vgt.teacher_id AND me.user_id=$1 AND me.is_active=true
        JOIN secretaria.academic_years ay ON ay.id=g.academic_year_id
        LEFT JOIN secretaria.programs pr ON pr.id=g.program_id
        LEFT JOIN secretaria.services sv ON sv.id=pr.service_id
       WHERE ay.is_active=true
       ORDER BY g.name, g.id
       LIMIT $2`,
      [userId, limit],
    );
  }

  private meetings(
    userId: string,
    query: TeacherResourceQuery,
  ): Promise<any[]> {
    const limit = boundedLimit(query.limit);
    return this.ds.query(
      `
      WITH me AS (
        SELECT id FROM secretaria.teachers WHERE user_id=$1 AND is_active=true ORDER BY created_at, id LIMIT 1
      )
      SELECT s.id, s.title, to_char(s.meeting_date,'YYYY-MM-DD') AS "meetingDate",
             s.description, s.is_active AS "isActive", s.updated_at AS "updatedAt",
             count(i.id)::int AS "totalItems",
             count(i.id) FILTER (WHERE i.is_completed)::int AS "doneItems",
             count(DISTINCT mine.meeting_item_id)::int AS "assignedToMe"
        FROM secretaria.meeting_sheets s
        CROSS JOIN me
        LEFT JOIN secretaria.meeting_items i ON i.sheet_id=s.id
        LEFT JOIN secretaria.meeting_item_assignees mine
          ON mine.meeting_item_id=i.id AND mine.teacher_id=me.id
       WHERE s.is_active=true OR mine.meeting_item_id IS NOT NULL
       GROUP BY s.id
       ORDER BY s.meeting_date DESC, s.created_at DESC
       LIMIT $2`,
      [userId, limit],
    );
  }

  private todo(userId: string, query: TeacherResourceQuery): Promise<any[]> {
    const limit = boundedLimit(query.limit);
    return this.ds.query(
      `
      SELECT i.id, i.item_title AS title, i.item_description AS description,
             to_char(i.due_date,'YYYY-MM-DD') AS "dueDate", i.priority,
             i.is_completed AS completed, s.id AS "meetingId", s.title AS "meetingTitle",
             to_char(s.meeting_date,'YYYY-MM-DD') AS "meetingDate"
        FROM secretaria.meeting_items i
        JOIN secretaria.meeting_sheets s ON s.id=i.sheet_id
        JOIN secretaria.meeting_item_assignees mia ON mia.meeting_item_id=i.id
       JOIN secretaria.teachers me
          ON me.id=mia.teacher_id AND me.user_id=$1 AND me.is_active=true
       WHERE i.is_completed=false AND s.is_active=true
       ORDER BY i.due_date ASC NULLS LAST,
                CASE i.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                s.meeting_date DESC, i.id
       LIMIT $2`,
      [userId, limit],
    );
  }
}
