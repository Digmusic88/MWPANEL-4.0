# Trabajos multi-asignatura Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the "Trabajos" tab of the teacher gradebook show all of the teacher's tasks across all subjects by default (instead of blank when no subject is selected in Notas), with a subject tag per row and a subject filter in the header.

**Architecture:** `TrabajosTab.tsx` switches from a single required `subjectAssignmentId` scoping the fetch itself, to a single unscoped fetch (`GET /tasks/teacher/my-tasks?limit=1000`, no subject filter) plus a client-side subject filter — mirroring the existing client-side title-search filter already in the same file. The prior subject-scoping value becomes only the filter's *initial* value, fed by an optional `initialSubjectAssignmentId` prop.

**Tech Stack:** React 18 + TypeScript, Ant Design, Vitest + Testing Library, existing `apiClient` (axios).

## Global Constraints

- Zero backend changes. `GET /tasks/teacher/my-tasks`'s `subjectAssignmentId` query param is already optional (`TaskQueryDto.subjectAssignmentId?: string`) and the response already includes each task's `subjectAssignment.subject`/`subjectAssignment.classGroup` (already joined server-side) — confirmed in `backend/src/modules/tasks/tasks.service.ts:371-434` and `backend/src/modules/tasks/dto/task-query.dto.ts`.
- Hybrid behavior: if the Notas tab has a subject selected, Trabajos' subject filter starts pre-set to it (same starting view as today); if not, the filter starts at "Todas" (no filter, everything shown). Both cases use the exact same single fetch — only the filter's initial value differs.
- "Nueva tarea" pre-fills `CreateWorkModal`'s `defaultSubjectAssignmentId` from the currently active subject filter (`undefined` when the filter is "Todas" — the modal already lets the teacher pick a subject manually in that case, unchanged behavior).
- Full spec: `docs/superpowers/specs/2026-07-08-cuaderno-trabajos-multi-asignatura-design.md`.

---

### Task 1: `TrabajosTab.tsx` — fetch todas las asignaturas, columna y filtro

**Files:**
- Modify: `frontend/src/components/teacher/TrabajosTab.tsx` (full file, 290 lines today)
- Test: `frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx` (existing, rewritten)

**Interfaces:**
- Consumes: `SubjectAssignmentLite` type, already exported from `frontend/src/components/teacher/CreateWorkModal.tsx:18` (`{id: string; subject: {id,name,code}; classGroup: {id,name}}`); existing `GET /activities/teacher/subject-assignments` endpoint (already used by `CreateWorkModal.tsx`, returns `SubjectAssignmentLite[]`).
- Produces: `TrabajosTabProps` changes from `{subjectAssignmentId: string}` (required) to `{initialSubjectAssignmentId?: string}` (optional) — consumed by Task 2 (`TeacherGradebookPage.tsx`).

- [ ] **Step 1: Write the failing tests**

Replace the full contents of `frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx` with:

