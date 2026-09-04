import apiClient from './apiClient';
import type {
  LessonWorkspace,
  LessonFolder,
  LessonResource,
  LessonResourceShare,
  CreateLessonWorkspaceRequest,
  UpdateLessonWorkspaceRequest,
  CreateLessonFolderRequest,
  UpdateLessonFolderRequest,
  CreateLessonResourceRequest,
  UpdateLessonResourceRequest,
  ShareLessonResourceRequest,
  LessonResourceQuery,
  LessonWorkspaceQuery,
  LessonFolderQuery,
  PaginatedLessonResourcesResponse,
  TsxValidationResult,
  TsxSandboxResult,
  SandboxConfig
} from '../types/lessons';
import type { LessonResourceAudience, LessonResourceAudienceMode, LessonWorkspaceStudent } from '../types/lessons';
import type { LessonResourceQuiz } from '../types/lessons';

// Use the centralized apiClient which already has the correct configuration
const api = apiClient;

export const normalizeWorkspace = (raw: any): LessonWorkspace => {
  if (!raw) return raw;
  const assignment = raw.subjectAssignment;
  const academicYear = raw.academicYear
    || raw.historicalAcademicYear
    || assignment?.academicYear
    || assignment?.classGroup?.academicYear;
  const academicYearName = typeof academicYear === 'string' ? academicYear : academicYear?.name;
  const teacherUser = assignment?.teacher?.user || raw.ownerUser;
  const teacherProfile = teacherUser?.profile;
  const classGroup = raw.classGroup || assignment?.classGroup;
  const activeFolders = Array.isArray(raw.folders)
    ? raw.folders.filter((folder: any) => folder?.isActive !== false)
    : [];
  const derivedStats = Array.isArray(raw.folders)
    ? activeFolders.reduce((stats: any, folder: any) => {
        const activeResources = Array.isArray(folder.resources)
          ? folder.resources.filter((resource: any) => resource?.isActive !== false)
          : [];
        stats.totalFolders += 1;
        stats.totalResources += activeResources.length;
        activeResources.forEach((resource: any) => {
          const type = resource?.type || 'unknown';
          stats.resourcesByType[type] = (stats.resourcesByType[type] || 0) + 1;
        });
        return stats;
      }, { totalFolders: 0, totalResources: 0, resourcesByType: {} as Record<string, number> })
    : undefined;
  return {
    ...raw,
    subject: raw.subject || assignment?.subject || raw.historicalSubject,
    academicYear,
    classGroup: classGroup ? {
      ...classGroup,
      academicYear: typeof classGroup.academicYear === 'string'
        ? classGroup.academicYear
        : classGroup.academicYear?.name || academicYearName,
    } : undefined,
    teacher: raw.teacher || (teacherUser ? {
      id: assignment?.teacher?.id || teacherUser.id,
      name: [teacherProfile?.firstName, teacherProfile?.lastName].filter(Boolean).join(' ') || teacherUser.email,
      email: teacherUser.email || '',
    } : undefined),
    // TypeORM getters are not enumerable in the raw JSON response. The API
    // still includes folders/resources when includeStats=true, so derive the
    // exact active totals here instead of showing every imported archive as
    // “0 lecciones”.
    stats: raw.stats || derivedStats,
  };
};

// ========================================
// WORKSPACE API
// ========================================

