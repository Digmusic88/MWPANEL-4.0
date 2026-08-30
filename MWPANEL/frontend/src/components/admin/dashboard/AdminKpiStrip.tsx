import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import { StatCard, StatTone } from '@/components/ui'
import { TeamOutlined, SolutionOutlined, ClusterOutlined, FileDoneOutlined, StarOutlined } from '@ant-design/icons'
import { AdminStats } from '../../../services/adminDashboardService'

interface AdminKpiStripProps { stats: AdminStats }

// Las evaluaciones competenciales usan la escala configurada 0–10.
const gradeTone = (avg: number): StatTone => (avg >= 7 ? 'green' : avg >= 5 ? 'amber' : avg > 0 ? 'red' : 'blue')

const AdminKpiStrip: React.FC<AdminKpiStripProps> = ({ stats }) => {
  const navigate = useNavigate()
  const cards: { title: string; value: React.ReactNode; icon: React.ReactNode; tone: StatTone; to: string }[] = [
    { title: 'Alumnos', value: stats.totalStudents, icon: <TeamOutlined />, tone: 'blue', to: '/admin/students' },
    { title: 'Profesores', value: stats.totalTeachers, icon: <SolutionOutlined />, tone: 'teal', to: '/admin/teachers' },
    { title: 'Grupos', value: stats.totalClasses, icon: <ClusterOutlined />, tone: 'purple', to: '/admin/class-groups' },
    { title: 'Evaluaciones pendientes', value: stats.pendingEvaluations, icon: <FileDoneOutlined />, tone: stats.pendingEvaluations > 0 ? 'amber' : 'green', to: '/admin/grades' },
    // Sin evaluaciones finalizadas no existe promedio: mostrar un guion.
    { title: 'Promedio del centro', value: stats.completedEvaluations > 0 ? stats.averageGrade.toFixed(1) : '—', icon: <StarOutlined />, tone: stats.completedEvaluations > 0 ? gradeTone(stats.averageGrade) : 'blue', to: '/admin/grades' },
  ]
  return (
    <Row gutter={[16, 16]}>
      {cards.map((c) => (
        <Col xs={12} sm={8} lg={cards.length > 4 ? 4 : 6} key={c.title} style={{ minWidth: 0 }}>
          <StatCard title={c.title} value={c.value} icon={c.icon} tone={c.tone} onClick={() => navigate(c.to)} />
        </Col>
      ))}
    </Row>
  )
}

export default AdminKpiStrip
