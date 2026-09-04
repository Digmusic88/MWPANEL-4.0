import apiClient from '@services/apiClient';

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
  kpis: { totalClasses: number; totalStudents: number; totalSubjects: number; weeklyHours: number };
  pending: { grading: number; attendance: number };
  recentEvaluations: RecentEvaluation[];
}

export const teacherDashboardService = {
  async getOverview(): Promise<TeacherOverview> {
    const { data } = await apiClient.get('/teachers/dashboard/overview');
    return data;
  },
};
