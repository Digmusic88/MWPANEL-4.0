import { BookOutlined, EyeOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { SectionCard, EmptyState } from '@/components/ui';
import type { StudentOverview } from '../../../services/studentDashboardService';

function gradeTone(v: number): string {
  if (v >= 70) return 'var(--mw-success)';
  if (v >= 50) return 'var(--mw-warning)';
  if (v > 0) return 'var(--mw-error)';
  return 'var(--mw-text-muted)';
}

export default function SubjectsOverview({ subjects }: { subjects: StudentOverview['subjects'] }) {
  const nav = useNavigate();
  return (
    <SectionCard
      title="Mis asignaturas"
      icon={<BookOutlined />}
      extra={(
        <span
          role="button" tabIndex={0}
          onClick={() => nav('/student/grades')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav('/student/grades'); } }}
          style={{ cursor: 'pointer', fontSize: 13, color: 'var(--mw-primary)' }}
        >
          <EyeOutlined /> Ver todas
        </span>
      )}
    >
      {subjects.length === 0 ? (
        <EmptyState icon={<BookOutlined />} title="Sin asignaturas" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {subjects.map((s) => (
            <div key={s.subjectId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, color: 'var(--mw-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.subjectName}</div>
                {s.teacherName && <div style={{ fontSize: 12, color: 'var(--mw-text-muted)' }}>{s.teacherName}</div>}
              </div>
              <span style={{ fontSize: 15, fontWeight: 700, color: gradeTone(s.averageGrade), flexShrink: 0 }}>
                {s.averageGrade > 0 ? `${Math.round(s.averageGrade)}%` : '–'}
              </span>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