```typescript
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TrabajosTab from '../TrabajosTab';

vi.mock('@services/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const tasksPayload = { data: { total: 2, tasks: [
  {
    id: 't1', title: 'Ficha fracciones', status: 'published', valuationType: 'score',
    dueDate: '2026-06-20T10:00:00.000Z', submissions: [{ status: 'submitted' }, { status: 'not_submitted' }],
    subjectAssignment: { id: 'sa-1', subject: { id: 'sub-1', name: 'Matemáticas', code: 'MAT' }, classGroup: { id: 'cg-1', name: '3º A' } },
  },
  {
    id: 't2', title: 'Redacción', status: 'draft', valuationType: 'rubric', dueDate: '2026-06-25T10:00:00.000Z', submissions: [],
    subjectAssignment: { id: 'sa-2', subject: { id: 'sub-2', name: 'Lengua', code: 'LEN' }, classGroup: { id: 'cg-1', name: '3º A' } },
  },
] } };

const assignmentsPayload = { data: [
  { id: 'sa-1', subject: { id: 'sub-1', name: 'Matemáticas', code: 'MAT' }, classGroup: { id: 'cg-1', name: '3º A' } },
  { id: 'sa-2', subject: { id: 'sub-2', name: 'Lengua', code: 'LEN' }, classGroup: { id: 'cg-1', name: '3º A' } },
] };

describe('TrabajosTab', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url.startsWith('/tasks/teacher/my-tasks')) return Promise.resolve(tasksPayload);
      if (url === '/activities/teacher/subject-assignments') return Promise.resolve(assignmentsPayload);
      if (url.startsWith('/criterion-assessment/applicable')) return Promise.resolve({ data: { groups: [] } });
      if (url === '/tasks/t2') return Promise.resolve({ data: { evaluationCriteria: [] } });
      return Promise.resolve({ data: [] });
    });
  });

  it('sin selección inicial, pinta tareas de TODAS las asignaturas y no filtra el fetch por subjectAssignmentId', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    render(<TrabajosTab />);
    expect(await screen.findByText('Ficha fracciones')).toBeInTheDocument();
    expect(screen.getByText('Redacción')).toBeInTheDocument();
    const tasksCall = apiClient.get.mock.calls.find((c: any[]) => c[0].startsWith('/tasks/teacher/my-tasks'));
    expect(tasksCall![0]).not.toContain('subjectAssignmentId');
  });

  it('con initialSubjectAssignmentId, la tabla arranca ya filtrada a esa asignatura', async () => {
    render(<TrabajosTab initialSubjectAssignmentId="sa-1" />);
    expect(await screen.findByText('Ficha fracciones')).toBeInTheDocument();
    expect(screen.queryByText('Redacción')).not.toBeInTheDocument();
  });

  it('la columna Asignatura muestra el tag correcto por fila', async () => {
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    expect(screen.getByText('Matemáticas · 3º A')).toBeInTheDocument();
    expect(screen.getByText('Lengua · 3º A')).toBeInTheDocument();
  });

  it('el filtro de cabecera por asignatura reduce la tabla a una sola', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    await screen.findByText('Redacción');
    await user.click(screen.getByText('Todas las asignaturas'));
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByText('Lengua · 3º A'));
    await waitFor(() => expect(screen.queryByText('Ficha fracciones')).not.toBeInTheDocument());
    expect(screen.getByText('Redacción')).toBeInTheDocument();
  });

  it('el botón Editar de una fila abre el modal de edición con el título precargado', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    const row = (await screen.findByText('Ficha fracciones')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Editar/i }));
    await waitFor(() => expect(screen.getByText('Editar tarea')).toBeInTheDocument());
  });

  it('la fila con status draft muestra el botón Publicar', async () => {
    render(<TrabajosTab />);
    const row = (await screen.findByText('Redacción')).closest('tr')!;
    expect(within(row).getByRole('button', { name: /Publicar/i })).toBeInTheDocument();
  });

  it('la fila con status published NO muestra el botón Publicar, muestra Cerrar', async () => {
    render(<TrabajosTab />);
    const row = (await screen.findByText('Ficha fracciones')).closest('tr')!;
    expect(within(row).queryByRole('button', { name: /^Publicar$/i })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: /Cerrar/i })).toBeInTheDocument();
  });

  it('el botón Nueva tarea abre CreateWorkModal', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    await screen.findByText('Ficha fracciones');
    await user.click(screen.getByRole('button', { name: /Nueva tarea/i }));
    // "Crear trabajo" aparece dos veces (título del modal + okText del botón),
    // así que getByText es ambiguo aquí; getAllByText evita el falso timeout.
    await waitFor(() => expect(screen.getAllByText('Crear trabajo').length).toBeGreaterThan(0));
  }, 15000);

  it('el botón Saberes de una fila abre el panel de etiquetado con los props correctos', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab />);
    const row = (await screen.findByText('Redacción')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Saberes/i }));
    await waitFor(() => expect(screen.getByText('Guardar criterios')).toBeInTheDocument());
  });
});
```

