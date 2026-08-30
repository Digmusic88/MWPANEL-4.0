import type { ReactNode } from 'react';
import { Row, Col } from 'antd';
import { ReadOutlined, TeamOutlined, BookOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { StatCard } from '@/components/ui';
import type { StatTone } from '@/components/ui';
import type { TeacherOverview } from '../../../services/teacherDashboardService';

export default function DashboardKpiStrip({ kpis }: { kpis: TeacherOverview['kpis'] }) {
  const nav = useNavigate();
  const cards: { title: string; value: number; icon: ReactNode; tone: StatTone; to: string }[] = [
    { title: 'Mis clases', value: kpis.totalClasses, icon: <ReadOutlined />, tone: 'green', to: '/teacher/classes' },
    { title: 'Alumnos', value: kpis.totalStudents, icon: <TeamOutlined />, tone: 'blue', to: '/teacher/students' },
    { title: 'Asignaturas', value: kpis.totalSubjects, icon: <BookOutlined />, tone: 'purple', to: '/teacher/subject-students' },
    { title: 'Horas semanales', value: kpis.weeklyHours, icon: <ClockCircleOutlined />, tone: 'amber', to: '/teacher/classes' },
  ];
  return (
    <Row gutter={[16, 16]}>
      {cards.map((c) => (
        <Col xs={12} md={6} key={c.title}>
          <StatCard title={c.title} value={c.value} icon={c.icon} tone={c.tone} onClick={() => nav(c.to)} />
        </Col>
      ))}
    </Row>
  );
}
