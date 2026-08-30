import { Injectable, Logger } from '@nestjs/common';
import { GradesService } from '../../grades/grades.service';
import { TasksService } from '../../tasks/tasks.service';
import { AttendanceService } from '../../attendance/attendance.service';
import { UserRole } from '../../users/entities/user.entity';

export interface StudentOverview {
  student: { firstName: string; lastName: string; enrollmentNumber: string };
  kpis: {
    averageGrade: number;
    totalSubjects: number;
    pendingTasks: number;
    testYourself: number;
    attendanceRate: number;
  };
  subjects: Array<{ subjectId: string; subjectName: string; averageGrade: number; teacherName: string }>;
  attention: {
    dueSoon: Array<{ id: string; title: string; subjectName: string; dueDate: string }>;
    overdueCount: number;
    newGrades: Array<{ id: string; title: string; subjectName: string; grade: number; maxGrade: number }>;
  };
}

const toNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

@Injectable()
export class StudentDashboardService {
  private readonly logger = new Logger(StudentDashboardService.name);

  constructor(
    private readonly gradesService: GradesService,
    private readonly tasksService: TasksService,
    private readonly attendanceService: AttendanceService,
  ) {}

  async getOverview(userId: string): Promise<StudentOverview> {
    // 1) Resolver alumno + notas canónicas (misma fuente que la página de Notas)
    const student = await this.gradesService.getStudentByUserId(userId);
    const grades = await this.gradesService.getStudentGrades(student.id, userId, UserRole.STUDENT);

    const subjects = (grades.subjectGrades || []).map((sg: any) => ({
      subjectId: sg.subjectId,
      subjectName: sg.subjectName,
      averageGrade: toNum(sg.averageGrade),
      teacherName: [sg.teacherFirstName, sg.teacherLastName].filter(Boolean).join(' ').trim(),
    }));

    const newGrades = (grades.recentGrades || []).slice(0, 4).map((g: any) => ({
      id: g.id,
      title: g.title,
      subjectName: g.subject?.name || '',
      grade: toNum(g.grade),
      maxGrade: toNum(g.maxGrade),
    }));

    // 2) Tareas: pendientes / test yourself / próximas / vencidas
    let pendingTasks = 0;
    let testYourself = 0;
    let overdueCount = 0;
    const dueSoon: StudentOverview['attention']['dueSoon'] = [];
    try {
      const { tasks } = await this.tasksService.getStudentTasks(userId, { limit: 100 } as any);
      const now = Date.now();
      const soonLimit = now + 72 * 60 * 60 * 1000;
      for (const t of tasks || []) {
        const notSubmitted =
          !t.submissions?.length || t.submissions[0]?.status === 'not_submitted';
        if (!notSubmitted) continue;
        if (t.taskType === 'exam') testYourself++;
        else pendingTasks++;
        const due = t.dueDate ? new Date(t.dueDate).getTime() : null;
        if (due != null && due < now) overdueCount++;
        else if (due != null && due <= soonLimit) {
          dueSoon.push({
            id: t.id,
            title: t.title,
            subjectName: t.subjectAssignment?.subject?.name || '',
            dueDate: t.dueDate as any,
          });
        }
      }
      dueSoon.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
    } catch (err) {
      this.logger.warn(`getStudentTasks falló para ${userId}: ${err?.message ?? err}`);
    }

    // 3) Asistencia (últimos 30 días), fail-soft
    let attendanceRate = 0;
    try {
      const att = await this.attendanceService.getStudentAttendanceStats(
        student.id, 30, userId, UserRole.STUDENT,
      );
      attendanceRate = toNum(att?.stats?.attendanceRate);
    } catch (err) {
      this.logger.warn(`attendance stats falló para ${student.id}: ${err?.message ?? err}`);
    }

    return {
      student: {
        firstName: grades.student?.firstName || '',
        lastName: grades.student?.lastName || '',
        enrollmentNumber: grades.student?.enrollmentNumber || '',
      },
      kpis: {
        averageGrade: toNum(grades.summary?.overallAverage),
        totalSubjects: toNum(grades.summary?.totalSubjects),
        pendingTasks,
        testYourself,
        attendanceRate,
      },
      subjects,
      attention: { dueSoon: dueSoon.slice(0, 5), overdueCount, newGrades },
    };
  }
}
