import { BellOutlined, CheckCircleOutlined, RightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { SectionCard, EmptyState } from '@/components/ui';

interface Props {
  grading: number;
  attendance: number;
  unplanned: number;
}

export default function AttentionList({ grading, attendance, unplanned }: Props) {
  const nav = useNavigate();
  const items = [
    { key: 'grading', value: grading, label: `${grading} por corregir`, to: '/teacher/todo' },
    {
      key: 'attendance',
      value: attendance,
      label: attendance === 1 ? '1 solicitud de ausencia pendiente' : `${attendance} solicitudes de ausencia pendientes`,
      to: '/teacher/attendance',
    },
    { key: 'unplanned', value: unplanned, label: `${unplanned} clases sin planificar hoy`, to: '/teacher/planificacion' },
  ].filter((item) => item.value > 0);

  return (
    <SectionCard title="Requiere tu atención" icon={<BellOutlined />}>
      {items.length === 0 ? (
        <EmptyState icon={<CheckCircleOutlined />} title="✓ Todo al día" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map((item) => (
            <div
              key={item.key}
              role="button"
              tabIndex={0}
              onClick={() => nav(item.to)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav(item.to); } }}
              style={{
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 12px',
                border: '1px solid var(--mw-border-light)',
                borderRadius: 'var(--mw-radius-md)',
                background: 'var(--mw-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 24,
                    height: 24,
                    borderRadius: 12,
                    padding: '0 6px',
                    background: 'var(--mw-warning)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  {item.value}
                </span>
                <span style={{ fontSize: 13, color: 'var(--mw-text)' }}>{item.label}</span>
              </div>
              <RightOutlined style={{ color: 'var(--mw-text-muted)', fontSize: 12 }} />
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
