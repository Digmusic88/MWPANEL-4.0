import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Select,
  Button,
  Table,
  InputNumber,
  Tag,
  Space,
  Typography,
  Modal,
  message,
  Tooltip,
  Switch,
  Empty,
  Spin,
  Popconfirm,
  Tabs,
  Popover,
  Alert,
} from 'antd';
import {
  PlusOutlined,
  BookOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  TeamOutlined,
  ReloadOutlined,
  FormOutlined,
  FileTextOutlined,
  ExperimentOutlined,
  BarsOutlined,
  SyncOutlined,
  ControlOutlined,
  DeleteOutlined,
  TableOutlined,
  ProfileOutlined,
} from '@ant-design/icons';
import apiClient from '../../services/apiClient';
import { unifiedGradingService } from '../../services/unifiedGradingService';
import { useResponsive } from '../../hooks/useResponsive';
import { GradingPageHelp } from '../../components/grading/GradingPageHelp';
import SectionInfoBanner from '../../components/common/SectionInfoBanner';
import GradebookWeightsModal from '../../components/teacher/GradebookWeightsModal';
import CreateWorkModal from '../../components/teacher/CreateWorkModal';
import WorkSaberDrawer from '../../components/teacher/WorkSaberDrawer';
import RubricGradingDrawer from '../../components/teacher/RubricGradingDrawer';
import TrabajosTab from '../../components/teacher/TrabajosTab';
import ColumnConditionalSettingsModal from '../../components/teacher/ColumnConditionalSettingsModal';
import GradebookTabBar from '../../components/teacher/GradebookTabBar';
import GradebookCategoryGroup from '../../components/teacher/GradebookCategoryGroup';
import {
  gradebookSettingsService,
  GradebookColumnSettings,
} from '../../services/gradebookSettingsService';
import {
  gradebookStructureService,
  TabNode,
} from '../../services/gradebookStructureService';
import {
  SettingOutlined,
  FireOutlined,
  MinusCircleOutlined,
} from '@ant-design/icons';
import SubjectAttendanceReadOnlyTab from '../../components/teacher/SubjectAttendanceReadOnlyTab';
import SubjectTasksTab from '../../components/teacher/SubjectTasksTab';
import RecoveryFollowUpsTab from '../../components/teacher/RecoveryFollowUpsTab';
import { Page, PageHeader } from '@/components/ui';

// Herramientas absorbidas en el Cuaderno como pestañas (se reutilizan tal cual)
const RubricsPageWithFolders = React.lazy(
  () => import('./RubricsPageWithFolders')
);
const TestYourselfPage = React.lazy(() => import('./TestYourselfPage'));
const StudentSaberesTab = React.lazy(
  () => import('../../components/teacher/StudentSaberesTab')
);

const TabFallback = () => (
  <div style={{ textAlign: 'center', padding: 48 }}>
    <Spin size='large' />
  </div>
);

const { Text } = Typography;
const { Option } = Select;

/**
 * Cuaderno del Profesor — TODO en una sola página:
 *  - elegir o crear una asignatura (cuelga del año académico activo)
 *  - ver TODAS las calificaciones que ya existen: actividades numéricas (editables aquí),
 *    tareas/deberes y Test Yourself (se ven aquí, se crean en su herramienta)
 *  - añadir columnas evaluables y poner notas
 *  - publicar/ocultar cada nota a las familias
 * Todas las notas se expresan en porcentaje (0-100%).
 */

interface StudentRow {
  id: string;
  enrollmentNumber: string;
  name: string;
}

interface Assignment {
  id: string;
  subject: { id: string; name: string; code: string };
  classGroup: { id: string; name: string };
  academicYear: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
  };
}

export const resolveTeacherGradebookAssignmentId = (
  assignments: Array<{ id: string }>,
  requestedId?: string
): string | undefined =>
  assignments.find(assignment => assignment.id === requestedId)?.id ||
  assignments[0]?.id;

interface GradeColumn {
  id: string;
  source: 'activity' | 'task' | 'test';
  name: string;
  maxScore: number;
  weight?: number | null;
  categoryId?: string | null;
  rubricId?: string | null;
  editable: boolean;
  visibleToFamilies: boolean;
  grades: Record<string, number | null>;
  individualWeights?: Record<string, number | null>;
}

interface CentralizedRow {
  studentId: string;
  finalGrade: number | null;
  lomloeGrade?: number | null;
  isPassing: boolean;
  hasData: boolean;
}

interface EvaluationPeriodSummary {
  id: string;
  name: string;
  workflowState?: 'draft' | 'review' | 'published' | 'closed';
  academicYear?: { id: string };
}

const sourceMeta: Record<
  string,
  { label: string; color: string; icon: React.ReactNode }
> = {
  activity: { label: 'Actividad', color: 'green', icon: <FormOutlined /> },
  task: { label: 'Tarea', color: 'blue', icon: <FileTextOutlined /> },
  test: {
    label: 'Test Yourself',
    color: '#3f7f72',
    icon: <ExperimentOutlined />,
  },
};

interface GradebookCoreProps {
  selectedId: string | undefined;
  onSelectedIdChange: (id: string | undefined) => void;
  initialSelectedId?: string;
}

