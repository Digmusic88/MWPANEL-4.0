/**
 * TaskAttachmentsApiService - Servicio real para gestión de archivos adjuntos de tareas
 * Conecta con el backend MW Panel API para funcionalidad completa
 */

import axios, { AxiosResponse } from 'axios';
import { API_BASE_URL } from '../config/api';
import type {
  AttachmentComment,
  CreateCommentDto,
  FolderStructureDto,
  UpdateCommentDto,
} from '../types/attachments';

interface ApiResponse<T> {
  data: T;
  message?: string;
  status: number;
}

interface Task {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  subject: string;
  classGroup: string;
  status: 'draft' | 'published' | 'completed';
  totalStudents: number;
  submittedCount: number;
  requiresFile?: boolean;
  allowedFileTypes?: string[];
  maxFileSizeMB?: number;
  subjectAssignment?: {
    id: string;
    subject: {
      name: string;
    };
    classGroup: {
      name: string;
    };
  };
}

export interface TaskAttachmentStats {
  totalFiles: number;
  totalSize: number;
  filesByType: Record<string, number>;
  recentActivity: Array<{
    id: string;
    action: string;
    user: string;
    createdAt: string;
    details?: Record<string, unknown>;
  }>;
}

interface TaskAttachment {
  id: string;
  taskId: string;
  originalFileName: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
  isStudentSubmission: boolean;
  metadata?: {
    description?: string;
    tags?: string[];
  };
}

interface BackendTaskAttachment {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: string;
  path: string;
  type: string;
  description: string;
  downloadCount: number;
  isActive: boolean;
  uploadedAt: string;
  taskId: string;
}

interface SubmissionAttachment {
  id: string;
  submissionId: string;
  originalFileName: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
}

interface TaskSubmission {
  id: string;
  taskId: string;
  studentId: string;
  content: string;
  submittedAt: string;
  grade?: number;
  feedback?: string;
  attachments?: SubmissionAttachment[];
  student?: {
    id: string;
    firstName: string;
    lastName: string;
  };
}

class TaskAttachmentsApiService {
  /**
   * Get auth data from Zustand store (same as useAuthStore)
   */
  private getAuthData() {
    try {
      const storedData = localStorage.getItem('mw-panel-auth');
      if (!storedData) return null;
      
      const authData = JSON.parse(storedData);
      return authData.state || authData; // Handle different persistence formats
    } catch (error) {
      console.error('Error parsing auth data:', error);
      return null;
    }
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    const authData = this.getAuthData();
    const token = authData?.accessToken;
    const isAuth = authData?.isAuthenticated;
    
    return !!(token && isAuth);
  }

  getAuthState(): { hasToken: boolean; isAuthenticated?: boolean } {
    const authData = this.getAuthData();
    const token = authData?.accessToken;
    
    return {
      hasToken: !!token,
      isAuthenticated: authData?.isAuthenticated,
    };
  }

  private getAuthHeaders() {
    const authData = this.getAuthData();
    const token = authData?.accessToken;
    
    if (!token) {
      throw new Error('No hay token de autenticación. Por favor, inicia sesión nuevamente.');
    }
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }

  private getAuthHeadersForUpload() {
    const authData = this.getAuthData();
    const token = authData?.accessToken;
    
    if (!token) {
      throw new Error('No hay token de autenticación. Por favor, inicia sesión nuevamente.');
    }
    return {
      'Authorization': `Bearer ${token}`,
      // Note: Don't set Content-Type for FormData uploads
    };
  }

  // ==================== TASK MANAGEMENT ====================

  /**
   * Obtener todas las tareas del profesor logueado
   */
  async getMyTasks(): Promise<Task[]> {
    try {
      const response: AxiosResponse<any> = await axios.get(
        `${API_BASE_URL}/tasks/teacher/my-tasks`,
        { headers: this.getAuthHeaders() }
      );
      
      // Transform the response to match our frontend interface
      // The API returns { tasks: [...], total: number }
      const tasks = response.data.tasks || response.data.data || response.data;
      
      if (!Array.isArray(tasks)) {
        throw new Error('La respuesta de tareas no contiene una lista válida');
      }
      
      return tasks.map(this.transformTaskData);
    } catch (error) {
      console.error('Error fetching my tasks:', error);
      throw new Error('No se pudieron cargar las tareas');
    }
  }

