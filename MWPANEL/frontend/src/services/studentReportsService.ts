/**
 * @archivo: studentReportsService.ts
 * @módulo: Student Reports (Visión 360º)
 * @función: Servicio API para gestión de reportes de estudiantes
 *
 * @nota T6 (2026-07-08): Este servicio llamaba a `/student-reports/*`, un
 * controlador que nunca existió en el backend (fue renombrado a
 * `qualitative-reports`, ver
 * backend/src/modules/student-reports/controllers/teacher-report.controller.ts).
 * Todas las llamadas devolvían 404. Se repuntan aquí a las rutas reales de
 * `qualitative-reports`, con una capa de adaptación porque el modelo de datos
 * real del backend es más simple que el que este fichero modelaba:
 *   - El backend NO tiene asignaturas (subjectId), título, archivado ni
 *     objeto de año académico embebidos en el informe: solo una única
 *     etiqueta libre `contextTag` (texto escrito a mano por el profesor).
 *   - Por eso aquí `subject` siempre es null, `tagType` siempre es 'custom'
 *     e `isArchived` siempre es false en los datos mapeados.
 * Detalle completo del mapeo ruta a ruta en
 * /opt/.superpowers/audit/impl-FE-T6.md.
 */

import apiClient from './apiClient';

// ===== TYPES (sin cambios de forma pública: el hook y la página siguen consumiendo esto) =====

export interface Author {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  photoUrl?: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
}

export interface Student {
  id: string;
  enrollmentNumber: string;
  firstName: string;
  lastName: string;
  photoUrl?: string;
}

export interface AcademicYear {
  id: string;
  name: string;
}

export interface Report {
  id: string;
  studentId: string;
  student: Student | null;
  author: Author | null;
  subject: Subject | null;
  customTag: string | null;
  displayTag: string;
  tagType: 'subject' | 'custom';
  title: string | null;
  content: string;
  priority: number;
  priorityLabel: string;
  visibleToFamily: boolean;
  isArchived: boolean;
  academicYear: AcademicYear | null;
  createdAt: string;
  updatedAt: string;
  wasEdited: boolean;
}

export interface GroupedReports {
  subjectName?: string;
  subjectId?: string;
  subjectCode?: string;
  tag?: string;
  reports: Report[];
  count: number;
}

export interface StudentReportsResponse {
  timeline: Report[];
  bySubject: GroupedReports[];
  byCustomTag: GroupedReports[];
  totals: {
    total: number;
    bySubject: number;
    byCustomTag: number;
  };
}

export interface StudentReportStats {
  totalReports: number;
  bySubject: { subjectName: string; count: number }[];
  byCategory: { category: string; count: number }[];
  byPriority: { priority: number; count: number }[];
  recentActivity: string | null;
}

export interface SubjectsAndCategories {
  subjects: Subject[];
  customCategories: string[];
}

export interface CreateReportDto {
  studentId: string;
  subjectId?: string;
  customTag?: string;
  content: string;
  title?: string;
  priority?: number;
  visibleToFamily?: boolean;
  academicYearId?: string;
}

export interface UpdateReportDto {
  subjectId?: string | null;
  customTag?: string | null;
  content?: string;
  title?: string | null;
  priority?: number;
  visibleToFamily?: boolean;
  isArchived?: boolean;
}

export interface QueryReportsParams {
  studentId?: string;
  authorTeacherId?: string;
  subjectId?: string;
  customTag?: string;
  academicYearId?: string;
  priority?: number;
  visibleToFamily?: boolean;
  includeArchived?: boolean;
  startDate?: string;
  endDate?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'priority' | 'subject';
  sortOrder?: 'ASC' | 'DESC';
  page?: number;
  limit?: number;
  search?: string;
}

// ===== FORMA REAL DEL BACKEND (qualitative-reports) =====
// Ver TeacherReportController.transformReport(): solo devuelve esto, nunca
// subject/customTag/tagType/title/isArchived/academicYear.

interface BackendStudentRef {
  id: string;
  enrollmentNumber: string;
  firstName: string;
  lastName: string;
  photoUrl?: string;
  classGroup?: string;
}

interface BackendAuthorRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  photoUrl?: string;
}

interface BackendReport {
  id: string;
  studentId: string;
  student: BackendStudentRef | null;
  author: BackendAuthorRef | null;
  contextTag: string;
  content: string;
  priority: number;
  priorityLabel: string;
  visibleToFamily: boolean;
  createdAt: string;
  updatedAt: string;
  wasEdited: boolean;
}

// ===== HELPERS DE MAPEO (backend real -> forma que ya consumen hook/página) =====

