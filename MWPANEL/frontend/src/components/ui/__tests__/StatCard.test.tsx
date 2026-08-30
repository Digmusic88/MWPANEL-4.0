import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StatCard } from '../StatCard';
import { UserOutlined } from '@ant-design/icons';

describe('StatCard', () => {
  it('muestra título, valor y sub-etiqueta', () => {
    render(<StatCard title="Estudiantes" value={42} subLabel="activos" icon={<UserOutlined />} tone="green" />);
    expect(screen.getByText('Estudiantes')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('activos')).toBeInTheDocument();
  });

  it('aplica la clase de tono correspondiente', () => {
    const { container } = render(<StatCard title="T" value={1} tone="amber" />);
    expect(container.querySelector('.mw-stat-card--amber')).toBeTruthy();
  });
});