  /**
   * Obtener una tarea específica por ID con sus entregas
   */
  async getTaskById(taskId: string): Promise<Task> {
    try {
      const response: AxiosResponse<any> = await axios.get(
        `${API_BASE_URL}/tasks/${taskId}`,
        { headers: this.getAuthHeaders() }
      );
      
      return this.transformTaskData(response.data);
    } catch (error) {
      console.error('❌ Error fetching task by ID:', error);
      throw new Error('No se pudo cargar la tarea');
    }
  }

  /**
   * Transform backend task data to frontend format
   */
  private transformTaskData(backendTask: any): Task {
    // Calculate submitted count from submissions array
    const submittedCount = backendTask.submissions ? 
      backendTask.submissions.filter((sub: any) => sub.status === 'submitted' || sub.status === 'graded').length : 0;
    
    // Calculate total students from submissions array (all submissions for the task)
    const totalStudents = backendTask.submissions ? backendTask.submissions.length : 0;
    
    return {
      id: backendTask.id,
      title: backendTask.title,
      description: backendTask.description || backendTask.instructions || '',
      dueDate: backendTask.dueDate,
      subject: backendTask.subjectAssignment?.subject?.name || backendTask.subject || 'Sin asignatura',
      classGroup: backendTask.subjectAssignment?.classGroup?.name || backendTask.classGroup || 'Sin grupo',
      status: backendTask.status || 'draft',
      totalStudents: totalStudents,
      submittedCount: submittedCount,
      requiresFile: backendTask.requiresFile || false,
      allowedFileTypes: backendTask.allowedFileTypes ? 
        (typeof backendTask.allowedFileTypes === 'string' ? 
          (() => {
            try { return JSON.parse(backendTask.allowedFileTypes); } 
            catch { return []; }
          })() : 
          backendTask.allowedFileTypes
        ) : [],
      maxFileSizeMB: backendTask.maxFileSize ? backendTask.maxFileSize / (1024 * 1024) : 10,
      subjectAssignment: backendTask.subjectAssignment,
    };
  }

  // ==================== TASK ATTACHMENTS ====================

  async getTaskStats(taskId: string): Promise<TaskAttachmentStats> {
    const response: AxiosResponse<TaskAttachmentStats> = await axios.get(
      `${API_BASE_URL}/attachments/tasks/${taskId}/stats`,
      { headers: this.getAuthHeaders() },
    );
    return response.data;
  }

  async getComments(attachmentId: string): Promise<AttachmentComment[]> {
    const response: AxiosResponse<AttachmentComment[]> = await axios.get(
      `${API_BASE_URL}/attachments/${attachmentId}/comments`,
      { headers: this.getAuthHeaders() },
    );
    return response.data;
  }

  async addComment(attachmentId: string, data: CreateCommentDto): Promise<AttachmentComment> {
    const response: AxiosResponse<AttachmentComment> = await axios.post(
      `${API_BASE_URL}/attachments/${attachmentId}/comments`,
      data,
      { headers: this.getAuthHeaders() },
    );
    return response.data;
  }

  async updateComment(commentId: string, data: UpdateCommentDto): Promise<AttachmentComment> {
    const response: AxiosResponse<AttachmentComment> = await axios.patch(
      `${API_BASE_URL}/attachments/comments/${commentId}`,
      data,
      { headers: this.getAuthHeaders() },
    );
    return response.data;
  }

  async deleteComment(commentId: string): Promise<void> {
    await axios.delete(
      `${API_BASE_URL}/attachments/comments/${commentId}`,
      { headers: this.getAuthHeaders() },
    );
  }

  async getFolderStructure(taskId: string, path?: string): Promise<FolderStructureDto> {
    const response: AxiosResponse<FolderStructureDto> = await axios.get(
      `${API_BASE_URL}/attachments/folders/${taskId}`,
      {
        headers: this.getAuthHeaders(),
        params: path ? { path } : undefined,
      },
    );
    return response.data;
  }

