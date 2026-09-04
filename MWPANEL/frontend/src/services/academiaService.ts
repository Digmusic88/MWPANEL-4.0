import apiClient from '@services/apiClient';
import type { ClassInstance, SearchResult } from './planningNotebookService';

export interface AcademiaGroup { id: string; name: string; programName?: string; serviceName?: string; room?: string; studentCount?: number; }
export interface GridStudent { enrollmentId: string; studentName: string; }
export interface GridData { students: GridStudent[]; dates: string[]; records: Record<string, Record<string, string>>; }
export interface AttRecord { enrollmentId: string; status: string; notes?: string; }
export interface TarRecord { enrollmentId: string; level: string; notes?: string; }
export interface AcademiaSlot {
  id: string; groupId: string; weekday: number; startTime: string; endTime: string;
  room?: string; groupName?: string; teacherName?: string; color?: string;
  programName?: string; serviceName?: string; serviceColor?: string;
}

const clockMinutes = (value?: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(value || '');
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
};

/**
 * Suma la carga semanal real de Academia a partir de sus franjas. Se deduplica
 * por id para que una respuesta repetida de Secretaría no infle el indicador.
 */
export const academiaWeeklyMinutes = (
  slots: AcademiaSlot[],
  groupId?: string,
): number => {
  const seen = new Set<string>();
  return (Array.isArray(slots) ? slots : []).reduce((total, slot) => {
    if (!slot?.id || seen.has(slot.id) || (groupId && slot.groupId !== groupId)) {
      return total;
    }
    seen.add(slot.id);
    const start = clockMinutes(slot.startTime);
    const end = clockMinutes(slot.endTime);
    return start !== null && end !== null && end > start
      ? total + end - start
      : total;
  }, 0);
};

export const academiaService = {
  async myGroups(): Promise<{ hasAcademia: boolean; groups: AcademiaGroup[] }> {
    const { data } = await apiClient.get('/teacher/academia/my-groups');
    return data;
  },
  async attendanceGrid(groupId: string, date: string): Promise<GridData> {
    const { data } = await apiClient.get('/teacher/academia/attendance/grid', { params: { groupId, date } });
    return data;
  },
  async attendanceSave(date: string, records: AttRecord[]): Promise<{ ok: boolean; saved: number }> {
    const { data } = await apiClient.post('/teacher/academia/attendance/save', { date, records });
    return data;
  },
  async tareasGrid(groupId: string, date: string): Promise<GridData> {
    const { data } = await apiClient.get('/teacher/academia/tareas/grid', { params: { groupId, date } });
    return data;
  },
  async tareasSave(date: string, records: TarRecord[]): Promise<{ ok: boolean; saved: number }> {
    const { data } = await apiClient.post('/teacher/academia/tareas/save', { date, records });
    return data;
  },
  async schedule(academicYearId?: string, groupId?: string): Promise<AcademiaSlot[]> {
    const { data } = await apiClient.get('/teacher/academia/schedule', { params: { academicYearId, groupId } });
    return Array.isArray(data) ? data : [];
  },
  // ---- Cuaderno de planificación de tarde (proxy a Secretaría), normalizado a ClassInstance ----
  async notebookWeek(from: string, to: string): Promise<ClassInstance[]> {
    const { data } = await apiClient.get('/teacher/academia/notebook/week', { params: { from, to } });
    return (Array.isArray(data) ? data : []).map((r: any) => ({
      date: r.date,
      weekday: r.weekday,
      source: 'afternoon' as const,
      groupId: r.groupId,
      subjectName: r.groupName,
      startTime: r.startTime,
      endTime: r.endTime,
      room: r.room,
      sections: r.sections || [],
      entries: r.entries || {},
    }));
  },
  async notebookDay(date: string): Promise<ClassInstance[]> {
    const { data } = await apiClient.get('/teacher/academia/notebook/day', { params: { date } });
    // day devuelve id/name (sin alias groupId/groupName)
    return (Array.isArray(data) ? data : []).map((r: any) => ({
      date,
      source: 'afternoon' as const,
      groupId: r.id,
      subjectName: r.name,
      startTime: r.startTime,
      endTime: r.endTime,
      room: r.room,
      sections: r.sections || [],
      entries: r.entries || {},
    }));
  },
  async notebookSections(groupId: string) {
    const { data } = await apiClient.get('/teacher/academia/notebook/sections', { params: { groupId } });
    return Array.isArray(data) ? data : [];
  },
  async notebookAddSection(groupId: string, name: string) {
    const { data } = await apiClient.post('/teacher/academia/notebook/sections', { groupId, name });
    return data;
  },
  async notebookPatchSection(id: string, body: { name?: string; sortOrder?: number }) {
    const { data } = await apiClient.patch(`/teacher/academia/notebook/sections/${id}`, body);
    return data;
  },
  async notebookDeleteSection(id: string) {
    const { data } = await apiClient.delete(`/teacher/academia/notebook/sections/${id}`);
    return data;
  },
  async notebookSaveEntry(groupId: string, sectionId: string, date: string, content: string, isDone: boolean) {
    const { data } = await apiClient.post('/teacher/academia/notebook/entry', { groupId, sectionId, date, content, isDone });
    return data;
  },
  async notebookSearch(q: string): Promise<SearchResult[]> {
    const { data } = await apiClient.get('/teacher/academia/notebook/search', { params: { q } });
    return (Array.isArray(data) ? data : []).map((r: any) => ({
      date: r.date,
      isDone: !!r.isDone,
      subjectAssignmentId: '',
      subjectName: r.groupName,
      sectionName: r.sectionName,
      content: r.content,
      snippet: r.snippet,
      source: 'afternoon' as const,
    }));
  },
};
