import React, { useEffect, useMemo, useState } from 'react';
import { Card, Select, Button, Modal, Form, Input, message, Empty, Spin, Tag } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { DndContext, useDraggable, useDroppable, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Page, PageHeader } from '@/components/ui';
import apiClient from '@/services/apiClient';

interface StudentCard { id: string; firstName: string; lastName: string; enrollmentNumber: string; baseGroup: string | null; }
interface GroupDto { assignmentId: string; name: string; teacher: { id: string; name: string } | null; students: StudentCard[]; }
interface BoardData { subjectId: string; academicYearId: string; groups: GroupDto[]; bolsa: StudentCard[]; }
const BOLSA_ID = '__bolsa__';

const StudentTile: React.FC<{ student: StudentCard }> = ({ student }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: student.id });
  const style: React.CSSProperties = {
    transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
    opacity: isDragging ? 0.5 : 1,
    padding: '8px 10px', marginBottom: 8, borderRadius: 'var(--mw-radius-md)',
    border: '1px solid var(--mw-border-light)', background: 'var(--mw-surface)', cursor: 'grab',
  };
  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes}>
      <div style={{ fontWeight: 500 }}>{student.firstName} {student.lastName}</div>
      <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>
        {student.enrollmentNumber}{student.baseGroup ? ` · ${student.baseGroup}` : ''}
      </div>
    </div>
  );
};

const Column: React.FC<{ id: string; title: React.ReactNode; extra?: React.ReactNode; students: StudentCard[] }> = ({ id, title, extra, students }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <Card
      size="small"
      title={title}
      extra={extra}
      style={{ width: 280, minWidth: 280, background: isOver ? 'var(--mw-surface-hover)' : undefined }}
      styles={{ body: { minHeight: 320, maxHeight: '60vh', overflowY: 'auto' } }}
    >
      <div ref={setNodeRef} style={{ minHeight: 300 }}>
        {students.length === 0
          ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Vacío" />
          : students.map(s => <StudentTile key={s.id} student={s} />)}
      </div>
    </Card>
  );
};

