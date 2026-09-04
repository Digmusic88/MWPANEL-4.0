import apiClient from './apiClient';
import { enableClosure, disableClosure } from './closureApi';

export interface HandoverYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isArchived: boolean;
  closedAt?: string;
  closureReason?: string;
}

export interface CreateYearDto {
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  isActive?: boolean; // el backend lo mapea a isCurrent; NO usar aquí (activación es paso 3)
}

export interface HandoverState {
  source: HandoverYear | null; // año a cerrar (isCurrent al inicio)
  target: HandoverYear | null; // próximo año
  step1Done: boolean; // target existe
  step2Done: boolean; // target tiene estructura académica mínima completa
  step3Done: boolean; // target isCurrent
  step4Done: boolean; // source isArchived
  readiness: YearReadiness | null;
}

export interface YearReadiness {
  ready: boolean;
  classGroups: number;
  subjectAssignments: number;
  evaluationPeriods: number;
  tutoringGroups: number;
  teachingAssignments: number;
  linkedSubjectAssignments: number;
  unlinkedSubjectAssignments: number;
  safeDraft: boolean;
}

export interface SecretariaYearStatus {
  available: boolean;
  linked: boolean;
  matchedByName: boolean;
  ambiguous: boolean;
  conflict: boolean;
  secretariaYear: {
    id: string;
    label: string;
    start_date: string;
    end_date: string;
    is_active: boolean;
    is_enrollment_open: boolean;
    mwpanel_academic_year_id: string | null;
  } | null;
}

const HANDOVER_STORAGE_KEY = 'mw_year_handover';

export const yearClosureService = {
  async getYears(): Promise<HandoverYear[]> {
    const res = await apiClient.get('/academic-years');
    return res.data;
  },
  async createYear(dto: CreateYearDto): Promise<HandoverYear> {
    // NO activar en la creación; la activación es un paso explícito posterior.
    const res = await apiClient.post('/academic-years', {
      ...dto,
      isActive: false,
    });
    return res.data;
  },
  async cloneStructure(targetId: string, sourceId: string): Promise<any> {
    const res = await apiClient.post(
      `/academic-years/${targetId}/clone-structure?sourceYearId=${sourceId}`
    );
    return res.data; // { groups, assignments, ... , warnings }
  },
  async activateYear(id: string): Promise<any> {
    const res = await apiClient.put(`/academic-years/${id}/activate`);
    return res.data;
  },
  async getSecretariaStatus(id: string): Promise<SecretariaYearStatus> {
    const res = await apiClient.get(`/academic-years/${id}/secretaria-status`);
    return res.data;
  },
  async closeYear(
    id: string
  ): Promise<{
    archived: boolean;
    expediente?: { students: number; records: number };
  }> {
    const res = await apiClient.put(`/academic-years/${id}/close`, { reason: 'Cierre ordinario del curso académico confirmado por administración' });
    return res.data;
  },
  async getReadiness(targetId: string): Promise<YearReadiness> {
    const res = await apiClient.get(`/academic-years/${targetId}/readiness`);
    return res.data;
  },
  async getHandoverState(
    sourceYearId: string,
    targetYearId?: string
  ): Promise<HandoverState> {
    const years = await this.getYears();
    const source = years.find(y => y.id === sourceYearId) ?? null;
    const target = targetYearId
      ? (years.find(y => y.id === targetYearId) ?? null)
      : null;
    const step1Done = !!target;
    const readiness = target ? await this.getReadiness(target.id) : null;
    const step2Done = readiness?.ready ?? false;
    const step3Done = !!target?.isCurrent;
    const step4Done = !!source?.isArchived;
    return {
      source,
      target,
      step1Done,
      step2Done,
      step3Done,
      step4Done,
      readiness,
    };
  },
  // Modo Cierre: mantiene para el profesorado su organización docente además
  // del suelo de seguridad. Así puede consultar su horario y gestionar el
  // alumnado de los grupos ya asignados mientras administración completa el
  // cambio de curso, sin abrir la edición del horario académico.
  // Se envía una lista mínima NO vacía ('perfil') por rol: el backend trata una lista
  // vacía como "sin configurar" y cae en DEFAULT_ALLOWED_SECTIONS (que incluye blog y
  // calendario). Con 'perfil' + el suelo forzado del backend queda exactamente
  // perfil + comunicaciones abiertas.
  async enableClosureLockdown(): Promise<void> {
    await enableClosure({
      allowedSectionsByRole: {
        teacher: ['perfil', 'organizacion_docente'],
        student: ['perfil'],
        family: ['perfil'],
      },
      message:
        'Cierre de curso en proceso. Algunas secciones están temporalmente bloqueadas.',
    });
  },
  async disableClosureLockdown(): Promise<void> {
    await disableClosure();
  },
  // --- Persistencia del traspaso en curso (reanudabilidad tras recargar la página) ---
  // Guarda el año a cerrar para que, si el admin activa el año nuevo y luego recarga,
  // el asistente reanude contra el año ANTIGUO (ya no isCurrent) en vez de tratar el
  // recién activado como el año a cerrar.
  saveHandover(sourceYearId: string): void {
    try {
      localStorage.setItem(
        HANDOVER_STORAGE_KEY,
        JSON.stringify({ sourceYearId })
      );
    } catch {
      // SSR / localStorage no disponible: no bloquear el asistente
    }
  },
  getPendingHandover(): { sourceYearId: string } | null {
    try {
      const raw = localStorage.getItem(HANDOVER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.sourceYearId === 'string') {
        return { sourceYearId: parsed.sourceYearId };
      }
      return null;
    } catch {
      return null;
    }
  },
  clearHandover(): void {
    try {
      localStorage.removeItem(HANDOVER_STORAGE_KEY);
    } catch {
      // no-op
    }
  },
};

export default yearClosureService;
