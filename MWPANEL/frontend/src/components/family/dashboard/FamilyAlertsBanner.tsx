import React from 'react'
import { SectionCard, EmptyState } from '@/components/ui'
import { WarningOutlined, BellOutlined } from '@ant-design/icons'
import { FamilyAlert } from '../../../services/familyDashboardService'

interface FamilyAlertsBannerProps {
  alerts: FamilyAlert[]
  childId: string
}

const priorityColor = (p: string): string => {
  const k = (p || '').toLowerCase()
  if (k === 'critical' || k === 'high') return 'var(--mw-error)'
  if (k === 'medium') return 'var(--mw-warning)'
  return 'var(--mw-info)'
}
const rank = (a: FamilyAlert) =>
  (['critical', 'high'].includes((a.priority || '').toLowerCase()) ? 0 : 2) + (a.isViewed ? 1 : 0)

const FamilyAlertsBanner: React.FC<FamilyAlertsBannerProps> = ({ alerts, childId }) => {
  // Filtrar por hijo si las alertas llevan alumno; si no, mostrar todas (fallback previsto en Task 1 Step 2).
  const scoped = alerts.some((a) => a.student?.id)
    ? alerts.filter((a) => a.student?.id === childId)
    : alerts
  const sorted = [...scoped].sort((a, b) => rank(a) - rank(b)).slice(0, 4)

  return (
    <SectionCard title="Avisos" icon={<BellOutlined />}>
      {sorted.length === 0 ? (
        <EmptyState icon={<BellOutlined />} title="Sin avisos" description="No hay avisos para este hijo/a." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sorted.map((a) => (
            <div key={a.id} style={{
              display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px',
              borderRadius: 'var(--mw-radius-md)', background: 'var(--mw-surface)',
              borderLeft: `3px solid ${priorityColor(a.priority)}`,
            }}>
              <WarningOutlined style={{ color: priorityColor(a.priority), marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 600 }}>{a.title}</div>
                <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>{a.description}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

export default FamilyAlertsBanner
