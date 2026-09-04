import dayjs from 'dayjs'
import { CalendarOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { EmptyState, SectionCard } from '@/components/ui'
import { subjectColor } from '@/utils/notebookColors'
import type { FamilyTodayClass } from '@/services/familyDashboardService'

interface Props {
  classes: FamilyTodayClass[]
  childName?: string
  loading?: boolean
}

export default function FamilyTodayClasses({ classes, childName, loading = false }: Props) {
  const navigate = useNavigate()
  const rawLabel = dayjs().format('dddd, D [de] MMMM')
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1)

  return (
    <SectionCard
      title={childName ? `Hoy para ${childName}` : 'Clases de hoy'}
      icon={<CalendarOutlined />}
      loading={loading}
      extra={<span style={{ fontSize: 13, color: 'var(--mw-text-secondary)' }}>{label}</span>}
    >
      {!loading && classes.length === 0 ? (
        <EmptyState icon={<CalendarOutlined />} title={childName ? 'No tiene clases hoy' : 'Selecciona un alumno'} />
      ) : (
        <div className="mw-dashboard-scroll-row" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {classes.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate('/family/schedule')}
              style={{
                cursor: 'pointer', flex: '0 0 auto', minWidth: 210, textAlign: 'left',
                border: '1px solid var(--mw-border)', borderLeft: `4px solid ${subjectColor(item.subjectName)}`,
                borderRadius: 'var(--mw-radius-lg)', padding: '9px 11px', background: 'var(--mw-surface)', color: 'inherit',
              }}
            >
              <span style={{ display: 'block', fontWeight: 650, fontSize: 13 }}>
                {item.startTime}{item.endTime ? `–${item.endTime}` : ''} · {item.subjectName}
              </span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--mw-text-secondary)', marginTop: 4 }}>
                {[item.teacherName, item.room].filter(Boolean).join(' · ') || 'Sin aula indicada'}
              </span>
            </button>
          ))}
        </div>
      )}
    </SectionCard>
  )
}
