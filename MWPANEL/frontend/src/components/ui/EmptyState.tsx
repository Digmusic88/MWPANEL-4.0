// src/components/ui/EmptyState.tsx
import React from 'react';
import { Empty, Space } from 'antd';

export interface EmptyStateProps {
  title: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

/** Estado vacío coherente (icono + título + descripción + acción opcional). */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, icon, action }) => (
  <Empty
    image={icon ?? Empty.PRESENTED_IMAGE_SIMPLE}
    styles={{ image: { height: 56 } }}
    description={
      <Space direction="vertical" size={2}>
        <span style={{ color: 'var(--mw-text)', fontWeight: 600 }}>{title}</span>
        {description && <span style={{ color: 'var(--mw-text-secondary)', fontSize: 13 }}>{description}</span>}
      </Space>
    }
  >
    {action}
  </Empty>
);

export default EmptyState;
