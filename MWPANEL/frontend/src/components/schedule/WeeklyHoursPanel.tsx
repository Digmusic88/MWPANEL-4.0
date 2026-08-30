import React, { useEffect, useState } from 'react';
import { Card, List, Spin, Empty, Typography } from 'antd';
import apiClient from '@/services/apiClient';

export interface WeeklyHoursData {
  academicYearId: string | null;
  totalHours: number;
  subjects: { subjectId: string; subjectName: string; weeklyHours: number; sessionCount: number }[];
}
export type WeeklyHoursSource = { mode: 'current' } | { mode: 'student'; studentId: string };

const WeeklyHoursPanel: React.FC<{ source: WeeklyHoursSource; academicYearId?: string; title?: string }> = ({ source, academicYearId, title = 'Horas semanales' }) => {
  const [data, setData] = useState<WeeklyHoursData | null>(null);
  const [loading, setLoading] = useState(true);
  const studentId = source.mode === 'student' ? source.studentId : undefined;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const base = source.mode === 'current'
      ? '/schedules/student/current/weekly-hours'
      : `/schedules/student/${studentId}/weekly-hours`;
    const url = academicYearId ? `${base}?academicYearId=${academicYearId}` : base;
    apiClient.get(url)
      .then(res => { if (alive) setData(res.data); })
      .catch(() => { if (alive) setData(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [source.mode, studentId, academicYearId]);

  return (
    <Card size="small" title={title} styles={{ body: { padding: 12 } }}>
      {loading ? <Spin /> : !data || !data.subjects.length ? (
        <Empty description="Sin horario asignado todavía" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <>
          <List
            size="small"
            dataSource={data.subjects}
            renderItem={(s) => (
              <List.Item>
                <span>{s.subjectName}</span>
                <Typography.Text strong>{s.weeklyHours} h/sem</Typography.Text>
              </List.Item>
            )}
          />
          <div style={{ marginTop: 8, textAlign: 'right', fontWeight: 600 }}>
            Total: {data.totalHours} h/semana
          </div>
        </>
      )}
    </Card>
  );
};

export default WeeklyHoursPanel;
