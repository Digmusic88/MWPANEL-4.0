import type { ReactNode } from 'react';
import { Row, Col } from 'antd';
import { TrophyOutlined, BookOutlined, FileTextOutlined, CalendarOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { StatCard } from '@/components/ui';
import type { StatTone } from '@/components/ui';
import type { StudentOverview } from '../../../services/studentDashboardService';

export default function StudentKpiStrip({ kpis }: { kpis: StudentOverview['kpis'] }) {
  const nav = useNavigate();
  const avg = kpis.averageGrade;
  const gradeTone: StatTone = avg >= 70 ? 'green' : avg >= 50 ? 'amber' : avg > 0 ? 'red' : 'blue';
  const cards: { title: string; value: ReactNode; icon: ReactNode; tone: StatTone; to: string; subLabel?: string }[] = [
    { title: 'Nota media', value: avg > 0 ? `${Math.round(avg)}%` : '–', icon: <TrophyOutlined />, tone: gradeTone, to: '/student/grades' },
    { title: 'Asignaturas', value: kpis.totalSubjects, icon: <BookOutlined />, tone: 'blue', to: '/student/grades' },
    { title: 'Tareas pendientes', value: kpis.pendingTasks, icon: <FileTextOutlined />, tone: kpis.pendingTasks > 0 ? 'amber' : 'green', to: '/student/tasks' },
    { title: 'Asistencia', value: `${kpis.attendanceRate}%`, icon: <CalendarOutlined />, tone: 'teal', to: '/student/schedule', subLabel: 'Últimos 30 días' },
  ];
  return (
    <Row gutter={[16, 16]} className="mw-dashboard-kpis">
      {cards.map((c) => (
        <Col xs={12} sm={12} lg={6} key={c.title}>
          <StatCard title={c.title} value={c.value} icon={c.icon} tone={c.tone} subLabel={c.subLabel} onClick={() => nav(c.to)} />
        </Col>
      ))}
    </Row>
  );
}
