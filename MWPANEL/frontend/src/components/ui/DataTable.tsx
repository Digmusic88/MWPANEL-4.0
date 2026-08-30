import React from 'react';
import ResponsiveTable from '@components/common/ResponsiveTable';
import type { TableProps } from 'antd';
import { EmptyState } from './EmptyState';

export interface DataTableProps<T = any> extends TableProps<T> {
  mobileCardRender?: (record: T, index: number) => React.ReactNode;
  mobileTitle?: string;
  showMobileCards?: boolean;
  emptyTitle?: string;
  emptyDescription?: React.ReactNode;
  emptyAction?: React.ReactNode;
}

/** Tabla coherente: compone ResponsiveTable (responsive + tarjetas móviles) e inyecta EmptyState. */
export function DataTable<T extends object = any>({
  emptyTitle = 'No hay datos',
  emptyDescription,
  emptyAction,
  locale,
  ...rest
}: DataTableProps<T>) {
  const mergedLocale = {
    ...locale,
    // Respetar el emptyText que pase el llamante; si no, usar nuestro EmptyState coherente.
    emptyText: locale?.emptyText ?? (
      <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
    ),
  };
  return <ResponsiveTable<T> locale={mergedLocale} {...rest} />;
}

export default DataTable;
