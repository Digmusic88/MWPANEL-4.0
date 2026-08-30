import React from 'react'
import { Progress } from 'antd'
import { SectionCard, EmptyState } from '@/components/ui'
import { PieChartOutlined } from '@ant-design/icons'
import { AdminLevelDistribution as Dist } from '../../../services/adminDashboardService'

interface AdminLevelDistributionProps { dist: Dist }

const ROWS: { key: keyof Dist; label: string; color: string }[] = [
  { key: 'infantil', label: 'Infantil', color: 'var(--mw-info)' },
  { key: 'primaria', label: 'Primaria', color: 'var(--mw-primary)' },
  { key: 'secundaria', label: 'Secundaria', color: 'var(--mw-success)' },
  { key: 'other', label: 'Otros', color: 'var(--mw-text-secondary)' },
]

const AdminLevelDistribution: React.FC<AdminLevelDistributionProps> = ({ dist }) => {
  const total = ROWS.reduce((acc, r) => acc + (dist[r.key] || 0), 0)
  return (
    <SectionCard title="Distribución por nivel" icon={<PieChartOutlined />}>
      {total === 0 ? (
        <EmptyState icon={<PieChartOutlined />} title="Sin alumnos registrados" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {ROWS.map((r) => {
            const n = dist[r.key] || 0
            const pct = Math.round((n / total) * 100)
            return (
              <div key={r.key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 2 }}>
                  <span>{r.label}</span><span>{n} ({pct}%)</span>
                </div>
                <Progress percent={pct} showInfo={false} strokeColor={r.color} />
              </div>
            )
          })}
        </div>
      )}
    </SectionCard>
  )
}

export default AdminLevelDistribution
