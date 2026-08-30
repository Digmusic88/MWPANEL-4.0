import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DataTable } from '../DataTable';

describe('DataTable', () => {
  it('renderiza filas de datos', () => {
    render(
      <DataTable
        rowKey="id"
        columns={[{ title: 'Nombre', dataIndex: 'name', key: 'name' }]}
        dataSource={[{ id: 1, name: 'Ana' }]}
        showMobileCards={false}
        pagination={false}
      />
    );
    expect(screen.getByText('Ana')).toBeInTheDocument();
  });

  it('muestra el estado vacío coherente cuando no hay datos', () => {
    render(
      <DataTable
        rowKey="id"
        columns={[{ title: 'Nombre', dataIndex: 'name', key: 'name' }]}
        dataSource={[]}
        showMobileCards={false}
        emptyTitle="Sin resultados"
        pagination={false}
      />
    );
    expect(screen.getByText('Sin resultados')).toBeInTheDocument();
  });
});
