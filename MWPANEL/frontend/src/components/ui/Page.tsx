// src/components/ui/Page.tsx
import React from 'react';

export interface PageProps {
  children: React.ReactNode;
  maxWidth?: number | string;
  className?: string;
}

/** Contenedor de página: espaciado vertical coherente y ancho máximo opcional. */
export const Page: React.FC<PageProps> = ({ children, maxWidth, className }) => (
  <div
    className={`mw-page${className ? ` ${className}` : ''}`}
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 20,
      maxWidth: maxWidth ?? undefined,
      margin: maxWidth ? '0 auto' : undefined,
      width: '100%',
    }}
  >
    {children}
  </div>
);

export default Page;