  /**
   * Obtener todos los archivos adjuntos de una tarea (material del profesor + entregas de estudiantes)
   */
  async getTaskAttachments(taskId: string): Promise<TaskAttachment[]> {
    try {
      const allAttachments: TaskAttachment[] = [];
      const sourceErrors: unknown[] = [];
      
      // 1. Get task attachments (material del profesor)
      try {
        const taskAttachmentsResponse: AxiosResponse<BackendTaskAttachment[]> = await axios.get(
          `${API_BASE_URL}/tasks/task/${taskId}/attachments`,
          { headers: this.getAuthHeaders() }
        );
        
        const taskAttachments = taskAttachmentsResponse.data || [];
        const transformedTaskAttachments = taskAttachments.map(this.transformAttachment);
        allAttachments.push(...transformedTaskAttachments);
        
      } catch (error) {
        sourceErrors.push(error);
      }
      
      // 2. Get submission attachments (entregas de estudiantes)
      try {
        // Get task details that should include submissions
        const taskResponse: AxiosResponse<any> = await axios.get(
          `${API_BASE_URL}/tasks/${taskId}`,
          { headers: this.getAuthHeaders() }
        );
        
        const taskData = taskResponse.data;
        if (taskData.submissions && Array.isArray(taskData.submissions)) {
          for (const submission of taskData.submissions) {
            if (submission.attachments && Array.isArray(submission.attachments)) {
              let studentName = '';
              let studentData = null;
              
              // Try different ways to get student name
              if (submission.student) {
                studentData = submission.student;
                
                // Method 1: Direct firstName/lastName
                if (submission.student.firstName || submission.student.lastName) {
                  studentName = `${submission.student.firstName || ''} ${submission.student.lastName || ''}`.trim();
                }
                
                // Method 2: User profile
                if (!studentName && submission.student.user?.profile) {
                  const profile = submission.student.user.profile;
                  studentName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim();
                }
                
                // Method 3: User direct fields
                if (!studentName && submission.student.user) {
                  const user = submission.student.user;
                  studentName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
                }
              }
              
              const submissionAttachments = submission.attachments.map(att => {
                // Extract filename following educational resources pattern
                // Use originalName as primary source (like educational resources use driveFileName)
                const displayFileName = att.originalName || att.filename || `archivo_${att.id}`;
                
                // Convert size to number like educational resources formatFileSize expects
                let fileSize = 0;
                if (typeof att.size === 'string') {
                  fileSize = parseInt(att.size) || 0;
                } else if (typeof att.size === 'number') {
                  fileSize = att.size;
                }
                
                return {
                id: att.id,
                taskId: taskId,
                originalFileName: displayFileName, // Use as display name
                fileName: att.filename || displayFileName, // Server filename
                filePath: att.path || att.filePath || '',
                fileSize: fileSize,
                mimeType: att.mimeType,
                uploadedBy: studentName || 'Estudiante',
                studentInfo: studentData, // Add full student info for downloads
                uploadedAt: att.uploadedAt,
                isStudentSubmission: true,
                metadata: {
                  description: `Entrega de ${studentName || 'estudiante'}`,
                  type: 'submission',
                  submissionId: submission.id
                }
              };
              });
              
              allAttachments.push(...submissionAttachments);
            }
          }
        }
      } catch (error) {
        sourceErrors.push(error);
      }

      if (sourceErrors.length === 2) {
        throw sourceErrors[0];
      }
      
      return allAttachments;
      
    } catch (error) {
      console.error('❌ Error fetching task attachments:', error);
      // Don't return empty array on auth errors, let component handle it
      if (error.response?.status === 401) {
        throw new Error('No autorizado. Por favor, inicia sesión nuevamente.');
      }
      
      throw new Error(`Error al cargar archivos adjuntos: ${error.message}`);
    }
  }

  /**
   * Transform backend attachment format to frontend format
   */
  private transformAttachment(backendAttachment: BackendTaskAttachment): TaskAttachment {
    // Use originalName as display name following educational resources pattern
    const displayFileName = backendAttachment.originalName || backendAttachment.filename || `archivo_${backendAttachment.id}`;
    
    // Convert size to number like educational resources
    let fileSize = 0;
    if (typeof backendAttachment.size === 'string') {
      fileSize = parseInt(backendAttachment.size) || 0;
    } else if (typeof backendAttachment.size === 'number') {
      fileSize = backendAttachment.size;
    }
    
    return {
      id: backendAttachment.id,
      taskId: backendAttachment.taskId,
      originalFileName: displayFileName, // Use as display name
      fileName: backendAttachment.filename, // Server filename
      filePath: backendAttachment.path,
      fileSize: fileSize,
      mimeType: backendAttachment.mimeType,
      uploadedBy: 'Profesor', // Display name for teacher materials
      uploadedAt: backendAttachment.uploadedAt,
      isStudentSubmission: backendAttachment.type === 'submission',
      metadata: {
        description: backendAttachment.description,
        tags: [],
        type: backendAttachment.type, // Include the attachment type from backend
      },
    };
  }