const GradebookCore: React.FC<GradebookCoreProps> = ({
  selectedId,
  onSelectedIdChange,
  initialSelectedId,
}) => {
  const { isMobile } = useResponsive();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [columns, setColumns] = useState<GradeColumn[]>([]);
  const [columnSettings, setColumnSettings] = useState<
    Record<string, GradebookColumnSettings>
  >({});
  const [settingsModalColumn, setSettingsModalColumn] =
    useState<GradeColumn | null>(null);
  const [heatmapEnabled, setHeatmapEnabled] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [magicBoxColumn, setMagicBoxColumn] = useState<GradeColumn | null>(
    null
  );
  const [magicBoxValue, setMagicBoxValue] = useState<number | null>(null);
  const [magicBoxSaving, setMagicBoxSaving] = useState(false);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [headerInfo, setHeaderInfo] = useState<Assignment | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingBook, setLoadingBook] = useState(false);
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [saberCell, setSaberCell] = useState<{
    work: { id: string; source: string; name: string };
    student: { id: string; name: string };
  } | null>(null);
  const [rubricDrawerCell, setRubricDrawerCell] = useState<{
    column: GradeColumn;
    studentId: string;
  } | null>(null);
  const [centralizedGrades, setCentralizedGrades] = useState<
    Map<string, CentralizedRow>
  >(new Map());
  const [recalcLoading, setRecalcLoading] = useState(false);
  // El centro no entrega boletines trimestrales: la nota ponderada del
  // Cuaderno siempre se calcula sobre curso completo. El selector de
  // trimestre de "Evaluación por Criterios" (modo LOMLOE) es independiente
  // y no se ve afectado por esto.
  const gradePeriod = 'continuous';
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [createWorkOpen, setCreateWorkOpen] = useState(false);
  const [evaluationPeriods, setEvaluationPeriods] = useState<
    EvaluationPeriodSummary[]
  >([]);

  // Estructura del cuaderno: pestañas (evaluación/asistencia/tareas-tarde) y columnas (categorías)
  const [structureTabs, setStructureTabs] = useState<TabNode[]>([]);
  const [activeStructureTabId, setActiveStructureTabId] = useState<
    string | undefined
  >();
  const [addItemCategoryId, setAddItemCategoryId] = useState<string | null>(
    null
  );
  const [activeCategoryId, setActiveCategoryId] = useState<
    string | undefined
  >();
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(
    null
  );
  // `${itemType}:${itemId}` del ítem (columna de tabla) que se está arrastrando, o null.
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [overColumnKey, setOverColumnKey] = useState<string | null>(null);
  // Columnas ocultas EN ESTE NAVEGADOR (preferencia personal, igual que el mapa
  // de calor): no toca la BD, no afecta a la nota ni a lo que ven otros perfiles.
  const [hiddenItemIds, setHiddenItemIds] = useState<Set<string>>(new Set());

  const selected = assignments.find(a => a.id === selectedId) || headerInfo;
  const selectedYearPeriods = evaluationPeriods.filter(
    period => period.academicYear?.id === selected?.academicYear?.id
  );
  const closedPeriods = selectedYearPeriods.filter(
    period => period.workflowState === 'closed'
  );

  useEffect(() => {
    fetchAssignments();
  }, []);
  useEffect(() => {
    apiClient
      .get('/evaluations/periods')
      .then(response => setEvaluationPeriods(response.data || []))
      .catch(() => setEvaluationPeriods([]));
  }, []);
  useEffect(() => {
    if (selectedId) {
      fetchGradebook(selectedId);
      fetchCentralizedGrades(selectedId);
      fetchStructure(selectedId);
    }
  }, [selectedId]);
  useEffect(() => {
    if (selectedId)
      setHeatmapEnabled(
        localStorage.getItem(`gradebook-heatmap-${selectedId}`) === '1'
      );
  }, [selectedId]);
  useEffect(() => {
    if (!selectedId) {
      setHiddenItemIds(new Set());
      return;
    }
    try {
      const raw = localStorage.getItem(`gradebook-hidden-items-${selectedId}`);
      setHiddenItemIds(new Set(raw ? JSON.parse(raw) : []));
    } catch {
      setHiddenItemIds(new Set());
    }
  }, [selectedId]);
  useEffect(() => {
    const tab = structureTabs.find(t => t.id === activeStructureTabId);
    if (!tab) {
      setActiveCategoryId(undefined);
      return;
    }
    setActiveCategoryId(prev =>
      prev && tab.categories.some(c => c.id === prev)
        ? prev
        : tab.categories[0]?.id
    );
  }, [structureTabs, activeStructureTabId]);

  const fetchAssignments = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get(
        '/activities/teacher/subject-assignments'
      );
      const nextAssignments = res.data || [];
      setAssignments(nextAssignments);
      // Evita una pantalla vacía y un clic innecesario al entrar al cuaderno.
      if (!selectedId && nextAssignments.length > 0) {
        onSelectedIdChange(
          resolveTeacherGradebookAssignmentId(
            nextAssignments,
            initialSelectedId
          )
        );
      }
    } catch (e) {
      message.error('No se pudieron cargar tus asignaturas');
    } finally {
      setLoading(false);
    }
  };

  const fetchGradebook = async (assignmentId: string) => {
    setLoadingBook(true);
    try {
      const res = await apiClient.get(`/grades/gradebook/${assignmentId}`);
      setStudents(res.data?.students || []);
      setColumns(res.data?.columns || []);
      if (res.data?.assignment) setHeaderInfo(res.data.assignment);
      const loadedColumns: GradeColumn[] = res.data?.columns || [];
      if (loadedColumns.length) {
        const map = await gradebookSettingsService.getForColumns(
          loadedColumns.map(c => ({
            columnType: c.source === 'activity' ? 'activity' : 'task',
            columnId: c.id,
          }))
        );
        setColumnSettings(map);
      } else {
        setColumnSettings({});
      }
    } catch (e) {
      message.error('No se pudieron cargar las notas de esta asignatura');
    } finally {
      setLoadingBook(false);
    }
  };

  const fetchStructure = async (subjectAssignmentId: string) => {
    try {
      const tree = await gradebookStructureService.getTree(subjectAssignmentId);
      setStructureTabs(tree);
      // Preferencia de pestaña activa por defecto: (1) la actual si sigue existiendo,
      // (2) la marcada isDefault, (3) la PRIMERA de tipo 'evaluation' (nunca una fija
      // attendance/afternoon_tasks, que no tiene tabla de notas que mostrar),
      // (4) solo si no hay ninguna de evaluación, cualquier pestaña (tree[0]).
      setActiveStructureTabId(prev => {
        if (prev && tree.some(t => t.id === prev)) return prev;
        return (
          tree.find(t => t.isDefault)?.id ??
          tree.find(t => t.type === 'evaluation')?.id ??
          tree[0]?.id
        );
      });
    } catch (e) {
      // Fallo de lectura -> sin pestañas/columnas; el Cuaderno no rompe, solo no agrupa.
      setStructureTabs([]);
    }
  };

  const fetchCentralizedGrades = async (
    assignmentId: string,
    period: string = gradePeriod
  ) => {
    try {
      const res = await apiClient.get(
        `/centralized-grades/class/${assignmentId}?period=${period}`
      );
      const rows: CentralizedRow[] = res.data?.grades || [];
      const map = new Map<string, CentralizedRow>();
      rows.forEach(r => {
        if (r?.studentId) map.set(r.studentId, r);
      });
      setCentralizedGrades(map);
    } catch (e) {
      // Fallo de lectura -> mapa vacío; la columna mostrará "—" sin romper el Cuaderno.
      setCentralizedGrades(new Map());
    }
  };

  const recalcular = async () => {
    if (!selectedId) return;
    setRecalcLoading(true);
    const hide = message.loading('Recalculando notas ponderadas…', 0);
    try {
      const res = await apiClient.post(
        `/centralized-grades/recalculate-real/${selectedId}?period=${gradePeriod}`
      );
      const successful = res.data?.successful ?? 0;
      const failed = res.data?.failed ?? 0;
      await fetchCentralizedGrades(selectedId, gradePeriod);
      hide();
      if (failed > 0) {
        message.warning(
          `Recalculadas ${successful} notas, ${failed} con errores.`
        );
      } else {
        message.success(
          `Notas ponderadas recalculadas (${successful} alumnos).`
        );
      }
    } catch (e: any) {
      hide();
      message.error(
        e.response?.data?.message || 'No se pudo recalcular la nota ponderada'
      );
    } finally {
      setRecalcLoading(false);
    }
  };

  const pickRandomStudent = () => {
    if (!selectedId || students.length === 0) return;
    const storageKey = `gradebook-random-cycle-${selectedId}`;
    let used: string[] = [];
    try {
      used = JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch {
      used = [];
    }
    let pool = students.filter(s => !used.includes(s.id));
    if (pool.length === 0) {
      used = [];
      pool = students;
    }
    const picked = pool[Math.floor(Math.random() * pool.length)];
    localStorage.setItem(storageKey, JSON.stringify([...used, picked.id]));
    Modal.info({
      title: '🎲 Alumno seleccionado',
      content: (
        <Text strong style={{ fontSize: 18 }}>
          {picked.name}
        </Text>
      ),
      okText: 'Vale',
    });
  };

  const saveGrade = async (
    column: GradeColumn,
    studentId: string,
    value: number | null
  ) => {
    if (value === null || value === undefined) return;
    const cellKey = `${column.id}-${studentId}`;
    setSavingCell(cellKey);
    try {
      await apiClient.post(`/activities/${column.id}/assess/${studentId}`, {
        value: String(value),
      });
      setColumns(prev =>
        prev.map(c =>
          c.id === column.id
            ? { ...c, grades: { ...c.grades, [studentId]: value } }
            : c
        )
      );
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar la nota');
    } finally {
      setSavingCell(null);
    }
  };

  // Igual que saveGrade, pero para columnas Test Yourself (source:'test'): usa el
  // endpoint de calificación de exam_grades, no el de activities. Mismo endpoint
  // que ya usa TestYourselfPage.tsx para su formulario numérico, sin tocarlo.
  const saveTestGrade = async (
    column: GradeColumn,
    studentId: string,
    value: number | null
  ) => {
    if (value === null || value === undefined) return;
    const cellKey = `${column.id}-${studentId}`;
    setSavingCell(cellKey);
    try {
      await apiClient.post(
        `/tasks/exam-grades/tasks/${column.id}/students/${studentId}/grade`,
        { numericGrade: value }
      );
      setColumns(prev =>
        prev.map(c =>
          c.id === column.id
            ? { ...c, grades: { ...c.grades, [studentId]: value } }
            : c
        )
      );
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar la nota');
    } finally {
      setSavingCell(null);
    }
  };

  // "Magic Box": aplica la misma nota a varios alumnos de golpe reutilizando el
  // endpoint de evaluación masiva por actividad (ya corregido para recalcular
  // centralized_grades + derivar criterios LOMLOE por alumno).
  const applyMagicBox = async () => {
    if (
      !magicBoxColumn ||
      magicBoxValue === null ||
      selectedStudentIds.length === 0
    )
      return;
    setMagicBoxSaving(true);
    try {
      const res = await apiClient.post(
        `/activities/${magicBoxColumn.id}/bulk-assess`,
        {
          value: String(magicBoxValue),
          studentIds: selectedStudentIds,
        }
      );
      const updatedCount = Array.isArray(res.data)
        ? res.data.length
        : selectedStudentIds.length;
      if (updatedCount < selectedStudentIds.length) {
        message.warning(
          `Nota aplicada a ${updatedCount} de ${selectedStudentIds.length} alumnos seleccionados (los demás no tenían una fila de evaluación existente)`
        );
      } else {
        message.success(`Nota aplicada a ${updatedCount} alumnos`);
      }
      setMagicBoxColumn(null);
      setMagicBoxValue(null);
      setSelectedStudentIds([]);
      setSelectionMode(false);
      if (selectedId) {
        await fetchGradebook(selectedId);
        await fetchCentralizedGrades(selectedId, gradePeriod);
      }
    } catch (e: any) {
      message.error(
        e.response?.data?.message || 'No se pudo aplicar la evaluación masiva'
      );
    } finally {
      setMagicBoxSaving(false);
    }
  };

  const handleDeleteActivity = async (column: GradeColumn) => {
    try {
      await apiClient.delete(`/activities/${column.id}`);
      message.success('Columna eliminada');
    } catch (e: any) {
      if (e.response?.status === 404) {
        // Ya estaba eliminada (p. ej. desde la pestaña Trabajos); el cuaderno solo tenía una vista desactualizada.
        message.info('Esta columna ya se había eliminado');
      } else {
        message.error(e.response?.data?.message || 'No se pudo eliminar');
        return;
      }
    }
    if (selectedId) fetchGradebook(selectedId);
  };

  // Mismo endpoint que usa la herramienta de Tareas/Test Yourself (borrado real,
  // no archivado: TasksService.remove() ya recalcula la nota ponderada de los
  // alumnos afectados tras borrar).
  const handleDeleteTask = async (column: GradeColumn) => {
    try {
      await apiClient.delete(`/tasks/task/${column.id}`);
      message.success('Tarea eliminada');
    } catch (e: any) {
      if (e.response?.status === 404) {
        message.info('Esta tarea ya se había eliminado');
      } else {
        message.error(e.response?.data?.message || 'No se pudo eliminar');
        return;
      }
    }
    if (selectedId) fetchGradebook(selectedId);
  };

  // Ocultar/mostrar una columna SOLO en este navegador (localStorage por
  // subjectAssignment) — no toca la BD, no afecta a la nota ni a lo que ven
  // las familias u otros profesores. La columna sigue contando igual en el
  // cálculo; solo se retira de la tabla que ve este profesor en este equipo.
  const toggleHideItem = (itemId: string, hide: boolean) => {
    setHiddenItemIds(prev => {
      const next = new Set(prev);
      if (hide) next.add(itemId);
      else next.delete(itemId);
      if (selectedId)
        localStorage.setItem(
          `gradebook-hidden-items-${selectedId}`,
          JSON.stringify([...next])
        );
      return next;
    });
  };

  const toggleVisibility = async (column: GradeColumn, visible: boolean) => {
    try {
      if (column.source === 'activity') {
        await apiClient.patch(`/activities/${column.id}`, {
          visibleToFamilies: visible,
        });
      } else if (column.source === 'test') {
        await apiClient.patch(`/tasks/${column.id}/visibility`, {
          visibleToFamilies: visible,
        });
      } else {
        return; // Tareas normales: sin toggle desde aquí, ver Decisión del spec de este sub-proyecto
      }
      setColumns(prev =>
        prev.map(c =>
          c.id === column.id ? { ...c, visibleToFamilies: visible } : c
        )
      );
      message.success(
        visible
          ? `"${column.name}" visible para familias`
          : `"${column.name}" oculta para familias`
      );
    } catch (e: any) {
      message.error(
        e.response?.data?.message || 'No se pudo cambiar la visibilidad'
      );
    }
  };

  const handleCategoryDropOnTab = async (
    categoryId: string,
    targetTabId: string
  ) => {
    setDraggingCategoryId(null);
    try {
      await gradebookStructureService.moveCategoryToTab(
        categoryId,
        targetTabId
      );
      message.success('Columna movida a otra pestaña');
      if (selectedId) {
        await fetchStructure(selectedId);
        setActiveStructureTabId(targetTabId);
      }
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo mover la columna');
    }
  };

  const handleItemDropOnCategory = async (targetCategoryId: string) => {
    const current = draggingItemId;
    setDraggingItemId(null);
    if (!current) return;
    const [itemType, itemId] = current.split(':') as [
      'activity' | 'task',
      string,
    ];
    try {
      await gradebookStructureService.moveItem(
        itemType,
        itemId,
        targetCategoryId
      );
      message.success('Ítem movido');
      if (selectedId) {
        await fetchGradebook(selectedId);
        await fetchStructure(selectedId);
      }
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo mover el ítem');
    }
  };

  const handleItemReorderDrop = async (targetColumn: GradeColumn) => {
    const current = draggingItemId;
    setDraggingItemId(null);
    setOverColumnKey(null);
    if (!current || targetColumn.categoryId == null) return;
    const [, draggedId] = current.split(':');
    if (draggedId === targetColumn.id) return;
    const sameCategory = columns.filter(
      col => col.categoryId === targetColumn.categoryId
    );
    const ids = sameCategory.map(col => col.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetColumn.id);
    if (from === -1 || to === -1) return;
    const reorderedIds = [...ids];
    reorderedIds.splice(from, 1);
    reorderedIds.splice(to, 0, draggedId);
    const items = reorderedIds.map(id => {
      const col = sameCategory.find(sc => sc.id === id)!;
      return {
        itemType: (col.source === 'activity' ? 'activity' : 'task') as
          | 'activity'
          | 'task',
        itemId: id,
      };
    });
    try {
      await gradebookStructureService.reorderItems(
        targetColumn.categoryId,
        items
      );
      if (selectedId) fetchGradebook(selectedId);
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo reordenar');
    }
  };

  const setAllVisibility = async (visible: boolean) => {
    const editable = columns.filter(c => c.editable);
    try {
      await Promise.all(
        editable.map(c =>
          apiClient.patch(`/activities/${c.id}`, { visibleToFamilies: visible })
        )
      );
      setColumns(prev =>
        prev.map(c => (c.editable ? { ...c, visibleToFamilies: visible } : c))
      );
      message.success(
        visible ? 'Actividades publicadas a familias' : 'Actividades ocultas'
      );
    } catch (e) {
      message.error('No se pudieron actualizar todas las columnas');
    }
  };

  // Refresca notas ponderadas + cuaderno tras cambiar cualquier peso (columna o categoría).
  const onWeightsChanged = async () => {
    await recalcular();
    if (selectedId) await fetchGradebook(selectedId);
    if (selectedId) await fetchStructure(selectedId);
  };

  // Persiste el peso de UNA columna (activity → /activities, task/test → /tasks) y recalcula.
  const saveColumnWeight = async (
    column: GradeColumn,
    weight: number | null
  ) => {
    try {
      const endpoint =
        column.source === 'activity'
          ? `/activities/${column.id}`
          : `/tasks/${column.id}`;
      await apiClient.patch(endpoint, { weight });
      setColumns(prev =>
        prev.map(c => (c.id === column.id ? { ...c, weight } : c))
      );
      message.success(
        weight === null
          ? 'Peso vaciado (reparto equitativo)'
          : `Peso de "${column.name}" actualizado`
      );
      await onWeightsChanged();
    } catch (e: any) {
      message.error(
        e.response?.data?.message || 'No se pudo guardar el peso de la columna'
      );
    }
  };

  // Persiste el peso de UNA nota concreta (alumno × columna), que sustituye al peso
  // de la columna solo para ese alumno. Requiere que la celda ya tenga nota.
  const saveIndividualWeight = async (
    column: GradeColumn,
    studentId: string,
    weight: number | null
  ) => {
    const g = column.grades[studentId];
    if (g === null || g === undefined) {
      message.warning('Primero pon una nota en esta celda');
      return;
    }
    try {
      await apiClient.post(`/activities/${column.id}/assess/${studentId}`, {
        value: String(g),
        weight,
      });
      setColumns(prev =>
        prev.map(c =>
          c.id === column.id
            ? {
                ...c,
                individualWeights: {
                  ...(c.individualWeights || {}),
                  [studentId]: weight,
                },
              }
            : c
        )
      );
      message.success(
        weight === null
          ? 'Peso individual quitado (usa el de la columna)'
          : 'Peso individual guardado'
      );
      await onWeightsChanged();
    } catch (e: any) {
      message.error(
        e.response?.data?.message || 'No se pudo guardar el peso de la nota'
      );
    }
  };

  // % efectivo de la columna dentro de su categoría (mismo source). Peso vacío cuenta como 1
  // SOLO si alguna columna de la categoría tiene peso; si TODAS están vacías → null (reparto equitativo).
  const effectiveWeightPercent = (column: GradeColumn): number | null => {
    const sameCat = columns.filter(c => c.source === column.source);
    const anyWeighted = sameCat.some(
      c => c.weight !== null && c.weight !== undefined
    );
    if (!anyWeighted) return null;
    const w = (col: GradeColumn) =>
      col.weight === null || col.weight === undefined ? 1 : col.weight;
    const total = sameCat.reduce((s, c) => s + w(c), 0);
    if (total <= 0) return null;
    return Math.round((w(column) / total) * 100);
  };

  const finalPercent = (studentId: string): number | null => {
    const vals: number[] = [];
    columns.forEach(c => {
      const g = c.grades[studentId];
      if (g !== null && g !== undefined)
        vals.push(Math.max(0, Math.min(100, (g / (c.maxScore || 10)) * 100)));
    });
    if (vals.length === 0) return null;
    return (
      Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10
    );
  };

  const gradeColor = (pct: number | null) =>
    pct === null ? undefined : unifiedGradingService.getGradeColor(pct);

  const resolveCellDisplay = (column: GradeColumn, pct: number | null) => {
    const key = `${column.source === 'activity' ? 'activity' : 'task'}:${column.id}`;
    const settings = columnSettings[key];
    let background: string | undefined;
    if (pct !== null) {
      const explicitRange = settings?.colorRanges?.find(
        r => pct >= r.min && pct <= r.max
      );
      if (explicitRange) background = explicitRange.color;
      else if (!settings?.colorRanges?.length && heatmapEnabled)
        background = gradeColor(pct);
    }
    const template = settings?.valueTemplate;
    const qualitativeLabel =
      pct !== null && template
        ? template.ranges.find(r => pct >= r.min && pct <= r.max)?.label
        : undefined;
    return { background, qualitativeLabel };
  };

  const editableCount = useMemo(
    () => columns.filter(c => c.editable).length,
    [columns]
  );

  const tableColumns: any[] = [
    {
      // En móvil la columna de nombre se mantiene fija pero estrecha, para dejar
      // espacio a las columnas de notas (que antes quedaban tapadas).
      title: 'Alumno/a',
      dataIndex: 'name',
      key: 'name',
      fixed: 'left',
      width: isMobile ? 116 : 210,
      render: (name: string, row: StudentRow) => (
        <div>
          <Text strong style={{ fontSize: isMobile ? 12 : 14 }}>
            {name}
          </Text>
          {!isMobile && (
            <>
              <br />
              <Text type='secondary' style={{ fontSize: 11 }}>
                {row.enrollmentNumber}
              </Text>
            </>
          )}
        </div>
      ),
    },
    ...columns.map(c => {
      const meta = sourceMeta[c.source];
      const itemKey = `${c.source === 'activity' ? 'activity' : 'task'}:${c.id}`;
      return {
        title: (
          <div
            draggable
            onDragStart={e => {
              e.stopPropagation();
              setDraggingItemId(itemKey);
            }}
            onDragEnd={() => {
              setDraggingItemId(null);
              setOverColumnKey(null);
            }}
            onDragOver={e => {
              if (draggingItemId && draggingItemId !== itemKey) {
                e.preventDefault();
                setOverColumnKey(c.id);
              }
            }}
            onDragLeave={() =>
              setOverColumnKey(prev => (prev === c.id ? null : prev))
            }
            onDrop={e => {
              e.preventDefault();
              handleItemReorderDrop(c);
            }}
            title='Arrastrar desde cualquier punto de esta cabecera para reordenar o mover a otra columna'
            style={{
              textAlign: 'center',
              minWidth: 110,
              position: 'relative',
              cursor: 'grab',
              opacity: draggingItemId === itemKey ? 0.5 : 1,
              background: overColumnKey === c.id ? '#e6f4ff' : undefined,
              border:
                overColumnKey === c.id
                  ? '2px dashed #1677ff'
                  : '2px solid transparent',
              borderRadius: 4,
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 2,
                left: 44,
                fontSize: 15,
                color: '#999',
              }}
            >
              ⠿
            </span>
            <Tag
              color={meta.color}
              icon={meta.icon}
              style={{ marginBottom: 2 }}
            >
              {meta.label}
            </Tag>
            <Tooltip title='Configurar colores/valor condicional de esta columna'>
              <Button
                draggable={false}
                type='text'
                size='small'
                icon={<SettingOutlined style={{ fontSize: 11 }} />}
                onClick={() => setSettingsModalColumn(c)}
                style={{ position: 'absolute', top: 2, right: 2 }}
              />
            </Tooltip>
            <Tooltip title='Ocultar esta columna en tu vista (solo en este navegador; no afecta a la nota ni a lo que ven las familias)'>
              <Button
                draggable={false}
                type='text'
                size='small'
                icon={<MinusCircleOutlined style={{ fontSize: 11 }} />}
                onClick={() => toggleHideItem(c.id, true)}
                style={{ position: 'absolute', top: 2, right: 22 }}
              />
            </Tooltip>
            {c.editable ? (
              <Popconfirm
                title='¿Eliminar esta columna?'
                description='Las notas ya puestas se archivan (no se pierden, pero deja de contar).'
                onConfirm={() => handleDeleteActivity(c)}
              >
                <Button
                  draggable={false}
                  type='text'
                  size='small'
                  danger
                  icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                  style={{ position: 'absolute', top: 2, left: 2 }}
                />
              </Popconfirm>
            ) : (
              <Popconfirm
                title='¿Eliminar tarea?'
                description='Esta acción no se puede deshacer'
                okText='Eliminar'
                cancelText='Cancelar'
                onConfirm={() => handleDeleteTask(c)}
              >
                <Button
                  draggable={false}
                  type='text'
                  size='small'
                  danger
                  icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                  style={{ position: 'absolute', top: 2, left: 2 }}
                />
              </Popconfirm>
            )}
            <div style={{ fontWeight: 600, fontSize: 12 }}>{c.name}</div>
            <Text type='secondary' style={{ fontSize: 11 }}>
              / {c.maxScore} pts
            </Text>
            <div
              style={{
                marginTop: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <Text type='secondary' style={{ fontSize: 10 }}>
                peso
              </Text>
              <Tooltip title='Peso de esta columna dentro de su categoría. Vacío = reparto equitativo. 0 = no cuenta.'>
                <InputNumber
                  draggable={false}
                  size='small'
                  min={0}
                  step={0.5}
                  style={{ width: 60 }}
                  defaultValue={c.weight ?? undefined}
                  onBlur={e => {
                    const raw = (e.target as HTMLInputElement).value;
                    const cur = c.weight ?? null;
                    if (raw === '') {
                      if (cur !== null) saveColumnWeight(c, null);
                      return;
                    }
                    const v = parseFloat(raw.replace(',', '.'));
                    if (!isNaN(v) && v !== cur) saveColumnWeight(c, v);
                  }}
                  onPressEnter={e => (e.target as HTMLInputElement).blur()}
                />
              </Tooltip>
              {(() => {
                const eff = effectiveWeightPercent(c);
                return eff !== null ? (
                  <Text type='secondary' style={{ fontSize: 10 }}>
                    ({eff}%)
                  </Text>
                ) : null;
              })()}
            </div>
            <div style={{ marginTop: 4 }}>
              {c.editable || c.source === 'test' ? (
                <Tooltip
                  title={
                    c.visibleToFamilies
                      ? 'Visible para familias (clic para ocultar)'
                      : 'Oculta para familias (clic para publicar)'
                  }
                >
                  <Switch
                    draggable={false}
                    size='small'
                    checked={c.visibleToFamilies}
                    onChange={v => toggleVisibility(c, v)}
                    checkedChildren={<EyeOutlined />}
                    unCheckedChildren={<EyeInvisibleOutlined />}
                  />
                </Tooltip>
              ) : (
                <Tooltip
                  title={
                    c.visibleToFamilies
                      ? 'Visible para familias'
                      : 'Oculta para familias'
                  }
                >
                  <Tag
                    color={c.visibleToFamilies ? 'green' : 'default'}
                    style={{ fontSize: 10 }}
                  >
                    {c.visibleToFamilies ? (
                      <EyeOutlined />
                    ) : (
                      <EyeInvisibleOutlined />
                    )}
                  </Tag>
                </Tooltip>
              )}
            </div>
          </div>
        ),
        key: c.id,
        width: isMobile ? 96 : 130,
        align: 'center' as const,
        render: (_: any, row: StudentRow) => {
          const g = c.grades[row.id];
          const pct =
            g === null || g === undefined
              ? null
              : Math.round((g / c.maxScore) * 1000) / 10;
          const { background, qualitativeLabel } = resolveCellDisplay(c, pct);
          if (!c.editable) {
            const content =
              g === null || g === undefined ? (
                <Text type='secondary'>—</Text>
              ) : qualitativeLabel ? (
                <Tooltip title={`${g}/${c.maxScore}`}>
                  <Text>{qualitativeLabel}</Text>
                </Tooltip>
              ) : (
                <Text>
                  {g}
                  <Text type='secondary' style={{ fontSize: 11 }}>
                    /{c.maxScore}
                  </Text>
                </Text>
              );
            if (!background && !qualitativeLabel) return content;
            return (
              <div style={{ background, borderRadius: 4, padding: '2px 4px' }}>
                {content}
              </div>
            );
          }
          const cellKey = `${c.id}-${row.id}`;
          const indivWeight = c.individualWeights?.[row.id];
          const hasOverride = indivWeight !== null && indivWeight !== undefined;
          const wrapperStyle: React.CSSProperties = {
            position: 'relative',
            display: 'inline-block',
          };
          if (background || qualitativeLabel) {
            wrapperStyle.background = background;
            wrapperStyle.borderRadius = 4;
            wrapperStyle.padding = 2;
          }
          return (
            <div style={wrapperStyle}>
              {qualitativeLabel && (
                <Tooltip title={`Valor real: ${g}/${c.maxScore}`}>
                  <Tag
                    style={{
                      position: 'absolute',
                      top: -10,
                      left: -4,
                      fontSize: 10,
                      padding: '0 4px',
                      lineHeight: '14px',
                    }}
                  >
                    {qualitativeLabel}
                  </Tag>
                </Tooltip>
              )}
              {c.source === 'test' && c.rubricId ? (
                <Button
                  type='dashed'
                  size='small'
                  icon={<TableOutlined />}
                  disabled={savingCell === cellKey}
                  onClick={() =>
                    setRubricDrawerCell({ column: c, studentId: row.id })
                  }
                  style={{ width: isMobile ? 66 : 78 }}
                >
                  {g !== null && g !== undefined ? `${g}` : 'Rúbrica'}
                </Button>
              ) : (
                <InputNumber
                  min={0}
                  max={c.maxScore}
                  step={0.1}
                  defaultValue={g ?? undefined}
                  style={{ width: isMobile ? 66 : 78 }}
                  disabled={savingCell === cellKey}
                  onBlur={e => {
                    const raw = (e.target as HTMLInputElement).value;
                    const v =
                      raw === '' ? null : parseFloat(raw.replace(',', '.'));
                    if (v === null || v === (g ?? null)) return;
                    if (c.source === 'test') saveTestGrade(c, row.id, v);
                    else saveGrade(c, row.id, v);
                  }}
                  onPressEnter={e => (e.target as HTMLInputElement).blur()}
                />
              )}
              {c.source === 'activity' && (
                <Popover
                  trigger='click'
                  title='Peso de esta nota'
                  content={
                    <div style={{ maxWidth: 200 }}>
                      <Text type='secondary' style={{ fontSize: 11 }}>
                        Peso de ESTA nota. Vacío = usa el peso de la columna. 0
                        = esta nota no cuenta.
                      </Text>
                      <div style={{ marginTop: 8 }}>
                        <InputNumber
                          min={0}
                          step={0.5}
                          style={{ width: 90 }}
                          defaultValue={indivWeight ?? undefined}
                          onBlur={e => {
                            const raw = (e.target as HTMLInputElement).value;
                            const cur = indivWeight ?? null;
                            if (raw === '') {
                              if (cur !== null)
                                saveIndividualWeight(c, row.id, null);
                              return;
                            }
                            const v = parseFloat(raw.replace(',', '.'));
                            if (!isNaN(v) && v !== cur)
                              saveIndividualWeight(c, row.id, v);
                          }}
                          onPressEnter={e =>
                            (e.target as HTMLInputElement).blur()
                          }
                        />
                      </div>
                    </div>
                  }
                >
                  <Tooltip
                    title={
                      hasOverride
                        ? `Peso individual: ${indivWeight}`
                        : 'Peso individual de esta nota'
                    }
                  >
                    <Button
                      type='text'
                      size='small'
                      icon={
                        <ControlOutlined
                          style={{
                            fontSize: 11,
                            color: hasOverride ? '#faad14' : '#d9d9d9',
                          }}
                        />
                      }
                      style={{
                        position: 'absolute',
                        top: -6,
                        right: -6,
                        width: 18,
                        height: 18,
                        minWidth: 18,
                        padding: 0,
                        lineHeight: '18px',
                      }}
                    />
                  </Tooltip>
                </Popover>
              )}
              <Tooltip title='Saberes de este trabajo'>
                <Button
                  type='text'
                  size='small'
                  icon={<BookOutlined style={{ fontSize: 11 }} />}
                  onClick={() =>
                    setSaberCell({
                      work: { id: c.id, source: c.source, name: c.name },
                      student: { id: row.id, name: row.name },
                    })
                  }
                  style={{
                    position: 'absolute',
                    bottom: -6,
                    right: -6,
                    width: 18,
                    height: 18,
                    minWidth: 18,
                    padding: 0,
                    lineHeight: '18px',
                    opacity: 0.55,
                  }}
                />
              </Tooltip>
            </div>
          );
        },
      };
    }),
    {
      // En móvil NO se fija a la derecha (si no, tapa las columnas del medio):
      // queda como última columna a la que se llega desplazando.
      title: 'Nota final',
      key: 'final',
      fixed: isMobile ? undefined : 'right',
      width: isMobile ? 84 : 110,
      align: 'center' as const,
      render: (_: any, row: StudentRow) => {
        const cg = centralizedGrades.get(row.id);
        const simple = finalPercent(row.id);
        const simpleHint =
          simple === null
            ? 'Sin notas en el cuaderno'
            : `Media simple del cuaderno: ${simple}%`;
        if (!cg || cg.finalGrade === null) {
          return (
            <Tooltip
              title={`Sin nota ponderada — pulsa Recalcular. ${simpleHint}`}
            >
              <Text type='secondary'>—</Text>
            </Tooltip>
          );
        }
        const weighted = cg.finalGrade;
        return (
          <Tooltip title={simpleHint}>
            <div style={{ lineHeight: 1.25 }}>
              <Text
                style={{
                  color: gradeColor(weighted),
                  fontWeight: 700,
                  fontSize: 15,
                }}
              >
                {weighted}/100
              </Text>
              <br />
              <Text type='secondary' style={{ fontSize: 11 }}>
                LOMLOE {(cg.lomloeGrade ?? weighted / 10).toFixed(2)}/10
              </Text>
            </div>
          </Tooltip>
        );
      },
    },
  ];

  return (
    <Page>
      <PageHeader
        title='Cuaderno del Profesor'
        subtitle='Todo en un sitio: tus asignaturas, todas las notas ya existentes (actividades, tareas y Test Yourself), poner calificaciones y decidir qué se publica a las familias. Las notas se calculan en porcentaje (0-100%).'
        icon={<BookOutlined />}
      />

      <div style={{ marginBottom: 16 }}>
        <Tooltip title='Elige un alumno al azar del grupo actual (sin repetir hasta agotar la clase)'>
          <Button
            icon={
              <span role='img' aria-label='dado'>
                🎲
              </span>
            }
            onClick={pickRandomStudent}
            disabled={!selectedId || students.length === 0}
            style={{ marginLeft: 12 }}
          >
            Alumno al azar
          </Button>
        </Tooltip>
      </div>

      <GradingPageHelp
        title='El Cuaderno del Profesor — ¿qué es y cómo se usa?'
        whatIs='El cuaderno reúne las calificaciones numéricas de tus alumnos por asignatura: actividades (editables aquí), tareas/deberes y Test Yourself (se ven aquí, se crean en su herramienta). Todas las notas se expresan en porcentaje (0-100%).'
        steps={[
          'Selecciona la asignatura y grupo en el desplegable superior. La creación y composición de grupos se gestiona desde «Mis grupos».',
          'Verás todas las columnas de notas: actividades en verde, tareas en azul, Test Yourself en morado.',
          'Para añadir una prueba o trabajo, pulsa «Nueva columna» e introduce nombre, tipo y puntuación máxima.',
          'Introduce la nota de cada alumno directamente en la celda y sal del campo (Tab/Enter/clic) para guardar automáticamente.',
          'Usa el interruptor de cada columna de actividad para publicarla o ocultarla a las familias.',
          'La columna «Nota final» calcula la media de todas las notas en porcentaje automáticamente.',
        ]}
        purpose='Las notas del cuaderno alimentan los boletines y el expediente académico. Junto a la evaluación por competencias y por criterios, dan la visión completa del alumno.'
        defaultCollapsed
      />

      <Card style={{ marginBottom: 16 }} bodyStyle={{ padding: 16 }}>
        <Space wrap>
          <Select
            style={{ minWidth: 340 }}
            placeholder='Selecciona una asignatura'
            value={selectedId}
            onChange={onSelectedIdChange}
            loading={loading}
            notFoundContent={
              loading ? <Spin size='small' /> : 'No tienes asignaturas todavía'
            }
          >
            {assignments.map(a => (
              <Option key={a.id} value={a.id}>
                {a.subject.name} · {a.classGroup.name} · {a.academicYear?.name}
              </Option>
            ))}
          </Select>
          <Button icon={<TeamOutlined />} href='/teacher/groups'>
            Gestionar mis grupos
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => selectedId && fetchGradebook(selectedId)}
          >
            Actualizar
          </Button>
        </Space>
      </Card>

      {selected && selectedYearPeriods.length > 0 && (
        <Alert
          showIcon
          type={closedPeriods.length ? 'warning' : 'info'}
          message={
            closedPeriods.length
              ? `${closedPeriods.length} evaluación${closedPeriods.length === 1 ? '' : 'es'} cerrada${closedPeriods.length === 1 ? '' : 's'} en este curso`
              : 'Evaluaciones abiertas para edición'
          }
          description={
            closedPeriods.length
              ? `En modo consulta: ${closedPeriods.map(period => period.name).join(', ')}. Las notas vinculadas a sus fechas no podrán modificarse; el resto del cuaderno continúa operativo.`
              : 'Las modificaciones se guardan con trazabilidad y quedarán bloqueadas cuando administración cierre el período correspondiente.'
          }
          style={{ marginBottom: 16 }}
        />
      )}

      {!selected ? (
        <Card>
          <Empty description='Selecciona una asignatura o gestiona tus grupos para empezar' />
        </Card>
      ) : (
        <Card
          title={
            <Space wrap>
              <TeamOutlined />
              <span>
                {selected.subject?.name} — {selected.classGroup?.name}
              </span>
              {selected.academicYear?.name && (
                <Tag color='blue'>{selected.academicYear.name}</Tag>
              )}
              <Tag>{students.length} alumnos</Tag>
              <Tag>{columns.length} columnas</Tag>
            </Space>
          }
        >
          <Space wrap style={{ marginBottom: 16 }}>
            <Tooltip title='La nota ponderada se calcula siempre sobre curso completo (no se entregan boletines trimestrales).'>
              <Tag color='blue' style={{ margin: 0, padding: '4px 10px' }}>
                Curso completo
              </Tag>
            </Tooltip>
            <Tooltip title='Recalcula la nota ponderada de todos los alumnos (incluye lo calificado en lote), sobre curso completo.'>
              <Button
                icon={<SyncOutlined />}
                loading={recalcLoading}
                onClick={recalcular}
              >
                Recalcular
              </Button>
            </Tooltip>
            <Tooltip title='Ver y editar los pesos de tu Cuaderno (Criterios, y las pestañas/categorías/columnas que hayas creado).'>
              <Button
                icon={<BarsOutlined />}
                onClick={() => setWeightsOpen(true)}
              >
                Pesos
              </Button>
            </Tooltip>
            <Tooltip title='Colorear automáticamente por rango (verde/azul/amarillo/rojo) las columnas sin color propio configurado'>
              <Button
                type={heatmapEnabled ? 'primary' : 'default'}
                icon={<FireOutlined />}
                onClick={() => {
                  const next = !heatmapEnabled;
                  setHeatmapEnabled(next);
                  if (selectedId)
                    localStorage.setItem(
                      `gradebook-heatmap-${selectedId}`,
                      next ? '1' : '0'
                    );
                }}
              >
                Mapa de calor
              </Button>
            </Tooltip>
            <Tooltip title='Selecciona varios alumnos y ponles la misma nota en una columna de una sola vez (ideal para trabajos en grupo)'>
              <Button
                type={selectionMode ? 'primary' : 'default'}
                icon={<TeamOutlined />}
                onClick={() => {
                  setSelectionMode(v => !v);
                  setSelectedStudentIds([]);
                }}
              >
                Evaluación masiva
              </Button>
            </Tooltip>
            {editableCount > 0 && (
              <>
                <Popconfirm
                  title='¿Publicar todas las actividades a las familias?'
                  onConfirm={() => setAllVisibility(true)}
                  okText='Publicar'
                  cancelText='Cancelar'
                >
                  <Button icon={<EyeOutlined />}>Publicar actividades</Button>
                </Popconfirm>
                <Popconfirm
                  title='¿Ocultar todas las actividades a las familias?'
                  onConfirm={() => setAllVisibility(false)}
                  okText='Ocultar'
                  cancelText='Cancelar'
                >
                  <Button icon={<EyeInvisibleOutlined />}>
                    Ocultar actividades
                  </Button>
                </Popconfirm>
              </>
            )}
          </Space>
          {loadingBook ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Spin />
            </div>
          ) : students.length === 0 ? (
            <Empty description='No hay alumnos en este grupo' />
          ) : (
            <>
              {isMobile && columns.length > 1 && (
                <Text
                  type='secondary'
                  style={{ fontSize: 12, display: 'block', marginBottom: 8 }}
                >
                  👉 Desliza la tabla en horizontal para ver todas las columnas.
                  El nombre del alumno queda fijo a la izquierda.
                </Text>
              )}
              <GradebookTabBar
                subjectAssignmentId={selectedId!}
                tabs={structureTabs}
                activeTabId={activeStructureTabId}
                onActiveTabChange={setActiveStructureTabId}
                onChanged={() => fetchStructure(selectedId!)}
                draggingCategoryId={draggingCategoryId}
                onCategoryDrop={handleCategoryDropOnTab}
              />
              {structureTabs.filter(t => t.type === 'evaluation').length ===
                0 && (
                <Empty
                  description='Aún no hay pestañas de notas para esta asignatura.'
                  style={{ margin: '24px 0' }}
                />
              )}
              {structureTabs
                .filter(
                  t => t.type === 'evaluation' && t.id === activeStructureTabId
                )
                .map(tab => (
                  <div key={tab.id}>
                    {tab.categories.length === 0 ? (
                      <>
                        <Button
                          icon={<PlusOutlined />}
                          style={{ marginBottom: 12 }}
                          onClick={async () => {
                            const name = window.prompt(
                              'Nombre de la nueva columna'
                            );
                            if (name) {
                              await gradebookStructureService.createCategory(
                                tab.id,
                                name
                              );
                              fetchStructure(selectedId!);
                            }
                          }}
                        >
                          Nueva columna
                        </Button>
                        <Empty
                          description="Aún no hay columnas en esta pestaña. Pulsa 'Nueva columna' para crear la primera."
                          style={{ margin: '16px 0' }}
                        />
                      </>
                    ) : (
                      <GradebookCategoryGroup
                        tabId={tab.id}
                        categories={tab.categories}
                        activeCategoryId={activeCategoryId}
                        onActiveCategoryChange={setActiveCategoryId}
                        onChanged={() => fetchStructure(selectedId!)}
                        onAddItem={categoryId => {
                          setAddItemCategoryId(categoryId);
                          setCreateWorkOpen(true);
                        }}
                        draggingCategoryId={draggingCategoryId}
                        onCategoryDragStart={setDraggingCategoryId}
                        onCategoryDragEnd={() => setDraggingCategoryId(null)}
                        draggingItemId={draggingItemId}
                        onItemDrop={handleItemDropOnCategory}
                      >
                        {activeCategoryId &&
                          (() => {
                            const hiddenInCategory = columns.filter(
                              col =>
                                col.categoryId === activeCategoryId &&
                                hiddenItemIds.has(col.id)
                            );
                            return (
                              <>
                                {hiddenInCategory.length > 0 && (
                                  <div style={{ marginBottom: 8 }}>
                                    <Text
                                      type='secondary'
                                      style={{ fontSize: 12, marginRight: 8 }}
                                    >
                                      Ocultas en tu vista:
                                    </Text>
                                    <Space wrap size={4}>
                                      {hiddenInCategory.map(col => (
                                        <Tag
                                          key={col.id}
                                          style={{ cursor: 'pointer' }}
                                          onClick={() =>
                                            toggleHideItem(col.id, false)
                                          }
                                        >
                                          {col.name}{' '}
                                          <EyeOutlined
                                            style={{ marginLeft: 4 }}
                                          />
                                        </Tag>
                                      ))}
                                    </Space>
                                  </div>
                                )}
                                <Table
                                  rowKey='id'
                                  dataSource={students}
                                  columns={tableColumns.filter(
                                    (c: any) =>
                                      c.key === 'name' ||
                                      c.key === 'final' ||
                                      (columns.find(
                                        col =>
                                          col.id === c.key &&
                                          col.categoryId === activeCategoryId
                                      ) &&
                                        !hiddenItemIds.has(c.key))
                                  )}
                                  pagination={false}
                                  scroll={{ x: 'max-content' }}
                                  size={isMobile ? 'small' : 'middle'}
                                  rowSelection={
                                    selectionMode
                                      ? {
                                          selectedRowKeys: selectedStudentIds,
                                          onChange: keys =>
                                            setSelectedStudentIds(
                                              keys as string[]
                                            ),
                                        }
                                      : undefined
                                  }
                                />
                              </>
                            );
                          })()}
                      </GradebookCategoryGroup>
                    )}
                  </div>
                ))}
              {structureTabs
                .filter(
                  t => t.type === 'attendance' && t.id === activeStructureTabId
                )
                .map(tab => (
                  <div key={tab.id}>
                    <SubjectAttendanceReadOnlyTab
                      students={students}
                      classGroupId={headerInfo?.classGroup?.id}
                    />
                  </div>
                ))}
              {structureTabs
                .filter(
                  t =>
                    t.type === 'afternoon_tasks' &&
                    t.id === activeStructureTabId
                )
                .map(tab => (
                  <div key={tab.id}>
                    <SubjectTasksTab
                      subjectAssignmentId={selectedId!}
                      students={students}
                    />
                  </div>
                ))}
              {selectionMode && selectedStudentIds.length > 0 && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 0,
                    background: '#fff',
                    padding: 12,
                    marginTop: 8,
                    borderTop: '1px solid #f0f0f0',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <Text strong>
                    {selectedStudentIds.length} alumnos seleccionados
                  </Text>
                  <Select
                    placeholder='Columna a calificar'
                    style={{ minWidth: 200 }}
                    value={magicBoxColumn?.id}
                    onChange={id =>
                      setMagicBoxColumn(columns.find(c => c.id === id) || null)
                    }
                    options={columns
                      .filter(c => c.editable)
                      .map(c => ({ value: c.id, label: c.name }))}
                  />
                  <InputNumber
                    min={0}
                    max={magicBoxColumn?.maxScore}
                    placeholder='Nota'
                    value={magicBoxValue ?? undefined}
                    onChange={v => setMagicBoxValue(v)}
                    disabled={!magicBoxColumn}
                  />
                  <Button
                    type='primary'
                    loading={magicBoxSaving}
                    disabled={!magicBoxColumn || magicBoxValue === null}
                    onClick={applyMagicBox}
                  >
                    Aplicar a seleccionados
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {rubricDrawerCell && (
        <RubricGradingDrawer
          open={!!rubricDrawerCell}
          taskId={rubricDrawerCell.column.id}
          studentId={rubricDrawerCell.studentId}
          rubricId={rubricDrawerCell.column.rubricId!}
          onClose={() => setRubricDrawerCell(null)}
          onSaved={grade => {
            const { column, studentId } = rubricDrawerCell;
            setColumns(prev =>
              prev.map(c =>
                c.id === column.id
                  ? { ...c, grades: { ...c.grades, [studentId]: grade } }
                  : c
              )
            );
          }}
        />
      )}

      {/* Modal: Pesos de la nota ponderada */}
      <GradebookWeightsModal
        open={weightsOpen}
        subjectId={selected?.subject?.id}
        subjectAssignmentId={selectedId}
        columns={columns}
        tabs={structureTabs}
        onChanged={onWeightsChanged}
        onClose={() => setWeightsOpen(false)}
      />

      {/* Modal: Crear trabajo unificado */}
      <CreateWorkModal
        open={createWorkOpen}
        onClose={() => {
          setCreateWorkOpen(false);
          setAddItemCategoryId(null);
        }}
        defaultSubjectAssignmentId={selectedId}
        defaultCategoryId={addItemCategoryId}
        onCreated={() => {
          if (selectedId) {
            fetchGradebook(selectedId);
            fetchStructure(selectedId);
          }
        }}
      />

      {/* Cajón: saberes de una celda (trabajo x alumno) */}
      <WorkSaberDrawer
        open={!!saberCell}
        onClose={() => setSaberCell(null)}
        work={saberCell?.work ?? null}
        student={saberCell?.student ?? null}
      />

      {/* Modal: configuración condicional de color/valor de una columna */}
      {settingsModalColumn && (
        <ColumnConditionalSettingsModal
          open={!!settingsModalColumn}
          onClose={() => setSettingsModalColumn(null)}
          columnType={
            settingsModalColumn.source === 'activity' ? 'activity' : 'task'
          }
          columnId={settingsModalColumn.id}
          columnName={settingsModalColumn.name}
          onSaved={() => selectedId && fetchGradebook(selectedId)}
        />
      )}
    </Page>
  );
};

/**
 * Cuaderno del Profesor — hub único con pestañas que reúne TODO lo de
 * calificación/evaluación en una sola página, sin páginas sueltas duplicadas.
 */
const TeacherGradebookPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const initialSelectedId = useMemo(
    () =>
      new URLSearchParams(window.location.search).get('subjectAssignmentId') ||
      undefined,
    []
  );
  const initialTab = useMemo(
    () =>
      new URLSearchParams(window.location.search).get('tab') ===
      'test-yourself'
        ? 'test-yourself'
        : 'notas',
    []
  );
  const items = [
    {
      key: 'notas',
      label: (
        <span>
          <BookOutlined /> Notas
        </span>
      ),
      children: (
        <GradebookCore
          selectedId={selectedId}
          onSelectedIdChange={setSelectedId}
          initialSelectedId={initialSelectedId}
        />
      ),
    },
    {
      key: 'test-yourself',
      label: (
        <span>
          <ExperimentOutlined /> Test Yourself
        </span>
      ),
      children: (
        <Suspense fallback={<TabFallback />}>
          <TestYourselfPage />
        </Suspense>
      ),
    },
    {
      key: 'trabajos',
      label: (
        <span>
          <FileTextOutlined /> Trabajos
        </span>
      ),
      children: <TrabajosTab initialSubjectAssignmentId={selectedId} />,
    },
    {
      key: 'saberes',
      label: (
        <span>
          <ProfileOutlined /> Saberes por Alumno
        </span>
      ),
      children: (
        <Suspense fallback={<TabFallback />}>
          <StudentSaberesTab initialSubjectAssignmentId={selectedId} />
        </Suspense>
      ),
    },
    {
      key: 'recuperacion',
      label: (
        <span>
          <SyncOutlined /> Pendientes y recuperación
        </span>
      ),
      children: <RecoveryFollowUpsTab subjectAssignmentId={selectedId} />,
    },
    {
      key: 'rubricas',
      label: (
        <span>
          <BarsOutlined /> Rúbricas
        </span>
      ),
      children: (
        <Suspense fallback={<TabFallback />}>
          <RubricsPageWithFolders />
        </Suspense>
      ),
    },
  ];

  return (
    <Page>
      <SectionInfoBanner text='Tu cuaderno de notas del grupo/asignatura.' />
      <Tabs
        defaultActiveKey={initialTab}
        items={items}
        destroyInactiveTabPane
        size='large'
      />
    </Page>
  );
};

export default TeacherGradebookPage;
