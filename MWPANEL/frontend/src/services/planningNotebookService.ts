import apiClient from './apiClient';

export interface NotebookSection { id: string; name: string; sortOrder: number; }
export interface EntryValue { content: string | null; isDone: boolean; }
export interface ClassInstance {
  date: string;
  weekday?: number;
  source?: 'morning' | 'afternoon';
  subjectAssignmentId?: string;
  groupId?: string;
  subjectName: string;
  startTime: string;
  endTime: string;
  room?: string;
  sections: NotebookSection[];
  entries: Record<string, EntryValue>;
  filledCount?: number;
}
export interface SearchResult {
  date: string;
  isDone: boolean;
  subjectAssignmentId: string;
  subjectName: string;
  sectionName: string;
  content: string;
  snippet: string;
  source?: 'morning' | 'afternoon';
}
export interface SubjectView {
  sections: NotebookSection[];
  days: { date: string; startTime: string; endTime: string }[];
  entries: Record<string, EntryValue>; // clave `${date}|${sectionId}`
}
export interface MySubject { subjectAssignmentId: string; subjectName: string; courseName?: string; groupName?: string; }
export interface SaveEntryInput {
  subjectAssignmentId: string; sectionId: string; date: string; content?: string; isDone?: boolean;
}
export interface NotebookResource {
  id: string;
  title: string;
  type: string;
  description?: string;
  url?: string;
  linked: boolean;
}

export const planningNotebookService = {
  mySubjects: () =>
    apiClient.get<MySubject[]>('/subject-notebook/my-subjects').then((r) => r.data),
  getSections: (subjectAssignmentId: string) =>
    apiClient.get<NotebookSection[]>('/subject-notebook/sections', { params: { subjectAssignmentId } }).then((r) => r.data),
  addSection: (subjectAssignmentId: string, name: string) =>
    apiClient.post('/subject-notebook/sections', { subjectAssignmentId, name }).then((r) => r.data),
  patchSection: (id: string, body: { name?: string; sortOrder?: number }) =>
    apiClient.patch(`/subject-notebook/sections/${id}`, body).then((r) => r.data),
  deleteSection: (id: string) =>
    apiClient.delete(`/subject-notebook/sections/${id}`).then((r) => r.data),
  saveEntry: (body: SaveEntryInput) =>
    apiClient.post('/subject-notebook/entry', body).then((r) => r.data),
  getSessionResources: (subjectAssignmentId: string, date: string) =>
    apiClient.get<{ available: NotebookResource[]; linked: NotebookResource[] }>('/subject-notebook/session-resources', {
      params: { subjectAssignmentId, date },
    }).then((r) => r.data),
  saveSessionResources: (subjectAssignmentId: string, date: string, resourceIds: string[]) =>
    apiClient.post('/subject-notebook/session-resources', { subjectAssignmentId, date, resourceIds }).then((r) => r.data),
  getWeek: (from: string, to: string) =>
    apiClient.get<ClassInstance[]>('/subject-notebook/week', { params: { from, to } }).then((r) => r.data),
  getDay: (date: string) =>
    apiClient.get<ClassInstance[]>('/subject-notebook/day', { params: { date } }).then((r) => r.data),
  getSubject: (subjectAssignmentId: string, from?: string, to?: string) =>
    apiClient.get<SubjectView>('/subject-notebook/subject', { params: { subjectAssignmentId, from, to } }).then((r) => r.data),
  search: (q: string) =>
    apiClient.get<SearchResult[]>('/subject-notebook/search', { params: { q } }).then((r) => r.data),
};
