import apiClient from '@services/apiClient';
import { academiaService, academiaWeeklyMinutes } from './academiaService';

export interface RecentEvaluation {
  id: string;
  status: string;
  overallScore: number | string | null; // NUMERIC de Postgres llega como string vía raw query
  date: string;
  studentName: string;
  subjectName: string | null;
}

export interface TeacherOverview {
  teacher: { firstName: string; department: string; position: string; employeeNumber?: string; specialties: string[] };
  academicYear: string | null;
  kpis: {
    totalClasses: number;
    totalStudents: number;
    totalSubjects: number;
    /** Carga lectiva total de mañana y tarde. */
    weeklyHours: number;
    academicWeeklyHours: number;
    afternoonWeeklyHours: number;
  };
  pending: { grading: number; attendance: number };
  recentEvaluations: RecentEvaluation[];
}

export const teacherDashboardService = {
  async getOverview(): Promise<TeacherOverview> {
    const [overviewResponse, afternoonResult] = await Promise.all([
      apiClient.get('/teachers/dashboard/overview'),
      academiaService.schedule().catch(() => []),
    ]);
    const data = overviewResponse.data as Omit<TeacherOverview, 'kpis'> & {
      kpis: Omit<TeacherOverview['kpis'], 'academicWeeklyHours' | 'afternoonWeeklyHours'>;
    };
    const academicWeeklyHours = Number(data.kpis?.weeklyHours) || 0;
    const afternoonWeeklyHours = academiaWeeklyMinutes(afternoonResult) / 60;
    return {
      ...data,
      kpis: {
        ...data.kpis,
        academicWeeklyHours,
        afternoonWeeklyHours,
        weeklyHours: academicWeeklyHours + afternoonWeeklyHours,
      },
    };
  },
};
