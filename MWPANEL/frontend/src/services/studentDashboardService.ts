import dayjs from 'dayjs';
import apiClient from '@services/apiClient';
import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
} from '@/utils/scheduleTime';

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

export interface StudentClass {
  id: string;
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  subjectName: string;
  teacherName: string;
  room: string;
}

export const studentDashboardService = {
  async getOverview(): Promise<StudentOverview> {
    const { data } = await apiClient.get('/students/dashboard/overview');
    return data;
  },

  // "Hoy": fuera del overview (igual que el profesor con usePlanningRows). Fail-soft en el caller.
  async getTodayClasses(): Promise<StudentClass[]> {
    const { data } = await apiClient.get('/schedules/student/current');
    const today = dayjs().day(); // 0=Dom..6=Sáb; el backend usa 1..5 (Lun-Vie) → alinean L-V
    const sessions = Array.isArray(data) ? data : [];
    return sessions
      .filter((s: any) => s.dayOfWeek === today)
      .map((s: any) => {
        const p = s.subjectAssignment?.teacher?.user?.profile;
        return {
          id: s.id,
          startTime: scheduleDisplayTime(scheduleSessionStart(s)),
          endTime: scheduleDisplayTime(scheduleSessionEnd(s)),
          subjectName: s.subjectAssignment?.subject?.name || 'Clase',
          teacherName: [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim(),
          room: s.classroom?.name || '',
        };
      })
      .sort((a: StudentClass, b: StudentClass) => a.startTime.localeCompare(b.startTime));
  },
};
