import React from 'react';
import { Input, Button } from 'antd';
import { SearchOutlined, ClearOutlined } from '@ant-design/icons';

export interface FilterBarProps {
  search?: { value?: string; onChange: (v: string) => void; placeholder?: string };
  onClear?: () => void;
  children?: React.ReactNode;
}

/** Fila coherente de búsqueda + filtros (children) + limpiar. Se acopla encima de DataTable. */
export const FilterBar: React.FC<FilterBarProps> = ({ search, onClear, children }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
    {search && (
      <Input
        allowClear
        prefix={<SearchOutlined style={{ color: 'var(--mw-text-muted)' }} />}
        placeholder={search.placeholder ?? 'Buscar…'}
        value={search.value}
        onChange={(e) => search.onChange(e.target.value)}
        style={{ maxWidth: 320 }}
      />
    )}
    {children}
    {onClear && (
      <Button icon={<ClearOutlined />} onClick={onClear}>
        Limpiar
      </Button>
    )}
  </div>
);

export default FilterBar;