**Nota sobre alcance de los tests:** no se añade un test automatizado para "'Nueva tarea' precarga la asignatura del filtro activo" — ese comportamiento depende de la lógica interna de `CreateWorkModal` (ya cubierta en su propio fichero de test), y `CreateWorkModal` se usa SIN mockear en el resto de tests de este fichero (el test "abre CreateWorkModal" ya verifica que el modal real se monta) — mockearlo solo para un test rompería ese otro. La revisión de esta tarea debe verificar en el código (no en un test) que `defaultSubjectAssignmentId={subjectFilter}` está correctamente cableado.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/TrabajosTab.test.tsx`
Expected: FAIL — `TrabajosTab` still requires `subjectAssignmentId` and doesn't render an "Asignatura" column, a subject `<Select>`, or read `subjectAssignment` off each task row.

- [ ] **Step 3: Write minimal implementation**

Replace the full contents of `frontend/src/components/teacher/TrabajosTab.tsx` with:

```tsx
import React, { useEffect, useState } from 'react';
import { Table, Tag, Input, Select, Button, Empty, Space, Modal, Popconfirm, message, Spin } from 'antd';
import { ReloadOutlined, PlusOutlined, EditOutlined, PaperClipOutlined, FileTextOutlined, SendOutlined, StopOutlined, DeleteOutlined, BulbOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import apiClient from '@services/apiClient';
import SectionInfoBanner from '../common/SectionInfoBanner';
import { TaskAttachmentsSection } from '../attachments';
import RubricGrid from '../rubrics/RubricGrid';
import CreateWorkModal, { SubjectAssignmentLite } from './CreateWorkModal';
import EditTaskModal, { EditableTask } from './EditTaskModal';
import PublishTaskModal from './PublishTaskModal';
import SaberTaggingPanel from './SaberTaggingPanel';
import useTaskRubrics, { Rubric } from '../../hooks/useTaskRubrics';

interface TaskRow {
  id: string;
  title: string;
  status: string;
  description?: string;
  teachernotes?: string;
  valuationType: string;
  dueDate: string;
  assignedDate?: string;
  submissions: Array<{ status: string }>;
  rubricId?: string | null;
  subjectAssignment: {
    id: string;
    subject: { id: string; name: string; code: string };
    classGroup: { id: string; name: string };
  };
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  draft: { label: 'Borrador', color: 'default' },
  published: { label: 'Publicada', color: 'blue' },
  closed: { label: 'Cerrada', color: 'green' },
  archived: { label: 'Archivada', color: 'default' },
};

interface TrabajosTabProps {
  initialSubjectAssignmentId?: string;
}

const TrabajosTab: React.FC<TrabajosTabProps> = ({ initialSubjectAssignmentId }) => {
  const [items, setItems] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<string | undefined>(initialSubjectAssignmentId);
  const [assignments, setAssignments] = useState<SubjectAssignmentLite[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [publishTaskId, setPublishTaskId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<EditableTask | null>(null);
  const [attachmentsTask, setAttachmentsTask] = useState<TaskRow | null>(null);
  const [rubricViewTask, setRubricViewTask] = useState<TaskRow | null>(null);
  const [saberTask, setSaberTask] = useState<TaskRow | null>(null);
  const { getRubric } = useTaskRubrics();
  const [viewRubric, setViewRubric] = useState<Rubric | null>(null);
  const [viewRubricLoading, setViewRubricLoading] = useState(false);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/tasks/teacher/my-tasks?limit=1000');
      const rawTasks: TaskRow[] = res.data?.tasks || [];
      setItems(rawTasks);
      setTruncated((res.data?.total || 0) > rawTasks.length);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
    apiClient.get('/activities/teacher/subject-assignments')
      .then((r) => setAssignments(r.data || []))
      .catch(() => setAssignments([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = items.filter((it) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || (it.title || '').toLowerCase().includes(q);
    const matchesSubject = !subjectFilter || it.subjectAssignment?.id === subjectFilter;
    return matchesSearch && matchesSubject;
  });

  const handlePublish = async (taskId: string) => {
    try {
      await apiClient.patch(`/tasks/${taskId}`, { status: 'published' });
      message.success('Tarea publicada');
      fetchAll();
    } catch {
      message.error('No se pudo publicar la tarea');
    }
  };

  const handleClose = async (taskId: string) => {
    try {
      await apiClient.patch(`/tasks/task/${taskId}`, { status: 'closed' });
      message.success('Tarea cerrada');
      fetchAll();
    } catch {
      message.error('No se pudo cerrar la tarea');
    }
  };

  const handleDelete = async (taskId: string) => {
    try {
      await apiClient.delete(`/tasks/task/${taskId}`);
      message.success('Tarea eliminada');
      fetchAll();
    } catch {
      message.error('No se pudo eliminar la tarea');
    }
  };

  const columns = [
    { title: 'Título', dataIndex: 'title', key: 'title' },
    {
      title: 'Asignatura', key: 'subject', width: 160,
      render: (_: unknown, r: TaskRow) => (
        <Tag>{r.subjectAssignment?.subject?.name} · {r.subjectAssignment?.classGroup?.name}</Tag>
      ),
    },
    {
      title: 'Fecha de entrega', dataIndex: 'dueDate', key: 'dueDate', width: 150,
      render: (d: string | null) => (d ? dayjs(d).format('DD/MM/YYYY') : '—'),
    },
    {
      title: 'Estado', dataIndex: 'status', key: 'status', width: 110,
      render: (s: string) => <Tag color={STATUS_META[s]?.color}>{STATUS_META[s]?.label || s}</Tag>,
    },
    {
      title: 'Entregas', key: 'submissions', width: 110,
      render: (_: unknown, r: TaskRow) => {
        const total = r.submissions?.length || 0;
        const submitted = (r.submissions || []).filter((s) => s.status !== 'not_submitted').length;
        return <span>{submitted}/{total}</span>;
      },
    },
    {
      title: 'Acciones', key: 'action', width: 340,
      render: (_: unknown, r: TaskRow) => (
        <Space wrap size="small">
          <Button size="small" icon={<EditOutlined />} onClick={() => setEditTask({
            id: r.id, title: r.title, status: r.status, description: r.description,
            teachernotes: r.teachernotes, assignedDate: r.assignedDate || r.dueDate, dueDate: r.dueDate,
          })}>
            Editar
          </Button>
          <Button size="small" icon={<PaperClipOutlined />} onClick={() => setAttachmentsTask(r)}>
            Adjuntos
          </Button>
          {r.valuationType === 'rubric' && r.rubricId && (
            <Button size="small" icon={<FileTextOutlined />} onClick={async () => {
              setRubricViewTask(r);
              setViewRubricLoading(true);
              try {
                const rubric = await getRubric(r.rubricId!);
                setViewRubric(rubric);
              } finally {
                setViewRubricLoading(false);
              }
            }}>
              Rúbrica
            </Button>
          )}
          <Button size="small" icon={<BulbOutlined />} onClick={() => setSaberTask(r)}>
            Saberes
          </Button>
          {r.status === 'draft' && (
            <Button size="small" type="primary" icon={<SendOutlined />} onClick={() => handlePublish(r.id)}>
              Publicar
            </Button>
          )}
          {r.status === 'published' && (
            <Button size="small" icon={<StopOutlined />} onClick={() => handleClose(r.id)}>
              Cerrar
            </Button>
          )}
          <Popconfirm title="¿Eliminar esta tarea? No se puede deshacer." onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>Eliminar</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <SectionInfoBanner text="Trabajos: crea, edita y gestiona las tareas de tus asignaturas sin salir del Cuaderno." />
      <Space wrap style={{ margin: '12px 0' }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Nueva tarea</Button>
        <Input.Search
          placeholder="Buscar por título"
          allowClear
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 240 }}
        />
        <Select
          value={subjectFilter}
          onChange={setSubjectFilter}
          allowClear
          placeholder="Todas las asignaturas"
          style={{ width: 220 }}
          options={assignments.map((a) => ({ value: a.id, label: `${a.subject.name} · ${a.classGroup.name}` }))}
        />
        <Button icon={<ReloadOutlined />} onClick={fetchAll}>Recargar</Button>
      </Space>
      {truncated && (
        <div style={{ marginBottom: 12, color: '#8c8c8c' }}>
          Mostrando las primeras 1000 tareas; usa el buscador para afinar.
        </div>
      )}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        size="small"
        pagination={{ pageSize: 20, showSizeChanger: false }}
        locale={{ emptyText: <Empty description="No hay tareas que coincidan con el filtro" /> }}
      />

      <CreateWorkModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultSubjectAssignmentId={subjectFilter}
        restrictToType="tarea"
        onCreated={(created) => {
          fetchAll();
          if (created?.id) setPublishTaskId(created.id);
        }}
      />

      <PublishTaskModal
        open={!!publishTaskId}
        taskId={publishTaskId}
        onClose={() => setPublishTaskId(null)}
        onPublished={fetchAll}
      />

      <EditTaskModal
        open={!!editTask}
        task={editTask}
        onClose={() => setEditTask(null)}
        onSaved={fetchAll}
      />

      <Modal
        title={`Archivos adjuntos - ${attachmentsTask?.title || 'Tarea'}`}
        open={!!attachmentsTask}
        onCancel={() => setAttachmentsTask(null)}
        footer={null}
        width={1200}
      >
        {attachmentsTask && (
          <TaskAttachmentsSection
            taskId={attachmentsTask.id}
            taskTitle={attachmentsTask.title}
            isTeacher={true}
            readOnly={false}
            showTabs={true}
            defaultTab="explorer"
            onUploadComplete={fetchAll}
          />
        )}
      </Modal>

      <Modal
        title={viewRubric?.name}
        open={!!rubricViewTask}
        onCancel={() => { setRubricViewTask(null); setViewRubric(null); }}
        width={1200}
        footer={[<Button key="close" onClick={() => { setRubricViewTask(null); setViewRubric(null); }}>Cerrar</Button>]}
      >
        {viewRubricLoading ? <Spin /> : viewRubric && (
          // El Rubric de useTaskRubrics trae solo el subconjunto de campos que
          // RubricGrid lee en viewMode="view" (name/description/maxScore/
          // criteria/levels/cells); el resto de props del tipo Rubric completo
          // (useRubrics.ts: status/isTemplate/etc.) no se usan en este modo.
          <RubricGrid rubric={viewRubric as any} editable={false} viewMode="view" />
        )}
      </Modal>

      <Modal
        title={`Saberes básicos - ${saberTask?.title || 'Tarea'}`}
        open={!!saberTask}
        onCancel={() => setSaberTask(null)}
        footer={null}
        width={640}
      >
        {saberTask && (
          <SaberTaggingPanel
            key={saberTask.id}
            workId={saberTask.id}
            workSource="task"
            subjectAssignmentId={saberTask.subjectAssignment.id}
            description={saberTask.description}
            valuationType={saberTask.valuationType}
            rubricId={saberTask.rubricId}
            onSaved={() => { message.success('Saberes actualizados'); setSaberTask(null); fetchAll(); }}
          />
        )}
      </Modal>
    </div>
  );
};

export default TrabajosTab;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/TrabajosTab.test.tsx`
Expected: PASS (9/9 tests)

- [ ] **Step 5: Commit**

```bash
git add mw-panel/frontend/src/components/teacher/TrabajosTab.tsx mw-panel/frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx
git commit -m "feat(cuaderno): Trabajos muestra todas las asignaturas con etiqueta y filtro"
```

---

### Task 2: `TeacherGradebookPage.tsx` — montar Trabajos siempre

**Files:**
- Modify: `frontend/src/pages/teacher/TeacherGradebookPage.tsx:1175`

**Interfaces:**
- Consumes: `TrabajosTabProps.initialSubjectAssignmentId?: string` (Task 1).
- Produces: no new exports.

**Nota:** no se toca ningún fichero de test para esta tarea. `GradebookCentralizedGrade.test.tsx:24` ya mockea `TrabajosTab` por completo (`vi.mock('../../../components/teacher/TrabajosTab', () => ({ default: () => <div data-testid="trabajos-tab" /> }))`), así que no depende del nombre del prop ni del montaje condicional — confirmado leyendo el fichero antes de escribir esta tarea.

- [ ] **Step 1: Aplicar el cambio**

En `frontend/src/pages/teacher/TeacherGradebookPage.tsx`, sustituir la línea 1175:

```tsx
    { key: 'trabajos', label: <span><FileTextOutlined /> Trabajos</span>, children: selectedId ? <TrabajosTab subjectAssignmentId={selectedId} /> : null },
```

por:

```tsx
    { key: 'trabajos', label: <span><FileTextOutlined /> Trabajos</span>, children: <TrabajosTab initialSubjectAssignmentId={selectedId} /> },
```

- [ ] **Step 2: Verificar que no hay regresión de tipos**

Run: `cd /opt/mw-panel/frontend && npx tsc --noEmit 2>&1 | grep TeacherGradebookPage`
Expected: sin salida (0 líneas) — sin errores nuevos en este fichero. (El proyecto tiene errores preexistentes en otros ficheros no relacionados; solo importa este fichero.)

- [ ] **Step 3: Confirmar que el test existente sigue pasando**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/pages/teacher/__tests__/GradebookCentralizedGrade.test.tsx`
Expected: PASS (mismo resultado que antes del cambio — este test ya mockeaba `TrabajosTab` por completo, así que no debería verse afectado).

- [ ] **Step 4: Commit**

```bash
git add mw-panel/frontend/src/pages/teacher/TeacherGradebookPage.tsx
git commit -m "feat(cuaderno): montar Trabajos siempre, ya no depende de la selección de Notas"
```

---

### Task 3: Deploy frontend + verificación final

**Files:** ninguno (tarea solo de despliegue; sin cambios de backend en todo el plan, no aplica diff de no-regresión de `centralized_grades`).

**Interfaces:** N/A.

- [ ] **Step 1: Suite completa**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/TrabajosTab.test.tsx src/pages/teacher/__tests__/GradebookCentralizedGrade.test.tsx`
Expected: todos PASS.

- [ ] **Step 2: TypeScript**

Run: `cd /opt/mw-panel/frontend && npx tsc --noEmit`
Expected: sin errores nuevos en `TrabajosTab.tsx` ni en `TeacherGradebookPage.tsx` (verificar con `grep` sobre la salida, igual que en tareas anteriores de este mismo módulo — el proyecto tiene errores preexistentes en ficheros no relacionados).

- [ ] **Step 3: Build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build correcto, `dist/` generado.

- [ ] **Step 4: Deploy**

```bash
sudo cp -r /opt/mw-panel/frontend/dist/* /opt/mw-panel/frontend-dist/
```

- [ ] **Step 5: Verificar**

```bash
curl -s https://plataforma.mundoworld.school/api/health/status
```
Expected: `{"status":"OK", ...}`.

Verificación manual en navegador (o nota explícita de que no se puede automatizar en este entorno): abrir el Cuaderno sin seleccionar ninguna asignatura en Notas, entrar en Trabajos y confirmar que aparecen tareas de varias asignaturas con su etiqueta; probar el filtro de cabecera; volver a Notas, seleccionar una asignatura, entrar en Trabajos de nuevo y confirmar que arranca ya filtrada a esa asignatura.

- [ ] **Step 6: Actualizar ledger**

Añadir a `/opt/.superpowers/sdd/progress.md`:
```
## Trabajos multi-asignatura (2026-07-08)
Task 1-3: complete. Deploy verificado, health OK.
```