export const lessonsWorkspaceApi = {
  async getAll(query?: LessonWorkspaceQuery): Promise<LessonWorkspace[]> {
    const { data } = await api.get('/lessons/workspaces', { params: query });
    return Array.isArray(data) ? data.map(normalizeWorkspace) : [];
  },

  async getById(id: string): Promise<LessonWorkspace> {
    const { data } = await api.get(`/lessons/workspaces/${id}`);
    return normalizeWorkspace(data);
  },

  async create(workspace: CreateLessonWorkspaceRequest): Promise<LessonWorkspace> {
    const { data } = await api.post('/lessons/workspaces', workspace);
    return normalizeWorkspace(data);
  },

  async update(id: string, workspace: UpdateLessonWorkspaceRequest): Promise<LessonWorkspace> {
    const { data } = await api.put(`/lessons/workspaces/${id}`, workspace);
    return normalizeWorkspace(data);
  },

  async uploadHeader(id: string, file: File): Promise<LessonWorkspace> {
    const body = new FormData();
    body.append('file', file);
    const { data } = await api.post(`/lessons/workspaces/${id}/header`, body);
    return normalizeWorkspace(data);
  },

  async getHeaderBlob(id: string): Promise<Blob> {
    const { data } = await api.get(`/lessons/workspaces/${id}/header`, { responseType: 'blob' });
    return data;
  },

  async deleteHeader(id: string): Promise<LessonWorkspace> {
    const { data } = await api.delete(`/lessons/workspaces/${id}/header`);
    return normalizeWorkspace(data);
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/lessons/workspaces/${id}`);
  },

  async archive(id: string): Promise<LessonWorkspace> {
    const { data } = await api.put(`/lessons/workspaces/${id}/archive`);
    return normalizeWorkspace(data);
  },

  async unarchive(id: string): Promise<LessonWorkspace> {
    const { data } = await api.put(`/lessons/workspaces/${id}/unarchive`);
    return normalizeWorkspace(data);
  },

  async clone(id: string, newAcademicYearId: string): Promise<LessonWorkspace> {
    const { data } = await api.post(`/lessons/workspaces/${id}/clone`, {
      newAcademicYearId
    });
    return normalizeWorkspace(data);
  }
};

// ========================================
// FOLDER API
// ========================================

export const lessonsFolderApi = {
  async getAll(query?: LessonFolderQuery): Promise<LessonFolder[]> {
    const { data } = await api.get('/lessons/folders', { params: query });
    return data;
  },

  async getById(id: string): Promise<LessonFolder> {
    const { data } = await api.get(`/lessons/folders/${id}`);
    return data;
  },

  async create(workspaceId: string, folder: CreateLessonFolderRequest): Promise<LessonFolder> {
    const { data } = await api.post(`/lessons/workspaces/${workspaceId}/folders`, folder);
    return data;
  },

  async update(id: string, folder: UpdateLessonFolderRequest): Promise<LessonFolder> {
    const { data } = await api.put(`/lessons/folders/${id}`, folder);
    return data;
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/lessons/folders/${id}`);
  },

  async reorder(workspaceId: string, folderIds: string[]): Promise<void> {
    await api.put(`/lessons/workspaces/${workspaceId}/folders/reorder`, { folderIds });
  }
};

// ========================================
// RESOURCE API
// ========================================

