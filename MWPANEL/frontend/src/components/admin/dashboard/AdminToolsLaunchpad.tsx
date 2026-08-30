import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import { SectionCard } from '@/components/ui'
import {
  AppstoreOutlined, TeamOutlined, SolutionOutlined, UsergroupAddOutlined, ClusterOutlined,
  BookOutlined, CalendarOutlined, FormOutlined, FileDoneOutlined, CloudServerOutlined, SettingOutlined,
} from '@ant-design/icons'
import { SECRETARIA_PUBLIC_URL } from '@/config/external'

interface Tile { to: string; icon: React.ReactNode; label: string; external?: boolean }

const TILES: Tile[] = [
  { to: '/admin/students', icon: <TeamOutlined />, label: 'Alumnos' },
  { to: '/admin/teachers', icon: <SolutionOutlined />, label: 'Profesores' },
  { to: '/admin/families', icon: <UsergroupAddOutlined />, label: 'Familias' },
  { to: '/admin/class-groups', icon: <ClusterOutlined />, label: 'Grupos' },
  { to: '/admin/subjects', icon: <BookOutlined />, label: 'Asignaturas' },
  { to: '/admin/academic-years', icon: <CalendarOutlined />, label: 'Años académicos' },
  { to: `${SECRETARIA_PUBLIC_URL}/`, icon: <FormOutlined />, label: 'Matriculación (Secretaría)', external: true },
  { to: '/admin/grades', icon: <FileDoneOutlined />, label: 'Calificaciones' },
  { to: '/admin/backup-management', icon: <CloudServerOutlined />, label: 'Backups' },
  { to: '/admin/settings', icon: <SettingOutlined />, label: 'Ajustes' },
]

const AdminToolsLaunchpad: React.FC = () => {
  const navigate = useNavigate()
  const go = (tile: Tile) => tile.external ? window.open(tile.to, '_blank', 'noopener,noreferrer') : navigate(tile.to)
  return (
    <SectionCard title="Gestión" icon={<AppstoreOutlined />}>
      <Row gutter={[12, 12]}>
        {TILES.map((t) => (
          <Col xs={12} sm={8} lg={6} key={t.to}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => go(t)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(t) } }}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                padding: '16px 8px', borderRadius: 'var(--mw-radius-md)', cursor: 'pointer',
                border: '1px solid var(--mw-border-light)', background: 'var(--mw-surface)', transition: 'background 0.15s',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'var(--mw-surface-hover)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'var(--mw-surface)' }}
            >
              <span style={{ fontSize: 22, color: 'var(--mw-primary)' }}>{t.icon}</span>
              <span style={{ fontSize: 13, textAlign: 'center' }}>{t.label}</span>
            </div>
          </Col>
        ))}
      </Row>
    </SectionCard>
  )
}

export default AdminToolsLaunchpad
