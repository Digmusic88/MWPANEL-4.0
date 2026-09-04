import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { Evaluation, EvaluationStatus } from '../evaluations/entities/evaluation.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { GradesService } from '../grades/grades.service';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Evaluation)
    private evaluationsRepository: Repository<Evaluation>,
    @InjectRepository(ClassGroup)
    private classGroupsRepository: Repository<ClassGroup>,
    private readonly dataSource: DataSource,
    private readonly gradesService: GradesService,
  ) {}

  async getCenterStats(adminUserId: string) {
    const one = async (sql: string) => (await this.dataSource.query(sql))[0] || {};
    const rows = async (sql: string) => this.dataSource.query(sql);

    const [overview, attendance, grades, activity, levels, groups, gradeOverview] = await Promise.all([
      one(`
        SELECT
          (SELECT count(*)::int FROM students s JOIN users u ON u.id = s."userId" WHERE u."isActive") AS "students",
          (SELECT count(*)::int FROM teachers t JOIN users u ON u.id = t."userId" WHERE u."isActive") AS "teachers",
          (SELECT count(DISTINCT f.id)::int FROM families f
             LEFT JOIN users primary_user ON primary_user.id = f."primaryContactId"
             LEFT JOIN users secondary_user ON secondary_user.id = f."secondaryContactId"
            WHERE primary_user."isActive" OR secondary_user."isActive") AS "families",
          (SELECT count(*)::int FROM class_groups cg JOIN academic_years ay ON ay.id = cg."academicYearId" WHERE ay."isCurrent" AND NOT ay."isArchived") AS "groups",
          (SELECT name FROM academic_years WHERE "isCurrent" = true AND NOT "isArchived" ORDER BY "startDate" DESC LIMIT 1) AS "academicYear"
      `),
      one(`
        SELECT count(*)::int AS "records",
          count(DISTINCT "studentId")::int AS "studentsCovered",
          round(100.0 * count(*) FILTER (WHERE status::text IN ('present','late','justified_late','early_departure')) / NULLIF(count(*), 0), 1) AS "attendanceRate",
          count(*) FILTER (WHERE status::text = 'absent')::int AS "unjustifiedAbsences",
          count(*) FILTER (WHERE status::text = 'justified_absence')::int AS "justifiedAbsences",
          count(*) FILTER (WHERE status::text IN ('late','justified_late'))::int AS "lateArrivals"
        FROM attendance_records
        WHERE "academicYearId" = (SELECT id FROM academic_years WHERE "isCurrent" = true AND NOT "isArchived" LIMIT 1)
      `),
      one(`
        SELECT count(*)::int AS "records",
          count(DISTINCT student_id)::int AS "studentsCovered",
          round(avg(final_grade)::numeric, 1) AS "averageGrade",
          count(*) FILTER (WHERE status::text = 'final')::int AS "published",
          count(*) FILTER (WHERE status::text IN ('draft','provisional'))::int AS "pending"
        FROM centralized_grades
        WHERE "academicYearId" = (SELECT id FROM academic_years WHERE "isCurrent" = true AND NOT "isArchived" LIMIT 1)
      `),
      one(`
        SELECT
          (SELECT count(*)::int FROM educational_resources WHERE "isActive") AS "resources",
          (SELECT count(*)::int FROM blog_posts) AS "blogPosts",
          (SELECT count(*)::int FROM calendar_events WHERE "isActive" AND "startDate" >= now()) AS "upcomingEvents",
          (SELECT count(*)::int FROM meeting_bookings WHERE status::text IN ('confirmed','pending')) AS "activeMeetings",
          (SELECT count(*)::int FROM staff_tasks WHERE status::text NOT IN ('completed','archived')) AS "openStaffTasks"
      `),
      rows(`
        SELECT coalesce(el.name, 'Sin nivel asignado') AS "name", count(*)::int AS "students"
        FROM students s
        JOIN users u ON u.id = s."userId" AND u."isActive"
        LEFT JOIN educational_levels el ON el.id = s."educationalLevelId"
        GROUP BY el.name ORDER BY count(*) DESC, el.name
      `),
      rows(`
        SELECT cg.name,
          count(cs."studentId") FILTER (WHERE student_user."isActive")::int AS "students"
        FROM class_groups cg
        JOIN academic_years ay ON ay.id = cg."academicYearId" AND ay."isCurrent" AND NOT ay."isArchived"
        LEFT JOIN class_students cs ON cs."classId" = cg.id
        LEFT JOIN students group_student ON group_student.id = cs."studentId"
        LEFT JOIN users student_user ON student_user.id = group_student."userId"
        GROUP BY cg.id, cg.name ORDER BY cg.name
      `),
      this.gradesService.getSchoolGradesOverview({}, adminUserId),
    ]);

    return {
      overview,
      attendance: {
        ...attendance,
        attendanceRate: Number(attendance.attendanceRate || 0),
      },
      grades: {
        ...grades,
        studentsCovered: gradeOverview.totals.gradedStudents,
        averageGrade: gradeOverview.totals.schoolAverage,
      },
      activity,
      levels,
      groups,
      generatedAt: new Date(),
    };
  }

  async getStats(adminUserId: string) {
    // El home administrativo debe representar el curso activo, no sumar grupos
    // y evaluaciones históricas. Alumnado y profesorado se muestran como censo
    // activo del centro; el resto queda acotado expresamente al año actual.
    const [summary = {}, distribution = {}, gradeOverview] = await Promise.all([
      this.dataSource.query(`
        WITH current_year AS (
          SELECT id, name
          FROM academic_years
          WHERE "isCurrent" = true
          ORDER BY "startDate" DESC
          LIMIT 1
        )
        SELECT
          (SELECT count(*)::int FROM students s JOIN users u ON u.id = s."userId" WHERE u."isActive") AS "totalStudents",
          (SELECT count(*)::int FROM teachers t JOIN users u ON u.id = t."userId" WHERE u."isActive") AS "totalTeachers",
          (SELECT count(*)::int FROM class_groups cg WHERE cg."academicYearId" = (SELECT id FROM current_year)) AS "totalClasses",
          (SELECT count(DISTINCT sa."subjectId")::int FROM subject_assignments sa WHERE sa."academicYearId" = (SELECT id FROM current_year) AND sa."organizationStatus" <> 'archived') AS "totalSubjects",
          (SELECT count(*)::int FROM evaluations e WHERE e."academicYearId" = (SELECT id FROM current_year) AND e.status::text = 'finalized') AS "completedEvaluations",
          (SELECT count(*)::int FROM evaluations e WHERE e."academicYearId" = (SELECT id FROM current_year) AND e.status::text IN ('draft', 'submitted', 'reviewed')) AS "pendingEvaluations",
          (SELECT round(avg(e."overallScore")::numeric, 1) FROM evaluations e WHERE e."academicYearId" = (SELECT id FROM current_year) AND e.status::text = 'finalized') AS "averageGrade",
          (SELECT name FROM current_year) AS "academicYear"
      `).then((rows) => rows[0]),
      this.dataSource.query(`
        SELECT
          count(*) FILTER (WHERE lower(coalesce(el.name, '')) LIKE '%infantil%')::int AS infantil,
          count(*) FILTER (WHERE lower(coalesce(el.name, '')) LIKE '%primaria%')::int AS primaria,
          count(*) FILTER (WHERE lower(coalesce(el.name, '')) LIKE '%secundaria%' OR lower(coalesce(el.name, '')) LIKE '%eso%')::int AS secundaria,
          count(*) FILTER (
            WHERE el.id IS NULL OR (
              lower(coalesce(el.name, '')) NOT LIKE '%infantil%'
              AND lower(coalesce(el.name, '')) NOT LIKE '%primaria%'
              AND lower(coalesce(el.name, '')) NOT LIKE '%secundaria%'
              AND lower(coalesce(el.name, '')) NOT LIKE '%eso%'
            )
          )::int AS other
        FROM students s
        JOIN users u ON u.id = s."userId" AND u."isActive"
        LEFT JOIN educational_levels el ON el.id = s."educationalLevelId"
      `).then((rows) => rows[0]),
      // La misma agregación viva que utiliza el Panel de Calificaciones. Incluye
      // tareas, actividades, Test Yourself y evaluación competencial y evita
      // que el inicio publique una media distinta a la que ve administración.
      this.gradesService.getSchoolGradesOverview({}, adminUserId),
    ]);

    const levelDistribution = {
      infantil: Number(distribution.infantil || 0),
      primaria: Number(distribution.primaria || 0),
      secundaria: Number(distribution.secundaria || 0),
      other: Number(distribution.other || 0),
    };

    return {
      totalStudents: Number(summary.totalStudents || 0),
      totalTeachers: Number(summary.totalTeachers || 0),
      totalClasses: Number(summary.totalClasses || 0),
      totalSubjects: Number(summary.totalSubjects || 0),
      completedEvaluations: Number(summary.completedEvaluations || 0),
      pendingEvaluations: Number(summary.pendingEvaluations || 0),
      averageGrade: gradeOverview.totals.schoolAverage,
      gradedStudents: gradeOverview.totals.gradedStudents,
      levelDistribution,
      academicYear: summary.academicYear || null,
      lastUpdated: new Date(),
    };
  }
}
