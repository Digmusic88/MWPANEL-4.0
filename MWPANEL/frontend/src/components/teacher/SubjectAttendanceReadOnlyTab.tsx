import { useEffect, useState } from 'react';
import { Table, Tag, Typography, DatePicker, Empty } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import apiClient from '../../services/apiClient';

const { Text } = Typography;

interface StudentRow { id: string; name: string; enrollmentNumber: string }
interface Props {
  students: StudentRow[];
  classGroupId: string | undefined;
}

interface AttendanceRecordRow {
  studentId: string;
  status: string;
  justification: string | null;
}

// Cubre los 6 estados reales de AttendanceStatus (backend) — no solo faltas, para
// poder ver de un vistazo la asistencia COMPLETA del día que se está pasando revista.
const STATUS_META: Record<string, { label: string; color: string }> = {
  present: { label: 'Presente', color: 'green' },
  absent: { label: 'Falta', color: 'red' },
  justified_absence: { label: 'Falta justificada', color: 'orange' },
  late: { label: 'Retraso', color: 'volcano' },
  justified_late: { label: 'Retraso justificado', color: 'gold' },
  early_departure: { label: 'Salida anticipada', color: 'blue' },
};

export default function SubjectAttendanceReadOnlyTab({ students, classGroupId }: Props) {
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [loading, setLoading] = useState(true);
  const [byStudent, setByStudent] = useState<Record<string, AttendanceRecordRow>>({});

  useEffect(() => {
    if (!classGroupId) {
      setByStudent({});
      setLoading(false);
      return;
    }
    setLoading(true);
    apiClient
      .get(`/attendance/records/group/${classGroupId}`, { params: { date: date.format('YYYY-MM-DD') } })
      .then((r) => {
        const map: Record<string, AttendanceRecordRow> = {};
        (r.data || []).forEach((rec: any) => { map[rec.studentId] = rec; });
        setByStudent(map);
      })
      .catch(() => setByStudent({}))
      .finally(() => setLoading(false));
  }, [classGroupId, date]);

  const columns = [
    { title: 'Alumno/a', dataIndex: 'name', key: 'name' },
    {
      title: 'Estado', key: 'status',
      render: (_: any, row: StudentRow) => {
        const rec = byStudent[row.id];
        if (!rec) return <Text type="secondary">Sin registro</Text>;
        const meta = STATUS_META[rec.status] || { label: rec.status, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Motivo', key: 'justification',
      render: (_: any, row: StudentRow) => {
        const rec = byStudent[row.id];
        return rec?.justification ? <Text>{rec.justification}</Text> : <Text type="secondary">—</Text>;
      },
    },
  ];

  if (students.length === 0) return <Empty description="No hay alumnos en este grupo" />;

  return (
    <div>
      <DatePicker value={date} onChange={(d) => d && setDate(d)} style={{ marginBottom: 12 }} allowClear={false} />
      <Table rowKey="id" size="small" loading={loading} pagination={false} dataSource={students} columns={columns} />
    </div>
  );
}
