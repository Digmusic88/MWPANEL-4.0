import { CalendarOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { SectionCard, EmptyState } from '@/components/ui';
import type { StudentClass } from '../../../services/studentDashboardService';
import { subjectColor } from '../../../utils/notebookColors';

export default function TodayClasses({ classes }: { classes: StudentClass[] }) {
  const nav = useNavigate();
  const rawLabel = dayjs().format('dddd, D [de] MMMM');
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  const go = () => nav('/student/schedule');

  return (
    <SectionCard
      title="Hoy"
      icon={<CalendarOutlined />}
      extra={<span style={{ fontSize: 13, color: 'var(--mw-text-secondary)' }}>{label}</span>}
    >
      {classes.length === 0 ? (
        <EmptyState icon={<CalendarOutlined />} title="No tienes clases hoy" />
      ) : (
        <div className="mw-dashboard-scroll-row" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {classes.map((k) => {
            const accent = subjectColor(k.subjectName);
            return (
              <div
                key={k.id}
                role="button"
                tabIndex={0}
                onClick={go}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}
                style={{
                  cursor: 'pointer', flex: '0 0 auto', minWidth: 190,
                  border: '1px solid var(--mw-border)', borderLeft: `4px solid ${accent}`,
                  borderRadius: 'var(--mw-radius-lg)', padding: '8px 10px', background: 'var(--mw-surface)',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  {k.startTime}{k.endTime ? `–${k.endTime}` : ''} · {k.subjectName}
                </div>
                <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)', marginTop: 4 }}>
                  {[k.teacherName, k.room].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
