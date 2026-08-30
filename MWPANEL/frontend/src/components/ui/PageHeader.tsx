import React from 'react';

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
}

/** Cabecera de página coherente. Envuelve las clases .mw-page-header de index.css. */
export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, actions, icon }) => (
  <div className="mw-page-header">
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {icon && <span style={{ color: 'var(--mw-primary)', fontSize: 20 }}>{icon}</span>}
      <div>
        <h1 className="mw-page-header__title">{title}</h1>
        {subtitle && <p className="mw-page-header__subtitle">{subtitle}</p>}
      </div>
    </div>
    {actions && <div>{actions}</div>}
  </div>
);

export default PageHeader;
