import { CalendarOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { SectionCard, EmptyState } from '@/components/ui';
import type { ClassInstance, EntryValue } from '../../../services/planningNotebookService';
import { subjectColor } from '../../../utils/notebookColors';

export default function TodayClasses({ rows }: { rows: ClassInstance[] }) {
  const nav = useNavigate();
  const rawLabel = dayjs().format('dddd, D [de] MMMM');
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  const goToPlanning = () => nav('/teacher/planificacion');

  return (
    <SectionCard
      title="Hoy"
      icon={<CalendarOutlined />}
      extra={<span style={{ fontSize: 13, color: 'var(--mw-text-secondary)' }}>{label}</span>}
    >
      {rows.length === 0 ? (
        <EmptyState icon={<CalendarOutlined />} title="No tienes clases hoy" />
      ) : (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {rows.map((klass, idx) => {
            const total = klass.sections?.length || 0;
            const filled = klass.filledCount ?? Object.values(klass.entries || {}).filter(
              (e: EntryValue) => !!(e && e.content && e.content.trim()),
            ).length;
            const isAfternoon = klass.source === 'afternoon';
            const accent = subjectColor(klass.subjectName);
            const badgeColor = isAfternoon ? 'var(--mw-warning)' : 'var(--mw-info)';
            const badgeText = isAfternoon ? 'Tarde' : 'Mañana';
            const key = `${klass.date}-${klass.startTime}-${klass.subjectName}-${idx}`;
            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                onClick={goToPlanning}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goToPlanning(); } }}
                style={{
                  cursor: 'pointer',
                  flex: '0 0 auto',
                  minWidth: 190,
                  border: '1px solid var(--mw-border)',
                  borderLeft: `4px solid ${accent}`,
                  borderRadius: 'var(--mw-radius-lg)',
                  padding: '8px 10px',
                  background: 'var(--mw-surface)',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  {klass.startTime} · {klass.subjectName}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 11,
                      background: badgeColor,
                      color: '#fff',
                      borderRadius: 'var(--mw-radius-sm)',
                      padding: '0 6px',
                      fontWeight: 500,
                    }}
                  >
                    {badgeText}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>
                    planificado {filled}/{total}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
