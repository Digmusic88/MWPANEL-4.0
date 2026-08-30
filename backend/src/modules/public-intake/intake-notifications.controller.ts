import {
  Controller,
  Get,
  Patch,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';

export interface IntakeNotificationRow {
  submissionId: string;
  familyId: string;
  familyName: string;
  webRef: string | null;
  createdAt: string | Date;
  primaryContactName: string | null;
  primaryPhone: string | null;
  primaryEmail: string | null;
  studentId: string;
  studentName: string;
  enrollmentId: string;
  serviceName: string;
  serviceStatus: string;
}

export interface IntakeNotificationResponse {
  count: number;
  submissions: Array<{
    id: string;
    familyId: string;
    familyName: string;
    webRef: string | null;
    createdAt: string | Date;
    primaryContactName: string | null;
    primaryPhone: string | null;
    primaryEmail: string | null;
    students: Array<{
      id: string;
      name: string;
      services: Array<{ id: string; name: string; status: string }>;
    }>;
  }>;
}

/**
 * Convierte las filas planas del JOIN en el contrato compacto que consume la
 * campana. Se mantiene puro para poder probar agrupación y conteo sin una BD.
 */
export function groupIntakeNotifications(rows: IntakeNotificationRow[]): IntakeNotificationResponse {
  const submissions: IntakeNotificationResponse['submissions'] = [];
  const submissionsById = new Map<string, IntakeNotificationResponse['submissions'][number]>();
  const studentsBySubmission = new Map<string, Map<string, IntakeNotificationResponse['submissions'][number]['students'][number]>>();

  for (const row of rows) {
    let submission = submissionsById.get(row.submissionId);
    if (!submission) {
      submission = {
        id: row.submissionId,
        familyId: row.familyId,
        familyName: row.familyName,
        webRef: row.webRef,
        createdAt: row.createdAt,
        primaryContactName: row.primaryContactName,
        primaryPhone: row.primaryPhone,
        primaryEmail: row.primaryEmail,
        students: [],
      };
      submissionsById.set(row.submissionId, submission);
      studentsBySubmission.set(row.submissionId, new Map());
      submissions.push(submission);
    }

    const studentMap = studentsBySubmission.get(row.submissionId)!;
    let student = studentMap.get(row.studentId);
    if (!student) {
      student = { id: row.studentId, name: row.studentName, services: [] };
      studentMap.set(row.studentId, student);
      submission.students.push(student);
    }

    if (row.enrollmentId && !student.services.some((service) => service.id === row.enrollmentId)) {
      student.services.push({
        id: row.enrollmentId,
        name: row.serviceName,
        status: row.serviceStatus,
      });
    }
  }

  return {
    count: submissions.reduce((total, submission) => total + submission.students.length, 0),
    submissions,
  };
}

function queryRows(result: any): any[] {
  if (!Array.isArray(result)) return [];
  return Array.isArray(result[0]) ? result[0] : result;
}

@Controller('secretaria/intake-notifications')
@UseGuards(SecretariaAuthGuard)
export class IntakeNotificationsController {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  @Get()
  @Roles('secretaria_admin', 'secretaria_staff', 'direccion')
  async list(): Promise<IntakeNotificationResponse> {
    const rows = await this.ds.query(`
      SELECT wis.id AS "submissionId",
             wis.family_id AS "familyId",
             f.display_name AS "familyName",
             wis.web_ref AS "webRef",
             wis.created_at AS "createdAt",
             primary_guardian.full_name AS "primaryContactName",
             primary_guardian.phone AS "primaryPhone",
             primary_guardian.email AS "primaryEmail",
             st.id AS "studentId",
             COALESCE(
               NULLIF(TRIM(COALESCE(st.first_name, '') || ' ' || COALESCE(st.last_name, '')), ''),
               'Alumno sin nombre'
             ) AS "studentName",
             e.id AS "enrollmentId",
             sv.name AS "serviceName",
             e.status::text AS "serviceStatus"
      FROM secretaria.web_intake_submission_students wiss
      JOIN secretaria.web_intake_submissions wis ON wis.id = wiss.submission_id
      JOIN secretaria.families f ON f.id = wis.family_id
      JOIN secretaria.students st ON st.id = wiss.student_id
      JOIN secretaria.enrollments e ON e.student_id = st.id AND e.status = 'preinscrito'
      JOIN secretaria.academic_years ay ON ay.id = e.academic_year_id AND ay.is_active = true
      JOIN secretaria.services sv ON sv.id = e.service_id
      LEFT JOIN LATERAL (
        SELECT g.full_name, g.phone, g.email
        FROM secretaria.guardians g
        WHERE g.family_id = f.id
        ORDER BY g.is_primary_contact DESC, g.created_at, g.id
        LIMIT 1
      ) primary_guardian ON true
      WHERE wiss.reviewed_at IS NULL
      ORDER BY wis.created_at DESC, wis.id, "studentName", sv.name, e.id
    `);

    return groupIntakeNotifications(rows as IntakeNotificationRow[]);
  }

  @Patch(':submissionId/students/:studentId/review')
  @Roles('secretaria_admin', 'secretaria_staff', 'direccion')
  async review(
    @Param('submissionId', new ParseUUIDPipe()) submissionId: string,
    @Param('studentId', new ParseUUIDPipe()) studentId: string,
    @Req() request: any,
  ) {
    const updated = queryRows(await this.ds.query(
      `UPDATE secretaria.web_intake_submission_students wiss
          SET reviewed_at = now(), reviewed_by = $3
        WHERE wiss.submission_id = $1
          AND wiss.student_id = $2
          AND wiss.reviewed_at IS NULL
        RETURNING reviewed_at AS "reviewedAt"`,
      [submissionId, studentId, request.user.id],
    ));

    if (updated[0]) {
      return { ok: true, submissionId, studentId, reviewedAt: updated[0].reviewedAt };
    }

    const existing = await this.ds.query(
      `SELECT wiss.reviewed_at AS "reviewedAt"
       FROM secretaria.web_intake_submission_students wiss
       WHERE wiss.submission_id = $1 AND wiss.student_id = $2`,
      [submissionId, studentId],
    );

    if (!existing[0]) {
      throw new NotFoundException('Alumno no encontrado en la solicitud');
    }
    return {
      ok: true,
      submissionId,
      studentId,
      reviewedAt: existing[0].reviewedAt,
      alreadyReviewed: true,
    };
  }
}
