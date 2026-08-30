import apiClient from '@services/apiClient';

export interface CustomFieldDefinition {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  dataType: 'text' | 'number' | 'boolean' | 'date' | 'select';
  options?: string[] | null;
  isSensitive: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface StudentFieldValueView {
  fieldDefinitionId: string;
  key: string;
  name: string;
  dataType: string;
  isSensitive: boolean;
  value: string | null;
}

export interface NeedGroup {
  id: string;
  name: string;
  description?: string | null;
  academicYearId: string;
  isActive: boolean;
}

export const studentExtraDataService = {
  // Definiciones (admin)
  listDefinitions: () => apiClient.get<CustomFieldDefinition[]>('/student-custom-fields/definitions').then((r) => r.data),
  createDefinition: (payload: Partial<CustomFieldDefinition>) =>
    apiClient.post('/student-custom-fields/definitions', payload).then((r) => r.data),
  updateDefinition: (id: string, payload: Partial<CustomFieldDefinition>) =>
    apiClient.patch(`/student-custom-fields/definitions/${id}`, payload).then((r) => r.data),
  deleteDefinition: (id: string) => apiClient.delete(`/student-custom-fields/definitions/${id}`).then((r) => r.data),

  // Valores (admin + teacher lectura)
  getStudentFieldValues: (studentId: string) =>
    apiClient.get<StudentFieldValueView[]>(`/student-custom-fields/student/${studentId}`).then((r) => r.data),
  saveStudentFieldValues: (studentId: string, values: { fieldDefinitionId: string; value: string | null }[]) =>
    apiClient.put(`/student-custom-fields/student/${studentId}/values`, { values }).then((r) => r.data),
  getClassGroupFieldValues: (classGroupId: string) =>
    apiClient.get(`/student-custom-fields/class-group/${classGroupId}`).then((r) => r.data),

  // Subgrupos (admin)
  listNeedGroups: (academicYearId?: string) =>
    apiClient.get<NeedGroup[]>('/student-need-groups', { params: { academicYearId } }).then((r) => r.data),
  createNeedGroup: (payload: { name: string; description?: string; academicYearId: string }) =>
    apiClient.post('/student-need-groups', payload).then((r) => r.data),
  updateNeedGroup: (id: string, payload: Partial<{ name: string; description: string; isActive: boolean }>) =>
    apiClient.patch(`/student-need-groups/${id}`, payload).then((r) => r.data),
  deleteNeedGroup: (id: string) => apiClient.delete(`/student-need-groups/${id}`).then((r) => r.data),
  listNeedGroupMembers: (groupId: string) =>
    apiClient.get(`/student-need-groups/${groupId}/members`).then((r) => r.data),
  addNeedGroupMembers: (groupId: string, studentIds: string[]) =>
    apiClient.post(`/student-need-groups/${groupId}/members`, { studentIds }).then((r) => r.data),
  removeNeedGroupMember: (groupId: string, studentId: string) =>
    apiClient.delete(`/student-need-groups/${groupId}/members/${studentId}`).then((r) => r.data),

  // Subgrupos (lectura staff, para la ficha del profesor)
  getStudentNeedGroups: (studentId: string) =>
    apiClient.get<{ id: string; name: string }[]>(`/student-need-groups/student/${studentId}`).then((r) => r.data),
};
