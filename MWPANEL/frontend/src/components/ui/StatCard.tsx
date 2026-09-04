import React from 'react';
import { Card } from 'antd';

export type StatTone = 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'teal';

export interface StatCardProps {
  title: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatTone;
  subLabel?: React.ReactNode;
  loading?: boolean;
  onClick?: () => void;
}

/** Tarjeta KPI. Envuelve las clases BEM .mw-stat-card ya existentes en index.css. */
export const StatCard: React.FC<StatCardProps> = ({
  title, value, icon, tone = 'green', subLabel, loading, onClick,
}) => (
  <Card
    hoverable={!!onClick}
    onClick={onClick}
    onKeyDown={(event) => {
      if (onClick && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onClick();
      }
    }}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    loading={loading}
    className={`mw-stat-card mw-stat-card--${tone}`}
    styles={{ body: { padding: 16 } }}
  >
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minWidth: 0 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--mw-text-secondary)', marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 'clamp(20px, 2vw, 28px)', fontWeight: 700, color: 'var(--mw-text)', lineHeight: 1.1, overflowWrap: 'anywhere' }}>{value}</div>
        {subLabel && <div style={{ fontSize: 12, color: 'var(--mw-text-muted)', marginTop: 2 }}>{subLabel}</div>}
      </div>
      {icon && <div className={`mw-stat-card__icon mw-stat-card__icon--${tone}`}>{icon}</div>}
    </div>
  </Card>
);

export default StatCard;