const SubjectGroupsPage: React.FC = () => {
  const [subjects, setSubjects] = useState<{ id: string; name: string; courseName: string | null }[]>([]);
  const [years, setYears] = useState<{ id: string; name: string; isCurrent: boolean }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [subjectId, setSubjectId] = useState<string>();
  const [academicYearId, setAcademicYearId] = useState<string>();
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    (async () => {
      try {
        const [subjRes, yearRes, teachRes] = await Promise.all([
          apiClient.get('/subjects'),
          apiClient.get('/academic-years'),
          apiClient.get('/teachers'),
        ]);
        setSubjects((subjRes.data || []).map((s: any) => ({ id: s.id, name: s.name, courseName: s.course?.name ?? null })));
        const ys = (yearRes.data || []).map((y: any) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent }));
        setYears(ys);
        const current = ys.find((y: any) => y.isCurrent);
        if (current) setAcademicYearId(current.id);
        setTeachers((teachRes.data || []).map((t: any) => ({
          id: t.id,
          name: `${t.user?.profile?.firstName || ''} ${t.user?.profile?.lastName || ''}`.trim() || t.id,
        })));
      } catch (e: any) {
        message.error('No se pudieron cargar asignaturas/años/profesores');
      }
    })();
  }, []);

  const loadBoard = async () => {
    if (!subjectId || !academicYearId) { setBoard(null); return; }
    setLoading(true);
    try {
      const res = await apiClient.get(`/subjects/${subjectId}/groups?academicYearId=${academicYearId}`);
      setBoard(res.data);
    } catch (e: any) {
      message.error('No se pudo cargar la organización de la asignatura');
      setBoard(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadBoard(); /* eslint-disable-next-line */ }, [subjectId, academicYearId]);

  const findStudent = (id: string): StudentCard | undefined => {
    if (!board) return undefined;
    return board.bolsa.find(s => s.id === id) || board.groups.flatMap(g => g.students).find(s => s.id === id);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!board) return;
    const studentId = String(event.active.id);
    const target = event.over ? String(event.over.id) : null;
    if (!target) return;
    // origen actual del alumno
    const currentGroup = board.groups.find(g => g.students.some(s => s.id === studentId));
    const originId = currentGroup ? currentGroup.assignmentId : BOLSA_ID;
    if (originId === target) return;

    const student = findStudent(studentId);
    if (!student) return;

    // Optimista: recomputar tablero
    const next: BoardData = {
      ...board,
      bolsa: board.bolsa.filter(s => s.id !== studentId),
      groups: board.groups.map(g => ({ ...g, students: g.students.filter(s => s.id !== studentId) })),
    };
    if (target === BOLSA_ID) next.bolsa = [...next.bolsa, student];
    else next.groups = next.groups.map(g => g.assignmentId === target ? { ...g, students: [...g.students, student] } : g);
    setBoard(next);

    try {
      if (target !== BOLSA_ID) {
        const groupStudents = next.groups.find(g => g.assignmentId === target)!.students.map(s => s.id);
        await apiClient.patch(`/subjects/groups/${target}/students`, { studentIds: groupStudents });
      } else if (originId !== BOLSA_ID) {
        // sacar de la agrupación de origen = enviar su nueva lista (sin el alumno)
        const originStudents = next.groups.find(g => g.assignmentId === originId)?.students.map(s => s.id) || [];
        await apiClient.patch(`/subjects/groups/${originId}/students`, { studentIds: originStudents });
      }
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar la colocación');
      loadBoard(); // revertir a estado real
    }
  };

  const handleCreate = async (values: any) => {
    if (!subjectId || !academicYearId) return;
    try {
      await apiClient.post(`/subjects/${subjectId}/groups`, {
        name: values.name,
        teacherId: values.teacherId,
        academicYearId,
        baseClassGroupIds: [],
      });
      message.success('Agrupación creada');
      setCreateOpen(false);
      form.resetFields();
      loadBoard();
    } catch (e: any) {
      message.error('No se pudo crear la agrupación: ' + (e.response?.data?.message || e.message));
    }
  };

  const handleDeleteGroup = async (assignmentId: string) => {
    Modal.confirm({
      title: '¿Borrar esta agrupación?',
      content: 'Sus alumnos vuelven a la Bolsa. No afecta a las notas ya registradas.',
      okText: 'Borrar', okButtonProps: { danger: true },
      onOk: async () => {
        try { await apiClient.delete(`/subjects/groups/${assignmentId}`); message.success('Agrupación borrada'); loadBoard(); }
        catch (e: any) { message.error('No se pudo borrar'); }
      },
    });
  };

  const subjectOptions = useMemo(() => subjects.map(s => ({ label: s.courseName ? `${s.name} — ${s.courseName}` : s.name, value: s.id })), [subjects]);

  return (
    <Page>
      <PageHeader
        title="Organización de asignaturas"
        subtitle="Crea agrupaciones flexibles por asignatura y coloca alumnos arrastrando (mezcla grupos base)."
      />
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          style={{ minWidth: 260 }} placeholder="Asignatura" showSearch optionFilterProp="label"
          options={subjectOptions} value={subjectId} onChange={setSubjectId}
        />
        <Select
          style={{ minWidth: 180 }} placeholder="Año académico"
          options={years.map(y => ({ label: y.name + (y.isCurrent ? ' (actual)' : ''), value: y.id }))}
          value={academicYearId} onChange={setAcademicYearId}
        />
        <Button type="primary" icon={<PlusOutlined />} disabled={!subjectId || !academicYearId} onClick={() => setCreateOpen(true)}>
          Nueva agrupación
        </Button>
      </div>

      {loading ? <Spin /> : !board ? (
        <Empty description="Elige una asignatura y un año para organizar sus agrupaciones" />
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div style={{ display: 'flex', gap: 16, overflowX: 'auto', paddingBottom: 8 }}>
            <Column
              id={BOLSA_ID}
              title={<span>Bolsa <Tag>{board.bolsa.length}</Tag></span>}
              students={board.bolsa}
            />
            {board.groups.map(g => (
              <Column
                key={g.assignmentId}
                id={g.assignmentId}
                title={<span>{g.name} <Tag>{g.students.length}</Tag></span>}
                extra={<Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => handleDeleteGroup(g.assignmentId)} />}
                students={g.students}
              />
            ))}
          </div>
        </DndContext>
      )}

      <Modal title="Nueva agrupación" open={createOpen} onCancel={() => setCreateOpen(false)} onOk={() => form.submit()} okText="Crear">
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="name" label="Nombre" rules={[{ required: true, message: 'Pon un nombre' }]}>
            <Input placeholder="p.ej. Inglés Avanzado" />
          </Form.Item>
          <Form.Item name="teacherId" label="Profesor" rules={[{ required: true, message: 'Elige profesor' }]}>
            <Select showSearch optionFilterProp="label" options={teachers.map(t => ({ label: t.name, value: t.id }))} />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  );
};

export default SubjectGroupsPage;
