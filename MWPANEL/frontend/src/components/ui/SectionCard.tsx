import React from 'react';
import { Card } from 'antd';
import type { CardProps } from 'antd';

export interface SectionCardProps extends Omit<CardProps, 'title'> {
  title?: React.ReactNode;
  extra?: React.ReactNode;
  icon?: React.ReactNode;
}

/** Tarjeta de sección coherente (cabecera + cuerpo). Passthrough de CardProps. */
export const SectionCard: React.FC<SectionCardProps> = ({ title, extra, icon, children, ...cardProps }) => (
  <Card
    title={
      title != null ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'var(--mw-font-display)' }}>
          {icon && <span style={{ color: 'var(--mw-primary)' }}>{icon}</span>}
          {title}
        </span>
      ) : undefined
    }
    extra={extra}
    {...cardProps}
  >
    {children}
  </Card>
);

export default SectionCard;
