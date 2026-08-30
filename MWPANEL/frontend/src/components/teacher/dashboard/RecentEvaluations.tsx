import { FileTextOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import { SectionCard, EmptyState } from '@/components/ui';
import type { RecentEvaluation } from '../../../services/teacherDashboardService';

// EvaluationStatus real: draft | submitted | reviewed | finalized
const STATUS_COLOR: Record<string, string> = {
  finalized: 'success',
  reviewed: 'processing',
  submitted: 'processing',
  draft: 'default',
};
const STATUS_LABEL: Record<string, string> = {
  finalized: 'Finalizada',
  reviewed: 'Revisada',
  submitted: 'Enviada',
  draft: 'Borrador',
};

function statusColor(status: string): string {
  return STATUS_COLOR[(status || '').toLowerCase()] || 'default';
}
function statusLabel(status: string): string {
  return STATUS_LABEL[(status || '').toLowerCase()] || status;
}
function formatScore(score: number | string | null): string | null {
  if (score == null) return null;
  const n = Number(score);
  return Number.isFinite(n) ? n.toFixed(1) : String(score);
}

export default function RecentEvaluations({ items }: { items: RecentEvaluation[] }) {
  return (
    <SectionCard title="Evaluaciones recientes" icon={<FileTextOutlined />}>
      {items.length === 0 ? (
        <EmptyState icon={<FileTextOutlined />} title="Sin evaluaciones recientes" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map((ev) => (
            <div
              key={ev.id}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <span
                style={{
                  fontSize: 13,
                  color: 'var(--mw-text)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {ev.studentName}
                {ev.subjectName ? ` · ${ev.subjectName}` : ''}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {formatScore(ev.overallScore) != null && (
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--mw-text)' }}>{formatScore(ev.overallScore)}</span>
                )}
                <Tag color={statusColor(ev.status)} style={{ marginRight: 0 }}>{statusLabel(ev.status)}</Tag>
              </span>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
