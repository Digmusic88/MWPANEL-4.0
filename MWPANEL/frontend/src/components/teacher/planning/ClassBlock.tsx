import { ClassInstance, EntryValue } from '../../../services/planningNotebookService';
import { subjectColor } from '../../../utils/notebookColors';

interface Props { klass: ClassInstance; onClick: () => void; }

export default function ClassBlock({ klass, onClick }: Props) {
  const total = klass.sections?.length || 0;
  const filled = klass.filledCount ?? Object.values(klass.entries || {}).filter((e: EntryValue) => !!(e && e.content && e.content.trim())).length;
  const pct = total > 0 ? Math.round((filled / total) * 100) : 0;
  const isAfternoon = klass.source === 'afternoon';
  const accent = subjectColor(klass.subjectName);
  const badgeColor = isAfternoon ? 'var(--mw-warning)' : 'var(--mw-info)';
  const badgeText = isAfternoon ? 'Tarde' : 'Mañana';
  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      style={{
        cursor: 'pointer',
        border: '1px solid var(--mw-border)',
        borderLeft: `4px solid ${accent}`,
        borderRadius: 'var(--mw-radius-lg)',
        padding: '8px 10px',
        marginBottom: 8,
        background: 'var(--mw-surface)',
      }}
    >
      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span>{klass.startTime}-{klass.endTime} · {klass.subjectName}</span>
        <span style={{ fontSize: 11, background: badgeColor, color: '#fff', borderRadius: 'var(--mw-radius-sm)', padding: '0 6px', fontWeight: 500 }}>{badgeText}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)', marginTop: 2 }}>
        {klass.room ? klass.room + ' · ' : ''}{filled}/{total} planificado
      </div>
      {total > 0 && (
        <div style={{ height: 4, borderRadius: 2, background: 'var(--mw-border-light)', marginTop: 5, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: pct === 100 ? 'var(--mw-success)' : accent, transition: 'width .2s' }} />
        </div>
      )}
    </div>
  );
}
