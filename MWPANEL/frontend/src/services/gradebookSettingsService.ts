import apiClient from './apiClient';

export interface ValueRange { min: number; max: number; label: string; icon?: string }
export interface ColorRange { min: number; max: number; color: string }
export interface TeacherValueTemplate { id: string; name: string; ranges: ValueRange[] }
export interface GradebookColumnSettings {
  columnType: 'activity' | 'task';
  columnId: string;
  colorRanges: ColorRange[] | null;
  valueTemplateId: string | null;
  valueTemplate?: TeacherValueTemplate | null;
}

export const gradebookSettingsService = {
  getForColumns: (columns: { columnType: 'activity' | 'task'; columnId: string }[]) => {
    const param = columns.map((c) => `${c.columnType}:${c.columnId}`).join(',');
    return apiClient
      .get<Record<string, GradebookColumnSettings>>(`/gradebook-column-settings?columns=${encodeURIComponent(param)}`)
      .then((r) => r.data);
  },
  upsertColumnSettings: (columnType: 'activity' | 'task', columnId: string, payload: { colorRanges?: ColorRange[] | null; valueTemplateId?: string | null }) =>
    apiClient.put(`/gradebook-column-settings/${columnType}/${columnId}`, payload).then((r) => r.data),

  listTemplates: () => apiClient.get<TeacherValueTemplate[]>('/teacher-value-templates').then((r) => r.data),
  createTemplate: (payload: { name: string; ranges: ValueRange[] }) =>
    apiClient.post('/teacher-value-templates', payload).then((r) => r.data),
  updateTemplate: (id: string, payload: Partial<{ name: string; ranges: ValueRange[] }>) =>
    apiClient.patch(`/teacher-value-templates/${id}`, payload).then((r) => r.data),
  deleteTemplate: (id: string) => apiClient.delete(`/teacher-value-templates/${id}`).then((r) => r.data),
};
