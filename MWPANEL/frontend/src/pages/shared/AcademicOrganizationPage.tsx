import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Select,
  Segmented,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ApartmentOutlined,
  AppstoreOutlined,
  BookOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  HistoryOutlined,
  MessageOutlined,
  PlusOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  TableOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Page, PageHeader } from '@/components/ui';
import apiClient from '@/services/apiClient';
import {
  AcademicCalendarItem,
  AcademicCalendarType,
  AcademicClassSessionInput,
  AcademicAuditItem,
  AcademicAuditQuery,
  AcademicSession,
  AcademicSummary,
  AcademicTransferRequest,
  BatchMembershipPreview,
  GroupContext,
  GroupMembership,
  GroupTeacherLink,
  MembershipPreview,
  PrimaryTeacherImpact,
  SessionArchiveImpact,
  SessionDraft,
  SessionImpact,
  StudentPoolItem,
  TeachingAssignment,
  TeachingGroupListItem,
  academicMutationProblem,
  academicOrganizationService,
} from '@/services/academicOrganizationService';

import { useAuthStore } from '@/store/authStore';
import { useAcademicUpdateRevision } from '@/hooks/useAcademicUpdateRevision';
import AcademicScheduleBoard, {
  AcademicSchedulePlacement,
} from '@/components/academic-organization/AcademicScheduleBoard';
import AcademicCreationGuide from '@/components/academic-organization/AcademicCreationGuide';
import AcademicMembershipMigrationPanel from '@/components/academic-organization/AcademicMembershipMigrationPanel';
import {
  academicTransferGroupLabel,
  formatAcademicValidity,
  studentDisplayNameOrUnavailable,
  subjectOptionLabel,
  teachingGroupOptionLabel,
  unavailableCourseLabel,
} from './academicOrganizationPresentation';
import {
  canResolveAcademicTransferRequest,
  canViewAcademicTransferRequests,
} from './academicOrganizationTransferAccess';
import {
  isScheduleIntervalCoveredByWindows,
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
  scheduleTimeToMinutes,
} from '@/utils/scheduleTime';

export const ACADEMIC_STUDENT_POOL_Z_INDEX = 1200;
export const ACADEMIC_STUDENT_POOL_PREVIEW_Z_INDEX = 1300;

const releaseNestedOverlayFocus = () => {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
};

const { Text, Title } = Typography;
const DEFAULT_ASSIGNMENT_REASON =
  'Alta ordinaria de asignación docente para el curso académico seleccionado';
const DEFAULT_GROUP_REASON =
  'Alta ordinaria de grupo docente para el curso académico seleccionado';
const DEFAULT_SESSION_REASON =
  'Planificación ordinaria de una sesión en el horario académico';
const DEFAULT_MEMBERSHIP_REASON = 'Asignación organizativa autorizada';
const DEFAULT_BATCH_MEMBERSHIP_REASON =
  'Incorporación conjunta revisada y autorizada';
const AUDIT_REASON_HELP =
  'Se guarda para la trazabilidad administrativa. Puedes editarlo; no significa que el alta sea excepcional.';
const MAX_INITIAL_CLASS_SESSIONS = 20;
const DAY_OPTIONS = [
  { value: 1, label: 'Lunes' },
  { value: 2, label: 'Martes' },
  { value: 3, label: 'Miércoles' },
  { value: 4, label: 'Jueves' },
  { value: 5, label: 'Viernes' },
];

type AcademicClassSessionFormValue = Partial<AcademicClassSessionInput>;

export const summarizeAcademicClassSessions = (
  sessions: AcademicClassSessionFormValue[] = []
) => {
  const totalMinutes = sessions.reduce((total, session) => {
    const start = scheduleTimeToMinutes(session.startTime);
    const end = scheduleTimeToMinutes(session.endTime);
    return start !== null && end !== null && end > start
      ? total + end - start
      : total;
  }, 0);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const durationLabel = [
    hours ? `${hours} h` : '',
    minutes ? `${minutes} min` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    sessionCount: sessions.length,
    totalMinutes,
    durationLabel: durationLabel || '0 min',
  };
};

export const academicClassSessionOverlapError = (
  sessions: AcademicClassSessionFormValue[] = []
): string | undefined => {
  for (let leftIndex = 0; leftIndex < sessions.length; leftIndex += 1) {
    const left = sessions[leftIndex];
    const leftStart = scheduleTimeToMinutes(left.startTime);
    const leftEnd = scheduleTimeToMinutes(left.endTime);
    if (
      left.dayOfWeek === undefined ||
      leftStart === null ||
      leftEnd === null ||
      leftEnd <= leftStart
    )
      continue;
    for (
      let rightIndex = leftIndex + 1;
      rightIndex < sessions.length;
      rightIndex += 1
    ) {
      const right = sessions[rightIndex];
      const rightStart = scheduleTimeToMinutes(right.startTime);
      const rightEnd = scheduleTimeToMinutes(right.endTime);
      if (
        right.dayOfWeek === left.dayOfWeek &&
        rightStart !== null &&
        rightEnd !== null &&
        rightEnd > rightStart &&
        leftStart < rightEnd &&
        rightStart < leftEnd
      ) {
        return `Las sesiones ${leftIndex + 1} y ${rightIndex + 1} se solapan. Cambia el día o las horas.`;
      }
    }
  }
  return undefined;
};

const CALENDAR_TYPE_OPTIONS: Array<{
  value: AcademicCalendarType;
  label: string;
}> = [
  { value: 'holiday', label: 'Festivo' },
  { value: 'exam_day', label: 'Día de exámenes' },
  { value: 'special_event', label: 'Evento especial' },
  { value: 'no_classes', label: 'Día no lectivo' },
  { value: 'teacher_meeting', label: 'Reunión de profesorado' },
  { value: 'parent_meeting', label: 'Reunión con familias' },
];

const calendarTypeLabel = (type?: AcademicCalendarType) =>
  CALENDAR_TYPE_OPTIONS.find(option => option.value === type)?.label ||
  'Tipo no disponible';

const statusColor = (status?: string) =>
  ({
    active: 'green',
    draft: 'blue',
    legacy: 'default',
    suspended: 'orange',
    pending: 'gold',
    approved: 'green',
    rejected: 'red',
    stale: 'orange',
    cancelled: 'default',
    archived: 'default',
    finalized: 'purple',
    ended: 'default',
  })[status || ''] || 'default';

const statusLabel = (status?: string) =>
  ({
    active: 'Activo',
    draft: 'Borrador',
    legacy: 'Legacy',
    suspended: 'Suspendido',
    pending: 'Pendiente',
    approved: 'Aprobada',
    archived: 'Archivado',
    finalized: 'Finalizado',
    ended: 'Finalizado',
    completed: 'Completado',
    cancelled: 'Cancelado',
    stale: 'Desactualizada',
    rejected: 'Rechazado',
    failed: 'Fallido',
  })[status || ''] || 'Sin estado';

const recurrenceLabel = (recurrence?: string) =>
  ({
    weekly: 'Semanal',
    alternating: 'Semana A/B',
    fortnightly: 'Quincenal',
    one_off: 'Puntual',
  })[recurrence || ''] || 'No indicada';

const transferCauseLabel = (cause?: string) =>
  ({
    same_subject: 'Misma asignatura',
    schedule_conflict: 'Solapamiento horario',
    both: 'Misma asignatura y solapamiento',
  })[cause || ''] || 'Origen académico';

const transferSourceLabel = academicTransferGroupLabel;

const apiError = (error: any, fallback: string) => {
  const responseMessage = error?.response?.data?.message;
  return Array.isArray(responseMessage)
    ? responseMessage.join('. ')
    : responseMessage || fallback;
};

const idempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `academic-${Date.now()}-${Math.random().toString(16).slice(2)}`;

interface CatalogItem {
  id: string;
  name: string;
  isActive?: boolean;
  academicYearId?: string;
  academicYear?: { id: string; name?: string };
  courseId?: string;
  course?: {
    id?: string;
    name?: string;
    cycle?: {
      id?: string;
      name?: string;
      educationalLevel?: { id?: string; name?: string };
    };
  };
  educationalLevel?: { id?: string; name?: string; code?: string };
  preferredEducationalLevel?: { id?: string; name?: string; code?: string };
  courses?: Array<{
    id: string;
    name: string;
    cycle?: {
      id?: string;
      name?: string;
      educationalLevel?: { id?: string; name?: string };
    };
  }>;
}
interface AcademicYear extends CatalogItem {
  isCurrent: boolean;
  startDate: string;
  endDate: string;
}
const asArray = <T,>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

const timeSlotOptionLabel = (slot: {
  name?: string;
  startTime: string;
  endTime: string;
  educationalLevel?: { name?: string };
}) => {
  const [startHour, startMinute] = slot.startTime.split(':').map(Number);
  const [endHour, endMinute] = slot.endTime.split(':').map(Number);
  const duration = Math.max(
    0,
    endHour * 60 + endMinute - (startHour * 60 + startMinute)
  );
  const level = slot.educationalLevel?.name
    ? `${slot.educationalLevel.name} · `
    : '';
  return `${level}${slot.name || 'Franja'} · ${slot.startTime.slice(0, 5)}–${slot.endTime.slice(0, 5)} · ${duration} min`;
};

const baseGroupLabel = (group: CatalogItem) => {
  const paths = (group.courses || []).map(course =>
    [course.cycle?.educationalLevel?.name, course.cycle?.name, course.name]
      .filter(Boolean)
      .join(' › ')
  );
  return paths.length
    ? `${group.name} · ${paths.join(' / ')}`
    : `${group.name} · etapa/ciclo/curso no disponible`;
};

type LifecycleTarget = {
  kind: 'assignment' | 'group';
  action: 'activate' | 'suspend' | 'finalize' | 'archive' | 'delete';
  id: string;
  name: string;
  version: number;
};

type TeacherEditor = {
  mode: 'add' | 'edit' | 'end';
  link?: GroupTeacherLink;
};

type MutationNotice = {
  message: string;
  description: string;
  actionLabel: string;
  action: () => void | Promise<void>;
};

type StudentPoolFilters = {
  educationalLevelId?: string;
  cycleId?: string;
  courseId?: string;
  classGroupId?: string;
};

type AcademicMembershipDateWindow = {
  start: ReturnType<typeof dayjs>;
  end: ReturnType<typeof dayjs>;
  defaultDate: ReturnType<typeof dayjs>;
};

export const academicMembershipDateWindow = (
  group: Pick<TeachingGroupListItem, 'validFrom' | 'validTo'>,
  year: Pick<AcademicYear, 'startDate' | 'endDate'> | undefined,
  isAdmin: boolean,
  today = dayjs()
): AcademicMembershipDateWindow | undefined => {
  const groupStart = dayjs(group.validFrom).startOf('day');
  const groupEnd = dayjs(group.validTo).startOf('day');
  const yearStart = year ? dayjs(year.startDate).startOf('day') : groupStart;
  const yearEnd = year ? dayjs(year.endDate).startOf('day') : groupEnd;
  const currentDay = today.startOf('day');
  if (
    !groupStart.isValid() ||
    !groupEnd.isValid() ||
    !yearStart.isValid() ||
    !yearEnd.isValid()
  )
    return undefined;

  const startCandidates = [groupStart, yearStart];
  if (!isAdmin) startCandidates.push(currentDay);
  const start = startCandidates.reduce((latest, candidate) =>
    candidate.isAfter(latest, 'day') ? candidate : latest
  );
  const end = [groupEnd, yearEnd].reduce((earliest, candidate) =>
    candidate.isBefore(earliest, 'day') ? candidate : earliest
  );
  if (start.isAfter(end, 'day')) return undefined;

  const defaultDate = currentDay.isBefore(start, 'day')
    ? start
    : currentDay.isAfter(end, 'day')
      ? end
      : currentDay;
  return { start, end, defaultDate };
};

const teacherRoleLabel = (role?: string) =>
  ({
    primary: 'Responsable principal',
    co_teacher: 'Codocente',
    substitute: 'Sustituto/a',
    support: 'Apoyo',
  })[role || ''] || 'Colaborador/a';

const highImpactWord = (target?: LifecycleTarget) =>
  target?.action === 'delete'
    ? 'ELIMINAR'
    : target?.action === 'finalize'
      ? 'FINALIZAR'
      : target?.action === 'archive'
        ? 'ARCHIVAR'
        : undefined;

const AcademicOrganizationPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore(state => state.user);
  const isAdmin = user?.role === 'admin';
  const canViewTransfers = canViewAcademicTransferRequests(user);
  const academicRevision = useAcademicUpdateRevision();
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [academicYearId, setAcademicYearId] = useState<string>();
  const [summary, setSummary] = useState<AcademicSummary | null>(null);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [groups, setGroups] = useState<TeachingGroupListItem[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [calendarItems, setCalendarItems] = useState<AcademicCalendarItem[]>(
    []
  );
  const [transferRequests, setTransferRequests] = useState<
    AcademicTransferRequest[]
  >([]);
  const [subjects, setSubjects] = useState<CatalogItem[]>([]);
  const [teachers, setTeachers] = useState<CatalogItem[]>([]);
  const [baseGroups, setBaseGroups] = useState<CatalogItem[]>([]);
  const [timeSlots, setTimeSlots] = useState<
    Array<
      CatalogItem & {
        startTime: string;
        endTime: string;
        order?: number;
        isBreak?: boolean;
        isActive?: boolean;
        educationalLevel?: { id?: string; name?: string; code?: string };
      }
    >
  >([]);
  const [classrooms, setClassrooms] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [yearsError, setYearsError] = useState<string>();
  const [catalogError, setCatalogError] = useState<string>();
  const [organizationError, setOrganizationError] = useState<string>();
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] =
    useState<TeachingAssignment>();
  const [groupOpen, setGroupOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<TeachingGroupListItem>();
  const [classOpen, setClassOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AcademicSession>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [editingCalendarItem, setEditingCalendarItem] =
    useState<AcademicCalendarItem>();
  const [archiveCalendarTarget, setArchiveCalendarTarget] =
    useState<AcademicCalendarItem>();
  const [calendarQuery, setCalendarQuery] = useState('');
  const [calendarTypeFilter, setCalendarTypeFilter] =
    useState<AcademicCalendarType>();
  const [calendarStatusFilter, setCalendarStatusFilter] = useState<
    'active' | 'archived' | 'all'
  >('active');
  const [calendarDateRange, setCalendarDateRange] = useState<
    [ReturnType<typeof dayjs> | null, ReturnType<typeof dayjs> | null] | null
  >(null);
  const [contextGroupId, setContextGroupId] = useState<string>();
  const [groupContext, setGroupContext] = useState<GroupContext>();
  const [poolGroup, setPoolGroup] = useState<TeachingGroupListItem>();
  const [studentPool, setStudentPool] = useState<StudentPoolItem[]>([]);
  const [poolLoading, setPoolLoading] = useState(false);
  const [poolQuery, setPoolQuery] = useState('');
  const [poolPage, setPoolPage] = useState(1);
  const [poolPageSize, setPoolPageSize] = useState(25);
  const [poolTotal, setPoolTotal] = useState(0);
  const [poolError, setPoolError] = useState<string>();
  const [poolFilters, setPoolFilters] = useState<StudentPoolFilters>({});
  const [effectiveFrom, setEffectiveFrom] = useState(dayjs());
  const [membershipPreview, setMembershipPreview] =
    useState<MembershipPreview>();
  const [selectedPoolStudentIds, setSelectedPoolStudentIds] = useState<
    React.Key[]
  >([]);
  const [batchMembershipPreview, setBatchMembershipPreview] =
    useState<BatchMembershipPreview>();
  const [membershipPreviewEffectiveFrom, setMembershipPreviewEffectiveFrom] =
    useState<string>();
  const [batchMembershipContext, setBatchMembershipContext] = useState<{
    groupId: string;
    studentIds: string[];
    effectiveFrom: string;
    idempotencyKey: string;
  }>();
  const [batchMembershipReason, setBatchMembershipReason] = useState(
    DEFAULT_BATCH_MEMBERSHIP_REASON
  );
  const [membershipReason, setMembershipReason] = useState(
    DEFAULT_MEMBERSHIP_REASON
  );
  const [poolAction, setPoolAction] = useState<{
    kind:
      | 'single-preview'
      | 'single-confirm'
      | 'batch-preview'
      | 'batch-confirm';
    studentId?: string;
  }>();
  const [sessionImpact, setSessionImpact] = useState<SessionImpact>();
  const [pendingSession, setPendingSession] = useState<SessionDraft>();
  const [pendingSessionReason, setPendingSessionReason] = useState('');
  const [lifecycleTarget, setLifecycleTarget] = useState<LifecycleTarget>();
  const [archiveSessionTarget, setArchiveSessionTarget] =
    useState<AcademicSession>();
  const [archiveSessionImpact, setArchiveSessionImpact] =
    useState<SessionArchiveImpact>();
  const [closingMembership, setClosingMembership] = useState<GroupMembership>();
  const [teacherEditor, setTeacherEditor] = useState<TeacherEditor>();
  const [primaryTeacherGroup, setPrimaryTeacherGroup] =
    useState<TeachingGroupListItem>();
  const [primaryTeacherImpact, setPrimaryTeacherImpact] =
    useState<PrimaryTeacherImpact>();
  const [mutationNotice, setMutationNotice] = useState<MutationNotice>();
  const [activeTab, setActiveTab] = useState('groups');
  const [scheduleView, setScheduleView] = useState<'table' | 'week' | 'rooms'>(
    'table'
  );
  const [auditItems, setAuditItems] = useState<AcademicAuditItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(25);
  const [auditFilters, setAuditFilters] = useState<Partial<AcademicAuditQuery>>(
    {}
  );
  const [auditLoading, setAuditLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const organizationRequestRef = useRef(0);
  const poolRequestRef = useRef(0);
  const membershipPreviewRequestRef = useRef(0);
  const batchMembershipPreviewRequestRef = useRef(0);
  const poolActionRef = useRef<typeof poolAction>();
  const membershipIdempotencyKeyRef = useRef<string>();
  const catalogRequestRef = useRef(0);
  const auditRequestRef = useRef(0);
  const tabsRootRef = useRef<HTMLDivElement>(null);
  const pendingTabFocusRef = useRef<string>();
  const mutationActionRef = useRef<HTMLButtonElement>(null);
  const [assignmentForm] = Form.useForm();
  const [groupForm] = Form.useForm();
  const [classForm] = Form.useForm();
  const [sessionForm] = Form.useForm();
  const [calendarForm] = Form.useForm();
  const [archiveCalendarForm] = Form.useForm();
  const [lifecycleForm] = Form.useForm();
  const [archiveSessionForm] = Form.useForm();
  const [membershipCloseForm] = Form.useForm();
  const [teacherForm] = Form.useForm();
  const [primaryTeacherForm] = Form.useForm();
  const [auditForm] = Form.useForm();
  const selectedAssignmentSubjectId = Form.useWatch(
    'subjectId',
    assignmentForm
  );
  const selectedClassSubjectId = Form.useWatch('subjectId', classForm);
  const selectedClassSessions =
    (Form.useWatch('sessions', classForm) as
      | AcademicClassSessionFormValue[]
      | undefined) || [];
  const selectedGroupAssignmentId = Form.useWatch(
    'teachingAssignmentId',
    groupForm
  );
  const selectedSessionGroupId = Form.useWatch(
    'subjectAssignmentId',
    sessionForm
  );
  const selectedTeacherEffectiveFrom = Form.useWatch(
    'effectiveFrom',
    teacherForm
  );
  const selectedPrimaryTeacherAssignmentId = Form.useWatch(
    'targetTeachingAssignmentId',
    primaryTeacherForm
  );

  const focusAcademicTab = useCallback((key: string) => {
    const root = tabsRootRef.current;
    const target =
      root?.querySelector<HTMLElement>(
        `[role="tab"][data-node-key="${key}"]`
      ) ||
      [...(root?.querySelectorAll<HTMLElement>('[role="tab"]') || [])].find(
        tab => tab.id.endsWith(`-tab-${key}`)
      );
    target?.focus({ preventScroll: true });
  }, []);

  const switchAcademicTab = useCallback(
    (nextKey: string) => {
      pendingTabFocusRef.current = nextKey;
      // Move focus to the destination before Ant Design hides the current
      // tabpanel. This prevents a focused button from remaining under
      // aria-hidden during programmatic navigation.
      focusAcademicTab(nextKey);
      setActiveTab(nextKey);
    },
    [focusAcademicTab]
  );

  useEffect(() => {
    if (pendingTabFocusRef.current !== activeTab) return;
    const timer = globalThis.setTimeout(() => {
      focusAcademicTab(activeTab);
      pendingTabFocusRef.current = undefined;
    }, 0);
    return () => globalThis.clearTimeout(timer);
  }, [activeTab, focusAcademicTab, scheduleView]);

  const openWeeklySchedule = useCallback(() => {
    setScheduleView('week');
    // Let the weekly view settle before moving to its tab. Ant Design replaces
    // parts of the tab tree when the Segmented control changes; separating the
    // updates keeps the destination tab focused after that replacement.
    globalThis.setTimeout(() => switchAcademicTab('schedule'), 0);
  }, [switchAcademicTab]);

  const loadAcademicYears = useCallback(() => {
    setYearsError(undefined);
    setLoading(true);
    apiClient
      .get('/academic-years')
      .then(response => {
        const values = Array.isArray(response.data)
          ? (response.data as AcademicYear[])
          : [];
        if (!values.length) {
          setYearsError('No hay cursos académicos disponibles para consultar.');
          setLoading(false);
        }
        setYears(values);
        setAcademicYearId(current =>
          current && values.some(year => year.id === current)
            ? current
            : values.find(year => year.isCurrent)?.id || values[0]?.id
        );
      })
      .catch(() => {
        setYears([]);
        setAcademicYearId(undefined);
        setYearsError('No se pudieron cargar los cursos académicos.');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadAcademicYears();
  }, [loadAcademicYears]);

  useEffect(() => {
    const requestId = ++catalogRequestRef.current;
    const requests: Promise<any>[] = [
      apiClient.get('/schedules/time-slots'),
      apiClient.get('/schedules/classrooms'),
    ];
    requests.push(
      apiClient.get('/class-groups', { params: { academicYearId } })
    );
    if (isAdmin) {
      requests.push(apiClient.get('/subjects'), apiClient.get('/teachers'));
    }
    Promise.allSettled(requests).then(results => {
      if (requestId !== catalogRequestRef.current) return;
      const fulfilled = results.map(result =>
        result.status === 'fulfilled' ? result.value.data : []
      );
      setCatalogError(
        results.some(result => result.status === 'rejected')
          ? 'Parte de los catálogos de aulas, franjas o grupos no está disponible.'
          : undefined
      );
      setTimeSlots(
        asArray<any>(fulfilled[0]).map(slot => ({
          id: slot.id,
          name: slot.name,
          startTime: slot.startTime,
          endTime: slot.endTime,
          order: slot.order,
          isBreak: slot.isBreak,
          isActive: slot.isActive,
          educationalLevel: slot.educationalLevel,
        }))
      );
      setClassrooms(
        asArray<any>(fulfilled[1]).map(room => ({
          id: room.id,
          name: room.name,
          isActive: room.isActive,
          preferredEducationalLevel: room.preferredEducationalLevel,
        }))
      );
      setBaseGroups(
        asArray<any>(fulfilled[2])
          .filter(
            group =>
              Boolean(academicYearId) &&
              (group.academicYearId === academicYearId ||
                group.academicYear?.id === academicYearId)
          )
          .map(group => ({
            id: group.id,
            name: group.name,
            academicYearId: group.academicYearId,
            academicYear: group.academicYear,
            courses: group.courses || [],
          }))
      );
      if (isAdmin) {
        setSubjects(
          asArray<any>(fulfilled[3]).map(subject => ({
            id: subject.id,
            name: subject.name,
            courseId: subject.courseId || subject.course?.id,
            course: subject.course,
          }))
        );
        setTeachers(
          asArray<any>(fulfilled[4]).map(teacher => ({
            id: teacher.id,
            name:
              teacher.displayName ||
              `${teacher.user?.profile?.firstName || ''} ${teacher.user?.profile?.lastName || ''}`.trim() ||
              'Profesorado sin nombre disponible',
          }))
        );
      }
    });
    return () => {
      if (requestId === catalogRequestRef.current)
        catalogRequestRef.current += 1;
    };
  }, [academicYearId, isAdmin]);

  const loadOrganization = useCallback(async () => {
    if (!academicYearId) return;
    const requestId = ++organizationRequestRef.current;
    setLoading(true);
    setOrganizationError(undefined);
    // Never leave data from the previous year visible while the new scope loads.
    setSummary(null);
    setAssignments([]);
    setGroups([]);
    setSessions([]);
    setCalendarItems([]);
    setTransferRequests([]);
    const [
      summaryResult,
      assignmentsResult,
      groupsResult,
      sessionsResult,
      calendarResult,
      transfersResult,
    ] = await Promise.allSettled([
      academicOrganizationService.summary(academicYearId),
      academicOrganizationService.teachingAssignments(academicYearId),
      academicOrganizationService.groups(academicYearId),
      academicOrganizationService.sessions(academicYearId),
      academicOrganizationService.calendar(academicYearId),
      canViewTransfers
        ? academicOrganizationService.transferRequests(academicYearId)
        : Promise.resolve([]),
    ]);
    if (requestId !== organizationRequestRef.current) return;
    setSummary(
      summaryResult.status === 'fulfilled' ? summaryResult.value : null
    );
    setAssignments(
      assignmentsResult.status === 'fulfilled' ? assignmentsResult.value : []
    );
    setGroups(groupsResult.status === 'fulfilled' ? groupsResult.value : []);
    setSessions(
      sessionsResult.status === 'fulfilled' ? sessionsResult.value : []
    );
    setCalendarItems(
      calendarResult.status === 'fulfilled' ? calendarResult.value : []
    );
    setTransferRequests(
      transfersResult.status === 'fulfilled' ? transfersResult.value : []
    );
    const failed = [
      summaryResult,
      assignmentsResult,
      groupsResult,
      sessionsResult,
      calendarResult,
    ].filter(result => result.status === 'rejected').length;
    if (failed)
      setOrganizationError(
        'Parte de la organización no pudo actualizarse. Reintenta para evitar trabajar con información incompleta.'
      );
    if (canViewTransfers && transfersResult.status === 'rejected') {
      setOrganizationError(
        'La organización se cargó, pero las solicitudes de transferencia no están disponibles.'
      );
    }
    setLoading(false);
  }, [academicYearId, canViewTransfers]);

  useEffect(() => {
    loadOrganization();
  }, [loadOrganization, academicRevision]);

  const requestedContextGroupId = searchParams.get('groupId')?.trim();

  useEffect(() => {
    if (
      requestedContextGroupId &&
      requestedContextGroupId !== contextGroupId &&
      groups.some(group => group.id === requestedContextGroupId)
    ) {
      setContextGroupId(requestedContextGroupId);
    }
  }, [contextGroupId, groups, requestedContextGroupId]);

  const closeContextGroup = useCallback(() => {
    setContextGroupId(undefined);
    if (!searchParams.has('groupId')) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('groupId');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const loadGroupContext = useCallback(async (groupId: string) => {
    setGroupContext(undefined);
    try {
      const context = await academicOrganizationService.groupContext(groupId);
      setGroupContext(context);
    } catch (error) {
      message.error(apiError(error, 'No se pudo abrir el grupo'));
    }
  }, []);

  useEffect(() => {
    if (!contextGroupId) return;
    let cancelled = false;
    setGroupContext(undefined);
    academicOrganizationService
      .groupContext(contextGroupId)
      .then(context => {
        if (!cancelled) setGroupContext(context);
      })
      .catch(error => {
        if (!cancelled)
          message.error(apiError(error, 'No se pudo abrir el grupo'));
      });
    return () => {
      cancelled = true;
    };
  }, [contextGroupId, academicRevision]);

  useEffect(() => {
    if (!mutationNotice) return;
    const frame = requestAnimationFrame(() =>
      mutationActionRef.current?.focus()
    );
    return () => cancelAnimationFrame(frame);
  }, [mutationNotice]);

  const refreshVisibleData = useCallback(async () => {
    await loadOrganization();
    if (contextGroupId) await loadGroupContext(contextGroupId);
  }, [contextGroupId, loadGroupContext, loadOrganization]);

  const discardStaleEditors = useCallback(() => {
    setAssignmentOpen(false);
    setEditingAssignment(undefined);
    setGroupOpen(false);
    setEditingGroup(undefined);
    setClassOpen(false);
    setSessionOpen(false);
    setEditingSession(undefined);
    setSessionImpact(undefined);
    setPendingSession(undefined);
    setCalendarOpen(false);
    setEditingCalendarItem(undefined);
    setArchiveCalendarTarget(undefined);
    setLifecycleTarget(undefined);
    setArchiveSessionTarget(undefined);
    setArchiveSessionImpact(undefined);
    setClosingMembership(undefined);
    setTeacherEditor(undefined);
    setPrimaryTeacherGroup(undefined);
    setPrimaryTeacherImpact(undefined);
    setMembershipPreview(undefined);
    setMembershipPreviewEffectiveFrom(undefined);
    setBatchMembershipPreview(undefined);
    setBatchMembershipContext(undefined);
    membershipIdempotencyKeyRef.current = undefined;
  }, []);

  const handleMutationError = useCallback(
    (error: any, fallback: string, retry?: () => void | Promise<void>) => {
      const problem = academicMutationProblem(error);
      if (problem.kind === 'version_conflict') {
        setMutationNotice({
          message: 'Otra persona cambió estos datos antes que tú',
          description: `${problem.message}${problem.currentVersion ? ` La versión actual es la ${problem.currentVersion}.` : ''} Recarga los datos y revisa el cambio antes de volver a enviarlo.`,
          actionLabel: 'Recargar datos',
          action: async () => {
            setMutationNotice(undefined);
            discardStaleEditors();
            await refreshVisibleData();
          },
        });
        return;
      }
      if (
        problem.kind === 'stale_session_preview' ||
        problem.kind === 'stale_session_archive_preview' ||
        problem.kind === 'stale_primary_teacher_preview'
      ) {
        setSessionImpact(undefined);
        setArchiveSessionImpact(undefined);
        setPrimaryTeacherImpact(undefined);
        setMutationNotice({
          message: 'El impacto ha cambiado desde la comprobación',
          description: `${problem.message} No se guardó ningún cambio. Calcula de nuevo el resumen antes de confirmar.`,
          actionLabel: 'Recalcular impacto',
          action: async () => {
            setMutationNotice(undefined);
            if (retry) await retry();
          },
        });
        return;
      }
      if (problem.kind === 'idempotency_in_progress') {
        setMutationNotice({
          message: 'La misma operación todavía se está procesando',
          description:
            'No vuelvas a enviarla. Actualiza los datos para comprobar el resultado y evitar duplicados.',
          actionLabel: 'Comprobar resultado',
          action: async () => {
            setMutationNotice(undefined);
            discardStaleEditors();
            await refreshVisibleData();
          },
        });
        return;
      }
      if (problem.kind === 'conflict') {
        const conflictCount = Array.isArray(problem.preview)
          ? problem.preview.length
          : 0;
        setMutationNotice({
          message: 'La operación ya no es válida con los datos actuales',
          description: `${problem.message}${conflictCount ? ` Se detectaron ${conflictCount} conflicto(s).` : ''} No se aplicaron cambios. Recarga y revisa el estado antes de volver a intentarlo.`,
          actionLabel: 'Recargar y revisar',
          action: async () => {
            setMutationNotice(undefined);
            discardStaleEditors();
            await refreshVisibleData();
          },
        });
        return;
      }
      message.error(problem.message || fallback);
    },
    [discardStaleEditors, refreshVisibleData]
  );

  useEffect(() => {
    poolRequestRef.current += 1;
    membershipPreviewRequestRef.current += 1;
    batchMembershipPreviewRequestRef.current += 1;
    poolActionRef.current = undefined;
    membershipIdempotencyKeyRef.current = undefined;
    setContextGroupId(undefined);
    setPoolGroup(undefined);
    setPoolError(undefined);
    setPoolQuery('');
    setPoolFilters({});
    setPoolPage(1);
    setPoolTotal(0);
    setMembershipPreview(undefined);
    setMembershipPreviewEffectiveFrom(undefined);
    setSelectedPoolStudentIds([]);
    setBatchMembershipPreview(undefined);
    setBatchMembershipContext(undefined);
    setPoolAction(undefined);
    setMembershipReason(DEFAULT_MEMBERSHIP_REASON);
    setBatchMembershipReason(DEFAULT_BATCH_MEMBERSHIP_REASON);
    setSessionImpact(undefined);
    setPendingSession(undefined);
    setPendingSessionReason('');
    setEditingAssignment(undefined);
    setEditingGroup(undefined);
    setEditingSession(undefined);
    setEditingCalendarItem(undefined);
    setArchiveCalendarTarget(undefined);
    setLifecycleTarget(undefined);
    setArchiveSessionTarget(undefined);
    setArchiveSessionImpact(undefined);
    setClosingMembership(undefined);
    setTeacherEditor(undefined);
    setPrimaryTeacherGroup(undefined);
    setPrimaryTeacherImpact(undefined);
    setMutationNotice(undefined);
    setAuditItems([]);
    auditRequestRef.current += 1;
    setAuditTotal(0);
    setAuditPage(1);
    setAssignmentOpen(false);
    setGroupOpen(false);
    setClassOpen(false);
    setSessionOpen(false);
    setCalendarOpen(false);
    setCalendarQuery('');
    setCalendarTypeFilter(undefined);
    setCalendarStatusFilter('active');
    setCalendarDateRange(null);
  }, [academicYearId]);

  const selectedYear = years.find(year => year.id === academicYearId);
  const poolDateWindow = useMemo(
    () =>
      poolGroup
        ? academicMembershipDateWindow(
            poolGroup,
            selectedYear,
            isAdmin,
            dayjs()
          )
        : undefined,
    [isAdmin, poolGroup, selectedYear]
  );
  const subjectsById = useMemo(
    () => new Map(subjects.map(subject => [subject.id, subject])),
    [subjects]
  );
  const baseGroupsForSubject = useCallback(
    (subjectId?: string) => {
      const subject = subjectId ? subjectsById.get(subjectId) : undefined;
      const courseId = subject?.courseId || subject?.course?.id;
      if (!courseId) return baseGroups;
      return baseGroups.filter(group =>
        (group.courses || []).some(course => course.id === courseId)
      );
    },
    [baseGroups, subjectsById]
  );
  const assignmentBaseGroups = useMemo(
    () => baseGroupsForSubject(selectedAssignmentSubjectId),
    [baseGroupsForSubject, selectedAssignmentSubjectId]
  );
  const classBaseGroups = useMemo(
    () => baseGroupsForSubject(selectedClassSubjectId),
    [baseGroupsForSubject, selectedClassSubjectId]
  );
  const courseNameForSubject = useCallback(
    (subjectId?: string, courseName?: string) =>
      courseName ||
      (subjectId ? subjectsById.get(subjectId)?.course?.name : undefined) ||
      unavailableCourseLabel,
    [subjectsById]
  );
  const assignmentOptionLabel = useCallback(
    (assignment: TeachingAssignment) => {
      const subjectName =
        assignment.subject?.name ||
        assignment.subjectName ||
        subjectsById.get(assignment.subjectId)?.name ||
        'Asignatura no disponible';
      return `${subjectName} · ${courseNameForSubject(assignment.subjectId, assignment.courseName || assignment.subject?.course?.name)}`;
    },
    [courseNameForSubject, subjectsById]
  );
  const groupOptionLabel = useCallback(
    (group: TeachingGroupListItem) =>
      teachingGroupOptionLabel(
        group,
        courseNameForSubject(
          group.subjectId,
          group.courseName || group.subject?.course?.name
        )
      ),
    [courseNameForSubject]
  );
  const assignmentTeacherName = useCallback(
    (assignment?: TeachingAssignment) =>
      assignment?.teacher?.displayName ||
      assignment?.teacherDisplayName ||
      teachers.find(teacher => teacher.id === assignment?.teacherId)?.name ||
      'Profesorado no disponible',
    [teachers]
  );
  const resolveGroupAssignment = useCallback(
    (group: TeachingGroupListItem) => {
      if (group.teachingAssignmentId) {
        return assignments.find(
          assignment => assignment.id === group.teachingAssignmentId
        );
      }
      const candidates = assignments.filter(
        assignment => assignment.subjectId === group.subjectId
      );
      return candidates.length === 1 ? candidates[0] : undefined;
    },
    [assignments]
  );

  const groupCapabilities = useCallback(
    (group: TeachingGroupListItem) => {
      if (isAdmin) return { manageMemberships: true, manageSchedule: true };
      const assignment = resolveGroupAssignment(group);
      const active = assignment?.status === 'active';
      return {
        manageMemberships:
          group.permissions?.manageMemberships ??
          Boolean(active && assignment?.canManageMemberships),
        manageSchedule:
          group.permissions?.manageSchedule ??
          Boolean(active && assignment?.canManageSchedule),
      };
    },
    [isAdmin, resolveGroupAssignment]
  );

  const canEditScheduleSession = useCallback(
    (session: AcademicSession) => {
      if (!isAdmin) return false;
      const group = groups.find(
        item => item.id === session.subjectAssignmentId
      );
      if (!group || ['archived', 'finalized'].includes(group.status))
        return false;
      if (['archived', 'completed', 'cancelled'].includes(session.status))
        return false;
      if (!groupCapabilities(group).manageSchedule) return false;
      return true;
    },
    [groupCapabilities, groups, isAdmin]
  );

  const canArchiveScheduleSession = useCallback(
    (session: AcademicSession) => canEditScheduleSession(session),
    [canEditScheduleSession]
  );

  const groupableAssignments = useMemo(
    () =>
      assignments.filter(
        assignment =>
          isAdmin ||
          (assignment.status === 'active' && assignment.canCreateGroups)
      ),
    [assignments, isAdmin]
  );
  const manageableTeacherGroups = useMemo(
    () =>
      isAdmin
        ? groups
        : groups.filter(
            group =>
              !['archived', 'finalized'].includes(group.status) &&
              groupCapabilities(group).manageMemberships
          ),
    [groupCapabilities, groups, isAdmin]
  );
  const schedulableGroups = useMemo(
    () =>
      isAdmin
        ? groups.filter(
            group =>
              !['archived', 'finalized'].includes(group.status) &&
              groupCapabilities(group).manageSchedule
          )
        : [],
    [groupCapabilities, groups, isAdmin]
  );
  const primaryTeacherAssignments = useMemo(() => {
    if (!primaryTeacherGroup) return [];
    const currentAssignment = resolveGroupAssignment(primaryTeacherGroup);
    const currentTeacherId =
      currentAssignment?.teacherId ||
      primaryTeacherGroup.teachers.find(teacher => teacher.role === 'primary')
        ?.teacherId;
    return assignments.filter(
      assignment =>
        assignment.academicYearId === primaryTeacherGroup.academicYearId &&
        assignment.subjectId === primaryTeacherGroup.subjectId &&
        assignment.status === 'active' &&
        assignment.id !== currentAssignment?.id &&
        assignment.teacherId !== currentTeacherId
    );
  }, [assignments, primaryTeacherGroup, resolveGroupAssignment]);
  const selectedPrimaryTeacherAssignment = assignments.find(
    assignment => assignment.id === selectedPrimaryTeacherAssignmentId
  );
  const currentPrimaryTeacherAssignment = primaryTeacherGroup
    ? resolveGroupAssignment(primaryTeacherGroup)
    : undefined;
  const studentPoolCatalog = useMemo(() => {
    const levels = new Map<string, string>();
    const cycles = new Map<
      string,
      { label: string; educationalLevelId?: string }
    >();
    const courses = new Map<string, { label: string; cycleId?: string }>();
    baseGroups.forEach(group => {
      (group.courses || []).forEach(course => {
        const cycle = course.cycle;
        const level = cycle?.educationalLevel;
        if (level?.id) levels.set(level.id, level.name || 'Etapa sin nombre');
        if (cycle?.id)
          cycles.set(cycle.id, {
            label: cycle.name || 'Ciclo sin nombre',
            educationalLevelId: level?.id,
          });
        courses.set(course.id, { label: course.name, cycleId: cycle?.id });
      });
    });
    return {
      levels: [...levels].map(([value, label]) => ({ value, label })),
      cycles: [...cycles].map(([value, item]) => ({ value, ...item })),
      courses: [...courses].map(([value, item]) => ({ value, ...item })),
    };
  }, [baseGroups]);
  const selectedGroupAssignment = assignments.find(
    assignment => assignment.id === selectedGroupAssignmentId
  );
  const allowedBaseGroups = selectedGroupAssignment
    ? baseGroups.filter(group =>
        selectedGroupAssignment.classGroupIds?.includes(group.id)
      )
    : [];
  const selectedSessionGroup = groups.find(
    group => group.id === selectedSessionGroupId
  );
  const selectedSessionAssignment = selectedSessionGroup
    ? resolveGroupAssignment(selectedSessionGroup)
    : undefined;
  const allowedTimeSlots = selectedSessionAssignment?.timeSlotIds?.length
    ? timeSlots.filter(
        slot =>
          slot.isActive !== false &&
          selectedSessionAssignment.timeSlotIds?.includes(slot.id)
      )
    : timeSlots.filter(slot => slot.isActive !== false);
  const allowedClassrooms = selectedSessionAssignment?.classroomIds?.length
    ? classrooms.filter(
        room =>
          room.isActive !== false &&
          selectedSessionAssignment.classroomIds?.includes(room.id)
      )
    : classrooms.filter(room => room.isActive !== false);

  useEffect(() => {
    if (!sessionOpen || !selectedSessionGroup) return;
    const currentClassroomId = sessionForm.getFieldValue('classroomId');
    const updates: Record<string, undefined> = {};
    if (
      currentClassroomId &&
      !allowedClassrooms.some(room => room.id === currentClassroomId)
    ) {
      updates.classroomId = undefined;
    }
    if (Object.keys(updates).length) {
      sessionForm.setFieldsValue(updates);
      message.info(
        'El aula elegida no pertenece al ámbito autorizado de este grupo. Selecciona un aula disponible.'
      );
    }
  }, [
    allowedClassrooms,
    allowedTimeSlots,
    selectedSessionGroup,
    sessionForm,
    sessionOpen,
  ]);

  const yearValidity = selectedYear
    ? [dayjs(selectedYear.startDate), dayjs(selectedYear.endDate)]
    : undefined;
  const outsideSelectedYear = (date: dayjs.Dayjs) =>
    Boolean(
      selectedYear &&
      (date.isBefore(selectedYear.startDate, 'day') ||
        date.isAfter(selectedYear.endDate, 'day'))
    );
  const canCreateInSelectedYear =
    isAdmin || !selectedYear || !dayjs().isAfter(selectedYear.endDate, 'day');
  const filteredCalendarItems = useMemo(() => {
    const normalizedQuery = calendarQuery.trim().toLocaleLowerCase('es');
    const from = calendarDateRange?.[0];
    const to = calendarDateRange?.[1];
    return calendarItems
      .filter(item => {
        const matchesQuery =
          !normalizedQuery ||
          [
            item.name,
            item.description || '',
            calendarTypeLabel(item.type),
          ].some(value =>
            value.toLocaleLowerCase('es').includes(normalizedQuery)
          );
        const matchesType =
          !calendarTypeFilter || item.type === calendarTypeFilter;
        const matchesStatus =
          calendarStatusFilter === 'all' ||
          (calendarStatusFilter === 'active' ? item.isActive : !item.isActive);
        const matchesFrom = !from || !dayjs(item.date).isBefore(from, 'day');
        const matchesTo = !to || !dayjs(item.date).isAfter(to, 'day');
        return (
          matchesQuery &&
          matchesType &&
          matchesStatus &&
          matchesFrom &&
          matchesTo
        );
      })
      .sort(
        (left, right) =>
          left.date.localeCompare(right.date) ||
          left.name.localeCompare(right.name, 'es')
      );
  }, [
    calendarDateRange,
    calendarItems,
    calendarQuery,
    calendarStatusFilter,
    calendarTypeFilter,
  ]);

  const openAssignmentModal = (assignment?: TeachingAssignment) => {
    assignmentForm.resetFields();
    setEditingAssignment(assignment);
    assignmentForm.setFieldsValue({
      subjectId: assignment?.subjectId,
      teacherId: assignment?.teacherId,
      classGroupIds: assignment?.classGroupIds || [],
      timeSlotIds: assignment?.timeSlotIds || [],
      classroomIds: assignment?.classroomIds || [],
      status: assignment?.status ?? 'active',
      canCreateGroups: assignment?.canCreateGroups ?? true,
      canManageMemberships: assignment?.canManageMemberships ?? true,
      canManageSchedule: assignment?.canManageSchedule ?? false,
      validity: assignment
        ? [dayjs(assignment.validFrom), dayjs(assignment.validTo)]
        : yearValidity,
      reason: assignment ? '' : DEFAULT_ASSIGNMENT_REASON,
    });
    setAssignmentOpen(true);
  };

  const openGroupModal = (group?: TeachingGroupListItem) => {
    const createValidity =
      selectedYear &&
      !isAdmin &&
      dayjs().isAfter(selectedYear.startDate, 'day') &&
      !dayjs().isAfter(selectedYear.endDate, 'day')
        ? [dayjs(), dayjs(selectedYear.endDate)]
        : yearValidity;
    groupForm.resetFields();
    setEditingGroup(group);
    groupForm.setFieldsValue({
      teachingAssignmentId:
        group?.teachingAssignmentId ||
        (!group && groupableAssignments.length === 1
          ? groupableAssignments[0].id
          : undefined),
      name: group?.name,
      baseClassGroupIds: group?.baseClassGroupIds || [],
      weeklyHours: group?.weeklyHours ?? 1,
      validity: group
        ? [dayjs(group.validFrom), dayjs(group.validTo)]
        : createValidity,
      reason: group ? '' : DEFAULT_GROUP_REASON,
    });
    setGroupOpen(true);
  };

  const openSessionModal = (
    groupId?: string,
    session?: AcademicSession,
    placement?: AcademicSchedulePlacement
  ) => {
    if (!isAdmin) {
      message.error(
        'La construcción y edición del horario corresponde a Administración. Puedes consultar la ficha del grupo y gestionar alumnado activo desde la bolsa general del centro.'
      );
      return;
    }
    const createValidity =
      selectedYear &&
      !isAdmin &&
      dayjs().isAfter(selectedYear.startDate, 'day') &&
      !dayjs().isAfter(selectedYear.endDate, 'day')
        ? [dayjs(), dayjs(selectedYear.endDate)]
        : yearValidity;
    sessionForm.resetFields();
    setEditingSession(session);
    sessionForm.setFieldsValue({
      subjectAssignmentId:
        session?.subjectAssignmentId ||
        groupId ||
        (!session && schedulableGroups.length === 1
          ? schedulableGroups[0].id
          : undefined),
      classroomId:
        placement?.classroomId ||
        session?.classroomId ||
        session?.classroom?.id,
      startTime:
        placement?.startTime ||
        scheduleDisplayTime(scheduleSessionStart(session || {})),
      endTime:
        placement?.endTime ||
        scheduleDisplayTime(scheduleSessionEnd(session || {})),
      dayOfWeek: placement?.dayOfWeek || session?.dayOfWeek,
      recurrenceType: session?.recurrenceType || 'weekly',
      weekParity: session?.weekParity,
      occurrenceDate: session?.occurrenceDate
        ? dayjs(session.occurrenceDate)
        : undefined,
      validity: session
        ? [dayjs(session.startDate), dayjs(session.endDate)]
        : createValidity,
      reason: session
        ? placement
          ? 'Reorganización visual del horario académico'
          : ''
        : placement
          ? 'Nueva sesión colocada desde el horario visual'
          : DEFAULT_SESSION_REASON,
    });
    setSessionImpact(undefined);
    setPendingSession(undefined);
    setPendingSessionReason('');
    setSessionOpen(true);
  };

  const openClassModal = (placement: AcademicSchedulePlacement) => {
    if (!isAdmin) {
      message.error(
        'La creación directa de clases corresponde a Administración.'
      );
      return;
    }
    classForm.resetFields();
    classForm.setFieldsValue({
      baseClassGroupIds: [],
      sessions: [
        {
          classroomId: placement.classroomId,
          timeSlotId: placement.timeSlotId,
          dayOfWeek: placement.dayOfWeek,
          startTime: placement.startTime,
          endTime: placement.endTime,
        },
      ],
      validity: yearValidity,
      reason: 'Alta de clase desde el horario semanal',
    });
    setClassOpen(true);
  };

  const updateSuggestedClassName = (subjectId?: string) => {
    const subject = subjectId
      ? subjects.find(item => item.id === subjectId)
      : undefined;
    classForm.setFieldValue(
      'groupName',
      subject ? subjectOptionLabel(subject) : undefined
    );
  };

  const moveSessionFromBoard = (
    session: AcademicSession,
    placement: AcademicSchedulePlacement
  ) => {
    const group = groups.find(item => item.id === session.subjectAssignmentId);
    const assignment = group ? resolveGroupAssignment(group) : undefined;
    const classroomId =
      placement.classroomId || session.classroomId || session.classroom?.id;
    const startMinute = scheduleTimeToMinutes(placement.startTime);
    const endMinute = scheduleTimeToMinutes(placement.endTime);
    if (
      startMinute === null ||
      endMinute === null ||
      endMinute <= startMinute
    ) {
      message.error('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }
    const authorizedByTime =
      !assignment?.timeSlotIds?.length ||
      (startMinute !== null &&
        endMinute !== null &&
        isScheduleIntervalCoveredByWindows(
          startMinute,
          endMinute,
          timeSlots.filter(slot => assignment.timeSlotIds?.includes(slot.id))
        ));
    if (!authorizedByTime) {
      message.error(
        'El intervalo completo no queda cubierto por las franjas de inicio autorizadas para esta asignación. El horario no se ha modificado.'
      );
      return;
    }
    if (
      classroomId &&
      assignment?.classroomIds?.length &&
      !assignment.classroomIds.includes(classroomId)
    ) {
      message.error(
        'Esa aula no está autorizada para la asignación del grupo. El horario no se ha modificado.'
      );
      return;
    }
    if (classrooms.find(room => room.id === classroomId)?.isActive === false) {
      message.error('No se puede mover una clase a un aula inactiva.');
      return;
    }
    const currentStart = scheduleDisplayTime(scheduleSessionStart(session));
    const currentEnd = scheduleDisplayTime(scheduleSessionEnd(session));
    if (
      placement.dayOfWeek === session.dayOfWeek &&
      placement.startTime === currentStart &&
      placement.endTime === currentEnd &&
      classroomId === (session.classroomId || session.classroom?.id)
    ) {
      message.info('La clase ya está colocada en esa posición.');
      return;
    }
    openSessionModal(undefined, session, { ...placement, classroomId });
  };

  const createClassFromBoard = (placement: AcademicSchedulePlacement) => {
    if (!isAdmin) {
      message.error(
        'La construcción visual del horario corresponde a Administración.'
      );
      return;
    }
    openClassModal(placement);
  };

  const openPrimaryTeacherModal = (group: TeachingGroupListItem) => {
    if (!isAdmin) return;
    const today = dayjs();
    const start = dayjs(group.validFrom);
    const end = dayjs(group.validTo);
    const effectiveFrom = today.isBefore(start, 'day')
      ? undefined
      : today.isAfter(end, 'day')
        ? end
        : today;
    primaryTeacherForm.resetFields();
    primaryTeacherForm.setFieldsValue({
      targetTeachingAssignmentId: undefined,
      effectiveFrom,
      reason: '',
    });
    setPrimaryTeacherImpact(undefined);
    setPrimaryTeacherGroup(group);
  };

  const previewPrimaryTeacher = async () => {
    if (!isAdmin || !primaryTeacherGroup) return;
    const values = await primaryTeacherForm.validateFields([
      'targetTeachingAssignmentId',
      'effectiveFrom',
    ]);
    setSubmitting(true);
    try {
      const impact = await academicOrganizationService.primaryTeacherImpact(
        primaryTeacherGroup.id,
        values.targetTeachingAssignmentId,
        values.effectiveFrom.format('YYYY-MM-DD')
      );
      setPrimaryTeacherImpact(impact);
    } catch (error) {
      handleMutationError(
        error,
        'No se pudo comprobar el cambio de profesor principal'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const confirmPrimaryTeacher = async () => {
    if (!isAdmin || !primaryTeacherGroup || !primaryTeacherImpact) return;
    const values = await primaryTeacherForm.validateFields();
    setSubmitting(true);
    try {
      await academicOrganizationService.replacePrimaryTeacher(
        primaryTeacherGroup.id,
        {
          targetTeachingAssignmentId: values.targetTeachingAssignmentId,
          effectiveFrom: values.effectiveFrom.format('YYYY-MM-DD'),
          expectedVersion: primaryTeacherImpact.expectedVersion,
          previewHash: primaryTeacherImpact.previewHash,
          reason: values.reason.trim(),
        },
        idempotencyKey()
      );
      message.success(
        'Profesor principal actualizado; el historial anterior se conserva con su fecha efectiva'
      );
      setPrimaryTeacherGroup(undefined);
      setPrimaryTeacherImpact(undefined);
      primaryTeacherForm.resetFields();
      await refreshVisibleData();
    } catch (error) {
      handleMutationError(
        error,
        'No se pudo cambiar el profesor principal',
        previewPrimaryTeacher
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openCalendarModal = (item?: AcademicCalendarItem) => {
    if (!isAdmin) return;
    const today = dayjs();
    const defaultDate = selectedYear
      ? today.isBefore(selectedYear.startDate, 'day') ||
        today.isAfter(selectedYear.endDate, 'day')
        ? dayjs(selectedYear.startDate)
        : today
      : today;
    calendarForm.resetFields();
    setEditingCalendarItem(item);
    calendarForm.setFieldsValue({
      date: item ? dayjs(item.date) : defaultDate,
      type: item?.type || 'holiday',
      name: item?.name,
      description: item?.description || '',
      affectsClasses: item?.affectsClasses ?? true,
      reason: '',
    });
    setCalendarOpen(true);
  };

  const saveCalendarItem = async (values: any) => {
    if (!isAdmin || !academicYearId) return;
    setSubmitting(true);
    try {
      const payload = {
        date: values.date.format('YYYY-MM-DD'),
        type: values.type as AcademicCalendarType,
        name: values.name.trim(),
        description: values.description?.trim() || '',
        affectsClasses: Boolean(values.affectsClasses),
        reason: values.reason.trim(),
      };
      if (editingCalendarItem) {
        await academicOrganizationService.updateCalendarItem(
          editingCalendarItem.id,
          { ...payload, expectedVersion: editingCalendarItem.version },
          idempotencyKey()
        );
        message.success('Fecha del calendario lectivo actualizada');
      } else {
        await academicOrganizationService.createCalendarItem(
          { ...payload, academicYearId },
          idempotencyKey()
        );
        message.success('Fecha incorporada al calendario lectivo');
      }
      setCalendarOpen(false);
      setEditingCalendarItem(undefined);
      calendarForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(
        error,
        editingCalendarItem
          ? 'No se pudo actualizar la fecha del calendario lectivo'
          : 'No se pudo crear la fecha del calendario lectivo'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openArchiveCalendar = (item: AcademicCalendarItem) => {
    if (!isAdmin || !item.isActive) return;
    archiveCalendarForm.resetFields();
    archiveCalendarForm.setFieldsValue({ reason: '', confirmation: '' });
    setArchiveCalendarTarget(item);
  };

  const confirmArchiveCalendar = async (values: any) => {
    if (!isAdmin || !archiveCalendarTarget) return;
    setSubmitting(true);
    try {
      await academicOrganizationService.archiveCalendarItem(
        archiveCalendarTarget.id,
        {
          expectedVersion: archiveCalendarTarget.version,
          reason: values.reason.trim(),
        },
        idempotencyKey()
      );
      message.success('Fecha lectiva archivada; el historial se conserva');
      setArchiveCalendarTarget(undefined);
      archiveCalendarForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(
        error,
        'No se pudo archivar la fecha del calendario lectivo'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const saveAssignment = async (values: any) => {
    if (!academicYearId) return;
    setSubmitting(true);
    try {
      const payload = {
        ...values,
        academicYearId,
        validFrom: values.validity[0].format('YYYY-MM-DD'),
        validTo: values.validity[1].format('YYYY-MM-DD'),
        validity: undefined,
      };
      if (editingAssignment) {
        const {
          subjectId,
          teacherId,
          academicYearId: _academicYearId,
          status,
          ...changes
        } = payload;
        await academicOrganizationService.updateTeachingAssignment(
          editingAssignment.id,
          { ...changes, expectedVersion: editingAssignment.version },
          idempotencyKey()
        );
        message.success('Asignación docente actualizada');
      } else {
        await academicOrganizationService.createTeachingAssignment(
          payload,
          idempotencyKey()
        );
        message.success('Asignación docente creada');
      }
      setAssignmentOpen(false);
      setEditingAssignment(undefined);
      assignmentForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(
        error,
        editingAssignment
          ? 'No se pudo actualizar la asignación'
          : 'No se pudo crear la asignación'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const saveGroup = async (values: any) => {
    setSubmitting(true);
    try {
      const payload = {
        teachingAssignmentId: values.teachingAssignmentId,
        name: values.name,
        ...(!editingGroup || editingGroup.baseClassGroupIds !== undefined
          ? { baseClassGroupIds: values.baseClassGroupIds || [] }
          : {}),
        ...(!editingGroup || editingGroup.weeklyHours !== undefined
          ? { weeklyHours: values.weeklyHours }
          : {}),
        validFrom: values.validity[0].format('YYYY-MM-DD'),
        validTo: values.validity[1].format('YYYY-MM-DD'),
        reason: values.reason,
      };
      if (editingGroup) {
        const changes: Record<string, unknown> & { reason: string } = {
          name: values.name,
          reason: values.reason,
        };
        if (editingGroup.baseClassGroupIds !== undefined)
          changes.baseClassGroupIds = values.baseClassGroupIds || [];
        if (editingGroup.weeklyHours !== undefined)
          changes.weeklyHours = values.weeklyHours;
        if (payload.validFrom !== editingGroup.validFrom)
          changes.validFrom = payload.validFrom;
        if (payload.validTo !== editingGroup.validTo)
          changes.validTo = payload.validTo;
        await academicOrganizationService.updateGroup(
          editingGroup.id,
          { ...changes, expectedVersion: editingGroup.version },
          idempotencyKey()
        );
        message.success('Grupo docente actualizado');
      } else {
        await academicOrganizationService.createGroup(
          payload,
          idempotencyKey()
        );
        message.success('Grupo docente creado');
      }
      setGroupOpen(false);
      setEditingGroup(undefined);
      groupForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(
        error,
        editingGroup
          ? 'No se pudo actualizar el grupo'
          : 'No se pudo crear el grupo'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const saveClassFromBoard = async (values: any) => {
    if (!academicYearId || !isAdmin) return;
    const classSessions = (values.sessions || []).map(
      (session: AcademicClassSessionInput) => ({
        classroomId: session.classroomId,
        ...(session.timeSlotId ? { timeSlotId: session.timeSlotId } : {}),
        startTime: session.startTime,
        endTime: session.endTime,
        dayOfWeek: session.dayOfWeek,
      })
    );
    setSubmitting(true);
    try {
      await academicOrganizationService.createClassFromTimetable(
        {
          academicYearId,
          subjectId: values.subjectId,
          teacherId: values.teacherId,
          baseClassGroupIds: values.baseClassGroupIds,
          groupName: values.groupName.trim(),
          sessions: classSessions,
          startDate: values.validity[0].format('YYYY-MM-DD'),
          endDate: values.validity[1].format('YYYY-MM-DD'),
          recurrenceType: 'weekly',
          timezone: 'Europe/Madrid',
          reason: values.reason.trim(),
        },
        idempotencyKey()
      );
      message.success(
        `Clase creada con ${classSessions.length} ${classSessions.length === 1 ? 'sesión' : 'sesiones'}: ya aparece en el horario y en el panel del profesor`
      );
      setClassOpen(false);
      classForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(
        error,
        'No se pudo crear la clase; no se ha guardado ningún cambio',
        () => classForm.submit()
      );
    } finally {
      setSubmitting(false);
    }
  };

  const invalidatePoolPreviews = () => {
    membershipPreviewRequestRef.current += 1;
    batchMembershipPreviewRequestRef.current += 1;
    membershipIdempotencyKeyRef.current = undefined;
    setMembershipPreview(undefined);
    setMembershipPreviewEffectiveFrom(undefined);
    setBatchMembershipPreview(undefined);
    setBatchMembershipContext(undefined);
    if (
      poolActionRef.current?.kind === 'single-preview' ||
      poolActionRef.current?.kind === 'batch-preview'
    ) {
      poolActionRef.current = undefined;
      setPoolAction(undefined);
    }
  };

  const beginPoolAction = (action: NonNullable<typeof poolAction>) => {
    if (poolActionRef.current) return false;
    poolActionRef.current = action;
    setPoolAction(action);
    return true;
  };

  const finishPoolAction = (kind: NonNullable<typeof poolAction>['kind']) => {
    if (poolActionRef.current?.kind !== kind) return;
    poolActionRef.current = undefined;
    setPoolAction(undefined);
  };

  const loadPool = async (
    group: TeachingGroupListItem,
    options: {
      query?: string;
      page?: number;
      pageSize?: number;
      filters?: StudentPoolFilters;
      resetSelection?: boolean;
      effectiveFrom?: string;
    } = {}
  ) => {
    if (
      ['archived', 'finalized'].includes(group.status) ||
      !groupCapabilities(group).manageMemberships
    ) {
      message.error('Esta asignación no permite gestionar alumnado.');
      return;
    }
    const query = options.query ?? poolQuery;
    const page = options.page ?? poolPage;
    const pageSize = options.pageSize ?? poolPageSize;
    const filters = options.filters ?? poolFilters;
    const requestId = ++poolRequestRef.current;
    invalidatePoolPreviews();
    setPoolGroup(group);
    setStudentPool([]);
    setPoolError(undefined);
    setPoolPage(page);
    setPoolPageSize(pageSize);
    if (options.resetSelection) setSelectedPoolStudentIds([]);
    setBatchMembershipPreview(undefined);
    setPoolLoading(true);
    try {
      const result = await academicOrganizationService.studentPool(group.id, {
        query,
        ...filters,
        effectiveFrom:
          options.effectiveFrom || effectiveFrom.format('YYYY-MM-DD'),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      if (requestId === poolRequestRef.current) {
        setStudentPool(result.items || []);
        setPoolTotal(result.total);
      }
    } catch (error) {
      if (requestId === poolRequestRef.current) {
        const errorMessage = apiError(
          error,
          'No se pudo cargar la bolsa general del centro'
        );
        setPoolError(errorMessage);
        message.error(errorMessage);
      }
    } finally {
      if (requestId === poolRequestRef.current) setPoolLoading(false);
    }
  };

  const openStudentPool = (group: TeachingGroupListItem) => {
    const dateWindow = academicMembershipDateWindow(
      group,
      selectedYear,
      isAdmin,
      dayjs()
    );
    if (!dateWindow) {
      message.error(
        isAdmin
          ? 'La vigencia del grupo no coincide con el curso académico seleccionado.'
          : 'No hay una fecha de incorporación disponible: el grupo ya no está vigente o requeriría un cambio retroactivo de Administración.'
      );
      return;
    }
    const filters: StudentPoolFilters = {};
    setPoolQuery('');
    setPoolFilters(filters);
    setPoolPage(1);
    setPoolTotal(0);
    setPoolError(undefined);
    setEffectiveFrom(dateWindow.defaultDate);
    setMembershipReason(DEFAULT_MEMBERSHIP_REASON);
    setBatchMembershipReason(DEFAULT_BATCH_MEMBERSHIP_REASON);
    loadPool(group, {
      query: '',
      page: 1,
      pageSize: poolPageSize,
      filters,
      resetSelection: true,
      effectiveFrom: dateWindow.defaultDate.format('YYYY-MM-DD'),
    });
  };

  const applyStudentPoolFilters = (changes: Partial<StudentPoolFilters>) => {
    if (!poolGroup) return;
    const next: StudentPoolFilters = { ...poolFilters, ...changes };
    if ('educationalLevelId' in changes) {
      next.cycleId = undefined;
      next.courseId = undefined;
    } else if ('cycleId' in changes) {
      next.courseId = undefined;
    }
    if (
      'educationalLevelId' in changes ||
      'cycleId' in changes ||
      'courseId' in changes
    ) {
      next.classGroupId = undefined;
    }
    Object.keys(next).forEach(key => {
      if (!next[key as keyof StudentPoolFilters])
        delete next[key as keyof StudentPoolFilters];
    });
    setPoolFilters(next);
    loadPool(poolGroup, {
      query: poolQuery,
      page: 1,
      pageSize: poolPageSize,
      filters: next,
    });
  };

  const previewStudent = async (student: StudentPoolItem) => {
    if (!poolGroup) return;
    const action = { kind: 'single-preview' as const, studentId: student.id };
    if (!beginPoolAction(action)) return;
    const requestId = ++membershipPreviewRequestRef.current;
    const targetGroupId = poolGroup.id;
    const previewEffectiveFrom = effectiveFrom.format('YYYY-MM-DD');
    membershipIdempotencyKeyRef.current = undefined;
    setMembershipPreview(undefined);
    setMembershipPreviewEffectiveFrom(undefined);
    try {
      const preview = await academicOrganizationService.previewMembership(
        targetGroupId,
        student.id,
        previewEffectiveFrom
      );
      if (requestId !== membershipPreviewRequestRef.current) return;
      releaseNestedOverlayFocus();
      setMembershipPreview(preview);
      setMembershipPreviewEffectiveFrom(previewEffectiveFrom);
      membershipIdempotencyKeyRef.current = idempotencyKey();
    } catch (error) {
      if (requestId === membershipPreviewRequestRef.current)
        message.error(apiError(error, 'No se pudo comprobar la incorporación'));
    } finally {
      if (requestId === membershipPreviewRequestRef.current)
        finishPoolAction('single-preview');
    }
  };

  const confirmMembership = async (decision: 'cancel' | 'transfer') => {
    if (!poolGroup || !membershipPreview || !membershipPreviewEffectiveFrom)
      return;
    if (!beginPoolAction({ kind: 'single-confirm' })) return;
    const targetGroup = poolGroup;
    const preview = membershipPreview;
    const previewEffectiveFrom = membershipPreviewEffectiveFrom;
    const operationKey =
      membershipIdempotencyKeyRef.current || idempotencyKey();
    membershipIdempotencyKeyRef.current = operationKey;
    try {
      const result = await academicOrganizationService.confirmMembership(
        targetGroup.id,
        {
          studentId: preview.student.id,
          effectiveFrom: previewEffectiveFrom,
          previewHash: preview.previewHash,
          expectedTargetVersion: preview.targetGroup.version,
          decision,
          reason: membershipReason,
        },
        operationKey
      );
      if (result.status === 'pending_approval') {
        message.info(
          'Solicitud enviada al profesorado responsable de origen y a Administración'
        );
      } else if (result.status === 'completed') {
        message.success(
          'Pertenencia actualizada conservando todo el historial'
        );
      } else {
        message.info('No se realizó ningún cambio');
      }
      setMembershipPreview(undefined);
      setMembershipPreviewEffectiveFrom(undefined);
      membershipIdempotencyKeyRef.current = undefined;
      await Promise.all([
        loadPool(targetGroup, {
          query: poolQuery,
          page: poolPage,
          pageSize: poolPageSize,
          filters: poolFilters,
        }),
        loadOrganization(),
      ]);
    } catch (error) {
      handleMutationError(error, 'No se pudo confirmar la operación');
    } finally {
      finishPoolAction('single-confirm');
    }
  };

  const previewBatchStudents = async () => {
    if (!poolGroup || selectedPoolStudentIds.length < 2) return;
    if (!beginPoolAction({ kind: 'batch-preview' })) return;
    const requestId = ++batchMembershipPreviewRequestRef.current;
    const targetGroupId = poolGroup.id;
    const studentIds = selectedPoolStudentIds.map(String);
    const previewEffectiveFrom = effectiveFrom.format('YYYY-MM-DD');
    setBatchMembershipPreview(undefined);
    setBatchMembershipContext(undefined);
    try {
      const preview = await academicOrganizationService.previewBatchMembership(
        targetGroupId,
        studentIds,
        previewEffectiveFrom
      );
      if (requestId !== batchMembershipPreviewRequestRef.current) return;
      releaseNestedOverlayFocus();
      setBatchMembershipPreview(preview);
      setBatchMembershipContext({
        groupId: targetGroupId,
        studentIds,
        effectiveFrom: previewEffectiveFrom,
        idempotencyKey: idempotencyKey(),
      });
    } catch (error) {
      if (requestId === batchMembershipPreviewRequestRef.current)
        message.error(
          apiError(error, 'No se pudo calcular el impacto conjunto')
        );
    } finally {
      if (requestId === batchMembershipPreviewRequestRef.current)
        finishPoolAction('batch-preview');
    }
  };

  const confirmBatchStudents = async () => {
    if (!poolGroup || !batchMembershipPreview || !batchMembershipContext)
      return;
    if (
      batchMembershipContext.groupId !== poolGroup.id ||
      batchMembershipContext.studentIds.length < 2
    )
      return;
    if (!beginPoolAction({ kind: 'batch-confirm' })) return;
    const targetGroup = poolGroup;
    const preview = batchMembershipPreview;
    const context = batchMembershipContext;
    const studentIds = context.studentIds;
    try {
      const result = await academicOrganizationService.confirmBatchMembership(
        targetGroup.id,
        {
          studentIds,
          effectiveFrom: context.effectiveFrom,
          expectedTargetVersion: preview.targetGroup.version,
          previewHash: preview.previewHash,
          reason: batchMembershipReason.trim(),
        },
        context.idempotencyKey
      );
      message.success(
        `${result.membershipIds?.length || studentIds.length} pertenencias actualizadas en una única operación`
      );
      setBatchMembershipPreview(undefined);
      setBatchMembershipContext(undefined);
      setSelectedPoolStudentIds([]);
      await Promise.all([
        loadPool(targetGroup, {
          query: poolQuery,
          page: poolPage,
          pageSize: poolPageSize,
          filters: poolFilters,
        }),
        loadOrganization(),
      ]);
    } catch (error) {
      const problem = academicMutationProblem(error);
      if (problem.kind === 'stale_batch_preview') {
        setBatchMembershipPreview(undefined);
        setBatchMembershipContext(undefined);
        setMutationNotice({
          message: 'La situación del lote ha cambiado',
          description:
            'No se modificó ninguna pertenencia. Recalcula el resumen conjunto antes de confirmar.',
          actionLabel: 'Recalcular lote',
          action: async () => {
            setMutationNotice(undefined);
            await previewBatchStudents();
          },
        });
      } else if (
        problem.kind === 'batch_not_actionable' ||
        problem.kind === 'batch_requires_approval'
      ) {
        const ids = ((problem.preview as any)?.studentIds || []) as string[];
        const names = ids.map(id =>
          studentDisplayNameOrUnavailable(
            studentPool.find(student => student.id === id)?.displayName
          )
        );
        setBatchMembershipPreview(undefined);
        setBatchMembershipContext(undefined);
        setMutationNotice({
          message:
            problem.kind === 'batch_requires_approval'
              ? 'El lote incluye alumnado que requiere aprobación'
              : 'El lote contiene alumnado que ya no es accionable',
          description: `${names.join(', ') || problem.message}. No se realizó ninguna escritura: revisa la selección y vuelve a previsualizar.`,
          actionLabel: 'Volver a la bolsa',
          action: () => setMutationNotice(undefined),
        });
      } else {
        handleMutationError(error, 'No se pudo confirmar el lote');
      }
    } finally {
      finishPoolAction('batch-confirm');
    }
  };

  const previewSession = async (values: any) => {
    if (!academicYearId || !isAdmin) return;
    const targetGroup = groups.find(
      group => group.id === values.subjectAssignmentId
    );
    if (!targetGroup || !groupCapabilities(targetGroup).manageSchedule) {
      message.error('Esta asignación no permite gestionar el horario.');
      return;
    }
    const startMinute = scheduleTimeToMinutes(values.startTime);
    const endMinute = scheduleTimeToMinutes(values.endTime);
    const targetAssignment = resolveGroupAssignment(targetGroup);
    const targetAllowedSlots = targetAssignment?.timeSlotIds?.length
      ? timeSlots.filter(
          slot =>
            targetAssignment.timeSlotIds?.includes(slot.id) &&
            slot.isActive !== false
        )
      : timeSlots.filter(slot => slot.isActive !== false);
    if (
      startMinute === null ||
      endMinute === null ||
      endMinute <= startMinute ||
      endMinute - startMinute < 15 ||
      endMinute - startMinute > 12 * 60
    ) {
      message.error(
        'Revisa el intervalo: el fin debe ser posterior al inicio y la duración debe estar entre 15 minutos y 12 horas.'
      );
      return;
    }
    if (
      targetAssignment?.timeSlotIds?.length &&
      !isScheduleIntervalCoveredByWindows(
        startMinute,
        endMinute,
        targetAllowedSlots
      )
    ) {
      message.error(
        'El intervalo completo debe quedar cubierto por las franjas autorizadas de la asignación.'
      );
      return;
    }
    const draft: SessionDraft = {
      subjectAssignmentId: values.subjectAssignmentId,
      academicYearId,
      classroomId: values.classroomId,
      startTime: values.startTime,
      endTime: values.endTime,
      timeSlotId: targetAllowedSlots.find(
        slot => scheduleDisplayTime(slot.startTime) === values.startTime
      )?.id,
      dayOfWeek: values.dayOfWeek,
      startDate: values.validity[0].format('YYYY-MM-DD'),
      endDate: values.validity[1].format('YYYY-MM-DD'),
      recurrenceType: values.recurrenceType,
      weekParity: values.weekParity,
      recurrenceAnchorDate:
        values.recurrenceType === 'one_off'
          ? undefined
          : values.validity[0].format('YYYY-MM-DD'),
      occurrenceDate: values.occurrenceDate?.format('YYYY-MM-DD'),
      timezone: 'Europe/Madrid',
    };
    setSubmitting(true);
    try {
      const impact = editingSession
        ? await academicOrganizationService.sessionUpdateImpact(
            editingSession.id,
            draft
          )
        : await academicOrganizationService.sessionImpact(draft);
      setPendingSession(draft);
      setPendingSessionReason(values.reason.trim());
      setSessionImpact(impact);
    } catch (error) {
      handleMutationError(error, 'No se pudo calcular el impacto del horario');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmSession = async () => {
    if (!pendingSession || !sessionImpact || !isAdmin) return;
    setSubmitting(true);
    try {
      if (editingSession) {
        await academicOrganizationService.updateSession(
          editingSession.id,
          {
            ...pendingSession,
            expectedVersion: editingSession.version,
            previewHash: sessionImpact.previewHash,
            reason: pendingSessionReason,
          },
          idempotencyKey()
        );
        message.success(
          'Sesión actualizada y cambio propagado a los perfiles afectados'
        );
      } else {
        await academicOrganizationService.createSession(
          {
            ...pendingSession,
            expectedGroupVersion: sessionImpact.groupVersion,
            previewHash: sessionImpact.previewHash,
            reason: pendingSessionReason,
          },
          idempotencyKey()
        );
        message.success('Sesión creada y propagada a los perfiles afectados');
      }
      setSessionImpact(undefined);
      setPendingSession(undefined);
      setSessionOpen(false);
      setEditingSession(undefined);
      sessionForm.resetFields();
      await loadOrganization();
    } catch (error) {
      handleMutationError(error, 'No se pudo guardar la sesión', () =>
        sessionForm.submit()
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openLifecycle = (target: LifecycleTarget) => {
    lifecycleForm.resetFields();
    lifecycleForm.setFieldsValue({ reason: '', confirmation: '' });
    setLifecycleTarget(target);
  };

  const confirmLifecycle = async (values: any) => {
    if (!lifecycleTarget) return;
    setSubmitting(true);
    try {
      const payload = {
        expectedVersion: lifecycleTarget.version,
        reason: values.reason.trim(),
      };
      if (lifecycleTarget.kind === 'assignment') {
        if (lifecycleTarget.action === 'delete') {
          await academicOrganizationService.deleteTeachingAssignment(
            lifecycleTarget.id,
            payload,
            idempotencyKey()
          );
        } else {
          await academicOrganizationService.transitionTeachingAssignment(
            lifecycleTarget.id,
            lifecycleTarget.action as 'activate' | 'suspend' | 'archive',
            payload,
            idempotencyKey()
          );
        }
      } else {
        await academicOrganizationService.transitionGroup(
          lifecycleTarget.id,
          lifecycleTarget.action as 'activate' | 'finalize' | 'archive',
          payload,
          idempotencyKey()
        );
      }
      message.success(
        lifecycleTarget.action === 'delete'
          ? 'Asignación eliminada correctamente'
          : `Estado actualizado: ${statusLabel(lifecycleTarget.action === 'activate' ? 'active' : lifecycleTarget.action === 'suspend' ? 'suspended' : lifecycleTarget.action === 'finalize' ? 'finalized' : 'archived')}`
      );
      setLifecycleTarget(undefined);
      lifecycleForm.resetFields();
      await refreshVisibleData();
    } catch (error) {
      handleMutationError(error, 'No se pudo cambiar el estado');
    } finally {
      setSubmitting(false);
    }
  };

  const openArchiveSession = (session: AcademicSession) => {
    const today = dayjs();
    const effectiveDate = today.isBefore(session.startDate, 'day')
      ? dayjs(session.startDate)
      : today.isAfter(session.endDate, 'day')
        ? dayjs(session.endDate)
        : today;
    archiveSessionForm.resetFields();
    archiveSessionForm.setFieldsValue({
      effectiveDate,
      reason: '',
      confirmation: '',
    });
    setArchiveSessionImpact(undefined);
    setArchiveSessionTarget(session);
  };

  const previewArchiveSession = async () => {
    if (!archiveSessionTarget) return;
    const values = await archiveSessionForm.validateFields(['effectiveDate']);
    setSubmitting(true);
    try {
      const impact = await academicOrganizationService.sessionArchiveImpact(
        archiveSessionTarget.id,
        values.effectiveDate.format('YYYY-MM-DD')
      );
      setArchiveSessionImpact(impact);
    } catch (error) {
      handleMutationError(error, 'No se pudo calcular el impacto del archivo');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmArchiveSession = async () => {
    if (!archiveSessionTarget || !archiveSessionImpact) return;
    const values = await archiveSessionForm.validateFields();
    setSubmitting(true);
    try {
      await academicOrganizationService.archiveSession(
        archiveSessionTarget.id,
        {
          effectiveDate: values.effectiveDate.format('YYYY-MM-DD'),
          expectedVersion:
            archiveSessionImpact.expectedVersion ||
            archiveSessionTarget.version,
          previewHash: archiveSessionImpact.previewHash,
          reason: values.reason.trim(),
        },
        idempotencyKey()
      );
      message.success(
        'Sesión archivada desde la fecha efectiva; el historial se conserva'
      );
      setArchiveSessionTarget(undefined);
      setArchiveSessionImpact(undefined);
      archiveSessionForm.resetFields();
      await refreshVisibleData();
    } catch (error) {
      handleMutationError(
        error,
        'No se pudo archivar la sesión',
        previewArchiveSession
      );
    } finally {
      setSubmitting(false);
    }
  };

  const closeMembership = async (values: any) => {
    if (!contextGroupId || !closingMembership) return;
    setSubmitting(true);
    try {
      await academicOrganizationService.closeMembership(
        contextGroupId,
        closingMembership.id,
        {
          effectiveTo: values.effectiveTo.format('YYYY-MM-DD'),
          expectedVersion: closingMembership.version,
          reason: values.reason.trim(),
        },
        idempotencyKey()
      );
      message.success(
        'Pertenencia cerrada con fecha efectiva; el historial se conserva'
      );
      setClosingMembership(undefined);
      membershipCloseForm.resetFields();
      await refreshVisibleData();
    } catch (error) {
      handleMutationError(error, 'No se pudo cerrar la pertenencia');
    } finally {
      setSubmitting(false);
    }
  };

  const openTeacherEditor = (
    mode: TeacherEditor['mode'],
    link?: GroupTeacherLink
  ) => {
    const today = dayjs();
    const windowStart =
      groupContext?.group.validFrom || selectedYear?.startDate;
    const windowEnd = groupContext?.group.validTo || selectedYear?.endDate;
    const defaultFrom =
      windowStart && today.isBefore(windowStart, 'day')
        ? dayjs(windowStart)
        : windowEnd && today.isAfter(windowEnd, 'day')
          ? dayjs(windowEnd)
          : today;
    teacherForm.resetFields();
    teacherForm.setFieldsValue({
      teacherId: link?.teacherId,
      role: link?.role || 'co_teacher',
      effectiveFrom: link?.effectiveFrom
        ? dayjs(link.effectiveFrom)
        : defaultFrom,
      effectiveTo: link?.effectiveTo
        ? dayjs(link.effectiveTo)
        : mode === 'end'
          ? today
          : undefined,
      reason: '',
    });
    setTeacherEditor({ mode, link });
  };

  const saveTeacher = async (values: any) => {
    if (!contextGroupId || !groupContext || !teacherEditor) return;
    setSubmitting(true);
    try {
      const common = { reason: values.reason.trim() };
      if (teacherEditor.mode === 'add') {
        await academicOrganizationService.addGroupTeacher(
          contextGroupId,
          {
            teacherId: values.teacherId,
            role: values.role,
            effectiveFrom: values.effectiveFrom.format('YYYY-MM-DD'),
            effectiveTo: values.effectiveTo?.format('YYYY-MM-DD'),
            expectedVersion: groupContext.group.version,
            ...common,
          },
          idempotencyKey()
        );
      } else if (teacherEditor.mode === 'edit' && teacherEditor.link) {
        await academicOrganizationService.updateGroupTeacher(
          contextGroupId,
          teacherEditor.link.id,
          {
            role: values.role,
            effectiveFrom: values.effectiveFrom.format('YYYY-MM-DD'),
            effectiveTo: values.effectiveTo?.format('YYYY-MM-DD'),
            expectedVersion: groupContext.group.version,
            ...common,
          },
          idempotencyKey()
        );
      } else if (teacherEditor.link) {
        await academicOrganizationService.endGroupTeacher(
          contextGroupId,
          teacherEditor.link.id,
          {
            effectiveTo: values.effectiveTo.format('YYYY-MM-DD'),
            expectedVersion: groupContext.group.version,
            ...common,
          },
          idempotencyKey()
        );
      }
      message.success(
        teacherEditor.mode === 'end'
          ? 'Colaboración finalizada'
          : 'Equipo docente actualizado'
      );
      setTeacherEditor(undefined);
      teacherForm.resetFields();
      await refreshVisibleData();
    } catch (error) {
      handleMutationError(error, 'No se pudo actualizar el equipo docente');
    } finally {
      setSubmitting(false);
    }
  };

  const loadAudit = useCallback(
    async (
      page = auditPage,
      pageSize = auditPageSize,
      filters = auditFilters
    ) => {
      if (!academicYearId || !isAdmin) return;
      const requestId = ++auditRequestRef.current;
      setAuditLoading(true);
      try {
        const result = await academicOrganizationService.audit({
          academicYearId,
          ...filters,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });
        if (requestId !== auditRequestRef.current) return;
        setAuditItems(result.items);
        setAuditTotal(result.total);
        setAuditPage(page);
        setAuditPageSize(pageSize);
      } catch (error) {
        if (requestId !== auditRequestRef.current) return;
        message.error(
          apiError(error, 'No se pudo cargar la auditoría administrativa')
        );
      } finally {
        if (requestId === auditRequestRef.current) setAuditLoading(false);
      }
    },
    [academicYearId, auditFilters, auditPage, auditPageSize, isAdmin]
  );

  useEffect(() => {
    if (activeTab === 'audit' && isAdmin && academicYearId)
      loadAudit(1, auditPageSize, auditFilters);
  }, [academicYearId, activeTab]);

  const applyAuditFilters = (values: any) => {
    const nextFilters: Partial<AcademicAuditQuery> = {
      entityType: values.entityType || undefined,
      action: values.action?.trim() || undefined,
      actorUserId: values.actorUserId?.trim() || undefined,
      studentId: values.studentId?.trim() || undefined,
      correlationId: values.correlationId?.trim() || undefined,
      result: values.result || undefined,
      from: values.range?.[0]?.format('YYYY-MM-DD'),
      to: values.range?.[1]?.format('YYYY-MM-DD'),
    };
    setAuditFilters(nextFilters);
    loadAudit(1, auditPageSize, nextFilters);
  };

  const resolveTransfer = async (
    request: AcademicTransferRequest,
    decision: 'approve' | 'reject'
  ) => {
    const expectedVersion = Number(request.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      message.error(
        'La solicitud no incluye una versión válida. Actualiza la lista antes de resolverla.'
      );
      return;
    }
    if (!canResolveAcademicTransferRequest(request, user)) {
      message.error(
        request.requestedByUserId === user?.id
          ? 'Quien solicita el traslado no puede aprobarlo ni rechazarlo.'
          : 'No tienes una decisión pendiente sobre un grupo de origen de esta solicitud.'
      );
      return;
    }
    let currentPreview: MembershipPreview | undefined;
    if (isAdmin && decision === 'approve') {
      setSubmitting(true);
      try {
        currentPreview = await academicOrganizationService.previewMembership(
          request.targetSubjectAssignmentId,
          request.studentId,
          request.effectiveFrom
        );
      } catch (error) {
        message.error(
          apiError(
            error,
            'No se pudo recalcular el impacto actual de la transferencia.'
          )
        );
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
    }
    let reason =
      decision === 'approve' ? 'Transferencia revisada y autorizada' : '';
    Modal.confirm({
      title:
        decision === 'approve'
          ? 'Aprobar transferencia'
          : 'Rechazar transferencia',
      content: (
        <Space direction='vertical' size='middle' style={{ width: '100%' }}>
          <Alert
            type={
              currentPreview?.conflicts.some(conflict => conflict.blocking)
                ? 'warning'
                : 'info'
            }
            showIcon
            message={`${currentPreview?.student.displayName || request.studentName || 'Alumno'} → ${transferSourceLabel(
              {
                subjectName:
                  currentPreview?.targetGroup.subjectName ||
                  request.subjectName,
                courseName:
                  currentPreview?.targetGroup.courseName ||
                  request.targetCourseName,
                name:
                  currentPreview?.targetGroup.name || request.targetGroupName,
              }
            )}`}
            description={
              currentPreview
                ? 'La situación se ha recalculado ahora. La operación conservará todo el expediente y cerrará las pertenencias de origen desde la fecha efectiva.'
                : 'Esta vista usa la solicitud registrada. Al aprobar, el servidor volverá a comprobar permisos, pertenencias, horarios, vigencias y versiones dentro de la misma transacción.'
            }
          />
          <Descriptions column={1} bordered size='small'>
            <Descriptions.Item label='Origen'>
              {(request.sourceDecisions?.length
                ? request.sourceDecisions
                : request.sourceGroups || []
              )
                .map(transferSourceLabel)
                .join(' / ') || 'Sin grupo de origen'}
            </Descriptions.Item>
            <Descriptions.Item label='Destino'>
              {transferSourceLabel({
                subjectName: request.subjectName,
                courseName: request.targetCourseName,
                name: request.targetGroupName,
              })}
            </Descriptions.Item>
            <Descriptions.Item label='Fecha efectiva'>
              {dayjs(request.effectiveFrom).format('DD/MM/YYYY')}
            </Descriptions.Item>
            <Descriptions.Item label='Conflictos actuales'>
              {currentPreview
                ? currentPreview.conflicts.length
                : 'Se comprobarán de nuevo al aprobar'}
            </Descriptions.Item>
            <Descriptions.Item label='Solicitado por'>
              {request.requestedByName || 'Usuario autorizado'}
            </Descriptions.Item>
            <Descriptions.Item label='Motivo de la solicitud'>
              {request.reason || 'Sin motivo registrado'}
            </Descriptions.Item>
          </Descriptions>
          <List
            size='small'
            header={<Text strong>Decisiones de los grupos de origen</Text>}
            dataSource={request.sourceDecisions || []}
            locale={{ emptyText: 'Sin decisiones de origen disponibles' }}
            renderItem={sourceDecision => (
              <List.Item>
                <Space direction='vertical' size={2}>
                  <Space wrap>
                    <Text>{transferSourceLabel(sourceDecision)}</Text>
                    <Tag>{transferCauseLabel(sourceDecision.cause)}</Tag>
                    <Tag color={statusColor(sourceDecision.status)}>
                      {statusLabel(sourceDecision.status)}
                    </Tag>
                  </Space>
                  <Text type='secondary'>
                    {sourceDecision.teacherName ||
                      'Profesorado responsable no disponible'}
                    {sourceDecision.decisionReason
                      ? ` · ${sourceDecision.decisionReason}`
                      : ''}
                  </Text>
                </Space>
              </List.Item>
            )}
          />
          <Input.TextArea
            aria-label='Motivo de la resolución'
            defaultValue={reason}
            placeholder='Motivo obligatorio'
            onChange={event => {
              reason = event.target.value;
            }}
          />
        </Space>
      ),
      okText: decision === 'approve' ? 'Aprobar' : 'Rechazar',
      okButtonProps: { danger: decision === 'reject' },
      onOk: async () => {
        if (reason.trim().length < 10) {
          message.error('El motivo debe tener al menos 10 caracteres.');
          throw new Error('Motivo demasiado corto');
        }
        setSubmitting(true);
        try {
          const result = await academicOrganizationService.resolveTransfer(
            request.id,
            decision,
            expectedVersion,
            reason.trim(),
            idempotencyKey()
          );
          if (result?.status === 'pending_approval') {
            message.info(
              'Decisión registrada. La transferencia espera la aprobación de los demás grupos de origen.'
            );
          } else if (decision === 'reject') {
            message.success('Solicitud rechazada con el motivo registrado');
          } else {
            message.success(
              'Transferencia completada conservando el historial académico'
            );
          }
          await loadOrganization();
        } catch (error) {
          message.error(
            apiError(
              error,
              'No se pudo resolver la solicitud. Actualiza la lista e inténtalo de nuevo.'
            )
          );
          throw error;
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const poolActionPending = Boolean(poolAction);
  const poolConfirmationPending =
    poolAction?.kind === 'single-confirm' ||
    poolAction?.kind === 'batch-confirm';

  const countCards = summary
    ? [
        [
          'Asignaciones',
          summary.counts.teachingAssignments,
          <SafetyCertificateOutlined />,
        ],
        ['Grupos docentes', summary.counts.groups, <ApartmentOutlined />],
        [
          'Pertenencias activas',
          summary.counts.activeMemberships,
          <TeamOutlined />,
        ],
        ['Sesiones', summary.counts.sessions, <CalendarOutlined />],
        [
          'Transferencias pendientes',
          summary.counts.pendingTransfers,
          <SwapOutlined />,
        ],
        [
          'Incidencias de migración',
          summary.counts.openMigrationIssues,
          <WarningOutlined />,
        ],
      ]
    : [];

  const groupsTab = (
    <Table
      rowKey='id'
      dataSource={groups}
      pagination={{ pageSize: 10, showSizeChanger: true }}
      scroll={{ x: 1080 }}
      locale={{
        emptyText: <Empty description='No hay grupos docentes en este curso' />,
      }}
      columns={[
        {
          title: 'Grupo docente',
          key: 'academicGroup',
          fixed: 'left',
          width: 300,
          render: (_, record) => groupOptionLabel(record),
        },
        {
          title: 'Estado',
          dataIndex: 'status',
          key: 'status',
          render: status => (
            <Tag color={statusColor(status)}>{statusLabel(status)}</Tag>
          ),
        },
        {
          title: 'Vigencia',
          key: 'validity',
          width: 210,
          render: (_, record) =>
            formatAcademicValidity(record.validFrom, record.validTo),
        },
        {
          title: 'Alumnos',
          dataIndex: 'studentCount',
          key: 'students',
          width: 90,
        },
        {
          title: 'Sesiones',
          dataIndex: 'sessionCount',
          key: 'sessions',
          width: 90,
        },
        {
          title: 'Acciones',
          key: 'actions',
          fixed: 'right',
          width: isAdmin ? 430 : 330,
          render: (_, record) => {
            const capabilities = groupCapabilities(record);
            const canEditGroup =
              isAdmin || Boolean(record.permissions?.createGroups);
            const groupIsReadOnly = ['archived', 'finalized'].includes(
              record.status
            );
            const terminalBlocked = Boolean(
              record.studentCount ||
              record.sessionCount ||
              record.teachers?.some(
                teacher => teacher.role && teacher.role !== 'primary'
              )
            );
            return (
              <Space wrap>
                <Button
                  size='small'
                  onClick={() => setContextGroupId(record.id)}
                >
                  Abrir
                </Button>
                <Button
                  size='small'
                  disabled={!capabilities.manageMemberships || groupIsReadOnly}
                  title={
                    !capabilities.manageMemberships
                      ? 'Administración debe habilitar «Gestionar alumnado» en tu asignación docente'
                      : groupIsReadOnly
                        ? 'Los grupos finalizados o archivados son de solo lectura'
                        : undefined
                  }
                  aria-label={
                    capabilities.manageMemberships && !groupIsReadOnly
                      ? `Gestionar alumnado de ${groupOptionLabel(record)}`
                      : `No se puede gestionar alumnado de ${groupOptionLabel(record)}`
                  }
                  onClick={() => openStudentPool(record)}
                >
                  Gestionar alumnado
                </Button>
                {isAdmin ? (
                  <Button
                    size='small'
                    disabled={!capabilities.manageSchedule || groupIsReadOnly}
                    aria-label={
                      capabilities.manageSchedule && !groupIsReadOnly
                        ? `Gestionar horario de ${groupOptionLabel(record)}`
                        : `No se puede gestionar el horario de ${groupOptionLabel(record)}`
                    }
                    onClick={() => openSessionModal(record.id)}
                  >
                    Horario
                  </Button>
                ) : (
                  <Button
                    size='small'
                    aria-label={`Consultar horario de ${groupOptionLabel(record)}`}
                    onClick={() => switchAcademicTab('schedule')}
                  >
                    Ver horario
                  </Button>
                )}
                {canEditGroup && (
                  <Button
                    size='small'
                    icon={<EditOutlined />}
                    disabled={groupIsReadOnly}
                    onClick={() => openGroupModal(record)}
                  >
                    Editar
                  </Button>
                )}
                {canEditGroup &&
                  ['draft', 'legacy'].includes(record.status) && (
                    <Button
                      size='small'
                      disabled={
                        !isAdmin &&
                        dayjs(record.validFrom).isBefore(dayjs(), 'day')
                      }
                      title={
                        !isAdmin &&
                        dayjs(record.validFrom).isBefore(dayjs(), 'day')
                          ? 'La activación retroactiva requiere administración'
                          : undefined
                      }
                      onClick={() =>
                        openLifecycle({
                          kind: 'group',
                          action: 'activate',
                          id: record.id,
                          name: groupOptionLabel(record),
                          version: record.version,
                        })
                      }
                    >
                      Activar
                    </Button>
                  )}
                {isAdmin && record.status === 'active' && (
                  <Button
                    size='small'
                    disabled={terminalBlocked}
                    title={
                      terminalBlocked
                        ? 'Cierra primero alumnado, sesiones y profesorado adicional'
                        : undefined
                    }
                    onClick={() =>
                      openLifecycle({
                        kind: 'group',
                        action: 'finalize',
                        id: record.id,
                        name: groupOptionLabel(record),
                        version: record.version,
                      })
                    }
                  >
                    Finalizar
                  </Button>
                )}
                {isAdmin && !['archived'].includes(record.status) && (
                  <Button
                    size='small'
                    danger
                    disabled={
                      !['draft', 'finalized', 'legacy'].includes(
                        record.status
                      ) || terminalBlocked
                    }
                    title={
                      terminalBlocked
                        ? 'Cierra primero alumnado, sesiones y profesorado adicional'
                        : !['draft', 'finalized', 'legacy'].includes(
                              record.status
                            )
                          ? 'Finaliza primero el grupo activo'
                          : undefined
                    }
                    onClick={() =>
                      openLifecycle({
                        kind: 'group',
                        action: 'archive',
                        id: record.id,
                        name: groupOptionLabel(record),
                        version: record.version,
                      })
                    }
                  >
                    Archivar
                  </Button>
                )}
              </Space>
            );
          },
        },
      ]}
    />
  );

  const scheduleTable = (
    <Table
      rowKey='id'
      dataSource={sessions}
      scroll={{ x: 1180 }}
      locale={{
        emptyText: (
          <Empty description='No hay sesiones; puedes preparar el horario sin publicar alumnado' />
        ),
      }}
      columns={[
        {
          title: 'Grupo docente',
          key: 'group',
          render: (_, row) => {
            const group = groups.find(
              item => item.id === row.subjectAssignmentId
            );
            return group
              ? groupOptionLabel(group)
              : `${row.subjectName || 'Asignatura no disponible'} · ${unavailableCourseLabel}`;
          },
        },
        {
          title: 'Día',
          dataIndex: 'dayOfWeek',
          key: 'day',
          render: day =>
            DAY_OPTIONS.find(item => item.value === day)?.label || day,
        },
        {
          title: 'Hora y duración',
          key: 'slot',
          render: (_, row) => {
            const start = scheduleSessionStart(row);
            const end = scheduleSessionEnd(row);
            const startMinute = scheduleTimeToMinutes(start);
            const endMinute = scheduleTimeToMinutes(end);
            return startMinute !== null &&
              endMinute !== null &&
              endMinute > startMinute
              ? `${scheduleDisplayTime(start)}–${scheduleDisplayTime(end)} · ${endMinute - startMinute} min`
              : 'Sin intervalo';
          },
        },
        {
          title: 'Aula',
          key: 'room',
          render: (_, row) =>
            row.classroom?.name || row.classroomName || 'Sin aula',
        },
        {
          title: 'Recurrencia',
          dataIndex: 'recurrenceType',
          key: 'recurrence',
          render: recurrenceLabel,
        },
        {
          title: 'Estado',
          dataIndex: 'status',
          key: 'status',
          render: status => (
            <Tag color={statusColor(status)}>{statusLabel(status)}</Tag>
          ),
        },
        ...(isAdmin
          ? [
              {
                title: 'Acciones',
                key: 'actions',
                fixed: 'right' as const,
                width: 190,
                render: (_: unknown, row: AcademicSession) => {
                  const group = groups.find(
                    item => item.id === row.subjectAssignmentId
                  );
                  const groupLabel = group
                    ? groupOptionLabel(group)
                    : 'Grupo docente no disponible';
                  const canEditNow = canEditScheduleSession(row);
                  const canArchiveNow = canArchiveScheduleSession(row);
                  return (
                    <Space wrap>
                      <Button
                        size='small'
                        icon={<EditOutlined />}
                        disabled={!canEditNow}
                        aria-label={
                          !canEditNow
                            ? `Editar la serie de ${groupLabel} con inicio pasado requiere administración`
                            : `Editar o mover sesión de ${groupLabel}`
                        }
                        onClick={() => openSessionModal(undefined, row)}
                      >
                        Editar/mover
                      </Button>
                      <Button
                        size='small'
                        danger
                        disabled={!canArchiveNow}
                        aria-label={
                          !canArchiveNow
                            ? `La sesión de ${groupLabel} no tiene una fecha efectiva permitida para este perfil`
                            : `Archivar sesión de ${groupLabel}`
                        }
                        onClick={() => openArchiveSession(row)}
                      >
                        Archivar
                      </Button>
                    </Space>
                  );
                },
              },
            ]
          : []),
      ]}
    />
  );

  const scheduleTab = (
    <Space direction='vertical' size='middle' style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <Segmented
          data-testid='academic-schedule-view-toggle'
          aria-label='Visualización del horario'
          value={scheduleView}
          onChange={value =>
            setScheduleView(value as 'table' | 'week' | 'rooms')
          }
          options={[
            { value: 'table', label: 'Tabla', icon: <TableOutlined /> },
            {
              value: 'week',
              label: 'Horario semanal',
              icon: <CalendarOutlined />,
            },
            { value: 'rooms', label: 'Por aulas', icon: <AppstoreOutlined /> },
          ]}
        />
        {isAdmin && scheduleView !== 'table' && (
          <Text type='secondary'>
            Arrastra el asa de cada bloque; el cambio no se guarda sin comprobar
            su impacto.
          </Text>
        )}
      </div>
      {scheduleView === 'table' ? (
        scheduleTable
      ) : (
        <AcademicScheduleBoard
          mode={scheduleView}
          sessions={sessions}
          groups={groups}
          timeSlots={timeSlots}
          classrooms={classrooms}
          canCreate={isAdmin && canCreateInSelectedYear}
          canEditSession={session => isAdmin && canEditScheduleSession(session)}
          onCreate={createClassFromBoard}
          onMove={moveSessionFromBoard}
          onEdit={session => openSessionModal(undefined, session)}
          onOpenGroup={group => setContextGroupId(group.id)}
          onChangeTeacher={isAdmin ? openPrimaryTeacherModal : undefined}
          onArchive={session => {
            if (!canArchiveScheduleSession(session)) {
              message.error(
                'Esta sesión no puede retirarse en su estado o fecha actual.'
              );
              return;
            }
            openArchiveSession(session);
          }}
        />
      )}
    </Space>
  );

  const calendarTab = (
    <Space direction='vertical' size='middle' style={{ width: '100%' }}>
      <Alert
        type='info'
        showIcon
        message='Calendario lectivo oficial'
        description={
          isAdmin
            ? 'Estas fechas gobiernan la planificación académica. Los cambios requieren un motivo, control de versión y quedan en el historial.'
            : 'Consulta las fechas oficiales del curso y si alteran la actividad lectiva. La gestión corresponde a Administración.'
        }
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 12,
        }}
      >
        <Input.Search
          allowClear
          aria-label='Buscar en el calendario lectivo'
          placeholder='Buscar nombre o descripción'
          value={calendarQuery}
          onChange={event => setCalendarQuery(event.target.value)}
        />
        <Select
          allowClear
          aria-label='Filtrar por tipo de fecha lectiva'
          placeholder='Todos los tipos'
          value={calendarTypeFilter}
          onChange={setCalendarTypeFilter}
          options={CALENDAR_TYPE_OPTIONS}
        />
        <Select
          aria-label='Filtrar por estado de fecha lectiva'
          value={calendarStatusFilter}
          onChange={setCalendarStatusFilter}
          options={[
            { value: 'active', label: 'Solo activas' },
            { value: 'archived', label: 'Solo archivadas' },
            { value: 'all', label: 'Activas y archivadas' },
          ]}
        />
        <DatePicker.RangePicker
          aria-label='Filtrar calendario lectivo por periodo'
          value={calendarDateRange}
          onChange={value => setCalendarDateRange(value)}
          disabledDate={outsideSelectedYear}
          style={{ width: '100%' }}
        />
      </div>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
        <Text role='status' aria-live='polite' type='secondary'>
          Mostrando {filteredCalendarItems.length} de {calendarItems.length}{' '}
          fecha(s)
        </Text>
        {isAdmin && (
          <Button
            type='primary'
            icon={<PlusOutlined />}
            disabled={!academicYearId}
            onClick={() => openCalendarModal()}
          >
            Nueva fecha lectiva
          </Button>
        )}
      </Space>
      <Table
        rowKey='id'
        dataSource={filteredCalendarItems}
        pagination={{ pageSize: 10, showSizeChanger: true }}
        scroll={{ x: 1050 }}
        locale={{
          emptyText: (
            <Empty description='No hay fechas lectivas con estos filtros' />
          ),
        }}
        columns={[
          {
            title: 'Fecha',
            dataIndex: 'date',
            key: 'date',
            fixed: 'left',
            width: 125,
            render: value =>
              value ? dayjs(value).format('DD/MM/YYYY') : 'Sin fecha',
          },
          {
            title: 'Tipo',
            dataIndex: 'type',
            key: 'type',
            width: 180,
            render: (value: AcademicCalendarType) => (
              <Tag>{calendarTypeLabel(value)}</Tag>
            ),
          },
          { title: 'Nombre', dataIndex: 'name', key: 'name', width: 220 },
          {
            title: 'Descripción',
            dataIndex: 'description',
            key: 'description',
            width: 260,
            render: value =>
              value || <Text type='secondary'>Sin descripción</Text>,
          },
          {
            title: 'Afecta a clases',
            dataIndex: 'affectsClasses',
            key: 'affectsClasses',
            width: 180,
            render: value =>
              value
                ? 'Sí, modifica la actividad lectiva'
                : 'No modifica las clases',
          },
          {
            title: 'Estado',
            dataIndex: 'isActive',
            key: 'status',
            width: 110,
            render: value => (
              <Tag color={value ? 'green' : 'default'}>
                {value ? 'Activa' : 'Archivada'}
              </Tag>
            ),
          },
          { title: 'Versión', dataIndex: 'version', key: 'version', width: 90 },
          ...(isAdmin
            ? [
                {
                  title: 'Acciones',
                  key: 'actions',
                  fixed: 'right' as const,
                  width: 185,
                  render: (_: unknown, item: AcademicCalendarItem) => (
                    <Space wrap>
                      <Button
                        size='small'
                        icon={<EditOutlined />}
                        disabled={!item.isActive}
                        aria-label={`Editar fecha lectiva ${item.name}`}
                        onClick={() => openCalendarModal(item)}
                      >
                        Editar
                      </Button>
                      <Button
                        size='small'
                        danger
                        disabled={!item.isActive}
                        aria-label={`Archivar fecha lectiva ${item.name}`}
                        onClick={() => openArchiveCalendar(item)}
                      >
                        Archivar
                      </Button>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Space>
  );

  const auditTab = (
    <Space direction='vertical' size='middle' style={{ width: '100%' }}>
      <Alert
        type='info'
        showIcon
        message='Registro administrativo de solo lectura'
        description='Filtra por entidad, acción, actor o correlación. Los valores anterior y nuevo se muestran sin permitir modificar ni eliminar evidencias.'
      />
      <Form form={auditForm} layout='vertical' onFinish={applyAuditFilters}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '0 12px',
          }}
        >
          <Form.Item name='entityType' label='Tipo de entidad'>
            <Select
              allowClear
              options={[
                { value: 'teaching_assignment', label: 'Asignación docente' },
                { value: 'subject_assignment', label: 'Grupo docente' },
                { value: 'schedule_session', label: 'Sesión' },
                { value: 'academic_calendar', label: 'Calendario lectivo' },
                { value: 'group_membership', label: 'Pertenencia' },
                { value: 'group_teacher', label: 'Colaboración docente' },
              ]}
            />
          </Form.Item>
          <Form.Item name='action' label='Acción'>
            <Input placeholder='Ej. archived' />
          </Form.Item>
          <Form.Item name='result' label='Resultado'>
            <Select
              allowClear
              options={[
                { value: 'success', label: 'Correcto' },
                { value: 'rejected', label: 'Rechazado' },
                { value: 'failed', label: 'Fallido' },
                { value: 'pending_approval', label: 'Pendiente de aprobación' },
              ]}
            />
          </Form.Item>
          <Form.Item name='range' label='Periodo'>
            <DatePicker.RangePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name='actorUserId' label='ID de actor'>
            <Input allowClear />
          </Form.Item>
          <Form.Item name='studentId' label='ID de alumno'>
            <Input allowClear />
          </Form.Item>
          <Form.Item name='correlationId' label='ID de correlación'>
            <Input allowClear />
          </Form.Item>
        </div>
        <Space wrap>
          <Button
            type='primary'
            htmlType='submit'
            icon={<HistoryOutlined />}
            loading={auditLoading}
          >
            Aplicar filtros
          </Button>
          <Button
            onClick={() => {
              auditForm.resetFields();
              setAuditFilters({});
              loadAudit(1, auditPageSize, {});
            }}
          >
            Limpiar filtros
          </Button>
        </Space>
      </Form>
      <Table
        rowKey='id'
        loading={auditLoading}
        dataSource={auditItems}
        scroll={{ x: 1050 }}
        pagination={{
          current: auditPage,
          pageSize: auditPageSize,
          total: auditTotal,
          showSizeChanger: true,
          showTotal: total => `${total} registros`,
          onChange: (page, pageSize) => loadAudit(page, pageSize, auditFilters),
        }}
        locale={{
          emptyText: <Empty description='No hay registros con estos filtros' />,
        }}
        expandable={{
          rowExpandable: row => Boolean(row.previousValue || row.newValue),
          expandedRowRender: row => (
            <Descriptions column={{ xs: 1, md: 2 }} bordered size='small'>
              <Descriptions.Item label='Valor anterior'>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}
                >
                  {JSON.stringify(row.previousValue ?? null, null, 2)}
                </pre>
              </Descriptions.Item>
              <Descriptions.Item label='Valor nuevo'>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}
                >
                  {JSON.stringify(row.newValue ?? null, null, 2)}
                </pre>
              </Descriptions.Item>
            </Descriptions>
          ),
        }}
        columns={[
          {
            title: 'Fecha',
            dataIndex: 'createdAt',
            key: 'date',
            width: 165,
            render: value =>
              value ? dayjs(value).format('DD/MM/YYYY HH:mm') : 'Sin fecha',
          },
          {
            title: 'Entidad',
            key: 'entity',
            width: 210,
            render: (_, row) => (
              <>
                <Text>{row.entityType}</Text>
                <br />
                <Text type='secondary' copyable>
                  {row.entityId}
                </Text>
              </>
            ),
          },
          { title: 'Acción', dataIndex: 'action', key: 'action', width: 130 },
          {
            title: 'Resultado',
            dataIndex: 'result',
            key: 'result',
            width: 140,
            render: value => (
              <Tag
                color={
                  value === 'success'
                    ? 'green'
                    : value === 'pending_approval'
                      ? 'gold'
                      : 'red'
                }
              >
                {value === 'success'
                  ? 'Correcto'
                  : value === 'pending_approval'
                    ? 'Pendiente de aprobación'
                    : value || 'No indicado'}
              </Tag>
            ),
          },
          {
            title: 'Actor',
            key: 'actor',
            width: 190,
            render: (_, row) =>
              row.actorDisplayName ||
              (row.actorUserId ? 'Usuario no disponible' : 'Sistema'),
          },
          { title: 'Motivo', dataIndex: 'reason', key: 'reason', width: 280 },
          {
            title: 'Correlación',
            dataIndex: 'correlationId',
            key: 'correlation',
            width: 190,
            render: value =>
              value ? <Text copyable>{value}</Text> : 'No indicada',
          },
        ]}
      />
    </Space>
  );

  return (
    <Page>
      <PageHeader
        title={isAdmin ? 'Organización académica' : 'Mis grupos docentes'}
        subtitle={
          isAdmin
            ? 'Una única fuente para asignaciones, grupos, pertenencias, horarios, calendario lectivo y transferencias'
            : 'Gestiona tus grupos autorizados y consulta el calendario lectivo oficial'
        }
        icon={<ApartmentOutlined />}
      />

      <Card style={{ marginBottom: 18 }}>
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <Select
            aria-label='Curso académico'
            style={{ minWidth: 220 }}
            value={academicYearId}
            onChange={setAcademicYearId}
            loading={!years.length && loading}
            disabled={!years.length}
            options={years.map(year => ({
              value: year.id,
              label: `${year.name}${year.isCurrent ? ' (actual)' : ''}`,
            }))}
          />
          {isAdmin && (
            <Button
              icon={<ClockCircleOutlined />}
              onClick={() => navigate('/admin/schedules?tab=timeSlots')}
            >
              Configurar aulas y franjas
            </Button>
          )}
          {!isAdmin && (
            <Button
              icon={<PlusOutlined />}
              disabled={
                !academicYearId ||
                !canCreateInSelectedYear ||
                !groupableAssignments.length
              }
              title={
                !academicYearId
                  ? 'Selecciona primero un curso académico'
                  : !canCreateInSelectedYear
                    ? 'Este curso académico ya no admite nuevas altas para tu perfil'
                    : !groupableAssignments.length
                      ? 'Crear grupos nuevos no está habilitado en tus asignaciones. Esto no impide gestionar el alumnado de los grupos que ya tienes asignados.'
                      : undefined
              }
              onClick={() => openGroupModal()}
            >
              Crear grupo docente
            </Button>
          )}
        </Space>
        {!isAdmin && (
          <Alert
            type='info'
            showIcon
            style={{ marginTop: 16 }}
            message='Tu organización docente sigue disponible durante el cambio y el cierre de curso'
            description={
              <Space direction='vertical' size={6}>
                <Text>
                  Puedes consultar tu horario y abrir las clases que ya tienes
                  asignadas. El permiso <Text strong>Gestionar alumnado</Text>{' '}
                  permite añadir o retirar alumnos y solicitar su traslado si
                  existe un conflicto. No requiere activar{' '}
                  <Text strong>Crear grupos nuevos</Text>.
                </Text>
                <Space wrap>
                  <Tag
                    color={manageableTeacherGroups.length ? 'green' : 'default'}
                  >
                    {manageableTeacherGroups.length}{' '}
                    {manageableTeacherGroups.length === 1
                      ? 'grupo gestionable'
                      : 'grupos gestionables'}
                  </Tag>
                  <Tag color={groupableAssignments.length ? 'blue' : 'default'}>
                    Crear grupos nuevos:{' '}
                    {groupableAssignments.length
                      ? 'habilitado'
                      : 'no habilitado'}
                  </Tag>
                </Space>
              </Space>
            }
            action={
              <Button
                size='small'
                icon={<ClockCircleOutlined />}
                onClick={() => navigate('/teacher/schedule')}
              >
                Ver mi horario
              </Button>
            }
          />
        )}
      </Card>

      {isAdmin && (
        <AcademicCreationGuide
          academicYearName={selectedYear?.name}
          assignmentCount={assignments.length}
          groupCount={groups.length}
          sessionCount={sessions.length}
          unscheduledGroupCount={
            groups.filter(group => !group.sessionCount).length
          }
          canCreate={Boolean(academicYearId && canCreateInSelectedYear)}
          onOpenSchedule={openWeeklySchedule}
          onCreateAssignment={() => openAssignmentModal()}
          onCreateGroup={() => openGroupModal()}
          onCreateSession={() => openSessionModal()}
        />
      )}

      {yearsError && (
        <Alert
          type='error'
          showIcon
          message={yearsError}
          action={
            <Button size='small' onClick={loadAcademicYears}>
              Reintentar
            </Button>
          }
          style={{ marginBottom: 10 }}
        />
      )}
      {catalogError && (
        <Alert
          type='warning'
          showIcon
          message={catalogError}
          style={{ marginBottom: 10 }}
        />
      )}
      {organizationError && (
        <Alert
          type='error'
          showIcon
          message={organizationError}
          action={
            <Button size='small' onClick={loadOrganization}>
              Reintentar
            </Button>
          }
          style={{ marginBottom: 10 }}
        />
      )}

      {summary?.warnings?.map(warning => (
        <Alert
          key={warning.code}
          type='warning'
          showIcon
          message={warning.message}
          description={`${warning.count} caso(s)`}
          action={
            isAdmin && warning.code === 'MEMBERSHIP_MIGRATION_ISSUES' ? (
              <Button
                size='small'
                onClick={() => switchAcademicTab('migration-issues')}
              >
                Revisar y resolver
              </Button>
            ) : undefined
          }
          style={{ marginBottom: 10 }}
        />
      ))}

      {loading ? (
        <div style={{ minHeight: 320, display: 'grid', placeItems: 'center' }}>
          <Spin size='large' />
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 12,
              marginBottom: 20,
            }}
          >
            {countCards.map(([title, value, icon]) => (
              <Card key={String(title)}>
                <Statistic
                  title={title as string}
                  value={value as number}
                  prefix={icon as React.ReactNode}
                />
              </Card>
            ))}
          </div>
          <div ref={tabsRootRef}>
            <Tabs
              activeKey={activeTab}
              onChange={switchAcademicTab}
              items={[
                {
                  key: 'groups',
                  label: `Grupos (${groups.length})`,
                  children: groupsTab,
                },
                {
                  key: 'assignments',
                  label: `Asignaciones (${assignments.length})`,
                  children: (
                    <Table
                      rowKey='id'
                      dataSource={assignments}
                      scroll={{ x: 1380 }}
                      locale={{
                        emptyText: (
                          <Empty description='No hay asignaciones autorizantes' />
                        ),
                      }}
                      columns={[
                        {
                          title: 'Asignatura',
                          key: 'subject',
                          render: (_, row) =>
                            row.subject?.name ||
                            row.subjectName ||
                            subjects.find(item => item.id === row.subjectId)
                              ?.name ||
                            'Asignatura no disponible',
                        },
                        {
                          title: 'Curso',
                          key: 'course',
                          width: 150,
                          render: (_, row) =>
                            courseNameForSubject(
                              row.subjectId,
                              row.courseName || row.subject?.course?.name
                            ),
                        },
                        {
                          title: 'Profesor',
                          key: 'teacher',
                          render: (_, row) =>
                            row.teacher?.displayName ||
                            row.teacherDisplayName ||
                            teachers.find(item => item.id === row.teacherId)
                              ?.name ||
                            (isAdmin
                              ? 'Profesorado no disponible'
                              : 'Mi asignación'),
                        },
                        {
                          title: 'Vigencia',
                          key: 'validity',
                          width: 210,
                          render: (_, row) =>
                            formatAcademicValidity(row.validFrom, row.validTo),
                        },
                        {
                          title: 'Estado',
                          dataIndex: 'status',
                          key: 'status',
                          render: status => (
                            <Tag color={statusColor(status)}>
                              {statusLabel(status)}
                            </Tag>
                          ),
                        },
                        {
                          title: 'Crear grupos nuevos',
                          dataIndex: 'canCreateGroups',
                          key: 'create',
                          render: value =>
                            value ? (
                              <Space size={4}>
                                <CheckCircleOutlined
                                  aria-hidden
                                  style={{ color: 'var(--mw-success)' }}
                                />
                                Sí
                              </Space>
                            ) : (
                              'No'
                            ),
                        },
                        {
                          title: 'Gestionar alumnado del grupo',
                          dataIndex: 'canManageMemberships',
                          key: 'memberships',
                          render: value => (value ? 'Sí' : 'No'),
                        },
                        {
                          title: 'Planificación del horario',
                          key: 'schedule',
                          render: () => 'Administración',
                        },
                        ...(isAdmin
                          ? [
                              {
                                title: 'Acciones',
                                key: 'actions',
                                fixed: 'right' as const,
                                width: 390,
                                render: (
                                  _: unknown,
                                  row: TeachingAssignment
                                ) => (
                                  <Space wrap>
                                    <Button
                                      size='small'
                                      icon={<EditOutlined />}
                                      disabled={row.status === 'archived'}
                                      onClick={() => openAssignmentModal(row)}
                                    >
                                      Editar
                                    </Button>
                                    {['draft', 'suspended'].includes(
                                      row.status
                                    ) && (
                                      <Button
                                        size='small'
                                        onClick={() =>
                                          openLifecycle({
                                            kind: 'assignment',
                                            action: 'activate',
                                            id: row.id,
                                            name:
                                              row.subject?.name ||
                                              row.subjectName ||
                                              'Asignación',
                                            version: row.version,
                                          })
                                        }
                                      >
                                        Activar
                                      </Button>
                                    )}
                                    {row.status === 'active' && (
                                      <Button
                                        size='small'
                                        onClick={() =>
                                          openLifecycle({
                                            kind: 'assignment',
                                            action: 'suspend',
                                            id: row.id,
                                            name:
                                              row.subject?.name ||
                                              row.subjectName ||
                                              'Asignación',
                                            version: row.version,
                                          })
                                        }
                                      >
                                        Suspender
                                      </Button>
                                    )}
                                    {row.status !== 'archived' && (
                                      <Button
                                        size='small'
                                        danger
                                        disabled={groups.some(
                                          group =>
                                            group.teachingAssignmentId ===
                                              row.id &&
                                            group.status !== 'archived'
                                        )}
                                        title={
                                          groups.some(
                                            group =>
                                              group.teachingAssignmentId ===
                                                row.id &&
                                              group.status !== 'archived'
                                          )
                                            ? 'Archiva primero todos los grupos vinculados'
                                            : undefined
                                        }
                                        onClick={() =>
                                          openLifecycle({
                                            kind: 'assignment',
                                            action: 'archive',
                                            id: row.id,
                                            name:
                                              row.subject?.name ||
                                              row.subjectName ||
                                              'Asignación',
                                            version: row.version,
                                          })
                                        }
                                      >
                                        Archivar
                                      </Button>
                                    )}
                                    <Button
                                      size='small'
                                      danger
                                      disabled={groups.some(
                                        group =>
                                          group.teachingAssignmentId === row.id
                                      )}
                                      title={
                                        groups.some(
                                          group =>
                                            group.teachingAssignmentId ===
                                            row.id
                                        )
                                          ? 'No puede eliminarse porque tiene grupos vinculados; conserva el historial mediante el archivado'
                                          : 'Eliminar definitivamente esta asignación sin uso'
                                      }
                                      onClick={() =>
                                        openLifecycle({
                                          kind: 'assignment',
                                          action: 'delete',
                                          id: row.id,
                                          name:
                                            row.subject?.name ||
                                            row.subjectName ||
                                            'Asignación',
                                          version: row.version,
                                        })
                                      }
                                    >
                                      Eliminar
                                    </Button>
                                  </Space>
                                ),
                              },
                            ]
                          : []),
                      ]}
                    />
                  ),
                },
                {
                  key: 'schedule',
                  label: `Horario (${sessions.length})`,
                  children: scheduleTab,
                },
                {
                  key: 'calendar',
                  label: `Calendario lectivo (${calendarItems.length})`,
                  children: calendarTab,
                },
                ...(canViewTransfers
                  ? [
                      {
                        key: 'transfers',
                        label: `Solicitudes (${transferRequests.length})`,
                        children: (
                          <Table
                            rowKey='id'
                            dataSource={transferRequests}
                            scroll={{ x: 1280 }}
                            locale={{
                              emptyText: (
                                <Empty description='No hay solicitudes de transferencia' />
                              ),
                            }}
                            columns={[
                              {
                                title: 'Alumno',
                                key: 'student',
                                render: (_, row) =>
                                  row.studentName || 'Alumno no disponible',
                              },
                              {
                                title: 'Origen',
                                key: 'source',
                                render: (_, row) => (
                                  <Space direction='vertical' size={2}>
                                    {(row.sourceDecisions?.length
                                      ? row.sourceDecisions
                                      : row.sourceGroups || []
                                    ).map(source => (
                                      <Text
                                        key={
                                          'sourceSubjectAssignmentId' in source
                                            ? source.sourceSubjectAssignmentId
                                            : source.id
                                        }
                                      >
                                        {transferSourceLabel(source)}
                                        {' · '}
                                        {source.teacherName ||
                                          'profesorado no disponible'}
                                      </Text>
                                    ))}
                                  </Space>
                                ),
                              },
                              {
                                title: 'Destino',
                                key: 'target',
                                render: (_, row) =>
                                  transferSourceLabel({
                                    subjectName: row.subjectName,
                                    courseName: row.targetCourseName,
                                    name: row.targetGroupName,
                                  }),
                              },
                              {
                                title: 'Fecha efectiva',
                                dataIndex: 'effectiveFrom',
                                key: 'date',
                                render: value =>
                                  value
                                    ? dayjs(value).format('DD/MM/YYYY')
                                    : 'Sin fecha',
                              },
                              {
                                title: 'Motivo',
                                key: 'reason',
                                render: (_, row) => (
                                  <Space direction='vertical' size={2}>
                                    <Text>
                                      {row.reason || 'Sin motivo registrado'}
                                    </Text>
                                    <Text type='secondary'>
                                      Solicitado por{' '}
                                      {row.requestedByName ||
                                        'usuario autorizado'}
                                    </Text>
                                    {row.decisionReason && (
                                      <Text type='secondary'>
                                        Resolución: {row.decisionReason}
                                      </Text>
                                    )}
                                  </Space>
                                ),
                              },
                              {
                                title: 'Decisiones de origen',
                                key: 'source-decisions',
                                render: (_, row) => (
                                  <Space direction='vertical' size={4}>
                                    {(row.sourceDecisions || []).map(
                                      sourceDecision => (
                                        <div key={sourceDecision.id}>
                                          <Space wrap size={4}>
                                            <Tag>
                                              {transferCauseLabel(
                                                sourceDecision.cause
                                              )}
                                            </Tag>
                                            <Tag
                                              color={statusColor(
                                                sourceDecision.status
                                              )}
                                            >
                                              {statusLabel(
                                                sourceDecision.status
                                              )}
                                            </Tag>
                                          </Space>
                                          <div>
                                            <Text type='secondary'>
                                              {sourceDecision.teacherName ||
                                                'Profesorado no disponible'}
                                              {sourceDecision.decisionReason
                                                ? ` · ${sourceDecision.decisionReason}`
                                                : ''}
                                            </Text>
                                          </div>
                                        </div>
                                      )
                                    )}
                                    {!row.sourceDecisions?.length && (
                                      <Text type='secondary'>
                                        Sin decisiones registradas
                                      </Text>
                                    )}
                                  </Space>
                                ),
                              },
                              {
                                title: 'Estado',
                                dataIndex: 'status',
                                key: 'status',
                                render: status => (
                                  <Tag color={statusColor(status)}>
                                    {statusLabel(status)}
                                  </Tag>
                                ),
                              },
                              {
                                title: 'Acciones',
                                key: 'actions',
                                render: (_, row) => {
                                  if (row.status !== 'pending') {
                                    return (
                                      <Text type='secondary'>
                                        {row.decidedByName
                                          ? `Resuelta por ${row.decidedByName}`
                                          : 'Solicitud cerrada'}
                                      </Text>
                                    );
                                  }
                                  const isOwnRequest =
                                    row.requestedByUserId === user?.id;
                                  if (
                                    !canResolveAcademicTransferRequest(
                                      row,
                                      user
                                    )
                                  ) {
                                    return (
                                      <Text type='secondary'>
                                        {isOwnRequest
                                          ? 'Esperando al origen'
                                          : 'Solo consulta'}
                                      </Text>
                                    );
                                  }
                                  return (
                                    <Space>
                                      <Button
                                        size='small'
                                        type='primary'
                                        disabled={submitting}
                                        onClick={() =>
                                          resolveTransfer(row, 'approve')
                                        }
                                      >
                                        Aprobar
                                      </Button>
                                      <Button
                                        size='small'
                                        danger
                                        disabled={submitting}
                                        onClick={() =>
                                          resolveTransfer(row, 'reject')
                                        }
                                      >
                                        Rechazar
                                      </Button>
                                    </Space>
                                  );
                                },
                              },
                            ]}
                          />
                        ),
                      },
                    ]
                  : []),
                ...(isAdmin
                  ? [
                      {
                        key: 'migration-issues',
                        label: `Incidencias (${summary?.counts.openMigrationIssues || 0})`,
                        children: (
                          <AcademicMembershipMigrationPanel
                            academicYearId={academicYearId}
                            onResolved={loadOrganization}
                          />
                        ),
                      },
                      {
                        key: 'audit',
                        label: 'Auditoría',
                        children: auditTab,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </>
      )}

      <Modal
        title={
          editingAssignment
            ? 'Editar asignación docente'
            : 'Nueva asignación docente'
        }
        open={assignmentOpen}
        onCancel={() => {
          setAssignmentOpen(false);
          setEditingAssignment(undefined);
        }}
        onOk={() => assignmentForm.submit()}
        confirmLoading={submitting}
        width='min(720px, calc(100vw - 32px))'
        okText={editingAssignment ? 'Guardar cambios' : 'Crear asignación'}
      >
        <Form
          form={assignmentForm}
          layout='vertical'
          onFinish={saveAssignment}
          initialValues={{
            status: 'active',
            canCreateGroups: true,
            canManageMemberships: true,
            canManageSchedule: false,
            validity: selectedYear
              ? [dayjs(selectedYear.startDate), dayjs(selectedYear.endDate)]
              : undefined,
          }}
        >
          <Form.Item
            name='subjectId'
            label='Asignatura'
            rules={[{ required: true }]}
            extra={
              editingAssignment
                ? 'La asignatura no se cambia desde esta edición; crea otra asignación si procede.'
                : 'El curso se muestra para distinguir asignaturas con el mismo nombre.'
            }
          >
            <Select
              disabled={Boolean(editingAssignment)}
              showSearch
              optionFilterProp='label'
              onChange={() => assignmentForm.setFieldValue('classGroupIds', [])}
              options={subjects.map(item => ({
                value: item.id,
                label: subjectOptionLabel(item),
              }))}
            />
          </Form.Item>
          <Form.Item
            name='teacherId'
            label='Profesor'
            rules={[{ required: true }]}
            extra={
              editingAssignment
                ? 'El responsable principal se conserva; el equipo colaborador se gestiona desde la ficha del grupo.'
                : undefined
            }
          >
            <Select
              disabled={Boolean(editingAssignment)}
              showSearch
              optionFilterProp='label'
              options={teachers.map(item => ({
                value: item.id,
                label: item.name,
              }))}
            />
          </Form.Item>
          <Form.Item
            name='classGroupIds'
            label='Grupos base de referencia'
            extra='Sirven para identificar el contexto académico de la asignación, pero no limitan la bolsa general de alumnos activos del centro.'
          >
            <Select
              mode='multiple'
              options={assignmentBaseGroups.map(item => ({
                value: item.id,
                label: baseGroupLabel(item),
              }))}
            />
          </Form.Item>
          <Form.Item
            name='timeSlotIds'
            label='Ventanas horarias autorizadas (opcional)'
            extra='Su unión debe cubrir el intervalo completo, pero no fija la duración: cada sesión conserva sus horas exactas y puede empezar o terminar entre las líneas de la guía.'
          >
            <Select
              mode='multiple'
              options={timeSlots
                .filter(item => item.isActive !== false)
                .map(item => ({
                  value: item.id,
                  label: timeSlotOptionLabel(item),
                }))}
            />
          </Form.Item>
          <Form.Item name='classroomIds' label='Aulas autorizadas'>
            <Select
              mode='multiple'
              options={classrooms
                .filter(item => item.isActive !== false)
                .map(item => ({ value: item.id, label: item.name }))}
            />
          </Form.Item>
          <Form.Item
            name='validity'
            label='Vigencia'
            rules={[{ required: true }]}
          >
            <DatePicker.RangePicker
              format='DD-MM-YYYY'
              disabledDate={outsideSelectedYear}
              style={{ width: '100%' }}
            />
          </Form.Item>
          {!editingAssignment && (
            <Form.Item name='status' label='Estado'>
              <Select
                options={[
                  { value: 'draft', label: 'Borrador' },
                  { value: 'active', label: 'Activa' },
                ]}
              />
            </Form.Item>
          )}
          <Space wrap>
            <Form.Item
              name='canCreateGroups'
              label='Crear grupos nuevos'
              valuePropName='checked'
              extra='Permite al docente crear grupos adicionales dentro de esta asignación. No es necesario para gestionar un grupo que ya tenga asignado.'
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name='canManageMemberships'
              label='Gestionar alumnado del grupo'
              valuePropName='checked'
              extra='Permite añadir y retirar alumnos de sus grupos y solicitar un traslado cuando el alumno pertenezca a otro grupo coincidente.'
            >
              <Switch />
            </Form.Item>
          </Space>
          <Form.Item
            name='reason'
            label='Motivo administrativo'
            extra={AUDIT_REASON_HELP}
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editingGroup ? 'Editar grupo docente' : 'Nuevo grupo docente'}
        open={groupOpen}
        onCancel={() => {
          setGroupOpen(false);
          setEditingGroup(undefined);
        }}
        onOk={() => groupForm.submit()}
        confirmLoading={submitting}
        okButtonProps={{ disabled: !groupableAssignments.length }}
        width='min(620px, calc(100vw - 32px))'
        okText={editingGroup ? 'Guardar cambios' : 'Crear grupo'}
      >
        {!groupableAssignments.length && (
          <Alert
            type='warning'
            showIcon
            style={{ marginBottom: 16 }}
            message='Primero hace falta una asignación docente autorizante'
            description={
              isAdmin
                ? 'El grupo debe quedar vinculado a una asignatura, un profesor y un curso académico. Crea esa asignación y después podrás completar este formulario.'
                : 'Administración debe asignarte primero una asignatura activa con permiso para crear grupos.'
            }
            action={
              isAdmin ? (
                <Button
                  size='small'
                  onClick={() => {
                    setGroupOpen(false);
                    groupForm.resetFields();
                    openAssignmentModal();
                  }}
                >
                  Crear asignación docente
                </Button>
              ) : undefined
            }
          />
        )}
        <Form
          form={groupForm}
          layout='vertical'
          onFinish={saveGroup}
          initialValues={{
            baseClassGroupIds: [],
            weeklyHours: 1,
            validity: selectedYear
              ? [dayjs(selectedYear.startDate), dayjs(selectedYear.endDate)]
              : undefined,
          }}
        >
          <Form.Item
            name='teachingAssignmentId'
            label='Asignación autorizante'
            rules={[{ required: true }]}
            extra={
              editingGroup
                ? 'La asignación autorizante no se mueve desde la edición del grupo.'
                : 'Cada asignatura incluye su curso para evitar confusiones.'
            }
          >
            <Select
              disabled={Boolean(editingGroup)}
              showSearch
              optionFilterProp='label'
              options={groupableAssignments.map(item => ({
                value: item.id,
                label: assignmentOptionLabel(item),
              }))}
            />
          </Form.Item>
          <Form.Item
            name='name'
            label='Nombre del grupo'
            rules={[{ required: true, min: 2 }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name='baseClassGroupIds'
            label='Grupos base de procedencia'
            extra={
              editingGroup && editingGroup.baseClassGroupIds === undefined
                ? 'Este listado no llegó en la lectura; no se modificará al guardar.'
                : 'Curso académico, etapa, ciclo y curso deben coincidir con la asignación.'
            }
          >
            <Select
              disabled={Boolean(
                editingGroup && editingGroup.baseClassGroupIds === undefined
              )}
              mode='multiple'
              options={allowedBaseGroups.map(item => ({
                value: item.id,
                label: baseGroupLabel(item),
              }))}
            />
          </Form.Item>
          <Form.Item
            name='weeklyHours'
            label='Horas semanales previstas'
            extra={
              editingGroup && editingGroup.weeklyHours === undefined
                ? 'Este valor no llegó en la lectura; no se modificará al guardar.'
                : undefined
            }
          >
            <InputNumber
              disabled={Boolean(
                editingGroup && editingGroup.weeklyHours === undefined
              )}
              min={0}
              max={60}
              step={1}
              precision={0}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='validity'
            label='Vigencia'
            rules={[{ required: true }]}
          >
            <DatePicker.RangePicker
              format='DD-MM-YYYY'
              disabledDate={outsideSelectedYear}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo administrativo'
            extra={AUDIT_REASON_HELP}
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title='Nueva clase desde el horario'
        open={classOpen}
        onCancel={() => {
          setClassOpen(false);
          classForm.resetFields();
        }}
        confirmLoading={submitting}
        width='min(980px, calc(100vw - 32px))'
        footer={[
          <Button
            key='cancel'
            onClick={() => {
              setClassOpen(false);
              classForm.resetFields();
            }}
          >
            Cancelar
          </Button>,
          <Button
            key='existing'
            disabled={
              !schedulableGroups.length || selectedClassSessions.length !== 1
            }
            title={
              selectedClassSessions.length !== 1
                ? 'Para reutilizar un grupo existente, deja una sola sesión; las demás se añaden después desde su horario.'
                : undefined
            }
            onClick={() => {
              const values = classForm.getFieldsValue();
              const firstSession = values.sessions?.[0] || {};
              setClassOpen(false);
              openSessionModal(undefined, undefined, {
                dayOfWeek: firstSession.dayOfWeek,
                startTime: firstSession.startTime,
                endTime: firstSession.endTime,
                timeSlotId: firstSession.timeSlotId,
                classroomId: firstSession.classroomId,
              });
            }}
          >
            Usar grupo existente
          </Button>,
          <Button
            key='create'
            type='primary'
            loading={submitting}
            onClick={() => classForm.submit()}
          >
            Crear clase
          </Button>,
        ]}
      >
        <Alert
          type='info'
          showIcon
          style={{ marginBottom: 16 }}
          message='Una clase completa en una sola confirmación'
          description='Este formulario guarda juntos la asignación, el grupo y todas sus sesiones semanales. Cada sesión necesita su propio día, intervalo exacto y aula. Si una parte no es válida, no se guardará nada. Si el grupo ya existe, usa “Usar grupo existente” para añadir una sesión por separado.'
        />
        <div
          className='academic-class-modal-flow'
          aria-label='Elementos que se crearán en orden'
        >
          <span>
            <b>1</b> Asignación docente
          </span>
          <span>
            <b>2</b> Grupo docente
          </span>
          <span>
            <b>3</b>{' '}
            {selectedClassSessions.length === 1
              ? '1 sesión semanal'
              : `${selectedClassSessions.length} sesiones semanales`}
          </span>
        </div>
        <Form
          form={classForm}
          layout='vertical'
          onFinish={saveClassFromBoard}
          initialValues={{ baseClassGroupIds: [], sessions: [] }}
        >
          <Form.Item
            name='subjectId'
            label='Asignatura'
            rules={[{ required: true, message: 'Selecciona una asignatura' }]}
            extra='El curso se muestra para distinguir asignaturas con el mismo nombre.'
          >
            <Select
              showSearch
              optionFilterProp='label'
              placeholder='Buscar asignatura y curso'
              options={subjects.map(subject => ({
                value: subject.id,
                label: subjectOptionLabel(subject),
              }))}
              onChange={subjectId => {
                updateSuggestedClassName(subjectId);
                classForm.setFieldValue('baseClassGroupIds', []);
              }}
            />
          </Form.Item>
          <Form.Item
            name='teacherId'
            label='Profesor'
            rules={[{ required: true, message: 'Selecciona un profesor' }]}
          >
            <Select
              showSearch
              optionFilterProp='label'
              placeholder='Buscar profesor por nombre'
              options={teachers.map(teacher => ({
                value: teacher.id,
                label: teacher.name,
              }))}
            />
          </Form.Item>
          <Form.Item
            name='baseClassGroupIds'
            label='Grupos base de referencia'
            rules={[
              {
                required: true,
                type: 'array',
                min: 1,
                message: 'Selecciona al menos un grupo base',
              },
            ]}
            extra='Solo aparecen grupos del curso de la asignatura y sirven como referencia académica. El profesor podrá elegir después entre todo el alumnado activo del centro.'
          >
            <Select
              mode='multiple'
              showSearch
              optionFilterProp='label'
              placeholder='Seleccionar uno o varios grupos'
              options={classBaseGroups.map(group => ({
                value: group.id,
                label: baseGroupLabel(group),
              }))}
            />
          </Form.Item>
          <Form.Item
            name='groupName'
            label='Nombre del grupo docente'
            rules={[{ required: true, min: 2, max: 160 }]}
          >
            <Input readOnly maxLength={160} />
          </Form.Item>
          <Form.List
            name='sessions'
            rules={[
              {
                validator: async (_, value) => {
                  if (!value?.length)
                    throw new Error('Añade al menos una sesión semanal');
                  if (value.length > MAX_INITIAL_CLASS_SESSIONS)
                    throw new Error(
                      `No se pueden crear más de ${MAX_INITIAL_CLASS_SESSIONS} sesiones a la vez`
                    );
                  const overlapError = academicClassSessionOverlapError(value);
                  if (overlapError) throw new Error(overlapError);
                },
              },
            ]}
          >
            {(fields, { add, remove }, { errors }) => {
              const resizeSessionList = (requestedCount: number | null) => {
                const target = Math.max(
                  1,
                  Math.min(
                    MAX_INITIAL_CLASS_SESSIONS,
                    Math.trunc(Number(requestedCount) || 1)
                  )
                );
                if (target > fields.length) {
                  const reference =
                    classForm.getFieldValue(['sessions', 0]) || {};
                  for (let index = fields.length; index < target; index += 1)
                    add({
                      startTime: reference.startTime,
                      endTime: reference.endTime,
                      classroomId: reference.classroomId,
                    });
                } else if (target < fields.length) {
                  remove(fields.slice(target).map(field => field.name));
                }
              };
              const summary = summarizeAcademicClassSessions(
                selectedClassSessions
              );
              return (
                <Space
                  direction='vertical'
                  size='middle'
                  style={{ width: '100%', marginBottom: 16 }}
                >
                  <Space wrap align='end'>
                    <Form.Item
                      label='Número de sesiones semanales'
                      style={{ marginBottom: 0 }}
                      extra={`Entre 1 y ${MAX_INITIAL_CLASS_SESSIONS}. Cada bloque debe quedar configurado.`}
                    >
                      <InputNumber
                        aria-label='Número de sesiones semanales'
                        min={1}
                        max={MAX_INITIAL_CLASS_SESSIONS}
                        precision={0}
                        value={fields.length}
                        onChange={resizeSessionList}
                        style={{ width: 180 }}
                      />
                    </Form.Item>
                    <Alert
                      type='info'
                      showIcon
                      message={`${summary.sessionCount} ${summary.sessionCount === 1 ? 'sesión' : 'sesiones'} · ${summary.totalMinutes} minutos lectivos`}
                      description={`Duración semanal configurada: ${summary.durationLabel}. Los intervalos exactos son la fuente real del horario.`}
                    />
                  </Space>

                  {fields.map((field, index) => (
                    <Card
                      key={field.key}
                      size='small'
                      title={`Sesión semanal ${index + 1}`}
                      extra={
                        <Space>
                          <Button
                            type='text'
                            icon={<CopyOutlined />}
                            aria-label={`Duplicar sesión ${index + 1}`}
                            disabled={
                              fields.length >= MAX_INITIAL_CLASS_SESSIONS
                            }
                            onClick={() =>
                              add(
                                {
                                  ...(classForm.getFieldValue([
                                    'sessions',
                                    field.name,
                                  ]) || {}),
                                },
                                index + 1
                              )
                            }
                          >
                            Duplicar
                          </Button>
                          <Button
                            type='text'
                            danger
                            icon={<DeleteOutlined />}
                            aria-label={`Eliminar sesión ${index + 1}`}
                            disabled={fields.length === 1}
                            onClick={() => remove(field.name)}
                          >
                            Quitar
                          </Button>
                        </Space>
                      }
                    >
                      <Form.Item name={[field.name, 'timeSlotId']} hidden>
                        <Input />
                      </Form.Item>
                      <Space wrap style={{ width: '100%' }} align='start'>
                        <Form.Item
                          name={[field.name, 'dayOfWeek']}
                          label='Día'
                          rules={[
                            {
                              required: true,
                              message: 'Selecciona el día',
                            },
                          ]}
                        >
                          <Select
                            aria-label={`Día de la sesión ${index + 1}`}
                            style={{ width: 165 }}
                            options={DAY_OPTIONS}
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'startTime']}
                          label='Hora de inicio'
                          rules={[
                            {
                              required: true,
                              message: 'Indica la hora de inicio',
                            },
                          ]}
                        >
                          <Input
                            aria-label={`Hora de inicio de la sesión ${index + 1}`}
                            type='time'
                            step={60}
                            style={{ width: 165 }}
                            onChange={() =>
                              classForm.setFieldValue(
                                ['sessions', field.name, 'timeSlotId'],
                                undefined
                              )
                            }
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'endTime']}
                          label='Hora de fin'
                          dependencies={[['sessions', field.name, 'startTime']]}
                          rules={[
                            {
                              required: true,
                              message: 'Indica la hora de fin',
                            },
                            ({ getFieldValue }) => ({
                              validator: async (_, value) => {
                                const start = scheduleTimeToMinutes(
                                  getFieldValue([
                                    'sessions',
                                    field.name,
                                    'startTime',
                                  ])
                                );
                                const end = scheduleTimeToMinutes(value);
                                if (
                                  start === null ||
                                  end === null ||
                                  end <= start
                                )
                                  throw new Error(
                                    'La hora de fin debe ser posterior a la de inicio'
                                  );
                                const duration = end - start;
                                if (duration < 15 || duration > 12 * 60)
                                  throw new Error(
                                    'La duración debe estar entre 15 minutos y 12 horas'
                                  );
                              },
                            }),
                          ]}
                        >
                          <Input
                            aria-label={`Hora de fin de la sesión ${index + 1}`}
                            type='time'
                            step={60}
                            style={{ width: 165 }}
                            onChange={() =>
                              classForm.setFieldValue(
                                ['sessions', field.name, 'timeSlotId'],
                                undefined
                              )
                            }
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'classroomId']}
                          label='Aula'
                          rules={[
                            {
                              required: true,
                              message: 'Selecciona un aula',
                            },
                          ]}
                        >
                          <Select
                            aria-label={`Aula de la sesión ${index + 1}`}
                            style={{ width: 220 }}
                            placeholder='Seleccionar aula'
                            options={classrooms
                              .filter(room => room.isActive !== false)
                              .map(room => ({
                                value: room.id,
                                label: room.name,
                              }))}
                          />
                        </Form.Item>
                      </Space>
                    </Card>
                  ))}

                  <Button
                    block
                    type='dashed'
                    icon={<PlusOutlined />}
                    disabled={fields.length >= MAX_INITIAL_CLASS_SESSIONS}
                    onClick={() => {
                      const reference =
                        classForm.getFieldValue(['sessions', 0]) || {};
                      add({
                        startTime: reference.startTime,
                        endTime: reference.endTime,
                        classroomId: reference.classroomId,
                      });
                    }}
                  >
                    Añadir otra sesión semanal
                  </Button>
                  <Form.ErrorList errors={errors} />
                </Space>
              );
            }}
          </Form.List>
          <Form.Item
            name='validity'
            label='Vigencia'
            rules={[{ required: true }]}
          >
            <DatePicker.RangePicker
              format='DD-MM-YYYY'
              disabledDate={outsideSelectedYear}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo administrativo'
            extra={AUDIT_REASON_HELP}
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editingSession ? 'Editar o mover sesión' : 'Crear sesión'}
        open={sessionOpen}
        onCancel={() => {
          setSessionOpen(false);
          setSessionImpact(undefined);
          setEditingSession(undefined);
        }}
        onOk={() => sessionForm.submit()}
        confirmLoading={submitting}
        okButtonProps={{ disabled: !schedulableGroups.length }}
        width='min(680px, calc(100vw - 32px))'
        okText='Comprobar impacto'
      >
        {!schedulableGroups.length && (
          <Alert
            type='warning'
            showIcon
            style={{ marginBottom: 16 }}
            message={
              groupableAssignments.length
                ? 'Primero hace falta un grupo docente'
                : 'Primero hacen falta una asignación y un grupo docente'
            }
            description='Una sesión siempre pertenece a un grupo. Completa el paso previo y después podrás indicar el día, las horas y el aula.'
            action={
              <Button
                size='small'
                onClick={() => {
                  setSessionOpen(false);
                  sessionForm.resetFields();
                  if (groupableAssignments.length) openGroupModal();
                  else openAssignmentModal();
                }}
              >
                {groupableAssignments.length
                  ? 'Crear grupo docente'
                  : 'Crear asignación docente'}
              </Button>
            }
          />
        )}
        <Form
          form={sessionForm}
          layout='vertical'
          onFinish={previewSession}
          initialValues={{
            recurrenceType: 'weekly',
            validity: selectedYear
              ? [dayjs(selectedYear.startDate), dayjs(selectedYear.endDate)]
              : undefined,
          }}
        >
          <Form.Item
            name='subjectAssignmentId'
            label='Grupo docente'
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              optionFilterProp='label'
              options={schedulableGroups.map(item => ({
                value: item.id,
                label: groupOptionLabel(item),
              }))}
            />
          </Form.Item>
          <Space wrap style={{ width: '100%' }}>
            <Form.Item
              name='dayOfWeek'
              label='Día'
              rules={[{ required: true }]}
            >
              <Select style={{ width: 170 }} options={DAY_OPTIONS} />
            </Form.Item>
            <Form.Item
              name='startTime'
              label='Hora de inicio'
              rules={[{ required: true }]}
            >
              <Input type='time' step={60} style={{ width: 170 }} />
            </Form.Item>
            <Form.Item
              name='endTime'
              label='Hora de fin'
              dependencies={['startTime']}
              rules={[
                { required: true },
                ({ getFieldValue }) => ({
                  validator: async (_, value) => {
                    const start = scheduleTimeToMinutes(
                      getFieldValue('startTime')
                    );
                    const end = scheduleTimeToMinutes(value);
                    if (start === null || end === null || end <= start)
                      throw new Error(
                        'La hora de fin debe ser posterior a la de inicio'
                      );
                    const duration = end - start;
                    if (duration < 15 || duration > 12 * 60)
                      throw new Error(
                        'La duración debe estar entre 15 minutos y 12 horas'
                      );
                  },
                }),
              ]}
            >
              <Input type='time' step={60} style={{ width: 170 }} />
            </Form.Item>
            <Form.Item
              name='classroomId'
              label='Aula'
              rules={[{ required: true }]}
            >
              <Select
                style={{ width: 200 }}
                options={allowedClassrooms.map(item => ({
                  value: item.id,
                  label: item.name,
                }))}
              />
            </Form.Item>
          </Space>
          <Form.Item
            noStyle
            shouldUpdate={(previous, current) =>
              previous.startTime !== current.startTime ||
              previous.endTime !== current.endTime
            }
          >
            {({ getFieldValue }) => {
              const start = scheduleTimeToMinutes(getFieldValue('startTime'));
              const end = scheduleTimeToMinutes(getFieldValue('endTime'));
              const duration =
                start !== null && end !== null && end > start
                  ? end - start
                  : undefined;
              return (
                <Alert
                  type={duration ? 'info' : 'warning'}
                  showIcon
                  style={{ marginBottom: 16 }}
                  message={
                    duration
                      ? `Intervalo exacto: ${getFieldValue('startTime')}–${getFieldValue('endTime')} · ${duration} minutos`
                      : 'Indica una hora de inicio y una hora de fin válidas'
                  }
                  description='Las líneas de 30 minutos del horario son solo una guía. Puedes escribir cualquier minuto exacto.'
                />
              );
            }}
          </Form.Item>
          <Form.Item
            name='validity'
            label='Vigencia'
            rules={[{ required: true }]}
          >
            <DatePicker.RangePicker
              format='DD-MM-YYYY'
              disabledDate={outsideSelectedYear}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='recurrenceType'
            label='Recurrencia'
            rules={[{ required: true }]}
          >
            <Select
              options={[
                { value: 'weekly', label: 'Semanal' },
                { value: 'alternating', label: 'Semana A/B' },
                { value: 'fortnightly', label: 'Quincenal' },
                { value: 'one_off', label: 'Sesión puntual' },
              ]}
            />
          </Form.Item>
          <Form.Item
            noStyle
            shouldUpdate={(previous, current) =>
              previous.recurrenceType !== current.recurrenceType
            }
          >
            {({ getFieldValue }) =>
              ['alternating', 'fortnightly'].includes(
                getFieldValue('recurrenceType')
              ) ? (
                <Form.Item
                  name='weekParity'
                  label={
                    getFieldValue('recurrenceType') === 'fortnightly'
                      ? 'Quincena de referencia'
                      : 'Semana'
                  }
                  rules={[{ required: true }]}
                  extra='La referencia A/B se calcula desde el primer día de vigencia y evita solapamientos falsos entre semanas alternas.'
                >
                  <Select
                    options={[
                      { value: 'A', label: 'Referencia A' },
                      { value: 'B', label: 'Referencia B' },
                    ]}
                  />
                </Form.Item>
              ) : getFieldValue('recurrenceType') === 'one_off' ? (
                <Form.Item
                  name='occurrenceDate'
                  label='Fecha concreta'
                  rules={[{ required: true }]}
                >
                  <DatePicker
                    disabledDate={outsideSelectedYear}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              ) : null
            }
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo de la planificación'
            extra={AUDIT_REASON_HELP}
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          editingSession
            ? 'Impacto de editar o mover la sesión'
            : 'Impacto de la sesión'
        }
        open={Boolean(sessionImpact)}
        onCancel={() => setSessionImpact(undefined)}
        footer={[
          <Button key='cancel' onClick={() => setSessionImpact(undefined)}>
            Volver
          </Button>,
          <Button
            key='save'
            type='primary'
            disabled={Boolean(sessionImpact?.blockingCount)}
            loading={submitting}
            onClick={confirmSession}
          >
            {editingSession ? 'Confirmar cambios' : 'Confirmar sesión'}
          </Button>,
        ]}
      >
        {sessionImpact && (
          <Space direction='vertical' style={{ width: '100%' }}>
            <Alert
              type={sessionImpact.blockingCount ? 'error' : 'success'}
              showIcon
              message={
                sessionImpact.blockingCount
                  ? `${sessionImpact.blockingCount} conflicto(s) bloqueante(s)`
                  : 'Sin conflictos bloqueantes'
              }
            />
            <Descriptions column={{ xs: 1, sm: 3 }} size='small' bordered>
              <Descriptions.Item label='Alumnos'>
                {sessionImpact.affected.students}
              </Descriptions.Item>
              <Descriptions.Item label='Profesores'>
                {sessionImpact.affected.teachers}
              </Descriptions.Item>
              <Descriptions.Item label='Aulas'>
                {sessionImpact.affected.classrooms}
              </Descriptions.Item>
            </Descriptions>
            <List
              size='small'
              dataSource={sessionImpact.conflicts}
              renderItem={conflict => (
                <List.Item>
                  <WarningOutlined /> {conflict.type} · {conflict.startTime}–
                  {conflict.endTime}{' '}
                  {conflict.authorized ? '(excepción autorizada)' : ''}
                </List.Item>
              )}
            />
          </Space>
        )}
      </Modal>

      <Modal
        title={
          primaryTeacherGroup
            ? `Cambiar profesor principal · ${groupOptionLabel(primaryTeacherGroup)}`
            : 'Cambiar profesor principal'
        }
        open={Boolean(primaryTeacherGroup)}
        onCancel={() => {
          setPrimaryTeacherGroup(undefined);
          setPrimaryTeacherImpact(undefined);
          primaryTeacherForm.resetFields();
        }}
        onOk={() =>
          primaryTeacherImpact
            ? confirmPrimaryTeacher()
            : primaryTeacherForm.submit()
        }
        okText={primaryTeacherImpact ? 'Confirmar cambio' : 'Comprobar impacto'}
        okButtonProps={{
          disabled:
            !primaryTeacherAssignments.length ||
            Boolean(primaryTeacherImpact?.blockingCount) ||
            Boolean(
              primaryTeacherGroup &&
              dayjs().isBefore(primaryTeacherGroup.validFrom, 'day')
            ),
        }}
        confirmLoading={submitting}
        width='min(720px, calc(100vw - 32px))'
      >
        <Space direction='vertical' size='middle' style={{ width: '100%' }}>
          <Alert
            type='warning'
            showIcon
            message='El cambio afecta al grupo completo desde la fecha indicada'
            description='El vínculo principal anterior se cerrará y quedará en el historial. Las asistencias, calificaciones y registros previos conservarán su profesor y contexto originales.'
          />
          <Descriptions bordered size='small' column={1}>
            <Descriptions.Item label='Profesor actual'>
              {currentPrimaryTeacherAssignment
                ? assignmentTeacherName(currentPrimaryTeacherAssignment)
                : primaryTeacherGroup?.teachers?.find(
                    teacher => teacher.role === 'primary'
                  )?.displayName ||
                  primaryTeacherGroup?.teachers?.[0]?.displayName ||
                  'Profesorado no disponible'}
            </Descriptions.Item>
            <Descriptions.Item label='Asignatura y curso'>
              {currentPrimaryTeacherAssignment
                ? assignmentOptionLabel(currentPrimaryTeacherAssignment)
                : `${primaryTeacherGroup?.subjectName || 'Asignatura no disponible'} · ${courseNameForSubject(primaryTeacherGroup?.subjectId, primaryTeacherGroup?.courseName)}`}
            </Descriptions.Item>
          </Descriptions>
          {!primaryTeacherAssignments.length && (
            <Alert
              type='info'
              showIcon
              message='No hay otra asignación docente activa y compatible'
              description='Crea o activa primero una asignación para la misma asignatura, curso académico y nuevo profesor.'
            />
          )}
          {primaryTeacherGroup &&
            dayjs().isBefore(primaryTeacherGroup.validFrom, 'day') && (
              <Alert
                type='info'
                showIcon
                message='El grupo todavía no ha comenzado'
                description='Para evitar una proyección futura incoherente, el cambio efectivo se habilitará cuando comience la vigencia del grupo.'
              />
            )}
          <Form
            form={primaryTeacherForm}
            layout='vertical'
            onFinish={previewPrimaryTeacher}
            onValuesChange={changed => {
              if (
                'targetTeachingAssignmentId' in changed ||
                'effectiveFrom' in changed
              ) {
                setPrimaryTeacherImpact(undefined);
              }
            }}
          >
            <Form.Item
              name='targetTeachingAssignmentId'
              label='Nueva asignación y profesor principal'
              rules={[
                { required: true, message: 'Selecciona el nuevo profesor' },
              ]}
            >
              <Select
                showSearch
                optionFilterProp='label'
                placeholder='Selecciona una asignación compatible'
                options={primaryTeacherAssignments.map(assignment => ({
                  value: assignment.id,
                  label: `${assignmentTeacherName(assignment)} · ${assignmentOptionLabel(assignment)}`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name='effectiveFrom'
              label='Fecha efectiva'
              rules={[{ required: true }]}
            >
              <DatePicker
                format='DD-MM-YYYY'
                style={{ width: '100%' }}
                disabledDate={date =>
                  Boolean(
                    primaryTeacherGroup &&
                    (date.isBefore(primaryTeacherGroup.validFrom, 'day') ||
                      date.isAfter(primaryTeacherGroup.validTo, 'day') ||
                      date.isAfter(dayjs(), 'day'))
                  )
                }
              />
            </Form.Item>
            <Form.Item
              name='reason'
              label='Motivo administrativo'
              rules={[{ required: true, min: 10, max: 1000 }]}
            >
              <Input.TextArea maxLength={1000} showCount />
            </Form.Item>
          </Form>
          {selectedPrimaryTeacherAssignment && (
            <Text type='secondary'>
              Nuevo responsable:{' '}
              {assignmentTeacherName(selectedPrimaryTeacherAssignment)} ·
              vigencia de la asignación{' '}
              {formatAcademicValidity(
                selectedPrimaryTeacherAssignment.validFrom,
                selectedPrimaryTeacherAssignment.validTo
              )}
              .
            </Text>
          )}
          {primaryTeacherImpact && (
            <Space direction='vertical' style={{ width: '100%' }}>
              <Alert
                type={primaryTeacherImpact.blockingCount ? 'error' : 'success'}
                showIcon
                message={
                  primaryTeacherImpact.blockingCount
                    ? `${primaryTeacherImpact.blockingCount} conflicto(s) bloqueante(s)`
                    : 'Cambio compatible con el horario actual'
                }
                description={
                  primaryTeacherImpact.blockingCount
                    ? 'No se modificará el profesor mientras existan solapamientos no autorizados.'
                    : 'La confirmación se ejecutará de forma atómica y notificará a los perfiles afectados.'
                }
              />
              <Descriptions bordered size='small' column={{ xs: 1, sm: 3 }}>
                <Descriptions.Item label='Sesiones'>
                  {primaryTeacherImpact.affected.sessions}
                </Descriptions.Item>
                <Descriptions.Item label='Alumnos'>
                  {primaryTeacherImpact.affected.students}
                </Descriptions.Item>
                <Descriptions.Item label='Familias'>
                  {primaryTeacherImpact.affected.families}
                </Descriptions.Item>
              </Descriptions>
              <List
                size='small'
                dataSource={primaryTeacherImpact.conflicts}
                locale={{ emptyText: 'Sin conflictos horarios' }}
                renderItem={conflict => (
                  <List.Item>
                    <WarningOutlined /> {conflict.type}
                    {conflict.sourceGroup
                      ? ` · ${transferSourceLabel(conflict.sourceGroup)}`
                      : ''}
                    {conflict.startTime && conflict.endTime
                      ? ` · ${conflict.startTime}–${conflict.endTime}`
                      : ''}
                    {conflict.authorized ? ' · excepción autorizada' : ''}
                  </List.Item>
                )}
              />
              {(primaryTeacherImpact.warnings || []).map(warning => (
                <Alert
                  key={warning.code}
                  type='warning'
                  showIcon
                  message={warning.message}
                />
              ))}
            </Space>
          )}
        </Space>
      </Modal>

      <Drawer
        title='Ficha contextual del grupo'
        open={Boolean(contextGroupId)}
        onClose={closeContextGroup}
        width='min(560px, 100vw)'
        destroyOnClose
      >
        {!groupContext ? (
          <Spin />
        ) : (
          <Space direction='vertical' size='large' style={{ width: '100%' }}>
            <Title level={4}>{groupOptionLabel(groupContext.group)}</Title>
            <Descriptions column={1} bordered size='small'>
              <Descriptions.Item label='Asignatura'>
                {groupContext.group?.subjectName ||
                  groupContext.group?.subject?.name}
              </Descriptions.Item>
              <Descriptions.Item label='Curso'>
                {courseNameForSubject(
                  groupContext.group?.subjectId,
                  groupContext.group?.courseName ||
                    groupContext.group?.subject?.course?.name
                )}
              </Descriptions.Item>
              <Descriptions.Item label='Estado'>
                <Tag color={statusColor(groupContext.group?.status)}>
                  {statusLabel(groupContext.group?.status)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label='Vigencia'>
                {formatAcademicValidity(
                  groupContext.group?.validFrom,
                  groupContext.group?.validTo
                )}
              </Descriptions.Item>
              <Descriptions.Item label='Alumnos'>
                {groupContext.summary?.studentCount ?? 0}
              </Descriptions.Item>
              <Descriptions.Item label='Sesiones'>
                {groupContext.summary?.sessionCount ?? 0}
              </Descriptions.Item>
            </Descriptions>
            {(isAdmin || user?.role === 'teacher') && (
              <div>
                <Text strong>Herramientas del grupo</Text>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  {(isAdmin
                    ? [
                        {
                          label: 'Asistencia',
                          icon: <CheckCircleOutlined />,
                          path: '/admin/session-attendance',
                          needsRoster: true,
                        },
                        {
                          label: 'Calificaciones',
                          icon: <BookOutlined />,
                          path: '/admin/grades',
                          needsRoster: true,
                        },
                        {
                          label: 'Recursos y materiales',
                          icon: <ReadOutlined />,
                          path: '/admin/educational-resources',
                        },
                        {
                          label: 'Comunicaciones',
                          icon: <MessageOutlined />,
                          path: '/admin/messages',
                        },
                      ]
                    : [
                        {
                          label: 'Asistencia',
                          icon: <CheckCircleOutlined />,
                          path: '/teacher/attendance',
                          needsRoster: true,
                        },
                        {
                          label: 'Cuaderno y notas',
                          icon: <BookOutlined />,
                          path: '/teacher/cuaderno',
                          needsRoster: true,
                        },
                        {
                          label: 'Recursos',
                          icon: <ReadOutlined />,
                          path: '/teacher/educational-resources',
                        },
                        {
                          label: 'Materiales y lecciones',
                          icon: <FileTextOutlined />,
                          path: '/teacher/lessons',
                        },
                        {
                          label: 'Tareas',
                          icon: <UnorderedListOutlined />,
                          path: '/teacher/assignments',
                        },
                        {
                          label: 'Comunicaciones',
                          icon: <MessageOutlined />,
                          path: '/teacher/communications',
                        },
                      ]
                  ).map(link => {
                    const allowed =
                      !link.needsRoster ||
                      isAdmin ||
                      groupContext.permissions?.viewRoster;
                    return (
                      <Button
                        key={link.path}
                        icon={link.icon}
                        disabled={!allowed}
                        aria-label={
                          allowed
                            ? `${link.label} de ${groupOptionLabel(groupContext.group)}`
                            : `${link.label}: sin permiso para ver el alumnado`
                        }
                        onClick={() => {
                          const params = new URLSearchParams({
                            subjectAssignmentId:
                              contextGroupId || groupContext.group.id,
                            academicYearId:
                              academicYearId ||
                              groupContext.group.academicYearId,
                          });
                          navigate(`${link.path}?${params.toString()}`);
                        }}
                      >
                        {link.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
            <div>
              <Space
                wrap
                style={{
                  width: '100%',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <Text strong>Equipo docente</Text>
                {isAdmin &&
                  groupContext.permissions?.manageTeachers !== false && (
                    <Button
                      size='small'
                      icon={<PlusOutlined />}
                      onClick={() => openTeacherEditor('add')}
                    >
                      Añadir colaboración
                    </Button>
                  )}
              </Space>
              <List
                size='small'
                dataSource={groupContext.teachers || []}
                locale={{ emptyText: 'No hay profesorado asociado' }}
                renderItem={teacher => (
                  <List.Item
                    actions={
                      isAdmin &&
                      teacher.role !== 'primary' &&
                      teacher.status === 'active'
                        ? [
                            <Button
                              key='edit'
                              size='small'
                              onClick={() => openTeacherEditor('edit', teacher)}
                            >
                              Editar
                            </Button>,
                            <Button
                              key='end'
                              size='small'
                              danger
                              disabled={dayjs(teacher.effectiveFrom).isAfter(
                                dayjs(),
                                'day'
                              )}
                              title={
                                dayjs(teacher.effectiveFrom).isAfter(
                                  dayjs(),
                                  'day'
                                )
                                  ? 'La colaboración todavía no ha comenzado'
                                  : undefined
                              }
                              onClick={() => openTeacherEditor('end', teacher)}
                            >
                              Finalizar
                            </Button>,
                          ]
                        : undefined
                    }
                  >
                    <List.Item.Meta
                      title={
                        teacher.displayName ||
                        teachers.find(item => item.id === teacher.teacherId)
                          ?.name ||
                        'Profesorado no disponible'
                      }
                      description={
                        <Space wrap>
                          <Tag>{teacherRoleLabel(teacher.role)}</Tag>
                          <Tag
                            color={
                              teacher.status === 'active' ? 'green' : 'default'
                            }
                          >
                            {teacher.status === 'active'
                              ? 'Activo'
                              : 'Finalizado'}
                          </Tag>
                          <Text type='secondary'>
                            {teacher.effectiveFrom || 'Sin fecha inicial'} –{' '}
                            {teacher.effectiveTo || 'actualidad'}
                          </Text>
                        </Space>
                      }
                    />
                  </List.Item>
                )}
              />
            </div>
            {(groupContext.permissions?.viewRoster ||
              groupContext.permissions?.manageMemberships ||
              isAdmin) && (
              <div>
                <Text strong>Pertenencias del alumnado</Text>
                <List
                  size='small'
                  dataSource={groupContext.memberships || []}
                  locale={{ emptyText: 'No hay pertenencias visibles' }}
                  renderItem={membership => (
                    <List.Item
                      actions={
                        groupContext.permissions?.manageMemberships &&
                        membership.status === 'active'
                          ? [
                              <Button
                                key='close'
                                size='small'
                                danger
                                disabled={
                                  !isAdmin &&
                                  (dayjs().isSame(
                                    membership.effectiveFrom,
                                    'day'
                                  ) ||
                                    dayjs().isBefore(
                                      membership.effectiveFrom,
                                      'day'
                                    ) ||
                                    dayjs().isAfter(
                                      dayjs(groupContext.group.validTo).add(
                                        1,
                                        'day'
                                      ),
                                      'day'
                                    ))
                                }
                                aria-label={
                                  !isAdmin &&
                                  (dayjs().isSame(
                                    membership.effectiveFrom,
                                    'day'
                                  ) ||
                                    dayjs().isBefore(
                                      membership.effectiveFrom,
                                      'day'
                                    ) ||
                                    dayjs().isAfter(
                                      dayjs(groupContext.group.validTo).add(
                                        1,
                                        'day'
                                      ),
                                      'day'
                                    ))
                                    ? `El cierre de ${membership.displayName || 'esta pertenencia'} requiere una fecha retroactiva de administración`
                                    : `Cerrar pertenencia de ${membership.displayName || 'alumno'}`
                                }
                                onClick={() => {
                                  const today = dayjs();
                                  const effectiveTo = today.isBefore(
                                    membership.effectiveFrom,
                                    'day'
                                  )
                                    ? dayjs(membership.effectiveFrom)
                                    : groupContext.group.validTo &&
                                        today.isAfter(
                                          dayjs(groupContext.group.validTo).add(
                                            1,
                                            'day'
                                          ),
                                          'day'
                                        )
                                      ? dayjs(groupContext.group.validTo).add(
                                          1,
                                          'day'
                                        )
                                      : today;
                                  membershipCloseForm.resetFields();
                                  membershipCloseForm.setFieldsValue({
                                    effectiveTo,
                                    reason: '',
                                  });
                                  setClosingMembership(membership);
                                }}
                              >
                                Cerrar pertenencia
                              </Button>,
                            ]
                          : undefined
                      }
                    >
                      <List.Item.Meta
                        title={
                          membership.displayName ||
                          (membership as any).student?.displayName ||
                          (membership as any).student?.user?.profile
                            ?.firstName ||
                          'Alumno no disponible'
                        }
                        description={
                          <Space wrap>
                            <Tag
                              color={
                                membership.status === 'active'
                                  ? 'green'
                                  : 'default'
                              }
                            >
                              {membership.status === 'active'
                                ? 'Activa'
                                : 'Finalizada'}
                            </Tag>
                            <Text type='secondary'>
                              {membership.effectiveFrom || 'Sin fecha inicial'}{' '}
                              – {membership.effectiveTo || 'actualidad'}
                            </Text>
                            {membership.isInferred && <Tag>Inferida</Tag>}
                          </Space>
                        }
                      />
                    </List.Item>
                  )}
                />
              </div>
            )}
            <div>
              <Text strong>Sesiones</Text>
              <List
                size='small'
                dataSource={groupContext.sessions || []}
                renderItem={(session: any) => (
                  <List.Item>
                    {DAY_OPTIONS.find(day => day.value === session.dayOfWeek)
                      ?.label || 'Día no disponible'}{' '}
                    ·{' '}
                    {scheduleDisplayTime(scheduleSessionStart(session)) ||
                      '--:--'}
                    –
                    {scheduleDisplayTime(scheduleSessionEnd(session)) ||
                      '--:--'}
                  </List.Item>
                )}
              />
            </div>
          </Space>
        )}
      </Drawer>

      <Drawer
        title={
          poolGroup
            ? `Bolsa general del centro · ${groupOptionLabel(poolGroup)}`
            : 'Bolsa general del centro'
        }
        open={Boolean(poolGroup)}
        onClose={() => {
          if (poolActionRef.current?.kind?.endsWith('confirm')) return;
          poolRequestRef.current += 1;
          invalidatePoolPreviews();
          setPoolGroup(undefined);
          setStudentPool([]);
          setPoolError(undefined);
          setPoolQuery('');
          setPoolFilters({});
          setPoolPage(1);
          setPoolTotal(0);
          setSelectedPoolStudentIds([]);
          setPoolLoading(false);
        }}
        closable={!poolConfirmationPending}
        keyboard={!poolConfirmationPending}
        maskClosable={!poolConfirmationPending}
        width='min(900px, 100vw)'
        zIndex={ACADEMIC_STUDENT_POOL_Z_INDEX}
        destroyOnClose
      >
        <Space
          direction='vertical'
          size='middle'
          style={{ width: '100%' }}
          aria-busy={poolLoading || poolActionPending}
        >
          <Alert
            type='info'
            showIcon
            message='Alumnado activo del centro con incorporación protegida'
            description='Puedes buscar entre todos los alumnos activos. Antes de incorporar a alguien se comprueban el grupo destino, el horario, la vigencia y sus grupos actuales. Si el cambio afecta a un grupo de otro profesor, se crea una solicitud y no se retira al alumno sin aprobación.'
          />
          <Descriptions column={{ xs: 1, sm: 3 }} bordered size='small'>
            <Descriptions.Item label='Curso académico'>
              {selectedYear?.name || 'No disponible'}
            </Descriptions.Item>
            <Descriptions.Item label='Vigencia del grupo'>
              {poolGroup
                ? formatAcademicValidity(poolGroup.validFrom, poolGroup.validTo)
                : 'No disponible'}
            </Descriptions.Item>
            <Descriptions.Item label='Fecha efectiva'>
              {effectiveFrom.format('DD/MM/YYYY')}
            </Descriptions.Item>
          </Descriptions>
          {poolError && (
            <Alert
              type='error'
              showIcon
              message='No se pudo cargar la bolsa general del centro'
              description={poolError}
              action={
                <Button
                  size='small'
                  disabled={poolLoading || poolActionPending}
                  onClick={() =>
                    poolGroup &&
                    loadPool(poolGroup, {
                      query: poolQuery,
                      page: poolPage,
                      pageSize: poolPageSize,
                      filters: poolFilters,
                      effectiveFrom: effectiveFrom.format('YYYY-MM-DD'),
                    })
                  }
                >
                  Reintentar
                </Button>
              }
            />
          )}
          <Space wrap>
            <Input.Search
              aria-label='Buscar alumno'
              placeholder='Buscar por nombre'
              enterButton='Buscar'
              value={poolQuery}
              disabled={poolActionPending}
              onChange={event => setPoolQuery(event.target.value)}
              onSearch={query => {
                setPoolQuery(query);
                if (poolGroup)
                  loadPool(poolGroup, {
                    query,
                    page: 1,
                    pageSize: poolPageSize,
                    filters: poolFilters,
                  });
              }}
              style={{ width: 330, maxWidth: '100%' }}
            />
            <DatePicker
              aria-label='Fecha efectiva'
              allowClear={false}
              format='DD/MM/YYYY'
              value={effectiveFrom}
              disabled={poolActionPending}
              onChange={value => {
                if (value) {
                  setEffectiveFrom(value);
                  if (poolGroup) {
                    loadPool(poolGroup, {
                      query: poolQuery,
                      page: 1,
                      pageSize: poolPageSize,
                      filters: poolFilters,
                      effectiveFrom: value.format('YYYY-MM-DD'),
                      resetSelection: true,
                    });
                  }
                }
              }}
              disabledDate={date =>
                !poolDateWindow ||
                date.isBefore(poolDateWindow.start, 'day') ||
                date.isAfter(poolDateWindow.end, 'day')
              }
            />
          </Space>
          <Space wrap>
            <Select
              allowClear
              aria-label='Filtrar alumnado por etapa'
              placeholder='Todas las etapas'
              value={poolFilters.educationalLevelId}
              disabled={poolActionPending}
              onChange={value =>
                applyStudentPoolFilters({ educationalLevelId: value })
              }
              options={studentPoolCatalog.levels}
              style={{ width: 190 }}
            />
            <Select
              allowClear
              aria-label='Filtrar alumnado por ciclo'
              placeholder='Todos los ciclos'
              value={poolFilters.cycleId}
              disabled={poolActionPending}
              onChange={value => applyStudentPoolFilters({ cycleId: value })}
              options={studentPoolCatalog.cycles
                .filter(
                  cycle =>
                    !poolFilters.educationalLevelId ||
                    cycle.educationalLevelId === poolFilters.educationalLevelId
                )
                .map(({ value, label }) => ({ value, label }))}
              style={{ width: 190 }}
            />
            <Select
              allowClear
              aria-label='Filtrar alumnado por curso'
              placeholder='Todos los cursos'
              value={poolFilters.courseId}
              disabled={poolActionPending}
              onChange={value => applyStudentPoolFilters({ courseId: value })}
              options={studentPoolCatalog.courses
                .filter(
                  course =>
                    !poolFilters.cycleId ||
                    course.cycleId === poolFilters.cycleId
                )
                .filter(
                  course =>
                    !poolFilters.educationalLevelId ||
                    studentPoolCatalog.cycles.some(
                      cycle =>
                        cycle.value === course.cycleId &&
                        cycle.educationalLevelId ===
                          poolFilters.educationalLevelId
                    )
                )
                .map(({ value, label }) => ({ value, label }))}
              style={{ width: 190 }}
            />
            <Select
              allowClear
              showSearch
              optionFilterProp='label'
              aria-label='Filtrar alumnado por grupo base'
              placeholder='Todos los grupos base'
              value={poolFilters.classGroupId}
              disabled={poolActionPending}
              onChange={value =>
                applyStudentPoolFilters({ classGroupId: value })
              }
              options={baseGroups
                .filter(
                  group =>
                    !poolFilters.courseId ||
                    group.courses?.some(
                      course => course.id === poolFilters.courseId
                    )
                )
                .map(group => ({
                  value: group.id,
                  label: baseGroupLabel(group),
                }))}
              style={{ width: 280, maxWidth: '100%' }}
            />
          </Space>
          <Space
            wrap
            style={{ width: '100%', justifyContent: 'space-between' }}
          >
            <Space wrap>
              <Text>
                {selectedPoolStudentIds.length
                  ? `${selectedPoolStudentIds.length} alumnos seleccionados`
                  : 'Sin selección múltiple'}
              </Text>
              {selectedPoolStudentIds.length > 0 && (
                <Button
                  size='small'
                  disabled={poolActionPending}
                  onClick={() => {
                    setSelectedPoolStudentIds([]);
                    invalidatePoolPreviews();
                  }}
                >
                  Limpiar selección
                </Button>
              )}
            </Space>
            <Button
              type='primary'
              disabled={selectedPoolStudentIds.length < 2 || poolActionPending}
              loading={poolAction?.kind === 'batch-preview'}
              onClick={previewBatchStudents}
            >
              Revisar selección conjunta
            </Button>
          </Space>
          {poolLoading ? (
            <Spin tip='Cargando bolsa general del centro…' />
          ) : poolError ? null : (
            <Table
              rowKey='id'
              dataSource={studentPool}
              pagination={{
                current: poolPage,
                pageSize: poolPageSize,
                total: poolTotal,
                showSizeChanger: true,
                pageSizeOptions: [10, 25, 50, 100],
                showTotal: total =>
                  `${total} alumnos activos en la bolsa general`,
                onChange: (page, pageSize) =>
                  !poolActionRef.current &&
                  poolGroup &&
                  loadPool(poolGroup, {
                    query: poolQuery,
                    page,
                    pageSize,
                    filters: poolFilters,
                  }),
              }}
              scroll={{ x: 620 }}
              rowSelection={{
                selectedRowKeys: selectedPoolStudentIds,
                preserveSelectedRowKeys: true,
                onChange: keys => {
                  if (poolActionRef.current) return;
                  setSelectedPoolStudentIds(keys);
                  batchMembershipPreviewRequestRef.current += 1;
                  setBatchMembershipPreview(undefined);
                  setBatchMembershipContext(undefined);
                },
                getCheckboxProps: row => ({
                  disabled: row.alreadyMember || poolActionPending,
                  'aria-label': row.alreadyMember
                    ? `${row.displayName} ya está incluido`
                    : `Seleccionar a ${row.displayName}`,
                }),
              }}
              locale={{
                emptyText: (
                  <Empty description='No hay alumnos activos que coincidan con la búsqueda' />
                ),
              }}
              columns={[
                { title: 'Alumno', dataIndex: 'displayName', key: 'name' },
                {
                  title: 'Disponibilidad',
                  key: 'available',
                  render: (_, row) =>
                    row.alreadyMember ? (
                      <Tag>Ya incluido</Tag>
                    ) : row.available ? (
                      <Tag color='green'>Disponible</Tag>
                    ) : (
                      <Tag color='orange'>Revisar conflicto</Tag>
                    ),
                },
                {
                  title: 'Conflictos',
                  key: 'conflicts',
                  render: (_, row) => row.conflicts?.length || 0,
                },
                {
                  title: 'Acción',
                  key: 'action',
                  render: (_, row) => (
                    <Button
                      size='small'
                      disabled={row.alreadyMember || poolActionPending}
                      loading={
                        poolAction?.kind === 'single-preview' &&
                        poolAction.studentId === row.id
                      }
                      onClick={() => previewStudent(row)}
                    >
                      Revisar alta
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </Space>
      </Drawer>

      <Modal
        title='Comprobar incorporación o transferencia'
        open={Boolean(membershipPreview)}
        onCancel={() => {
          if (poolActionRef.current?.kind === 'single-confirm') return;
          membershipPreviewRequestRef.current += 1;
          membershipIdempotencyKeyRef.current = undefined;
          setMembershipPreview(undefined);
          setMembershipPreviewEffectiveFrom(undefined);
        }}
        closable={poolAction?.kind !== 'single-confirm'}
        keyboard={poolAction?.kind !== 'single-confirm'}
        maskClosable={poolAction?.kind !== 'single-confirm'}
        width={680}
        zIndex={ACADEMIC_STUDENT_POOL_PREVIEW_Z_INDEX}
        footer={[
          <Button
            key='cancel'
            disabled={poolAction?.kind === 'single-confirm'}
            onClick={() => {
              membershipIdempotencyKeyRef.current = undefined;
              setMembershipPreview(undefined);
              setMembershipPreviewEffectiveFrom(undefined);
            }}
          >
            Cancelar y dejarlo como está
          </Button>,
          <Button
            key='transfer'
            type='primary'
            disabled={
              membershipReason.trim().length < 10 ||
              !membershipPreviewEffectiveFrom ||
              poolActionPending
            }
            loading={poolAction?.kind === 'single-confirm'}
            onClick={() => confirmMembership('transfer')}
          >
            {membershipPreview?.requiresApproval
              ? 'Solicitar transferencia'
              : 'Confirmar incorporación'}
          </Button>,
        ]}
      >
        {membershipPreview && (
          <Space direction='vertical' size='middle' style={{ width: '100%' }}>
            <Alert
              type={
                membershipPreview.conflicts.some(conflict => conflict.blocking)
                  ? 'warning'
                  : 'success'
              }
              showIcon
              message={`${membershipPreview.student.displayName} → ${
                poolGroup
                  ? groupOptionLabel(poolGroup)
                  : 'Grupo docente no disponible'
              }`}
              description={
                membershipPreview.requiresApproval
                  ? 'Hay uno o varios grupos de origen a cargo de otro profesor. Se solicitará la decisión de cada responsable y no se cambiará nada hasta que todos aprueben; Administración podrá resolverlo directamente.'
                  : `Destino: ${poolGroup?.subjectName || 'asignatura no disponible'} · ${
                      poolGroup?.courseName ? `${poolGroup.courseName} · ` : ''
                    }${
                      (poolGroup?.teachers || [])
                        .map(teacher => teacher.displayName)
                        .filter(Boolean)
                        .join(', ') || 'profesorado no disponible'
                    }.`
              }
            />
            <Descriptions column={2} bordered size='small'>
              <Descriptions.Item label='Grupos afectados'>
                {membershipPreview.affected.groups}
              </Descriptions.Item>
              <Descriptions.Item label='Profesores'>
                {membershipPreview.affected.teachers}
              </Descriptions.Item>
              <Descriptions.Item label='Familias'>
                {membershipPreview.affected.families}
              </Descriptions.Item>
              <Descriptions.Item label='Fecha efectiva'>
                {membershipPreviewEffectiveFrom
                  ? dayjs(membershipPreviewEffectiveFrom).format('DD/MM/YYYY')
                  : 'No disponible'}
              </Descriptions.Item>
            </Descriptions>
            <List
              size='small'
              header={<Text strong>Grupos de origen que se cerrarán</Text>}
              dataSource={membershipPreview.sourceGroups}
              locale={{ emptyText: 'Nueva incorporación, sin grupo de origen' }}
              renderItem={source => (
                <List.Item>
                  <Space direction='vertical' size={2}>
                    <Space wrap>
                      <Text>{transferSourceLabel(source)}</Text>
                      <Tag>{transferCauseLabel(source.cause)}</Tag>
                    </Space>
                    <Text type='secondary'>
                      {source.teacherName ||
                        'Profesorado responsable no disponible'}
                    </Text>
                  </Space>
                </List.Item>
              )}
            />
            <List
              size='small'
              header={<Text strong>Solapamientos de horario</Text>}
              dataSource={membershipPreview.conflicts}
              locale={{ emptyText: 'Sin conflictos horarios' }}
              renderItem={conflict => (
                <List.Item>
                  <WarningOutlined />{' '}
                  {transferSourceLabel({
                    subjectName: conflict.sourceGroup?.subjectName,
                    name: conflict.sourceGroup?.name,
                    courseName: conflict.sourceGroup?.courseName,
                  })}
                  {' · '}
                  {conflict.sourceGroup?.teacherName ||
                    'profesorado no disponible'}
                  {' · '}
                  {conflict.overlapDate
                    ? dayjs(conflict.overlapDate).format('DD/MM/YYYY')
                    : DAY_OPTIONS.find(day => day.value === conflict.dayOfWeek)
                        ?.label || 'fecha no disponible'}{' '}
                  · destino {conflict.startTime || '--:--'}–
                  {conflict.endTime || '--:--'}
                  {conflict.conflictingStartTime && conflict.conflictingEndTime
                    ? ` · origen ${conflict.conflictingStartTime}–${conflict.conflictingEndTime}`
                    : ''}
                </List.Item>
              )}
            />
            <Input.TextArea
              aria-label='Motivo de la incorporación'
              value={membershipReason}
              disabled={poolAction?.kind === 'single-confirm'}
              maxLength={1000}
              showCount
              placeholder='Explica el motivo administrativo (mínimo 10 caracteres)'
              onChange={event => setMembershipReason(event.target.value)}
            />
            <Text type='secondary'>
              La pertenencia anterior se cerrará con fecha efectiva;
              asistencias, calificaciones y anotaciones conservarán su grupo y
              profesor originales.
            </Text>
          </Space>
        )}
      </Modal>

      <Modal
        title='Impacto conjunto de la selección'
        open={Boolean(batchMembershipPreview)}
        onCancel={() => {
          if (poolActionRef.current?.kind === 'batch-confirm') return;
          batchMembershipPreviewRequestRef.current += 1;
          setBatchMembershipPreview(undefined);
          setBatchMembershipContext(undefined);
        }}
        closable={poolAction?.kind !== 'batch-confirm'}
        keyboard={poolAction?.kind !== 'batch-confirm'}
        maskClosable={poolAction?.kind !== 'batch-confirm'}
        width='min(760px, calc(100vw - 32px))'
        zIndex={ACADEMIC_STUDENT_POOL_PREVIEW_Z_INDEX}
        footer={[
          <Button
            key='cancel'
            disabled={poolAction?.kind === 'batch-confirm'}
            onClick={() => {
              setBatchMembershipPreview(undefined);
              setBatchMembershipContext(undefined);
            }}
          >
            Volver a la bolsa
          </Button>,
          <Button
            key='confirm'
            type='primary'
            loading={poolAction?.kind === 'batch-confirm'}
            disabled={
              !batchMembershipPreview?.canConfirm ||
              Boolean(batchMembershipPreview?.requiresApproval) ||
              batchMembershipReason.trim().length < 10 ||
              !batchMembershipContext ||
              poolActionPending
            }
            onClick={confirmBatchStudents}
          >
            Confirmar lote atómico
          </Button>,
        ]}
      >
        {batchMembershipPreview &&
          (() => {
            const approvalItems = batchMembershipPreview.items.filter(
              item => item.requiresApproval
            );
            const nonActionableItems = batchMembershipPreview.items.filter(
              item => item.actionable === false || item.alreadyMember
            );
            const itemName = (
              item: (typeof batchMembershipPreview.items)[number]
            ) =>
              studentDisplayNameOrUnavailable(
                item.student?.displayName,
                item.displayName,
                studentPool.find(
                  student => student.id === (item.studentId || item.student?.id)
                )?.displayName
              );
            return (
              <Space
                direction='vertical'
                size='middle'
                style={{ width: '100%' }}
              >
                <Alert
                  type={
                    batchMembershipPreview.canConfirm &&
                    !batchMembershipPreview.requiresApproval
                      ? 'success'
                      : 'warning'
                  }
                  showIcon
                  message={
                    batchMembershipPreview.canConfirm &&
                    !batchMembershipPreview.requiresApproval
                      ? 'El lote completo se puede confirmar'
                      : 'El lote completo está bloqueado'
                  }
                  description={
                    batchMembershipPreview.canConfirm &&
                    !batchMembershipPreview.requiresApproval
                      ? 'El servidor aplicará todas las pertenencias en una sola transacción. Si los datos cambian, no aplicará ninguna.'
                      : 'No se realizará ninguna mutación parcial ni se crearán solicitudes parciales. Corrige la selección antes de continuar.'
                  }
                />
                <Descriptions column={{ xs: 1, sm: 3 }} bordered size='small'>
                  <Descriptions.Item label='Seleccionados'>
                    {batchMembershipPreview.summary?.selected ??
                      batchMembershipPreview.summary?.requested ??
                      batchMembershipPreview.items.length}
                  </Descriptions.Item>
                  <Descriptions.Item label='Accionables'>
                    {batchMembershipPreview.summary?.actionable ??
                      batchMembershipPreview.items.filter(
                        item => item.actionable !== false && !item.alreadyMember
                      ).length}
                  </Descriptions.Item>
                  <Descriptions.Item label='Requieren aprobación'>
                    {batchMembershipPreview.summary?.requiresApproval ??
                      batchMembershipPreview.summary?.requiringApproval ??
                      approvalItems.length}
                  </Descriptions.Item>
                  <Descriptions.Item label='Curso académico'>
                    {selectedYear?.name || 'No disponible'}
                  </Descriptions.Item>
                  <Descriptions.Item label='Vigencia del grupo'>
                    {poolGroup
                      ? formatAcademicValidity(
                          poolGroup.validFrom,
                          poolGroup.validTo
                        )
                      : 'No disponible'}
                  </Descriptions.Item>
                  <Descriptions.Item label='Fecha efectiva'>
                    {batchMembershipContext?.effectiveFrom
                      ? dayjs(batchMembershipContext.effectiveFrom).format(
                          'DD/MM/YYYY'
                        )
                      : 'No disponible'}
                  </Descriptions.Item>
                </Descriptions>
                {approvalItems.length > 0 && (
                  <Alert
                    type='warning'
                    showIcon
                    message='Alumnado que requiere aprobación'
                    description={approvalItems.map(itemName).join(', ')}
                  />
                )}
                {nonActionableItems.length > 0 && (
                  <Alert
                    type='error'
                    showIcon
                    message='Alumnado no accionable'
                    description={nonActionableItems.map(itemName).join(', ')}
                  />
                )}
                <List
                  size='small'
                  bordered
                  dataSource={batchMembershipPreview.items}
                  renderItem={item => (
                    <List.Item>
                      <Space direction='vertical' size={4}>
                        <Space wrap>
                          <Text>{itemName(item)}</Text>
                          <Tag
                            color={
                              item.requiresApproval
                                ? 'gold'
                                : item.actionable === false ||
                                    item.alreadyMember
                                  ? 'red'
                                  : 'green'
                            }
                          >
                            {item.requiresApproval
                              ? 'Requiere aprobación'
                              : item.actionable === false || item.alreadyMember
                                ? 'No accionable'
                                : 'Accionable'}
                          </Tag>
                          <Text type='secondary'>
                            {item.conflicts?.length || 0} conflicto(s)
                          </Text>
                        </Space>
                        {item.reason && (
                          <Text type='secondary'>{item.reason}</Text>
                        )}
                        {Boolean(item.conflicts?.length) && (
                          <details>
                            <summary>Ver detalle de conflictos</summary>
                            <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                              {(item.conflicts || []).map((conflict, index) => (
                                <li key={`${item.studentId}-${index}`}>
                                  <Text type='secondary'>
                                    {transferSourceLabel({
                                      subjectName:
                                        conflict.sourceGroup?.subjectName,
                                      name: conflict.sourceGroup?.name,
                                      courseName:
                                        conflict.sourceGroup?.courseName,
                                    })}
                                    {' · '}
                                    {conflict.overlapDate
                                      ? dayjs(conflict.overlapDate).format(
                                          'DD/MM/YYYY'
                                        )
                                      : DAY_OPTIONS.find(
                                          day =>
                                            day.value === conflict.dayOfWeek
                                        )?.label || 'fecha no disponible'}
                                    {' · destino '}
                                    {conflict.startTime || '--:--'}–
                                    {conflict.endTime || '--:--'}
                                    {conflict.conflictingStartTime &&
                                    conflict.conflictingEndTime
                                      ? ` · origen ${conflict.conflictingStartTime}–${conflict.conflictingEndTime}`
                                      : ''}
                                  </Text>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </Space>
                    </List.Item>
                  )}
                />
                <Input.TextArea
                  autoFocus
                  aria-label='Motivo de la incorporación conjunta'
                  value={batchMembershipReason}
                  disabled={poolAction?.kind === 'batch-confirm'}
                  maxLength={1000}
                  showCount
                  placeholder='Explica el motivo administrativo (mínimo 10 caracteres)'
                  onChange={event =>
                    setBatchMembershipReason(event.target.value)
                  }
                />
              </Space>
            );
          })()}
      </Modal>

      <Modal
        title={
          lifecycleTarget?.action === 'delete'
            ? 'Eliminar asignación'
            : 'Cambiar estado'
        }
        open={Boolean(lifecycleTarget)}
        onCancel={() => setLifecycleTarget(undefined)}
        onOk={() => lifecycleForm.submit()}
        okText={
          lifecycleTarget?.action === 'activate'
            ? 'Activar'
            : lifecycleTarget?.action === 'suspend'
              ? 'Suspender'
              : lifecycleTarget?.action === 'finalize'
                ? 'Finalizar'
                : lifecycleTarget?.action === 'delete'
                  ? 'Eliminar'
                  : 'Archivar'
        }
        okButtonProps={{ danger: Boolean(highImpactWord(lifecycleTarget)) }}
        confirmLoading={submitting}
        width='min(620px, calc(100vw - 32px))'
      >
        {lifecycleTarget &&
          (() => {
            const group =
              lifecycleTarget.kind === 'group'
                ? groups.find(item => item.id === lifecycleTarget.id)
                : undefined;
            const assignmentGroups =
              lifecycleTarget.kind === 'assignment'
                ? groups.filter(
                    item => item.teachingAssignmentId === lifecycleTarget.id
                  )
                : [];
            return (
              <Form
                form={lifecycleForm}
                layout='vertical'
                onFinish={confirmLifecycle}
              >
                <Alert
                  type={highImpactWord(lifecycleTarget) ? 'warning' : 'info'}
                  showIcon
                  message={`${lifecycleTarget.name}: ${lifecycleTarget.action === 'activate' ? 'activar' : lifecycleTarget.action === 'suspend' ? 'suspender' : lifecycleTarget.action === 'finalize' ? 'finalizar' : lifecycleTarget.action === 'delete' ? 'eliminar' : 'archivar'}`}
                  description={
                    lifecycleTarget.action === 'delete'
                      ? 'La asignación se eliminará definitivamente solo si no tiene ningún grupo vinculado. El motivo y la operación quedarán registrados en auditoría.'
                      : highImpactWord(lifecycleTarget)
                        ? 'No se borrará físicamente ningún dato. El estado y el motivo quedarán en auditoría y el historial seguirá disponible.'
                        : 'El cambio usa control de versión y quedará registrado en auditoría.'
                  }
                  style={{ marginBottom: 16 }}
                />
                <Descriptions
                  column={{ xs: 1, sm: 3 }}
                  bordered
                  size='small'
                  style={{ marginBottom: 16 }}
                >
                  <Descriptions.Item label='Versión'>
                    {lifecycleTarget.version}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={group ? 'Alumnos' : 'Grupos vinculados'}
                  >
                    {group?.studentCount ?? assignmentGroups.length}
                  </Descriptions.Item>
                  <Descriptions.Item label='Sesiones vinculadas'>
                    {group?.sessionCount ??
                      assignmentGroups.reduce(
                        (total, item) => total + (item.sessionCount || 0),
                        0
                      )}
                  </Descriptions.Item>
                </Descriptions>
                <Form.Item
                  name='reason'
                  label='Motivo administrativo'
                  rules={[{ required: true, min: 10, max: 1000 }]}
                >
                  <Input.TextArea
                    autoFocus={!highImpactWord(lifecycleTarget)}
                    maxLength={1000}
                    showCount
                  />
                </Form.Item>
                {highImpactWord(lifecycleTarget) && (
                  <Form.Item
                    name='confirmation'
                    label={`Escribe ${highImpactWord(lifecycleTarget)} para confirmar`}
                    dependencies={[]}
                    rules={[
                      {
                        required: true,
                        message: `Escribe ${highImpactWord(lifecycleTarget)} para continuar`,
                      },
                      {
                        validator: (_, value) =>
                          value === highImpactWord(lifecycleTarget)
                            ? Promise.resolve()
                            : Promise.reject(
                                new Error(
                                  `Debe coincidir exactamente con ${highImpactWord(lifecycleTarget)}`
                                )
                              ),
                      },
                    ]}
                  >
                    <Input autoFocus autoComplete='off' />
                  </Form.Item>
                )}
              </Form>
            );
          })()}
      </Modal>

      <Modal
        title='Archivar sesión con fecha efectiva'
        open={Boolean(archiveSessionTarget)}
        onCancel={() => {
          setArchiveSessionTarget(undefined);
          setArchiveSessionImpact(undefined);
        }}
        width='min(680px, calc(100vw - 32px))'
        footer={[
          <Button
            key='cancel'
            disabled={submitting}
            onClick={() => {
              setArchiveSessionTarget(undefined);
              setArchiveSessionImpact(undefined);
            }}
          >
            Cancelar
          </Button>,
          archiveSessionImpact ? (
            <Button
              key='archive'
              danger
              type='primary'
              loading={submitting}
              onClick={confirmArchiveSession}
            >
              Archivar sesión
            </Button>
          ) : (
            <Button
              key='preview'
              type='primary'
              loading={submitting}
              onClick={previewArchiveSession}
            >
              Calcular impacto
            </Button>
          ),
        ]}
      >
        <Form
          form={archiveSessionForm}
          layout='vertical'
          onValuesChange={changed => {
            if (changed.effectiveDate) setArchiveSessionImpact(undefined);
          }}
        >
          <Alert
            type='warning'
            showIcon
            message='Archivo histórico, no borrado físico'
            description='Se conservarán la sesión, asistencias y referencias previas. Solo dejará de estar activa desde la fecha indicada.'
            style={{ marginBottom: 16 }}
          />
          <Form.Item
            name='effectiveDate'
            label='Fecha efectiva'
            rules={[{ required: true }]}
          >
            <DatePicker
              autoFocus
              disabledDate={date =>
                Boolean(
                  archiveSessionTarget &&
                  (date.isBefore(archiveSessionTarget.startDate, 'day') ||
                    date.isAfter(archiveSessionTarget.endDate, 'day') ||
                    date.isAfter(dayjs(), 'day') ||
                    (!isAdmin && !date.isSame(dayjs(), 'day')))
                )
              }
              style={{ width: '100%' }}
            />
          </Form.Item>
          {archiveSessionImpact && (
            <>
              <Descriptions
                column={{ xs: 1, sm: 2 }}
                bordered
                size='small'
                style={{ marginBottom: 16 }}
              >
                <Descriptions.Item label='Grupos afectados'>
                  {archiveSessionImpact.affected?.groups ?? 'No indicado'}
                </Descriptions.Item>
                <Descriptions.Item label='Alumnos afectados'>
                  {archiveSessionImpact.affected?.students ?? 'No indicado'}
                </Descriptions.Item>
                <Descriptions.Item label='Docentes afectados'>
                  {archiveSessionImpact.affected?.teachers ?? 'No indicado'}
                </Descriptions.Item>
                <Descriptions.Item label='Aulas afectadas'>
                  {archiveSessionImpact.affected?.classrooms ?? 'No indicado'}
                </Descriptions.Item>
                <Descriptions.Item label='Familias notificables'>
                  {archiveSessionImpact.affected?.families ?? 'No indicado'}
                </Descriptions.Item>
                <Descriptions.Item label='Usuarios notificables'>
                  {archiveSessionImpact.affected?.recipientUsers ??
                    'No indicado'}
                </Descriptions.Item>
              </Descriptions>
              {archiveSessionImpact.warnings?.map(warning => (
                <Alert
                  key={warning}
                  type='warning'
                  showIcon
                  message={warning}
                  style={{ marginBottom: 8 }}
                />
              ))}
              <Form.Item
                name='reason'
                label='Motivo administrativo'
                rules={[{ required: true, min: 10, max: 1000 }]}
              >
                <Input.TextArea maxLength={1000} showCount />
              </Form.Item>
              <Form.Item
                name='confirmation'
                label='Escribe ARCHIVAR para confirmar'
                rules={[
                  { required: true },
                  {
                    validator: (_, value) =>
                      value === 'ARCHIVAR'
                        ? Promise.resolve()
                        : Promise.reject(
                            new Error('Debe coincidir exactamente con ARCHIVAR')
                          ),
                  },
                ]}
              >
                <Input autoFocus autoComplete='off' />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      <Modal
        title='Cerrar pertenencia'
        open={Boolean(closingMembership)}
        onCancel={() => setClosingMembership(undefined)}
        onOk={() => membershipCloseForm.submit()}
        okText='Cerrar con fecha efectiva'
        okButtonProps={{ danger: true }}
        confirmLoading={submitting}
        width='min(560px, calc(100vw - 32px))'
      >
        <Alert
          type='info'
          showIcon
          message='Se conserva el historial'
          description='No se eliminarán asistencias, calificaciones ni anotaciones anteriores.'
          style={{ marginBottom: 16 }}
        />
        <Form
          form={membershipCloseForm}
          layout='vertical'
          onFinish={closeMembership}
        >
          <Form.Item
            name='effectiveTo'
            label='Fecha efectiva de cierre'
            rules={[{ required: true }]}
          >
            <DatePicker
              autoFocus
              disabledDate={date =>
                Boolean(
                  closingMembership &&
                  (date.isSame(closingMembership.effectiveFrom, 'day') ||
                    date.isBefore(closingMembership.effectiveFrom, 'day') ||
                    date.isAfter(dayjs(), 'day') ||
                    (!isAdmin && !date.isSame(dayjs(), 'day')) ||
                    (groupContext?.group.validTo &&
                      date.isAfter(
                        dayjs(groupContext.group.validTo).add(1, 'day'),
                        'day'
                      )))
                )
              }
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo'
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          teacherEditor?.mode === 'add'
            ? 'Añadir colaboración docente'
            : teacherEditor?.mode === 'edit'
              ? 'Editar colaboración docente'
              : 'Finalizar colaboración docente'
        }
        open={Boolean(teacherEditor)}
        onCancel={() => setTeacherEditor(undefined)}
        onOk={() => teacherForm.submit()}
        okText={
          teacherEditor?.mode === 'end'
            ? 'Finalizar colaboración'
            : 'Guardar colaboración'
        }
        okButtonProps={{ danger: teacherEditor?.mode === 'end' }}
        confirmLoading={submitting}
        width='min(600px, calc(100vw - 32px))'
      >
        {teacherEditor?.mode === 'end' && (
          <Alert
            type='info'
            showIcon
            message='La colaboración se cerrará, no se eliminará'
            description='Las sesiones y registros anteriores mantendrán su atribución docente.'
            style={{ marginBottom: 16 }}
          />
        )}
        <Form form={teacherForm} layout='vertical' onFinish={saveTeacher}>
          {teacherEditor?.mode === 'add' && (
            <Form.Item
              name='teacherId'
              label='Profesor/a'
              rules={[{ required: true }]}
            >
              <Select
                autoFocus
                showSearch
                optionFilterProp='label'
                options={teachers.map(item => ({
                  value: item.id,
                  label: item.name,
                }))}
              />
            </Form.Item>
          )}
          {teacherEditor?.mode !== 'end' && (
            <Form.Item name='role' label='Rol' rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'co_teacher', label: 'Codocente' },
                  { value: 'substitute', label: 'Sustituto/a' },
                  { value: 'support', label: 'Apoyo' },
                ]}
              />
            </Form.Item>
          )}
          {teacherEditor?.mode !== 'end' && (
            <Form.Item
              name='effectiveFrom'
              label='Fecha inicial'
              rules={[{ required: true }]}
            >
              <DatePicker
                disabledDate={date =>
                  outsideSelectedYear(date) ||
                  Boolean(
                    groupContext &&
                    (date.isBefore(groupContext.group.validFrom, 'day') ||
                      date.isAfter(groupContext.group.validTo, 'day'))
                  )
                }
                style={{ width: '100%' }}
              />
            </Form.Item>
          )}
          <Form.Item
            name='effectiveTo'
            label={
              teacherEditor?.mode === 'end'
                ? 'Fecha efectiva de finalización'
                : 'Fecha final opcional'
            }
            rules={
              teacherEditor?.mode === 'end' ? [{ required: true }] : undefined
            }
          >
            <DatePicker
              autoFocus={teacherEditor?.mode === 'end'}
              disabledDate={date =>
                outsideSelectedYear(date) ||
                Boolean(
                  groupContext &&
                  date.isAfter(
                    dayjs(groupContext.group.validTo).add(1, 'day'),
                    'day'
                  )
                ) ||
                Boolean(
                  (teacherEditor?.mode === 'end'
                    ? teacherEditor.link?.effectiveFrom
                    : selectedTeacherEffectiveFrom) &&
                  (teacherEditor?.mode === 'end'
                    ? date.isBefore(teacherEditor.link!.effectiveFrom, 'day')
                    : !date.isAfter(selectedTeacherEffectiveFrom, 'day'))
                ) ||
                Boolean(
                  teacherEditor?.mode === 'end' && date.isAfter(dayjs(), 'day')
                )
              }
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo administrativo'
            rules={[{ required: true, min: 10, max: 1000 }]}
          >
            <Input.TextArea maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          editingCalendarItem
            ? 'Editar fecha del calendario lectivo'
            : 'Nueva fecha del calendario lectivo'
        }
        open={calendarOpen}
        onCancel={() => {
          setCalendarOpen(false);
          setEditingCalendarItem(undefined);
          calendarForm.resetFields();
        }}
        onOk={() => calendarForm.submit()}
        okText={editingCalendarItem ? 'Guardar cambios' : 'Crear fecha lectiva'}
        confirmLoading={submitting}
        width='min(660px, calc(100vw - 32px))'
      >
        <Form form={calendarForm} layout='vertical' onFinish={saveCalendarItem}>
          <Alert
            type='info'
            showIcon
            message='Fecha oficial del curso seleccionado'
            description='La fecha se usará en la planificación académica. No crea un evento personal ni una cita independiente.'
            style={{ marginBottom: 16 }}
          />
          <Form.Item
            name='date'
            label='Fecha'
            rules={[{ required: true, message: 'Selecciona una fecha' }]}
          >
            <DatePicker
              autoFocus
              disabledDate={outsideSelectedYear}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='type'
            label='Tipo'
            rules={[{ required: true, message: 'Selecciona un tipo' }]}
          >
            <Select options={CALENDAR_TYPE_OPTIONS} />
          </Form.Item>
          <Form.Item
            name='name'
            label='Nombre'
            rules={[
              { required: true, message: 'Indica un nombre' },
              {
                max: 180,
                message: 'El nombre no puede superar 180 caracteres',
              },
              {
                validator: (_, value) =>
                  value?.trim().length >= 2
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error('El nombre debe tener al menos 2 caracteres')
                      ),
              },
            ]}
          >
            <Input maxLength={180} showCount />
          </Form.Item>
          <Form.Item
            name='description'
            label='Descripción opcional'
            rules={[{ max: 2000 }]}
          >
            <Input.TextArea
              maxLength={2000}
              showCount
              autoSize={{ minRows: 2, maxRows: 6 }}
            />
          </Form.Item>
          <Form.Item
            name='affectsClasses'
            label='Impacto en la actividad lectiva'
            valuePropName='checked'
            extra='Actívalo cuando esta fecha deba excluir o alterar las clases planificadas.'
          >
            <Switch
              aria-label='La fecha afecta a las clases'
              checkedChildren='Sí'
              unCheckedChildren='No'
            />
          </Form.Item>
          <Form.Item
            name='reason'
            label='Motivo administrativo'
            rules={[
              { required: true, message: 'Indica el motivo del cambio' },
              { max: 1000 },
              {
                validator: (_, value) =>
                  value?.trim().length >= 10
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error('El motivo debe tener al menos 10 caracteres')
                      ),
              },
            ]}
          >
            <Input.TextArea
              maxLength={1000}
              showCount
              autoSize={{ minRows: 2, maxRows: 5 }}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title='Archivar fecha del calendario lectivo'
        open={Boolean(archiveCalendarTarget)}
        onCancel={() => {
          setArchiveCalendarTarget(undefined);
          archiveCalendarForm.resetFields();
        }}
        onOk={() => archiveCalendarForm.submit()}
        okText='Archivar fecha lectiva'
        okButtonProps={{ danger: true }}
        confirmLoading={submitting}
        width='min(620px, calc(100vw - 32px))'
      >
        {archiveCalendarTarget && (
          <Form
            form={archiveCalendarForm}
            layout='vertical'
            onFinish={confirmArchiveCalendar}
          >
            <Alert
              type='warning'
              showIcon
              message='Archivo histórico, no borrado físico'
              description='La fecha dejará de estar activa, pero conservará su versión, motivo y trazabilidad para auditoría.'
              style={{ marginBottom: 16 }}
            />
            <Descriptions
              column={{ xs: 1, sm: 2 }}
              bordered
              size='small'
              style={{ marginBottom: 16 }}
            >
              <Descriptions.Item label='Nombre'>
                {archiveCalendarTarget.name}
              </Descriptions.Item>
              <Descriptions.Item label='Fecha'>
                {dayjs(archiveCalendarTarget.date).format('DD/MM/YYYY')}
              </Descriptions.Item>
              <Descriptions.Item label='Tipo'>
                {calendarTypeLabel(archiveCalendarTarget.type)}
              </Descriptions.Item>
              <Descriptions.Item label='Afecta a clases'>
                {archiveCalendarTarget.affectsClasses ? 'Sí' : 'No'}
              </Descriptions.Item>
              <Descriptions.Item label='Versión'>
                {archiveCalendarTarget.version}
              </Descriptions.Item>
            </Descriptions>
            <Form.Item
              name='reason'
              label='Motivo administrativo'
              rules={[
                { required: true, message: 'Indica el motivo del archivo' },
                { max: 1000 },
                {
                  validator: (_, value) =>
                    value?.trim().length >= 10
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error(
                            'El motivo debe tener al menos 10 caracteres'
                          )
                        ),
                },
              ]}
            >
              <Input.TextArea
                maxLength={1000}
                showCount
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </Form.Item>
            <Form.Item
              name='confirmation'
              label='Escribe ARCHIVAR para confirmar'
              rules={[
                { required: true, message: 'Escribe ARCHIVAR para continuar' },
                {
                  validator: (_, value) =>
                    value === 'ARCHIVAR'
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error('Debe coincidir exactamente con ARCHIVAR')
                        ),
                },
              ]}
            >
              <Input autoFocus autoComplete='off' />
            </Form.Item>
          </Form>
        )}
      </Modal>

      <Modal
        title={mutationNotice?.message}
        open={Boolean(mutationNotice)}
        onCancel={() => setMutationNotice(undefined)}
        width='min(560px, calc(100vw - 32px))'
        footer={[
          <Button key='close' onClick={() => setMutationNotice(undefined)}>
            Cerrar
          </Button>,
          <Button
            key='action'
            ref={mutationActionRef}
            autoFocus
            type='primary'
            onClick={mutationNotice?.action}
          >
            {mutationNotice?.actionLabel}
          </Button>,
        ]}
      >
        <Alert
          type='warning'
          showIcon
          message='No se aplicaron cambios'
          description={mutationNotice?.description}
        />
      </Modal>
    </Page>
  );
};

export default AcademicOrganizationPage;