function mapReport(r: BackendReport): Report {
  return {
    id: r.id,
    studentId: r.studentId,
    student: r.student
      ? {
          id: r.student.id,
          enrollmentNumber: r.student.enrollmentNumber,
          firstName: r.student.firstName,
          lastName: r.student.lastName,
          photoUrl: r.student.photoUrl,
        }
      : null,
    author: r.author
      ? {
          id: r.author.id,
          firstName: r.author.firstName,
          lastName: r.author.lastName,
          email: r.author.email,
          photoUrl: r.author.photoUrl,
        }
      : null,
    subject: null, // el backend no modela asignaturas en el informe (solo contextTag libre)
    customTag: r.contextTag,
    displayTag: r.contextTag,
    tagType: 'custom',
    title: null, // el backend no tiene campo título
    content: r.content,
    priority: r.priority,
    priorityLabel: r.priorityLabel,
    visibleToFamily: r.visibleToFamily,
    isArchived: false, // el backend no modela archivado
    academicYear: null, // transformReport() del backend no lo incluye
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    wasEdited: r.wasEdited,
  };
}

/**
 * El backend solo entiende una etiqueta libre `contextTag`. La UI actual
 * (ReportEditorDrawer) todavía puede enviar `customTag` o `subjectId`.
 * `subjectId` no se puede resolver a un nombre legible porque no existe
 * ninguna ruta backend equivalente a "subjects-for-student" (ver informe
 * T6): en la práctica `teacherSubjects` siempre llega vacío desde
 * `getSubjectsAndCategories`, así que `subjectId` nunca se rellena desde la
 * UI. Si algún día llegara poblado igualmente, se usa tal cual como red de
 * seguridad en vez de perder el dato.
 */
function resolveContextTag(data: { customTag?: string | null; subjectId?: string | null }): string {
  if (data.customTag && data.customTag.trim()) return data.customTag.trim();
  if (data.subjectId && data.subjectId.trim()) return data.subjectId.trim();
  return 'General';
}

/**
 * El backend no tiene campo `title`. En vez de perder silenciosamente lo que
 * el profesor escribió, se conserva anteponiéndolo al contenido.
 */
function withTitlePrefix(content: string, title?: string | null): string {
  if (title && title.trim()) {
    return `<p><strong>${title.trim()}</strong></p>${content}`;
  }
  return content;
}

// ===== API SERVICE =====

