import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import { StatCard, StatTone } from '@/components/ui'
import { TeamOutlined, SolutionOutlined, ClusterOutlined, FileDoneOutlined, StarOutlined } from '@ant-design/icons'
import { AdminStats } from '../../../services/adminDashboardService'

interface AdminKpiStripProps { stats: AdminStats }

const gradeTone = (avg: number): StatTone => (avg >= 70 ? 'green' : avg >= 50 ? 'amber' : 'red')

const AdminKpiStrip: React.FC<AdminKpiStripProps> = ({ stats }) => {
  const navigate = useNavigate()
  const cards: { title: string; value: React.ReactNode; icon: React.ReactNode; tone: StatTone; to: string; subLabel?: React.ReactNode }[] = [
    { title: 'Alumnos', value: stats.totalStudents, icon: <TeamOutlined />, tone: 'blue', to: '/admin/students', subLabel: 'Censo activo' },
    { title: 'Profesores', value: stats.totalTeachers, icon: <SolutionOutlined />, tone: 'teal', to: '/admin/teachers', subLabel: 'Censo activo' },
    { title: 'Grupos', value: stats.totalClasses, icon: <ClusterOutlined />, tone: 'purple', to: '/admin/class-groups', subLabel: stats.academicYear ? `Curso ${stats.academicYear}` : 'Sin curso activo' },
    { title: 'Evaluaciones pendientes', value: stats.pendingEvaluations, icon: <FileDoneOutlined />, tone: stats.pendingEvaluations > 0 ? 'amber' : 'green', to: '/admin/grades', subLabel: 'Borrador o en revisión' },
    { title: 'Promedio del centro', value: stats.averageGrade === null ? '—' : `${stats.averageGrade.toFixed(1)} / 100`, icon: <StarOutlined />, tone: stats.averageGrade === null ? 'blue' : gradeTone(stats.averageGrade), to: '/admin/grades', subLabel: stats.gradedStudents ? `${stats.gradedStudents} alumnos con nota` : 'Sin calificaciones' },
  ]
  return (
    <Row gutter={[16, 16]} className="mw-dashboard-kpis">
      {cards.map((c) => (
        <Col xs={12} sm={8} lg={cards.length > 4 ? 5 : 6} key={c.title} style={{ minWidth: 0, flex: '1 1 180px', maxWidth: 'none' }}>
          <StatCard title={c.title} value={c.value} icon={c.icon} tone={c.tone} subLabel={c.subLabel} onClick={() => navigate(c.to)} />
        </Col>
      ))}
    </Row>
  )
}

export default AdminKpiStrip