  /**
   * Subir archivos adjuntos a una tarea (material del profesor)
   */
  async uploadTaskAttachments(taskId: string, files: File[], type: 'instruction' | 'resource' = 'instruction'): Promise<{ message: string; files: string[] }> {
    try {
      const formData = new FormData();
      files.forEach((file) => {
        formData.append('files', file);
      });
      
      // Add the attachment type
      formData.append('type', type);

      const response = await axios.post(
        `${API_BASE_URL}/tasks/task/${taskId}/attachments`,
        formData,
        { headers: this.getAuthHeadersForUpload() }
      );

      return response.data;
    } catch (error) {
      console.error('Error uploading task attachments:', error);
      throw new Error('Error al subir archivos');
    }
  }

  /**
   * Descargar archivo adjunto de tarea o submission con nombre descriptivo
   */
  async downloadTaskAttachment(attachmentId: string, attachment?: TaskAttachment, taskTitle?: string): Promise<void> {
    try {
      // Try task attachment download first
      let response;
      try {
        response = await axios.get(
          `${API_BASE_URL}/tasks/attachments/${attachmentId}/download`,
          {
            headers: this.getAuthHeaders(),
            responseType: 'blob',
          }
        );
      } catch (taskError) {
        // If task attachment fails, try submission attachment
        response = await axios.get(
          `${API_BASE_URL}/tasks/submissions/attachments/${attachmentId}/download`,
          {
            headers: this.getAuthHeaders(),
            responseType: 'blob',
          }
        );
      }

      // Extract filename from Content-Disposition header
      const contentDisposition = response.headers['content-disposition'];
      let filename = 'download';
      if (contentDisposition) {
        const matches = /filename="([^"]*)"/.exec(contentDisposition);
        if (matches && matches[1]) {
          filename = matches[1];
        }
      }

      // Create descriptive filename if attachment info is available
      if (attachment && attachment.isStudentSubmission && attachment.studentInfo) {
        const studentName = `${attachment.studentInfo.firstName || ''} ${attachment.studentInfo.lastName || ''}`.trim();
        const taskName = taskTitle || 'tarea';
        const originalExt = attachment.originalFileName.split('.').pop() || 'file';
        filename = `${studentName}_${taskName}_${attachment.originalFileName}`;
      } else if (attachment) {
        filename = attachment.originalFileName;
      }

      // Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading attachment:', error);
      throw new Error('Error al descargar archivo');
    }
  }

  /**
   * Eliminar archivo adjunto de tarea o submission
   */
  async deleteTaskAttachment(attachmentId: string): Promise<void> {
    try {
      // Try to delete as task attachment first
      try {
        await axios.delete(
          `${API_BASE_URL}/tasks/attachments/${attachmentId}`,
          { headers: this.getAuthHeaders() }
        );
      } catch (taskError) {
        // If task attachment deletion fails, try submission attachment
        await axios.delete(
          `${API_BASE_URL}/tasks/submissions/attachments/${attachmentId}`,
          { headers: this.getAuthHeaders() }
        );
      }
    } catch (error) {
      console.error('Error deleting attachment:', error);
      throw new Error('Error al eliminar archivo');
    }
  }

  /**
   * Descargar múltiples archivos como ZIP
   */
  async downloadMultipleAttachments(attachmentIds: string[], taskTitle: string = 'archivos', attachments?: TaskAttachment[]): Promise<void> {
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      
      for (const attachmentId of attachmentIds) {
        try {
          // Try task attachment download first
          let response;
          try {
            response = await axios.get(
              `${API_BASE_URL}/tasks/attachments/${attachmentId}/download`,
              {
                headers: this.getAuthHeaders(),
                responseType: 'blob',
              }
            );
          } catch (taskError) {
            // If task attachment fails, try submission attachment
            response = await axios.get(
              `${API_BASE_URL}/tasks/submissions/attachments/${attachmentId}/download`,
              {
                headers: this.getAuthHeaders(),
                responseType: 'blob',
              }
            );
          }

          // Extract filename from Content-Disposition header
          const contentDisposition = response.headers['content-disposition'];
          let filename = `archivo_${attachmentId}`;
          if (contentDisposition) {
            const matches = /filename="([^"]*)"/.exec(contentDisposition);
            if (matches && matches[1]) {
              filename = matches[1];
            }
          }

          // Try to get attachment info from provided attachments array
          const attachmentInfo = attachments ? attachments.find(att => att.id === attachmentId) : null;
          
          if (attachmentInfo && attachmentInfo.isStudentSubmission && attachmentInfo.studentInfo) {
            const studentName = `${attachmentInfo.studentInfo.firstName || ''} ${attachmentInfo.studentInfo.lastName || ''}`.trim();
            const taskName = taskTitle || 'tarea';
            filename = `${studentName}_${taskName}_${attachmentInfo.originalFileName}`;
          } else if (attachmentInfo) {
            filename = attachmentInfo.originalFileName;
          }

          // Add file to ZIP
          zip.file(filename, response.data);
        } catch (error) {
          console.error(`Error downloading attachment ${attachmentId}:`, error);
          // Continue with other files even if one fails
        }
      }

      // Generate ZIP and download
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = window.URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${taskTitle.replace(/[^a-zA-Z0-9]/g, '_')}_archivos.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
    } catch (error) {
      console.error('Error creating ZIP download:', error);
      throw new Error('Error al descargar archivos como ZIP');
    }
  }

  // ==================== TASK SUBMISSIONS ====================

  /**
   * Obtener entregas de estudiantes para una tarea
   */
  async getTaskSubmissions(taskId: string): Promise<TaskSubmission[]> {
    const response: AxiosResponse<{ submissions?: TaskSubmission[] }> = await axios.get(
      `${API_BASE_URL}/tasks/${taskId}`,
      { headers: this.getAuthHeaders() }
    );

    if (!Array.isArray(response.data?.submissions)) {
      throw new Error('La respuesta de la tarea no contiene una lista válida de entregas');
    }

    return response.data.submissions;
  }

  /**
   * Obtener detalles de una entrega específica
   */
  async getSubmission(submissionId: string): Promise<TaskSubmission> {
    try {
      const response: AxiosResponse<TaskSubmission> = await axios.get(
        `${API_BASE_URL}/tasks/submissions/${submissionId}`,
        { headers: this.getAuthHeaders() }
      );
      
      return response.data;
    } catch (error) {
      console.error('Error fetching submission:', error);
      throw new Error('No se pudo cargar la entrega');
    }
  }

  /**
   * Descargar archivo adjunto de entrega de estudiante
   */
  async downloadSubmissionAttachment(attachmentId: string): Promise<void> {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/tasks/submissions/attachments/${attachmentId}/download`,
        {
          headers: this.getAuthHeaders(),
          responseType: 'blob',
        }
      );

      // Extract filename from Content-Disposition header
      const contentDisposition = response.headers['content-disposition'];
      let filename = 'student-submission';
      if (contentDisposition) {
        const matches = /filename="([^"]*)"/.exec(contentDisposition);
        if (matches && matches[1]) {
          filename = matches[1];
        }
      }

      // Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading submission attachment:', error);
      throw new Error('Error al descargar entrega');
    }
  }

  // ==================== STATISTICS ====================

  /**
   * Obtener estadísticas del profesor
   */
  async getTeacherStatistics(): Promise<any> {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/tasks/teacher/statistics`,
        { headers: this.getAuthHeaders() }
      );
      
      return response.data;
    } catch (error) {
      console.error('Error fetching teacher statistics:', error);
      return {
        totalTasks: 0,
        pendingGrading: 0,
        overdueTasks: 0,
        averageGrade: 0,
      };
    }
  }

  // ==================== UTILITY METHODS ====================

  /**
   * Format file size for display
   */
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Get file type icon based on mime type
   */
  getFileTypeIcon(mimeType: string): string {
    if (mimeType.includes('pdf')) return '📄';
    if (mimeType.includes('word') || mimeType.includes('document')) return '📝';
    if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return '📊';
    if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return '📊';
    if (mimeType.includes('image')) return '🖼️';
    if (mimeType.includes('video')) return '🎥';
    if (mimeType.includes('audio')) return '🎵';
    if (mimeType.includes('zip') || mimeType.includes('rar')) return '📦';
    return '📄';
  }

  /**
   * Get file type name based on mime type
   */
  getFileType(mimeType: string): string {
    if (mimeType.includes('pdf')) return 'PDF';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'Word';
    if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return 'Excel';
    if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return 'PowerPoint';
    if (mimeType.startsWith('image/')) return 'Imagen';
    if (mimeType.startsWith('video/')) return 'Video';
    if (mimeType.startsWith('audio/')) return 'Audio';
    if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('7z')) return 'Archivo';
    if (mimeType.includes('text/')) return 'Texto';
    if (mimeType.includes('javascript') || mimeType.includes('json') || mimeType.includes('css')) return 'Código';
    return 'Archivo';
  }
}

export const taskAttachmentsApiService = new TaskAttachmentsApiService();
export default taskAttachmentsApiService;
