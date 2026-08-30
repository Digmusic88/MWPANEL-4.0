import apiClient from './apiClient';

export interface CategoryNode { id: string; name: string; calculationMode: string | null; weight: string | null; sortOrder: number }
export interface TabNode { id: string; name: string; type: 'evaluation' | 'attendance' | 'afternoon_tasks'; weight: string | null; sortOrder: number; isDefault: boolean; isDeletable: boolean; categories: CategoryNode[] }

export const gradebookStructureService = {
  getTree: (subjectAssignmentId: string) => apiClient.get<TabNode[]>(`/gradebook-structure/${subjectAssignmentId}`).then((r) => r.data),
  createTab: (subjectAssignmentId: string, name: string) => apiClient.post(`/gradebook-structure/${subjectAssignmentId}/tabs`, { name }).then((r) => r.data),
  updateTab: (id: string, patch: { name?: string; weight?: number | null }) =>
    apiClient.patch(`/gradebook-structure/tabs/${id}`, patch).then((r) => r.data),
  deleteTab: (id: string) => apiClient.delete(`/gradebook-structure/tabs/${id}`).then((r) => r.data),
  createCategory: (tabId: string, name: string) => apiClient.post(`/gradebook-structure/tabs/${tabId}/categories`, { name }).then((r) => r.data),
  updateCategory: (id: string, patch: { name?: string; weight?: number | null }) =>
    apiClient.patch(`/gradebook-structure/categories/${id}`, patch).then((r) => r.data),
  deleteCategory: (id: string) => apiClient.delete(`/gradebook-structure/categories/${id}`).then((r) => r.data),
  moveItem: (itemType: 'activity' | 'task', itemId: string, categoryId: string) =>
    apiClient.patch(`/gradebook-structure/items/move`, { itemType, itemId, categoryId }).then((r) => r.data),
  reorderTabs: (subjectAssignmentId: string, tabIds: string[]) =>
    apiClient.patch(`/gradebook-structure/tabs/reorder`, { subjectAssignmentId, tabIds }).then((r) => r.data),
  reorderCategories: (tabId: string, categoryIds: string[]) =>
    apiClient.patch(`/gradebook-structure/categories/reorder`, { tabId, categoryIds }).then((r) => r.data),
  moveCategoryToTab: (categoryId: string, targetTabId: string) =>
    apiClient.patch(`/gradebook-structure/categories/${categoryId}/move-to-tab`, { targetTabId }).then((r) => r.data),
  reorderItems: (categoryId: string, items: { itemType: 'activity' | 'task'; itemId: string }[]) =>
    apiClient.patch(`/gradebook-structure/items/reorder`, { categoryId, items }).then((r) => r.data),
};
