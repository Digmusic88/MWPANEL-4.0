import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import { SectionCard } from '@/components/ui'
import {
  AppstoreOutlined, FileTextOutlined, TeamOutlined, CalendarOutlined,
  ProjectOutlined, MessageOutlined, ReadOutlined, SolutionOutlined,
} from '@ant-design/icons'

interface Tile { to: string; icon: React.ReactNode; label: string; badge?: number }

interface FamilyToolsLaunchpadProps { messagesBadge?: number }

const FamilyToolsLaunchpad: React.FC<FamilyToolsLaunchpadProps> = ({ messagesBadge = 0 }) => {
  const navigate = useNavigate()
  const tiles: Tile[] = [
    { to: '/family/grades', icon: <FileTextOutlined />, label: 'Calificaciones' },
    { to: '/family/expediente', icon: <SolutionOutlined />, label: 'Expediente' },
    { to: '/family/seguimiento', icon: <ProjectOutlined />, label: 'Seguimiento' },
    { to: '/family/attendance', icon: <CalendarOutlined />, label: 'Asistencia' },
    { to: '/family/meetings', icon: <TeamOutlined />, label: 'Reuniones' },
    { to: '/family/messages', icon: <MessageOutlined />, label: 'Mensajes', badge: messagesBadge },
    { to: '/family/calendar', icon: <CalendarOutlined />, label: 'Calendario' },
    { to: '/family/blog', icon: <ReadOutlined />, label: 'Blog' },
  ]
  const go = (to: string) => navigate(to)
  return (
    <SectionCard title="Accesos rápidos" icon={<AppstoreOutlined />}>
      <Row gutter={[12, 12]}>
        {tiles.map((t) => (
          <Col xs={12} sm={8} lg={6} key={t.to}>
            <button
              type="button"
              className="mw-dashboard-action"
              onClick={() => go(t.to)}
            >
              {!!t.badge && <span className="mw-dashboard-action__badge" aria-label={`${t.badge} sin leer`}>{t.badge}</span>}
              <span className="mw-dashboard-action__icon">{t.icon}</span>
              <span className="mw-dashboard-action__label">{t.label}</span>
            </button>
          </Col>
        ))}
      </Row>
    </SectionCard>
  )
}

export default FamilyToolsLaunchpad
