import type { ReactNode } from 'react';
import { Row, Col } from 'antd';
import { ReadOutlined, TeamOutlined, BookOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { StatCard } from '@/components/ui';
import type { StatTone } from '@/components/ui';
import type { TeacherOverview } from '../../../services/teacherDashboardService';

export default function DashboardKpiStrip({ kpis }: { kpis: TeacherOverview['kpis'] }) {
  const nav = useNavigate();
  const minutes = Math.round(kpis.weeklyHours * 60);
  const hoursLabel = minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
  const cards: { title: string; value: ReactNode; icon: ReactNode; tone: StatTone; to: string; subLabel: string }[] = [
    { title: 'Grupos docentes', value: kpis.totalClasses, icon: <ReadOutlined />, tone: 'green', to: '/teacher/classes', subLabel: 'Curso actual' },
    { title: 'Alumnos actuales', value: kpis.totalStudents, icon: <TeamOutlined />, tone: 'blue', to: '/teacher/students', subLabel: 'Sin duplicados' },
    { title: 'Materias', value: kpis.totalSubjects, icon: <BookOutlined />, tone: 'purple', to: '/teacher/subject-students', subLabel: 'Curso actual' },
    {
      title: 'Horas programadas',
      value: hoursLabel,
      icon: <ClockCircleOutlined />,
      tone: 'amber',
      to: '/teacher/classes',
      subLabel: kpis.afternoonWeeklyHours > 0 ? 'Mañana y tarde · cada semana' : 'Cada semana',
    },
  ];
  return (
    <Row gutter={[16, 16]} className="mw-dashboard-kpis">
      {cards.map((c) => (
        <Col xs={12} md={6} key={c.title}>
          <StatCard title={c.title} value={c.value} icon={c.icon} tone={c.tone} subLabel={c.subLabel} onClick={() => nav(c.to)} />
        </Col>
      ))}
    </Row>
  );
}
