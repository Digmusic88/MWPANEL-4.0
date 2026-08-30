import React, { useEffect, useMemo, useState } from 'react';
import { Card, Select, Collapse, Tag, Popover, Table, Empty, Spin, Typography, Space, message } from 'antd';
import apiClient from '../../services/apiClient';
import { studentSaberesService, StudentSaberBlock, StudentSaberItem } from '../../services/studentSaberesService';
import unifiedGradingService from '../../services/unifiedGradingService';

const { Text, Paragraph } = Typography;

interface Props {
  initialSubjectAssignmentId?: string;
}

interface AssignmentOpt { value: string; label: string; }
interface StudentOpt { value: string; label: string; }

const levelLabel = (lv: string) =>
  lv === 'ACHIEVED' ? 'Conseguido' : lv === 'IN_PROGRESS' ? 'En progreso' : 'No conseguido';

const StudentSaberesTab: React.FC<Props> = ({ initialSubjectAssignmentId }) => {
  const [assignments, setAssignments] = useState<AssignmentOpt[]>([]);
  const [subjectAssignmentId, setSubjectAssignmentId] = useState<string | undefined>(initialSubjectAssignmentId);
  const [students, setStudents] = useState<StudentOpt[]>([]);
  const [studentId, setStudentId] = useState<string | undefined>();
  const [periods, setPeriods] = useState<{ value: string; label: string }[]>([]);
  const [periodId, setPeriodId] = useState<string | undefined>();
  const [blocks, setBlocks] = useState<StudentSaberBlock[]>([]);
  const [loading, setLoading] = useState(false);

  // Asignaturas del profesor
  useEffect(() => {
    apiClient.get('/activities/teacher/subject-assignments')
      .then((res) => {
        const opts = (res.data || []).map((a: any) => ({
          value: a.id,
          label: `${a.subject?.name || 'Asignatura'} · ${a.classGroups?.map((g: any) => g.name).join(', ') || a.classGroup?.name || ''}`.trim(),
        }));
        setAssignments(opts);
      })
      .catch(() => {/* silencioso */});
  }, []);

  // Periodos (trimestres)
  useEffect(() => {
    apiClient.get('/evaluations/periods')
      .then((res) => {
        const tri = (res.data || []).filter((p: any) => String(p.type).startsWith('trimester'));
        setPeriods(tri.map((p: any) => ({ value: p.id, label: p.name })));
      })
      .catch(() => {/* silencioso */});
  }, []);

  useEffect(() => { setSubjectAssignmentId(initialSubjectAssignmentId); }, [initialSubjectAssignmentId]);

  // Roster de alumnos de la asignatura seleccionada
  useEffect(() => {
    setStudents([]); setStudentId(undefined); setBlocks([]);
    if (!subjectAssignmentId) return;
    apiClient.get(`/grades/gradebook/${subjectAssignmentId}`)
      .then((res) => {
        const list = (res.data?.students || []).map((s: any) => {
          const p = s.user?.profile || s.profile || {};
          const label = s.displayName || s.fullName || `${p.lastName || ''}, ${p.firstName || ''}`.replace(/^,\s*|,\s*$/g, '').trim() || s.name || 'Alumno';
          return { value: s.id, label };
        });
        setStudents(list);
      })
      .catch(() => message.error('No se pudieron cargar los alumnos de esta asignatura'));
  }, [subjectAssignmentId]);

  // Cargar saberes cuando hay asignatura + alumno (+ periodo opcional)
  useEffect(() => {
    if (!subjectAssignmentId || !studentId) { setBlocks([]); return; }
    setLoading(true);
    studentSaberesService.getStudentSaberes(studentId, subjectAssignmentId, periodId)
      .then((r) => setBlocks(r.blocks || []))
      .catch(() => { setBlocks([]); message.error('No se pudieron cargar los saberes'); })
      .finally(() => setLoading(false));
  }, [subjectAssignmentId, studentId, periodId]);

  const evalColumns = [
    { title: 'Trabajo', dataIndex: 'workTitle', key: 'workTitle' },
    { title: 'Tipo', dataIndex: 'workType', key: 'workType',
      render: (wt: string) => (wt === 'activity' ? 'Actividad' : wt === 'test' ? 'Prueba' : 'Tarea') },
    { title: 'Fecha', dataIndex: 'assessedAt', key: 'assessedAt',
      render: (d: string) => new Date(d).toLocaleDateString('es-ES') },
    { title: 'Valoración', key: 'val',
      render: (_: any, r: any) => (r.numericScore !== null ? `${Math.round(r.numericScore)}%` : levelLabel(r.levelValue)) },
  ];

  const renderSaber = (s: StudentSaberItem) => {
    const color = s.average === null ? undefined : unifiedGradingService.getGradeColor(s.average);
    const tag = s.average === null
      ? <Tag>Sin datos</Tag>
      : <Tag color={color} style={{ fontWeight: 700 }}>{Math.round(s.average)}%</Tag>;
    const badge = s.evaluations.length
      ? <Popover
          title={`Evaluaciones · ${s.code}`}
          content={<Table size="small" pagination={false} rowKey={(r: any) => `${r.workType}-${r.workId}`}
                     columns={evalColumns as any} dataSource={s.evaluations} style={{ maxWidth: 460 }} />}
        >{tag}</Popover>
      : tag;
    return (
      <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
        <div style={{ minWidth: 0 }}>
          <Text strong>{s.code} · {s.title}</Text>
          {s.description ? <Paragraph type="secondary" style={{ margin: '2px 0 0', fontSize: 12 }}>{s.description}</Paragraph> : null}
        </div>
        <div style={{ flexShrink: 0 }}>{badge}</div>
      </div>
    );
  };

  const collapseItems = useMemo(() => blocks.map((b, i) => ({
    key: String(i),
    label: <Text strong>{b.block}</Text>,
    children: <div>{b.saberes.map(renderSaber)}</div>,
  })), [blocks]);

  return (
    <Card>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select style={{ minWidth: 260 }} placeholder="Asignatura" options={assignments}
          value={subjectAssignmentId} onChange={setSubjectAssignmentId} showSearch optionFilterProp="label" />
        <Select style={{ minWidth: 220 }} placeholder="Alumno" options={students}
          value={studentId} onChange={setStudentId} showSearch optionFilterProp="label"
          disabled={!subjectAssignmentId} />
        <Select style={{ minWidth: 180 }} placeholder="Todo el curso" allowClear options={periods}
          value={periodId} onChange={(v) => setPeriodId(v)} />
      </Space>
      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>
      ) : !subjectAssignmentId || !studentId ? (
        <Empty description="Selecciona una asignatura y un alumno para ver sus saberes." />
      ) : blocks.length === 0 ? (
        <Empty description="Esta asignatura aún no tiene saberes definidos o el alumno no tiene evaluaciones." />
      ) : (
        <Collapse items={collapseItems} defaultActiveKey={collapseItems.map((c) => c.key)} />
      )}
    </Card>
  );
};

export default StudentSaberesTab;
