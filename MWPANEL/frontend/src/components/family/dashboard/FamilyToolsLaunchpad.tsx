import React from 'react'
import { Row, Col, Badge } from 'antd'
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
            <div
              role="button"
              tabIndex={0}
              onClick={() => go(t.to)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(t.to) } }}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                padding: '16px 8px', borderRadius: 'var(--mw-radius-md)', cursor: 'pointer',
                border: '1px solid var(--mw-border-light)', background: 'var(--mw-surface)',
                transition: 'background 0.15s',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'var(--mw-surface-hover)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'var(--mw-surface)' }}
            >
              <Badge count={t.badge ?? 0} size="small">
                <span style={{ fontSize: 22, color: 'var(--mw-primary)' }}>{t.icon}</span>
              </Badge>
              <span style={{ fontSize: 13, textAlign: 'center' }}>{t.label}</span>
            </div>
          </Col>
        ))}
      </Row>
    </SectionCard>
  )
}

export default FamilyToolsLaunchpad