export const lessonsResourceApi = {
  async getAll(query?: LessonResourceQuery): Promise<PaginatedLessonResourcesResponse> {
    const { data } = await api.get('/lessons/resources', { params: query });
    return data;
  },

  async getById(id: string): Promise<LessonResource> {
    const { data } = await api.get(`/lessons/resources/${id}`);
    return data;
  },

  async getPlaybackUrl(id: string): Promise<{ url: string; expiresAt: string }> {
    const { data } = await api.get(`/lessons/resources/${id}/playback-url`);
    return data;
  },

  async create(folderId: string, resource: CreateLessonResourceRequest): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources`, resource);
    return data;
  },

  async createFile(folderId: string, formData: FormData): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/file`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return data;
  },

  async createYouTube(folderId: string, resource: any): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/youtube`, resource);
    return data;
  },

  async createWebLink(folderId: string, resource: any): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/weblink`, resource);
    return data;
  },

  async createDocument(folderId: string, resource: any): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/document`, resource);
    return data;
  },

  async createPresentation(folderId: string, resource: any): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/presentation`, resource);
    return data;
  },

  async createTsxArtifact(folderId: string, resource: any): Promise<LessonResource> {
    const { data } = await api.post(`/lessons/folders/${folderId}/resources/tsx-artifact`, resource);
    return data;
  },

  async update(id: string, resource: UpdateLessonResourceRequest): Promise<LessonResource> {
    const { data } = await api.put(`/lessons/resources/${id}`, resource);
    return data;
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/lessons/resources/${id}`);
  },

  async reorder(folderId: string, resourceIds: string[]): Promise<void> {
    await api.put(`/lessons/folders/${folderId}/resources/reorder`, { resourceIds });
  },

  async share(id: string, shareData: ShareLessonResourceRequest): Promise<LessonResourceShare> {
    const { data } = await api.post(`/lessons/resources/${id}/share`, shareData);
    return data;
  },

  async unshare(id: string, sharedWithId: string): Promise<void> {
    await api.delete(`/lessons/resources/${id}/share/${sharedWithId}`);
  },

  async getWorkspaceStudents(workspaceId: string): Promise<LessonWorkspaceStudent[]> {
    const { data } = await api.get(`/lessons/workspaces/${workspaceId}/students`);
    return data;
  },

  async getAudience(id: string): Promise<LessonResourceAudience> {
    const { data } = await api.get(`/lessons/resources/${id}/audience`);
    return data;
  },

  async setAudience(
    id: string,
    mode: LessonResourceAudienceMode,
    studentIds: string[] = [],
  ): Promise<LessonResourceAudience> {
    const { data } = await api.put(`/lessons/resources/${id}/audience`, { mode, studentIds });
    return data;
  }
};

export const lessonsQuizApi = {
  async list(resourceId: string, taskId?: string): Promise<LessonResourceQuiz[]> {
    const { data } = await api.get(`/lessons/resources/${resourceId}/quizzes`, { params: taskId ? { taskId } : undefined });
    return Array.isArray(data) ? data : [];
  },

  async create(resourceId: string, payload: any): Promise<LessonResourceQuiz> {
    const { data } = await api.post(`/lessons/resources/${resourceId}/quizzes`, payload);
    return data;
  },

  async update(id: string, payload: any): Promise<LessonResourceQuiz> {
    const { data } = await api.put(`/lessons/quizzes/${id}`, payload);
    return data;
  },

  async archive(id: string): Promise<void> {
    await api.delete(`/lessons/quizzes/${id}`);
  },

  async start(id: string, taskId: string, mediaStarted = false): Promise<any> {
    const { data } = await api.post(`/lessons/quizzes/${id}/start`, { taskId, mediaStarted });
    return data;
  },

  async submit(id: string, taskId: string, answers: Record<string, unknown>, telemetry: Record<string, number>): Promise<any> {
    const { data } = await api.post(`/lessons/quizzes/${id}/submit`, { taskId, answers, telemetry });
    return data;
  },

  async results(id: string, taskId?: string): Promise<any> {
    const { data } = await api.get(`/lessons/quizzes/${id}/results`, { params: taskId ? { taskId } : undefined });
    return data;
  },
};

// ========================================
// TSX SECURITY API
// ========================================

export const tsxSecurityApi = {
  async validateCode(sourceCode: string, dependencies?: string[]): Promise<TsxValidationResult> {
    const { data } = await api.post('/lessons/tsx/validate', { sourceCode, dependencies });
    return data;
  },

  async testInSandbox(
    sourceCode: string, 
    props?: Record<string, any>, 
    config?: SandboxConfig
  ): Promise<TsxSandboxResult> {
    const { data } = await api.post('/lessons/tsx/test', { 
      sourceCode,
      props, 
      config 
    });
    return data;
  },

  async generateSandboxConfig(sourceCode: string): Promise<SandboxConfig> {
    const { data } = await api.post('/lessons/tsx/sandbox-config', { sourceCode });
    return data;
  }
};

// ========================================
// UTILITY FUNCTIONS
// ========================================

export const lessonsUtils = {
  // Extract YouTube video ID from URL
  extractYouTubeId(url: string): string | null {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
      /youtube\.com\/watch\?.*v=([^&\n?#]+)/
    ];
    
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) {
        return match[1];
      }
    }
    return null;
  },

  // Get YouTube thumbnail URL
  getYouTubeThumbnail(videoId: string, quality: 'default' | 'medium' | 'high' | 'maxres' = 'medium'): string {
    return `https://img.youtube.com/vi/${videoId}/${quality}default.jpg`;
  },

  // Format file size
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  },

  // Get file type icon
  getFileTypeIcon(mimeType: string): string {
    const iconMap: Record<string, string> = {
      // Documents
      'application/pdf': 'file-pdf',
      'application/msword': 'file-word',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'file-word',
      'application/vnd.ms-excel': 'file-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'file-excel',
      'application/vnd.ms-powerpoint': 'file-ppt',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'file-ppt',
      'text/plain': 'file-text',
      
      // Images
      'image/jpeg': 'file-image',
      'image/jpg': 'file-image',
      'image/png': 'file-image',
      'image/gif': 'file-image',
      'image/bmp': 'file-image',
      'image/webp': 'file-image',
      'image/svg+xml': 'file-image',
      
      // Audio
      'audio/mp3': 'file-audio',
      'audio/wav': 'file-audio',
      'audio/ogg': 'file-audio',
      'audio/m4a': 'file-audio',
      
      // Video
      'video/mp4': 'file-video',
      'video/avi': 'file-video',
      'video/mov': 'file-video',
      'video/wmv': 'file-video',
      
      // Archives
      'application/zip': 'file-zip',
      'application/x-rar-compressed': 'file-zip',
      'application/x-7z-compressed': 'file-zip',
      
      // Code
      'text/html': 'file-code',
      'text/css': 'file-code',
      'text/javascript': 'file-code',
      'application/json': 'file-code',
    };
    
    return iconMap[mimeType] || 'file';
  },

  // Get resource type display name
  getResourceTypeDisplayName(type: string): string {
    const displayNames: Record<string, string> = {
      'FILE': 'Archivo',
      'YOUTUBE_LINK': 'Video de YouTube',
      'WEB_LINK': 'Enlace Web',
      'INTERNAL_DOC': 'Documento',
      'PRESENTATION': 'Presentación',
      'TSX_ARTIFACT': 'Componente Interactivo'
    };
    
    return displayNames[type] || type;
  },

  // Get visibility display name
  getVisibilityDisplayName(visibility: string): string {
    const displayNames: Record<string, string> = {
      'PRIVATE': 'Privado',
      'CLASS': 'Clase',
      'SCHOOL': 'Escuela',
      'PUBLIC': 'Público'
    };
    
    return displayNames[visibility] || visibility;
  },

  // Get visibility color
  getVisibilityColor(visibility: string): string {
    const colors: Record<string, string> = {
      'PRIVATE': 'red',
      'CLASS': 'blue',
      'SCHOOL': 'green',
      'PUBLIC': 'gold'
    };
    
    return colors[visibility] || 'default';
  },

  // Validate YouTube URL
  isValidYouTubeUrl(url: string): boolean {
    return this.extractYouTubeId(url) !== null;
  },

  // Validate web URL
  isValidWebUrl(url: string): boolean {
    try {
      const urlObj = new URL(url);
      return urlObj.protocol === 'http:' || urlObj.protocol === 'https:';
    } catch {
      return false;
    }
  },

  // Parse tags from string
  parseTags(tagsString: string): string[] {
    if (!tagsString) return [];
    
    try {
      // Try to parse as JSON first
      const parsed = JSON.parse(tagsString);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // Fallback to comma-separated
      return tagsString.split(',').map(tag => tag.trim()).filter(Boolean);
    }
  },

  // Format tags for display
  formatTags(tags: string[]): string {
    return tags.length > 0 ? tags.join(', ') : 'Sin etiquetas';
  },

  // Get duration display
  formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
      return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }
  }
};

// Export all APIs as default
export default {
  workspace: lessonsWorkspaceApi,
  folder: lessonsFolderApi,
  resource: lessonsResourceApi,
  quiz: lessonsQuizApi,
  tsx: tsxSecurityApi,
  utils: lessonsUtils
};
