import React, { useEffect, useState } from 'react';
import { Table, Tag, Input, Select, Button, Empty, Space, Modal, Popconfirm, message, Spin, Dropdown } from 'antd';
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
  recurrenceSeriesId?: string | null;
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

  const handleDeleteScope = async (taskId: string, seriesId: string, scope: 'this' | 'future' | 'all') => {
    try {
      if (scope === 'this') {
        await handleDelete(taskId);
        return;
      }
      await apiClient.delete(`/tasks/recurrence/${seriesId}?scope=${scope}&fromTaskId=${taskId}`);
      message.success('Tareas eliminadas');
      fetchAll();
    } catch {
      message.error('No se pudieron eliminar las tareas');
    }
  };

  const columns = [
    {
      title: 'Título', key: 'title',
      render: (_: unknown, r: TaskRow) => (
        <span>
          {r.title}
          {r.recurrenceSeriesId && <Tag color="blue" style={{ marginLeft: 6 }}>🔁 Serie</Tag>}
        </span>
      ),
    },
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
            recurrenceSeriesId: r.recurrenceSeriesId,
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
          {r.recurrenceSeriesId ? (
            <Dropdown
              menu={{
                items: [
                  { key: 'this', label: 'Eliminar solo esta' },
                  { key: 'future', label: 'Eliminar esta y futuras' },
                  { key: 'all', label: 'Eliminar toda la serie' },
                ],
                onClick: ({ key }) => {
                  Modal.confirm({
                    title: '¿Eliminar tarea(s)? No se puede deshacer.',
                    onOk: () => handleDeleteScope(r.id, r.recurrenceSeriesId as string, key as 'this' | 'future' | 'all'),
                  });
                },
              }}
            >
              <Button size="small" danger icon={<DeleteOutlined />}>Eliminar ▾</Button>
            </Dropdown>
          ) : (
            <Popconfirm title="¿Eliminar esta tarea? No se puede deshacer." onConfirm={() => handleDelete(r.id)}>
              <Button size="small" danger icon={<DeleteOutlined />}>Eliminar</Button>
            </Popconfirm>
          )}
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
        width={Math.min(window.innerWidth - 32, 1600)}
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
