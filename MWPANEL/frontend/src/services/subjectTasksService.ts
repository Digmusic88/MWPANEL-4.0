import apiClient from './apiClient';

export type SubjectTaskLevel = 'verde' | 'naranja' | 'roja';
export interface SubjectTaskRecordValue { level: SubjectTaskLevel; notes: string | null }
export interface SaveSubjectTaskRecordInput { studentId: string; level: SubjectTaskLevel; notes?: string }

export const subjectTasksService = {
  getDay: (subjectAssignmentId: string, date: string) =>
    apiClient
      .get<Record<string, SubjectTaskRecordValue>>(`/subject-tasks/${subjectAssignmentId}/day`, { params: { date } })
      .then((r) => r.data),
  saveDay: (subjectAssignmentId: string, date: string, records: SaveSubjectTaskRecordInput[]) =>
    apiClient.post(`/subject-tasks/${subjectAssignmentId}/save`, { date, records }).then((r) => r.data),
};

export interface FamilySubject { id: string; name: string; teacherName: string }
export interface FamilyHistoryRecord { date: string; level: SubjectTaskLevel; notes: string | null }
export interface FamilyHistoryResponse { subjectName: string; records: FamilyHistoryRecord[] }

export const subjectTasksFamilyService = {
  getSubjects: (studentId: string) =>
    apiClient.get<FamilySubject[]>(`/subject-tasks/family/${studentId}/subjects`).then((r) => r.data),
  getHistory: (studentId: string, subjectAssignmentId: string, startDate: string, endDate: string) =>
    apiClient
      .get<FamilyHistoryResponse>(`/subject-tasks/family/${studentId}/${subjectAssignmentId}/history`, {
        params: { startDate, endDate },
      })
      .then((r) => r.data),
};
