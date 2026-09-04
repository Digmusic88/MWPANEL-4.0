import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface AcademicTrajectoryTeacher {
  teacherId: string;
  displayName: string;
  role: 'primary' | 'co_teacher' | 'substitute' | 'support';
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface AcademicTrajectoryItem {
  membershipId: string;
  academicYearId: string;
  academicYearName: string;
  subjectAssignmentId: string;
  subjectId: string;
  subjectName: string;
  courseId: string | null;
  courseName: string | null;
  groupName: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: 'active' | 'ended';
  teachers: AcademicTrajectoryTeacher[];
}

const academicDate = (value: unknown): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
};

/**
 * Lectura histórica del recorrido real del alumno por los grupos docentes.
 *
 * Esta vista no fabrica entradas de expediente ni calificaciones. Se deriva de
 * las membresías canónicas, incluidas las finalizadas, y cruza cada intervalo
 * con el profesorado que estuvo asignado durante ese mismo periodo.
 */
@Injectable()
export class AcademicRecordTrajectoryService {
  constructor(private readonly dataSource: DataSource) {}

  async findForStudent(
    studentId: string,
    academicYearName?: string
  ): Promise<AcademicTrajectoryItem[]> {
    const rows = await this.dataSource.query(
      `SELECT membership.id AS "membershipId",
              membership."academicYearId", academic_year.name AS "academicYearName",
              assignment.id AS "subjectAssignmentId",
              subject.id AS "subjectId", subject.name AS "subjectName",
              course.id AS "courseId", course.name AS "courseName",
              NULLIF(trim(assignment.name), '') AS "groupName",
              membership."effectiveFrom", membership."effectiveTo", membership.status,
              COALESCE(
                (
                  SELECT jsonb_agg(
                    jsonb_build_object(
                      'teacherId', teacher_period."teacherId",
                      'displayName', teacher_period."displayName",
                      'role', teacher_period.role,
                      'effectiveFrom', teacher_period."effectiveFrom",
                      'effectiveTo', teacher_period."effectiveTo"
                    ) ORDER BY teacher_period."effectiveFrom", teacher_period.role
                  )
                  FROM (
                    SELECT link."teacherId", link.role, link."effectiveFrom", link."effectiveTo",
                           COALESCE(
                             NULLIF(trim(concat(profile."firstName", ' ', profile."lastName")), ''),
                             'Profesorado no disponible'
                           ) AS "displayName"
                    FROM subject_group_teachers link
                    JOIN teachers teacher ON teacher.id = link."teacherId"
                    LEFT JOIN user_profiles profile ON profile."userId" = teacher."userId"
                    WHERE link."subjectAssignmentId" = assignment.id
                      AND link.status IN ('active', 'ended')
                      AND link."effectiveFrom" < COALESCE(
                        membership."effectiveTo",
                        academic_year."endDate" + 1
                      )
                      AND (
                        link."effectiveTo" IS NULL
                        OR membership."effectiveFrom" < link."effectiveTo"
                      )
                    UNION ALL
                    SELECT assignment."teacherId", 'primary'::text,
                           COALESCE(assignment."validFrom", academic_year."startDate"),
                           CASE
                             WHEN assignment."validTo" IS NOT NULL THEN assignment."validTo" + 1
                             ELSE academic_year."endDate" + 1
                           END,
                           COALESCE(
                             NULLIF(trim(concat(legacy_profile."firstName", ' ', legacy_profile."lastName")), ''),
                             'Profesorado no disponible'
                           ) AS "displayName"
                    FROM teachers legacy_teacher
                    LEFT JOIN user_profiles legacy_profile
                      ON legacy_profile."userId" = legacy_teacher."userId"
                    WHERE legacy_teacher.id = assignment."teacherId"
                      AND NOT EXISTS (
                        SELECT 1
                        FROM subject_group_teachers existing
                        WHERE existing."subjectAssignmentId" = assignment.id
                      )
                  ) teacher_period
                ),
                '[]'::jsonb
              ) AS teachers
       FROM subject_group_memberships membership
       JOIN subject_assignments assignment
         ON assignment.id = membership."subjectAssignmentId"
       JOIN academic_years academic_year
         ON academic_year.id = membership."academicYearId"
       JOIN subjects subject ON subject.id = assignment."subjectId"
       LEFT JOIN courses course ON course.id = subject."courseId"
       WHERE membership."studentId" = $1
         AND membership.status IN ('active', 'ended')
         AND ($2::text IS NULL OR academic_year.name = $2)
       ORDER BY membership."effectiveFrom", subject.name, membership.id`,
      [studentId, academicYearName?.trim() || null]
    );

    return rows.map((row: any) => ({
      membershipId: row.membershipId,
      academicYearId: row.academicYearId,
      academicYearName: row.academicYearName,
      subjectAssignmentId: row.subjectAssignmentId,
      subjectId: row.subjectId,
      subjectName: row.subjectName,
      courseId: row.courseId || null,
      courseName: row.courseName || null,
      groupName: row.groupName || null,
      effectiveFrom: academicDate(row.effectiveFrom)!,
      effectiveTo: academicDate(row.effectiveTo),
      status: row.status,
      teachers: (Array.isArray(row.teachers) ? row.teachers : []).map(
        (teacher: any) => ({
          teacherId: teacher.teacherId,
          displayName:
            String(teacher.displayName || '').trim() ||
            'Profesorado no disponible',
          role: teacher.role,
          effectiveFrom: academicDate(teacher.effectiveFrom)!,
          effectiveTo: academicDate(teacher.effectiveTo),
        })
      ),
    }));
  }
}
