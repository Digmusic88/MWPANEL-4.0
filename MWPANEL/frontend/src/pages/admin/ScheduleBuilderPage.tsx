import React, { useEffect, useMemo, useState } from 'react';
import { Select, Tabs, Modal, Form, message, Spin } from 'antd';
import { Page, PageHeader } from '@/components/ui';
import apiClient from '@/services/apiClient';
import EditableScheduleGrid, { GridSession, GridTimeSlot, computeGridConflicts } from '@/components/EditableScheduleGrid';
import EditableRoomGrid from '@/components/EditableRoomGrid';

const ScheduleBuilderPage: React.FC = () => {
  const [years, setYears] = useState<{ id: string; name: string; isCurrent: boolean; startDate?: string; endDate?: string }[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [classrooms, setClassrooms] = useState<{ id: string; name: string }[]>([]);
  const [academicYearId, setAcademicYearId] = useState<string>();
  const [classGroupId, setClassGroupId] = useState<string>();
  const [timeSlots, setTimeSlots] = useState<GridTimeSlot[]>([]);
  const [sessions, setSessions] = useState<GridSession[]>([]);
  const [roomData, setRoomData] = useState<{ classrooms: { id: string; name: string }[]; timeSlots: GridTimeSlot[]; sessions: GridSession[] }>({ classrooms: [], timeSlots: [], sessions: [] });
  const [loading, setLoading] = useState(false);
  const [createCtx, setCreateCtx] = useState<{ day: number; timeSlotId: string } | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    (async () => {
      try {
        const [y, r] = await Promise.all([apiClient.get('/academic-years'), apiClient.get('/schedules/classrooms')]);
        const ys = (y.data || []).map((v: any) => ({ id: v.id, name: v.name, isCurrent: v.isCurrent, startDate: v.startDate, endDate: v.endDate }));
        setYears(ys); const cur = ys.find((v: any) => v.isCurrent); if (cur) setAcademicYearId(cur.id);
        setClassrooms((r.data || []).map((c: any) => ({ id: c.id, name: c.name })));
      } catch { message.error('No se pudieron cargar años/aulas'); }
    })();
  }, []);

  useEffect(() => {
    if (!academicYearId) return;
    apiClient.get(`/class-groups?academicYearId=${academicYearId}`)
      .then(res => setGroups((res.data || []).map((g: any) => ({ id: g.id, name: g.name }))))
      .catch(() => message.error('No se pudieron cargar los grupos'));
  }, [academicYearId]);

  const loadGrid = async () => {
    if (!classGroupId || !academicYearId) { setTimeSlots([]); setSessions([]); return; }
    setLoading(true);
    try {
      const [grid, asg] = await Promise.all([
        apiClient.get(`/schedules/grid/by-class-group/${classGroupId}?academicYearId=${academicYearId}`),
        apiClient.get(`/subjects/assignments/class-group/${classGroupId}`),
      ]);
      setTimeSlots(grid.data.timeSlots); setSessions(grid.data.sessions);
      setAssignments(asg.data || []);
    } catch { message.error('No se pudo cargar la rejilla'); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadGrid(); /* eslint-disable-next-line */ }, [classGroupId, academicYearId]);

  const loadRoomData = async () => {
    if (!academicYearId) { setRoomData({ classrooms: [], timeSlots: [], sessions: [] }); return; }
    try {
      const res = await apiClient.get(`/schedules/grid/rooms?academicYearId=${academicYearId}`);
      setRoomData({
        classrooms: res.data.classrooms || [],
        timeSlots: res.data.timeSlots || [],
        sessions: res.data.sessions || [],
      });
    } catch { message.error('No se pudo cargar la rejilla de aulas'); }
  };
  useEffect(() => { loadRoomData(); /* eslint-disable-next-line */ }, [academicYearId]);

  const conflictIds = useMemo(() => computeGridConflicts(sessions), [sessions]);
  const roomConflictIds = useMemo(() => computeGridConflicts(roomData.sessions), [roomData]);

  const handleMove = async (sessionId: string, day: number, timeSlotId: string) => {
    try {
      await apiClient.patch(`/schedules/sessions/${sessionId}`, { dayOfWeek: day, timeSlotId });
      loadGrid();
    } catch (e: any) { message.error(e.response?.data?.message || 'No se pudo mover'); }
  };
  const handleRoomMove = async (sessionId: string, patch: { classroomId: string; dayOfWeek: number; timeSlotId: string }) => {
    try {
      await apiClient.patch(`/schedules/sessions/${sessionId}`, patch);
      loadRoomData();
      if (classGroupId) loadGrid();
    } catch (e: any) { message.error(e.response?.data?.message || 'No se pudo mover'); }
  };
  const handleDelete = async (sessionId: string) => {
    try { await apiClient.delete(`/schedules/sessions/${sessionId}`); loadGrid(); }
    catch { message.error('No se pudo borrar'); }
  };
  const handleCreate = async (values: any) => {
    if (!createCtx || !academicYearId) return;
    const year = years.find(y => y.id === academicYearId);
    if (!year?.startDate || !year?.endDate) {
      message.error('El año académico seleccionado no tiene fechas de inicio y fin configuradas');
      return;
    }
    try {
      await apiClient.post('/schedules/sessions', {
        subjectAssignmentId: values.subjectAssignmentId, classroomId: values.classroomId,
        timeSlotId: createCtx.timeSlotId, dayOfWeek: createCtx.day, academicYearId,
        startDate: String(year.startDate).slice(0, 10),
        endDate: String(year.endDate).slice(0, 10),
      });
      setCreateCtx(null); form.resetFields(); loadGrid();
    } catch (e: any) { message.error(e.response?.data?.message || 'No se pudo crear'); }
  };

  return (
    <Page>
      <PageHeader title="Constructor de horarios" subtitle="Monta el horario arrastrando clases; los choques de aula/profesor se avisan en rojo." />
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <Select style={{ minWidth: 180 }} placeholder="Año" value={academicYearId} onChange={setAcademicYearId}
                options={years.map(y => ({ label: y.name + (y.isCurrent ? ' (actual)' : ''), value: y.id }))} />
        <Select style={{ minWidth: 220 }} placeholder="Grupo" showSearch optionFilterProp="label" value={classGroupId} onChange={setClassGroupId}
                options={groups.map(g => ({ label: g.name, value: g.id }))} />
      </div>
      <Tabs items={[{
        key: 'group', label: 'Por grupo',
        children: loading ? <Spin /> : !classGroupId ? <div>Elige un grupo</div> : (
          <EditableScheduleGrid timeSlots={timeSlots} sessions={sessions} conflictIds={conflictIds}
            onCreate={(day, timeSlotId) => { setCreateCtx({ day, timeSlotId }); }} onMove={handleMove} onDelete={handleDelete} />
        ),
      }, {
        key: 'room', label: 'Por aula',
        children: !academicYearId ? <div>Elige un año</div> : (
          <EditableRoomGrid classrooms={roomData.classrooms} timeSlots={roomData.timeSlots}
            sessions={roomData.sessions} conflictIds={roomConflictIds} onMove={handleRoomMove} />
        ),
      }]} />

      <Modal title="Añadir clase" open={!!createCtx} onCancel={() => setCreateCtx(null)} onOk={() => form.submit()} okText="Crear">
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="subjectAssignmentId" label="Asignatura / agrupación" rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label"
              options={assignments.map((a: any) => ({ label: `${a.name || a.subject?.name} · ${a.teacher?.user?.profile?.firstName || ''} ${a.teacher?.user?.profile?.lastName || ''}`.trim(), value: a.id }))} />
          </Form.Item>
          <Form.Item name="classroomId" label="Aula" rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={classrooms.map(c => ({ label: c.name, value: c.id }))} />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  );
};

export default ScheduleBuilderPage;
