import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { Evaluation, EvaluationStatus } from '../evaluations/entities/evaluation.entity';
import { ClassGroup } from '../students/entities/class-group.entity';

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
  ) {}

  async getCenterStats() {
    const one = async (sql: string) => (await this.dataSource.query(sql))[0] || {};
    const rows = async (sql: string) => this.dataSource.query(sql);

    const [overview, attendance, grades, activity, levels, groups] = await Promise.all([
      one(`
        SELECT
          (SELECT count(*)::int FROM students s JOIN users u ON u.id = s."userId" WHERE u."isActive") AS "students",
          (SELECT count(*)::int FROM teachers t JOIN users u ON u.id = t."userId" WHERE u."isActive") AS "teachers",
          (SELECT count(*)::int FROM families) AS "families",
          (SELECT count(*)::int FROM class_groups cg JOIN academic_years ay ON ay.id = cg."academicYearId" WHERE ay."isCurrent") AS "groups",
          (SELECT name FROM academic_years WHERE "isCurrent" = true ORDER BY "startDate" DESC LIMIT 1) AS "academicYear"
      `),
      one(`
        SELECT count(*)::int AS "records",
          count(DISTINCT "studentId")::int AS "studentsCovered",
          round(100.0 * count(*) FILTER (WHERE status::text IN ('present','late','justified_late','early_departure')) / NULLIF(count(*), 0), 1) AS "attendanceRate",
          count(*) FILTER (WHERE status::text = 'absent')::int AS "unjustifiedAbsences",
          count(*) FILTER (WHERE status::text = 'justified_absence')::int AS "justifiedAbsences",
          count(*) FILTER (WHERE status::text IN ('late','justified_late'))::int AS "lateArrivals"
        FROM attendance_records
        WHERE "academicYearId" = (SELECT id FROM academic_years WHERE "isCurrent" = true LIMIT 1)
      `),
      one(`
        SELECT count(*)::int AS "records",
          count(DISTINCT student_id)::int AS "studentsCovered",
          round((avg(final_grade) / 10.0)::numeric, 1) AS "averageGrade",
          count(*) FILTER (WHERE status::text = 'final')::int AS "published",
          count(*) FILTER (WHERE status::text IN ('draft','provisional'))::int AS "pending"
        FROM centralized_grades
        WHERE "academicYearId" = (SELECT id FROM academic_years WHERE "isCurrent" = true LIMIT 1)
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
        SELECT cg.name, count(cs."studentId")::int AS "students"
        FROM class_groups cg
        JOIN academic_years ay ON ay.id = cg."academicYearId" AND ay."isCurrent"
        LEFT JOIN class_students cs ON cs."classId" = cg.id
        GROUP BY cg.id, cg.name ORDER BY cg.name
      `),
    ]);

    return {
      overview,
      attendance: {
        ...attendance,
        attendanceRate: Number(attendance.attendanceRate || 0),
      },
      grades: {
        ...grades,
        averageGrade: Number(grades.averageGrade || 0),
      },
      activity,
      levels,
      groups,
      generatedAt: new Date(),
    };
  }

  async getStats() {
    // Count total students
    const totalStudents = await this.studentsRepository.count({
      relations: ['user'],
      where: {
        user: {
          isActive: true,
        },
      },
    });

    // Count total teachers
    const totalTeachers = await this.teachersRepository.count({
      relations: ['user'],
      where: {
        user: {
          isActive: true,
        },
      },
    });

    // Count total classes
    const totalClasses = await this.classGroupsRepository.count();

    // Count evaluations
    const [completedEvaluations, pendingEvaluations] = await Promise.all([
      this.evaluationsRepository.count({
        where: {
          status: EvaluationStatus.FINALIZED,
        },
      }),
      this.evaluationsRepository.count({
        where: {
          status: EvaluationStatus.DRAFT,
        },
      }),
    ]);

    // Average only from real finalized evaluations; never fabricate a fallback.
    const evaluations = await this.evaluationsRepository.find({
      where: {
        status: EvaluationStatus.FINALIZED,
      },
    });
    
    const averageGrade = evaluations.length > 0 
      ? evaluations.reduce((sum, evaluation) => sum + (evaluation.overallScore || 0), 0) / evaluations.length
      : 0;

    // Get distribution by educational level
    const studentsByLevel = await this.studentsRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.educationalLevel', 'level')
      .leftJoinAndSelect('student.user', 'user')
      .where('user.isActive = :isActive', { isActive: true })
      .getMany();

    const levelDistribution = {
      infantil: studentsByLevel.filter(s => s.educationalLevel?.name?.toLowerCase().includes('infantil')).length,
      primaria: studentsByLevel.filter(s => s.educationalLevel?.name?.toLowerCase().includes('primaria')).length,
      secundaria: studentsByLevel.filter(s => s.educationalLevel?.name?.toLowerCase().includes('secundaria')).length,
      other: studentsByLevel.filter(s => !s.educationalLevel).length,
    };

    return {
      totalStudents,
      totalTeachers,
      totalClasses,
      completedEvaluations,
      pendingEvaluations,
      averageGrade: Number(averageGrade.toFixed(1)),
      levelDistribution,
      lastUpdated: new Date(),
    };
  }
}
