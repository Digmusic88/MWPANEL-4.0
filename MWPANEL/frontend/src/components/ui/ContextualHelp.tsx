// src/components/ui/ContextualHelp.tsx
import React from 'react';
import { Collapse } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';

export interface ContextualHelpProps {
  title: React.ReactNode;
  children: React.ReactNode;
  defaultCollapsed?: boolean;
  icon?: React.ReactNode;
}

/** Panel de ayuda contextual plegable (el patrón "Ayuda" azul de Secretaría). Genérico. */
export const ContextualHelp: React.FC<ContextualHelpProps> = ({
  title,
  children,
  defaultCollapsed = true,
  icon,
}) => (
  <Collapse
    ghost
    defaultActiveKey={defaultCollapsed ? [] : ['help']}
    style={{ marginBottom: 16, background: 'var(--mw-primary-light)', borderRadius: 'var(--mw-radius-lg)' }}
    items={[
      {
        key: 'help',
        label: (
          <span style={{ color: 'var(--mw-info)', fontWeight: 600 }}>
            {icon ?? <QuestionCircleOutlined />} {title}
          </span>
        ),
        children: <div style={{ color: 'var(--mw-text-secondary)' }}>{children}</div>,
      },
    ]}
  />
);

export default ContextualHelp;
