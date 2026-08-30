import { BellOutlined, CheckCircleOutlined, RightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { SectionCard, EmptyState } from '@/components/ui';
import type { StudentOverview } from '../../../services/studentDashboardService';

export default function AttentionList({ attention }: { attention: StudentOverview['attention'] }) {
  const nav = useNavigate();
  const rows: { key: string; badge: number; label: string; to: string }[] = [];
  if (attention.dueSoon.length > 0) {
    const next = attention.dueSoon[0];
    rows.push({
      key: 'due', badge: attention.dueSoon.length,
      label: `${attention.dueSoon.length} para pronto · próx. ${next.title} (${dayjs(next.dueDate).format('DD MMM')})`,
      to: '/student/tasks',
    });
  }
  if (attention.overdueCount > 0) {
    rows.push({ key: 'over', badge: attention.overdueCount, label: `${attention.overdueCount} vencidas sin entregar`, to: '/student/tasks' });
  }
  if (attention.newGrades.length > 0) {
    rows.push({ key: 'grades', badge: attention.newGrades.length, label: `${attention.newGrades.length} notas nuevas`, to: '/student/grades' });
  }

  return (
    <SectionCard title="Requiere tu atención" icon={<BellOutlined />}>
      {rows.length === 0 ? (
        <EmptyState icon={<CheckCircleOutlined />} title="✓ Vas al día" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map((item) => (
            <div
              key={item.key}
              role="button"
              tabIndex={0}
              onClick={() => nav(item.to)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav(item.to); } }}
              style={{
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 10, padding: '10px 12px', border: '1px solid var(--mw-border-light)',
                borderRadius: 'var(--mw-radius-md)', background: 'var(--mw-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  style={{
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    minWidth: 24, height: 24, borderRadius: 12, padding: '0 6px',
                    background: 'var(--mw-warning)', color: '#fff', fontWeight: 700, fontSize: 12, flexShrink: 0,
                  }}
                >
                  {item.badge}
                </span>
                <span style={{ fontSize: 13, color: 'var(--mw-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
              </div>
              <RightOutlined style={{ color: 'var(--mw-text-muted)', fontSize: 12, flexShrink: 0 }} />
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