const studentReportsService = {
  /**
   * Crea un nuevo reporte de estudiante
   * Repuntado T6: POST /student-reports -> POST /qualitative-reports
   */
  async createReport(data: CreateReportDto): Promise<Report> {
    const response = await apiClient.post('/qualitative-reports', {
      studentId: data.studentId,
      contextTag: resolveContextTag(data),
      content: withTitlePrefix(data.content, data.title),
      priority: data.priority,
      visibleToFamily: data.visibleToFamily,
      academicYearId: data.academicYearId,
    });
    return mapReport(response.data.data);
  },

  /**
   * Actualiza un reporte existente
   * Repuntado T6: PATCH /student-reports/:id -> PATCH /qualitative-reports/:id
   */
  async updateReport(reportId: string, data: UpdateReportDto): Promise<Report> {
    const body: Record<string, unknown> = {};
    if (data.customTag !== undefined || data.subjectId !== undefined) {
      body.contextTag = resolveContextTag(data);
    }
    if (data.content !== undefined) {
      body.content = withTitlePrefix(data.content, data.title);
    }
    if (data.priority !== undefined) body.priority = data.priority;
    if (data.visibleToFamily !== undefined) body.visibleToFamily = data.visibleToFamily;
    // data.isArchived se ignora silenciosamente: el backend no tiene
    // concepto de archivado para estos informes (ver informe T6).

    const response = await apiClient.patch(`/qualitative-reports/${reportId}`, body);
    return mapReport(response.data.data);
  },

  /**
   * Elimina un reporte
   * Repuntado T6: DELETE /student-reports/:id -> DELETE /qualitative-reports/:id
   */
  async deleteReport(reportId: string): Promise<void> {
    await apiClient.delete(`/qualitative-reports/${reportId}`);
  },

  /**
   * NO DISPONIBLE (T6 - deshabilitado con elegancia, sin ruta inventada):
   * no existe en `qualitative-reports` un endpoint para obtener un informe
   * individual por su propio ID (solo hay vistas agregadas: my-reports,
   * student/:studentId, for-student/:studentId+contextTag, tutor-dashboard).
   * Esta función no tiene ningún consumidor en el frontend (confirmado por
   * búsqueda en el código en 2026-07-08), así que en vez de apuntar a una
   * ruta que devolvería 404, se deshabilita explícitamente y sin llamada de
   * red.
   */
  async getReportById(_reportId: string): Promise<Report> {
    console.warn(
      '[studentReportsService] getReportById no está disponible: no existe endpoint equivalente en qualitative-reports (ver informe T6).'
    );
    return Promise.reject(
      new Error('Función no disponible: no existe un endpoint para obtener un informe individual por ID.')
    );
  },

  /**
   * Obtiene todos los reportes de un estudiante (vista para tutores)
   * Repuntado T6: GET /student-reports/student/:id -> GET /qualitative-reports/student/:id
   * Forma de respuesta distinta: el backend devuelve
   * {timeline, byContext, stats} en vez de {timeline, bySubject, byCustomTag, totals}
   * y no pagina (no hay page/limit). Se adapta aquí.
   */
  async getStudentReports(
    studentId: string,
    params?: QueryReportsParams
  ): Promise<{ data: StudentReportsResponse; meta: { total: number; page: number; limit: number } }> {
    const response = await apiClient.get(`/qualitative-reports/student/${studentId}`, {
      params: { academicYearId: params?.academicYearId },
    });
    const raw = response.data.data as {
      timeline: BackendReport[];
      byContext: { context: string; reports: BackendReport[]; count: number }[];
      stats: unknown;
    };

    const timeline = raw.timeline.map(mapReport);
    const byCustomTag: GroupedReports[] = raw.byContext.map((g) => ({
      tag: g.context,
      reports: g.reports.map(mapReport),
      count: g.count,
    }));

    return {
      data: {
        timeline,
        bySubject: [], // el backend no agrupa por asignatura: no existe el concepto
        byCustomTag,
        totals: {
          total: timeline.length,
          bySubject: 0,
          byCustomTag: byCustomTag.length,
        },
      },
      meta: {
        total: response.data.meta?.total ?? timeline.length,
        page: 1,
        limit: timeline.length,
      },
    };
  },

  /**
   * Obtiene estadísticas de reportes de un estudiante
   * Repuntado T6: no existe GET /qualitative-reports/student/:id/stats como
   * ruta separada. El backend calcula las estadísticas DENTRO de
   * GET /qualitative-reports/student/:id (campo `stats`). Se reutiliza esa
   * misma ruta y se extrae solo `stats`, adaptando su forma.
   */
  async getStudentStats(
    studentId: string,
    academicYearId?: string
  ): Promise<StudentReportStats> {
    const response = await apiClient.get(`/qualitative-reports/student/${studentId}`, {
      params: { academicYearId },
    });
    const stats = response.data.data.stats as {
      totalReports: number;
      byContext: { contextTag: string; count: number }[];
      byPriority: { priority: number; count: number }[];
      lastReportDate: string | null;
    };

    return {
      totalReports: stats.totalReports,
      bySubject: [], // no existe desglose por asignatura en el backend
      byCategory: stats.byContext.map((c) => ({ category: c.contextTag, count: c.count })),
      byPriority: stats.byPriority,
      recentActivity: stats.lastReportDate,
    };
  },

  /**
   * Obtiene los reportes creados por el profesor autenticado
   * Repuntado T6: GET /student-reports/my-reports -> GET /qualitative-reports/my-reports
   */
  async getMyReports(
    params?: QueryReportsParams
  ): Promise<{ data: Report[]; meta: { total: number; page: number; limit: number } }> {
    const response = await apiClient.get('/qualitative-reports/my-reports', {
      params: { academicYearId: params?.academicYearId },
    });
    const data = (response.data.data as BackendReport[]).map(mapReport);
    return {
      data,
      meta: {
        total: response.data.meta?.total ?? data.length,
        page: 1,
        limit: data.length,
      },
    };
  },

  /**
   * Obtiene las asignaturas que el profesor imparte al estudiante
   * y las categorías personalizadas disponibles
   *
   * Repuntado PARCIAL (T6): no existe `GET /student-reports/subjects-for-student/:id`
   * ni equivalente en `qualitative-reports` (no hay forma de listar qué
   * asignaturas imparte el profesor a un alumno concreto desde este módulo).
   * Se degrada con elegancia: `subjects` siempre vacío (la UI ya soporta
   * este caso: el selector de contexto en ReportEditorDrawer solo muestra el
   * grupo "Categorías Generales" cuando no hay asignaturas). Para
   * `customCategories` SÍ hay un endpoint real (mejor que el fallback
   * estático que ya tenía el hook): `GET /qualitative-reports/context-tags`
   * (etiquetas predefinidas + realmente usadas).
   */
  async getSubjectsAndCategories(
    _studentId: string,
    academicYearId?: string
  ): Promise<SubjectsAndCategories> {
    const response = await apiClient.get('/qualitative-reports/context-tags', {
      params: { academicYearId },
    });
    return {
      subjects: [],
      customCategories: response.data.data.all as string[],
    };
  },

  /**
   * Obtiene las categorías predefinidas
   * Repuntado T6: GET /student-reports/categories -> GET /qualitative-reports/context-tags
   * El backend devuelve {predefined, used, all}; esta función históricamente
   * devuelve solo string[], así que se aplana a `.all` (predefinidas + usadas, sin duplicados).
   */
  async getCategories(): Promise<string[]> {
    const response = await apiClient.get('/qualitative-reports/context-tags');
    return response.data.data.all as string[];
  },
};

export default studentReportsService;
