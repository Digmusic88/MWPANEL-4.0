import React from 'react'
import { Row, Col } from 'antd'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { SectionCard } from '@/components/ui'
import { CheckCircleOutlined, WarningOutlined, CloudServerOutlined, ClockCircleOutlined } from '@ant-design/icons'
import { AdminStats, AdminBackupStatus } from '../../../services/adminDashboardService'

interface AdminAttentionProps { stats: AdminStats; backup: AdminBackupStatus | null }

interface Signal { icon: React.ReactNode; color: string; text: string; sub?: string; to?: string }

const Tile: React.FC<{ signal: Signal }> = ({ signal }) => {
  const navigate = useNavigate()
  const clickable = !!signal.to
  return (
    <div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? () => navigate(signal.to!) : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(signal.to!) } } : undefined}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px',
        borderRadius: 'var(--mw-radius-md)', background: 'var(--mw-surface)',
        borderLeft: `3px solid ${signal.color}`, cursor: clickable ? 'pointer' : 'default', height: '100%',
      }}
    >
      <span style={{ color: signal.color, fontSize: 18, marginTop: 2 }}>{signal.icon}</span>
      <div>
        <div style={{ fontWeight: 600 }}>{signal.text}</div>
        {signal.sub && <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>{signal.sub}</div>}
      </div>
    </div>
  )
}

const AdminAttention: React.FC<AdminAttentionProps> = ({ stats, backup }) => {
  const signals: Signal[] = []

  // Evaluaciones pendientes (real)
  signals.push(
    stats.pendingEvaluations > 0
      ? { icon: <WarningOutlined />, color: 'var(--mw-warning)', text: `${stats.pendingEvaluations} evaluaciones pendientes`, sub: 'Revisar en Calificaciones', to: '/admin/grades' }
      : { icon: <CheckCircleOutlined />, color: 'var(--mw-success)', text: 'Evaluaciones al día', to: '/admin/grades' }
  )

  // Estado del backup (real, fail-soft: si backup==null se omite)
  if (backup) {
    if (backup.isRunning) {
      signals.push({ icon: <ClockCircleOutlined />, color: 'var(--mw-info)', text: 'Backup en curso', to: '/admin/backup-management' })
    } else if (backup.lastBackup) {
      const hours = dayjs().diff(dayjs(backup.lastBackup), 'hour')
      const stale = hours > 48
      signals.push({
        icon: <CloudServerOutlined />, color: stale ? 'var(--mw-warning)' : 'var(--mw-success)',
        text: stale ? 'Backup obsoleto' : 'Backup al día',
        sub: `Último: ${dayjs(backup.lastBackup).format('DD MMM YYYY, HH:mm')}`, to: '/admin/backup-management',
      })
    } else {
      signals.push({ icon: <WarningOutlined />, color: 'var(--mw-warning)', text: 'Sin backups registrados', to: '/admin/backup-management' })
    }
  }

  return (
    <SectionCard title="Atención" icon={<WarningOutlined />}>
      <Row gutter={[12, 12]}>
        {signals.map((s, i) => (
          <Col xs={24} md={12} key={i}><Tile signal={s} /></Col>
        ))}
      </Row>
    </SectionCard>
  )
}

export default AdminAttention
